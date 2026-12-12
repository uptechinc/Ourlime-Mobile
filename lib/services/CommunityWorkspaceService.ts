import { getFunctions, httpsCallable } from 'firebase/functions';
import { ref, uploadBytes } from 'firebase/storage';
import { app, storage } from '@/lib/firebaseConfig';
import {
  COMMUNITY_RESOURCE_FILE_MAX_BYTES,
  COMMUNITY_RESOURCE_FILE_TYPES,
  isCommunityResourceFileType,
  type CommunityPostExtras,
  type CommunityResource,
  type CommunityResourceCategory,
  type CommunityWorkspaceAction,
  type CommunityWorkspaceInput,
  type CommunityWorkspaceResult,
} from '@/lib/types/communityWorkspace';

/** A file chosen with expo-document-picker or expo-image-picker. */
export type CommunityPickedFile = { uri: string; name: string; mimeType?: string | null; size?: number | null };

/**
 * App client for the manageCommunityWorkspace Cloud Function (functions/src/CommunityWorkspaceService.ts on the website
 * repo). The website calls the same function: module settings, rules, noticeboard, discussions, calendar, forms,
 * resources, committees, directory, search, reactions, and the media and totals of private Communities' posts.
 * Every action is checked on the server with can() from lib/communityPermissions.ts.
 */
export type CommunityWorkspaceRequest<TAction extends CommunityWorkspaceAction> = Extract<CommunityWorkspaceInput, { action: TAction }>;

const isRecord = (value: unknown): value is { [key: string]: unknown } => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function communityWorkspaceErrorMessage(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : '';
  const message = error instanceof Error ? error.message : '';
  if (code.endsWith('unauthenticated')) return 'Sign in with a verified account to continue.';
  if (message && !/^internal$/i.test(message)) return message;
  return fallback;
}

class CommunityWorkspaceService {
  private static instance: CommunityWorkspaceService;

  public static getInstance(): CommunityWorkspaceService {
    return this.instance ??= new CommunityWorkspaceService();
  }

  private constructor() {}

  public async call<TAction extends CommunityWorkspaceAction>(input: CommunityWorkspaceRequest<TAction>): Promise<CommunityWorkspaceResult[TAction]> {
    const response = await httpsCallable<CommunityWorkspaceRequest<TAction>, CommunityWorkspaceResult[TAction]>(getFunctions(app), 'manageCommunityWorkspace')(input);
    return response.data;
  }

  /**
   * Adds an uploaded resource file: the server checks permission, type and size and opens an upload slot; the file is
   * uploaded there (storage.rules check it again); the server then attaches the stored file to the new resource.
   */
  public async addResourceFile(
    communityId: string,
    file: CommunityPickedFile,
    details: { title: string; description: string; category: CommunityResourceCategory },
  ): Promise<CommunityResource> {
    const blob = await (await fetch(file.uri)).blob();
    const contentType = (file.mimeType || blob.type || '').toLowerCase();
    const size = file.size ?? blob.size;
    if (!isCommunityResourceFileType(contentType)) throw new Error(`Choose a ${[...new Set(Object.values(COMMUNITY_RESOURCE_FILE_TYPES))].join(', ')} file.`);
    if (size <= 0 || size > COMMUNITY_RESOURCE_FILE_MAX_BYTES) throw new Error(`Files can be at most ${Math.round(COMMUNITY_RESOURCE_FILE_MAX_BYTES / (1024 * 1024))} MB.`);
    const slot = await this.call({ action: 'startResourceUpload', communityId, fileName: file.name, contentType, size });
    await uploadBytes(ref(storage, slot.path), blob, { contentType });
    return this.call({ action: 'createResource', communityId, resource: { ...details, uploadId: slot.uploadId } });
  }

  /**
   * Media, totals and the viewer's like for Community posts, read on the server (at most 60 per call) so the media,
   * likes and totals of private Communities never need a direct client query.
   */
  public async loadPostExtras(postIds: string[]): Promise<Map<string, CommunityPostExtras>> {
    const unique = [...new Set(postIds.filter(Boolean))];
    const chunks = Array.from({ length: Math.ceil(unique.length / 60) }, (_, index) => unique.slice(index * 60, index * 60 + 60));
    const results = await Promise.all(chunks.map((chunk) => this.call({ action: 'postExtras', postIds: chunk })));
    return new Map(results.flatMap((result) => Object.entries(result)));
  }
}

export const communityWorkspaceService = CommunityWorkspaceService.getInstance();

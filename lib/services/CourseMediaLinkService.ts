import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth } from '@/lib/firebaseConfig';
import { nativeSessionService } from './NativeSessionService';
import { readStorageObject } from './StorageObjectUrl';
import type { CourseMediaLink, CourseMediaRequest } from '@/lib/types/course';
import type { CourseAttachmentTextInput, CourseAttachmentTextPage } from '@/lib/types/courseAttachmentTextSearch';

/** A cached signed link is asked for again this long before it expires, so it never runs out as it is opened. */
export const LINK_RENEW_MARGIN_MS = 60_000;

const VIDEO_FILE = /\.(mp4|m4v|mov|webm|m3u8|3gp|mkv)$/i;

export function isExternalVideoPage(url: string): boolean {
  try {
    const { hostname, protocol } = new URL(url);
    return protocol === 'https:' && ['youtube.com', 'youtube-nocookie.com', 'youtu.be', 'vimeo.com']
      .some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

export function isInlineCourseVideo(url: string): boolean {
  if (!url || isExternalVideoPage(url)) return false;
  try {
    const path = decodeURIComponent(url.split('?')[0] ?? '');
    return VIDEO_FILE.test(path) || !/\.[a-z0-9]{2,5}$/i.test(path);
  } catch {
    return false;
  }
}

/** Firebase Storage or a recognized legacy Cloud Storage object in the app's bucket. */
export function isStorageDownloadUrl(url: string, bucket?: string): boolean {
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'https:' && parsed.hostname === 'firebasestorage.googleapis.com')
      || Boolean(bucket && readStorageObject(url, bucket));
  } catch {
    return false;
  }
}

/** Whether a cached signed link (its ISO expiry) can still be handed out at `now`. */
export function isReusableLink(expiresAt: string | null, now: number): boolean {
  if (!expiresAt) return false;
  const expires = Date.parse(expiresAt);
  return Number.isFinite(expires) && expires - LINK_RENEW_MARGIN_MS > now;
}

/** media_link, or the read-only media_link_preview for course staff in a staff preview session (LessonStaffViewRules mediaLinkAction). */
export type MediaLinkAction = 'media_link' | 'media_link_preview';
type MediaLinkRequest = { action: MediaLinkAction } & CourseMediaRequest;

/**
 * Short-lived signed links for course files (manageLearning media_link): lesson video and files, resources, assignment
 * attachments and hand-ins. The server checks the reader first (enrolled learner, the course's instructor, an
 * administrator; for a hand-in, the learner who handed it in) instead of trusting whoever holds a download link.
 * Files in app storage use the server-authorized URL. External providers keep their original URL.
 */
export class CourseMediaLinkService {
  private static instance: CourseMediaLinkService;
  private readonly links = new Map<string, CourseMediaLink>();
  private constructor() {}

  public static getInstance(): CourseMediaLinkService {
    if (!CourseMediaLinkService.instance) CourseMediaLinkService.instance = new CourseMediaLinkService();
    return CourseMediaLinkService.instance;
  }

  public async searchAttachmentText(input: CourseAttachmentTextInput): Promise<CourseAttachmentTextPage> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Sign in to search these attachments.');
    await nativeSessionService.ensure(userId);
    const search = httpsCallable<CourseAttachmentTextInput & { action: 'search_course_attachment_text' }, CourseAttachmentTextPage>(getFunctions(app), 'manageLearning');
    const { data } = await search({ action: 'search_course_attachment_text', ...input });
    nativeSessionService.assertOwner(userId);
    return data;
  }

  public async openableUrl(request: CourseMediaRequest, storedUrl: string, refresh = false, action: MediaLinkAction = 'media_link'): Promise<string> {
    if (!storedUrl || !isStorageDownloadUrl(storedUrl, app.options.storageBucket)) return storedUrl;
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Sign in to open this file.');
    const key = JSON.stringify([userId, request, storedUrl, action]);
    const cached = this.links.get(key);
    if (!refresh && cached && isReusableLink(cached.expiresAt, Date.now())) return cached.url;
    this.links.delete(key);

    await nativeSessionService.ensure(userId);
    const openLink = httpsCallable<MediaLinkRequest, CourseMediaLink>(getFunctions(app), 'manageLearning');
    const { data: link } = await openLink({ action, ...request });
    nativeSessionService.assertOwner(userId);
    if (!link.url) throw new Error('An authorized media link is unavailable.');
    if (link.signed) this.links.set(key, link);
    return link.url;
  }
}

export const courseMediaLinkService = CourseMediaLinkService.getInstance();

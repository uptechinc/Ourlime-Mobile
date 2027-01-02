import { collection, doc, getDoc, getDocs, query, serverTimestamp, writeBatch, where } from 'firebase/firestore';
import type { DocumentReference, Timestamp, WriteBatch } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import { ensureMediaUrl } from '@/lib/helpers/mediaUrl';
import { PostMediaService } from './PostMediaService';

export type ProfileMediaKind = 'avatar' | 'cover';

export type ProfileMediaUploadResult = {
  imageUrl: string;
  imageDocumentId: string;
};

/** How an uploaded image is used (same values as the website's Profile Customization). */
export type ProfileImageUse = 'profile' | 'coverProfile' | 'jobProfile' | 'postProfile';

export type ProfileImageItem = { id: string; imageUrl: string; typeOfImage: string; createdAtMs: number };

/** The most cover photos a profile keeps (same limit as the website's cover picker). */
export const MAX_COVER_IMAGES = 10;

export type ProfileCover = { id: string; imageUrl: string };

export type ProfileCovers = {
  /** Cover photos in display order. */
  covers: ProfileCover[];
  /** CSS gradient picked instead of photos, or null. */
  gradient: string | null;
};

type CoverAssignmentEntry = { id: string; displayorder: number };
type CoverListener = (userId: string) => void;

const readImageUrl = (data: Record<string, unknown> | undefined): string => ensureMediaUrl(
  typeof data?.imageURL === 'string' ? data.imageURL : typeof data?.imageUrl === 'string' ? data.imageUrl : '',
);

/**
 * Image ids of a coverProfile assignment in display order: the array of { id, displayorder } (older website reorders
 * wrote displayorder1, displayorder2 ...) or the legacy single id string.
 */
export function orderedCoverIds(profileImageId: unknown): string[] {
  if (typeof profileImageId === 'string') return profileImageId ? [profileImageId] : [];
  if (!Array.isArray(profileImageId)) return [];
  return profileImageId
    .map((entry: unknown, index) => {
      if (!entry || typeof entry !== 'object') return null;
      const record = entry as Record<string, unknown>;
      if (typeof record.id !== 'string' || !record.id) return null;
      const legacyKey = Object.keys(record).find((key) => /^displayorder\d+$/.test(key));
      const order = typeof record.displayorder === 'number'
        ? record.displayorder
        : legacyKey && typeof record[legacyKey] === 'number' ? record[legacyKey] as number : index + 1;
      return { id: record.id, order };
    })
    .filter((entry): entry is { id: string; order: number } => entry !== null)
    .sort((first, second) => first.order - second.order)
    .map((entry) => entry.id)
    .filter((id, index, ids) => ids.indexOf(id) === index)
    .slice(0, MAX_COVER_IMAGES);
}

const toAssignment = (ids: string[]): CoverAssignmentEntry[] => ids.map((id, index) => ({ id, displayorder: index + 1 }));

export class ProfileMediaService {
  private static instance: ProfileMediaService;
  private readonly mediaService = PostMediaService.getInstance();
  private readonly coverListeners = new Set<CoverListener>();

  private constructor() {}

  public static getInstance(): ProfileMediaService {
    if (!ProfileMediaService.instance) ProfileMediaService.instance = new ProfileMediaService();
    return ProfileMediaService.instance;
  }

  public async uploadAndAssign(userId: string, localUri: string, kind: ProfileMediaKind): Promise<ProfileMediaUploadResult> {
    if (!userId.trim()) throw new Error('A signed-in profile is required.');
    if (!localUri.trim()) throw new Error('Choose an image before uploading.');

    if (kind === 'cover' && (await this.readCoverAssignment(userId)).ids.length >= MAX_COVER_IMAGES) {
      throw new Error(`You can have up to ${MAX_COVER_IMAGES} cover photos. Remove one first.`);
    }
    const imageUrl = kind === 'avatar'
      ? await this.mediaService.uploadProfileImage({ userId, uri: localUri })
      : await this.mediaService.uploadProfileCover({ userId, uri: localUri });
    const imageReference = doc(collection(db, 'profileImages'));
    if (kind === 'cover') return this.uploadAndAppendCover(userId, imageUrl);
    const assignmentKinds = ['profile', 'postProfile'] as const;
    const assignmentSnapshots = await Promise.all(assignmentKinds.map((setAs) => getDocs(query(
      collection(db, 'profileImageSetAs'),
      where('userId', '==', userId),
      where('setAs', '==', setAs),
    ))));
    const batch = writeBatch(db);

    batch.set(imageReference, {
      userId,
      imageURL: imageUrl,
      imageUrl,
      typeOfImage: 'profile',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    assignmentKinds.forEach((setAs, index) => {
      const assignmentValue = imageReference.id;
      const assignmentSnapshot = assignmentSnapshots[index];
      if (!assignmentSnapshot) return;
      const existingAssignments = assignmentSnapshot.docs;
      if (existingAssignments.length) {
        existingAssignments.forEach((assignment) => batch.set(assignment.ref, {
          userId,
          setAs,
          profileImageId: assignmentValue,
          gradient: null,
          updatedAt: serverTimestamp(),
        }, { merge: true }));
      } else {
        batch.set(doc(collection(db, 'profileImageSetAs')), {
          userId,
          setAs,
          profileImageId: assignmentValue,
          gradient: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    await batch.commit();
    return { imageUrl, imageDocumentId: imageReference.id };
  }

  /** Uploads a new cover and adds it to the end of the cover set (up to MAX_COVER_IMAGES). */
  private async uploadAndAppendCover(userId: string, imageUrl: string): Promise<ProfileMediaUploadResult> {
    const { ids } = await this.readCoverAssignment(userId);
    if (ids.length >= MAX_COVER_IMAGES) throw new Error(`You can have up to ${MAX_COVER_IMAGES} cover photos. Remove one first.`);
    const imageReference = doc(collection(db, 'profileImages'));
    const batch = writeBatch(db);
    batch.set(imageReference, {
      userId,
      imageURL: imageUrl,
      imageUrl,
      typeOfImage: 'coverProfile',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await this.writeCoverIds(userId, [...ids, imageReference.id], batch);
    return { imageUrl, imageDocumentId: imageReference.id };
  }

  private async readCoverAssignment(userId: string): Promise<{ ids: string[]; gradient: string | null; references: DocumentReference[] }> {
    const snapshot = await getDocs(query(collection(db, 'profileImageSetAs'), where('userId', '==', userId), where('setAs', '==', 'coverProfile')));
    const first = snapshot.docs[0]?.data();
    return {
      ids: orderedCoverIds(first?.profileImageId),
      gradient: typeof first?.gradient === 'string' && first.gradient ? first.gradient : null,
      references: snapshot.docs.map((assignment) => assignment.ref),
    };
  }

  /**
   * Writes the ordered cover set (and the user's quick-read cover fields, which older clients show) in one batch,
   * then tells every mounted cover carousel to reload. A gradient is used in place of photos.
   */
  private async writeCoverIds(userId: string, ids: string[], batch: WriteBatch = writeBatch(db), gradient: string | null = null): Promise<void> {
    const orderedIds = ids.filter((id, index) => id && ids.indexOf(id) === index).slice(0, MAX_COVER_IMAGES);
    const { references } = await this.readCoverAssignment(userId);
    const assignment = { userId, setAs: 'coverProfile', profileImageId: toAssignment(orderedIds), gradient, updatedAt: serverTimestamp() };
    if (references.length) references.forEach((reference) => batch.set(reference, assignment, { merge: true }));
    else batch.set(doc(collection(db, 'profileImageSetAs')), { ...assignment, createdAt: serverTimestamp() });
    const firstImage = orderedIds[0] ? await getDoc(doc(db, 'profileImages', orderedIds[0])) : null;
    const firstUrl = firstImage ? readImageUrl(firstImage.data()) || null : null;
    batch.set(doc(db, 'users', userId), { coverPhoto: firstUrl, coverImage: firstUrl, coverPicture: firstUrl, updatedAt: serverTimestamp() }, { merge: true });
    await batch.commit();
    this.coverListeners.forEach((listener) => listener(userId));
  }

  /** The user's cover photos in display order, plus any website gradient. */
  public async listCovers(userId: string): Promise<ProfileCovers> {
    const { ids, gradient } = await this.readCoverAssignment(userId);
    const images = await Promise.all(ids.map((id) => getDoc(doc(db, 'profileImages', id)).catch(() => null)));
    const covers = images.flatMap((image, index): ProfileCover[] => {
      const imageUrl = readImageUrl(image?.data());
      const id = ids[index];
      return imageUrl && id ? [{ id, imageUrl }] : [];
    });
    return { covers, gradient: covers.length ? null : gradient };
  }

  /** Uses a colour gradient as the cover in place of the cover photos (they stay in the user's library); null takes it off. */
  public async saveGradientCover(userId: string, gradient: string | null): Promise<void> {
    await this.writeCoverIds(userId, [], writeBatch(db), gradient);
  }

  /** Removes one cover from the set (the image stays in the user's library). */
  public async removeCover(userId: string, imageId: string): Promise<void> {
    const { ids } = await this.readCoverAssignment(userId);
    await this.writeCoverIds(userId, ids.filter((id) => id !== imageId));
  }

  /** Moves one cover a place earlier (-1) or later (+1). */
  public async moveCover(userId: string, imageId: string, direction: -1 | 1): Promise<void> {
    const { ids } = await this.readCoverAssignment(userId);
    const from = ids.indexOf(imageId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= ids.length) return;
    const reordered = [...ids];
    reordered.splice(from, 1);
    reordered.splice(to, 0, imageId);
    await this.writeCoverIds(userId, reordered);
  }

  /** Called with the user id whenever this device changes someone's covers. */
  public subscribeCoverChanges(listener: CoverListener): () => void {
    this.coverListeners.add(listener);
    return () => { this.coverListeners.delete(listener); };
  }

  /** Every image the user has uploaded (profileImages), newest first. */
  public async listImages(userId: string): Promise<ProfileImageItem[]> {
    const snapshot = await getDocs(query(collection(db, 'profileImages'), where('userId', '==', userId)));
    return snapshot.docs.flatMap((document): ProfileImageItem[] => {
      const data = document.data();
      const imageUrl = ensureMediaUrl(typeof data.imageURL === 'string' ? data.imageURL : typeof data.imageUrl === 'string' ? data.imageUrl : '');
      if (!imageUrl) return [];
      const created = data.createdAt as Timestamp | Date | undefined;
      const createdAtMs = created instanceof Date ? created.getTime() : typeof created?.toMillis === 'function' ? created.toMillis() : 0;
      return [{ id: document.id, imageUrl, typeOfImage: typeof data.typeOfImage === 'string' ? data.typeOfImage : '', createdAtMs }];
    }).sort((first, second) => second.createdAtMs - first.createdAtMs);
  }

  /**
   * Uses an already-uploaded image for one purpose, like the website's Profile Customization. A cover is added to the
   * end of the ordered cover set; the others store the plain image id.
   */
  public async assignExisting(userId: string, image: ProfileImageItem, use: ProfileImageUse): Promise<void> {
    const imageId = image.id;
    if (use === 'coverProfile') {
      // Covers are a set: add this one to the end instead of replacing the others.
      const { ids } = await this.readCoverAssignment(userId);
      if (ids.includes(imageId)) return;
      if (ids.length >= MAX_COVER_IMAGES) throw new Error(`You can have up to ${MAX_COVER_IMAGES} cover photos. Remove one first.`);
      await this.writeCoverIds(userId, [...ids, imageId]);
      return;
    }
    const assignments = await getDocs(query(collection(db, 'profileImageSetAs'), where('userId', '==', userId), where('setAs', '==', use)));
    const profileImageId = imageId;
    const batch = writeBatch(db);
    if (assignments.empty) {
      batch.set(doc(collection(db, 'profileImageSetAs')), { userId, setAs: use, profileImageId, gradient: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      assignments.docs.forEach((assignment) => batch.set(assignment.ref, { userId, setAs: use, profileImageId, gradient: null, updatedAt: serverTimestamp() }, { merge: true }));
    }
    // Keep the user doc's quick-read fields in step (same as uploading a new picture or cover).
    if (use === 'profile') batch.set(doc(db, 'users', userId), { profilePicture: image.imageUrl, updatedAt: serverTimestamp() }, { merge: true });
    await batch.commit();
  }
}

export const profileMediaService = ProfileMediaService.getInstance();

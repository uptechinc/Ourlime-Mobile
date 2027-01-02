/** Who can open an album. */
export type GalleryAlbumPrivacy = 'public' | 'friends' | 'private';

/** A photo or video saved to the member's gallery (profileImages), as the website's gallery stores it. */
export type GalleryMedia = {
  id: string;
  type: 'image' | 'video';
  url: string;
  thumbnailUrl: string;
  fileName: string;
  /** What the picture was saved as, e.g. "profile", "cover" or "gallery". */
  kind: string;
  createdAtMs: number | null;
};

export type GalleryAlbum = {
  id: string;
  name: string;
  description: string;
  privacy: GalleryAlbumPrivacy;
  coverImageId: string;
  coverUrl: string;
  itemCount: number;
};

/** One item of an album. `relationshipId` is what the server needs to take it out again. */
export type GalleryAlbumItem = GalleryMedia & { relationshipId: string };

export type GalleryAlbumInput = {
  name: string;
  description: string;
  privacy: GalleryAlbumPrivacy;
};

/** One tile of the gallery: saved to the gallery, shared in a post, or both. */
export type GalleryEntry = {
  key: string;
  type: 'image' | 'video';
  url: string;
  thumbnailUrl: string;
  /** Text the name search looks in. */
  searchText: string;
  createdAtMs: number | null;
  /** The saved gallery item, when there is one: only these can be deleted or put in an album. */
  mediaId: string | null;
  postId: string | null;
};

export type GalleryFilters = {
  search: string;
  from: Date | null;
  to: Date | null;
};

export type GalleryPage<Item> = { items: Item[]; nextCursor: string | null; hasMore: boolean };

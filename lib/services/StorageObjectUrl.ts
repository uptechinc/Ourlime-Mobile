export type StorageObjectUrl = { path: string; versioned: boolean };

/** Recognize Firebase and Cloud Storage object URLs in the current bucket. */
export function readStorageObject(url: string, bucket: string): StorageObjectUrl | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null;
    const { hostname, pathname } = parsed;
    let encodedPath: string | undefined;
    if (hostname === 'firebasestorage.googleapis.com') {
      const match = /^\/v0\/b\/([^/]+)\/o\/([^/]+)$/.exec(pathname);
      if (match && decodeURIComponent(match[1]) === bucket) encodedPath = match[2];
    } else if (hostname === 'storage.googleapis.com') {
      const download = /^\/(?:download\/)?storage\/v1\/b\/([^/]+)\/o\/([^/]+)$/.exec(pathname);
      const object = /^\/([^/]+)\/(.+)$/.exec(pathname);
      const match = download ?? object;
      if (match && decodeURIComponent(match[1]) === bucket) encodedPath = match[2];
    } else if (hostname === `${bucket}.storage.googleapis.com`) {
      encodedPath = pathname.slice(1);
    }
    const path = encodedPath ? decodeURIComponent(encodedPath) : '';
    return path ? { path, versioned: parsed.searchParams.has('generation') } : null;
  } catch {
    return null;
  }
}

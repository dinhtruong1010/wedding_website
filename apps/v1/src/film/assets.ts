/**
 * Preloads every photo, video and the music of the film, so it plays without stutter and
 * keeps playing if the venue Wi-Fi drops.
 *
 * - Photos: decoded <img> objects are kept alive, so the browser keeps them in memory.
 * - Videos and music: downloaded whole into in-memory object URLs (no network needed later).
 */
import { optimizedSrc, type ImageWidth } from '../components/ResponsiveImage';

/** URL actually requested for a photo shown at a given width (Vercel resizes on deploy). */
export const img = (url: string, width: ImageWidth = 960) => (url ? optimizedSrc(url, width) : '');

export type Asset = { kind: 'image'; url: string } | { kind: 'file'; url: string };

const objectUrls = new Map<string, string>();
const keepAlive: HTMLImageElement[] = [];
const loading = new Map<string, Promise<number>>();

/** Local copy of a video / audio file once it is preloaded, else the network URL. */
export const media = (url: string) => objectUrls.get(url) ?? url;

/** Loads one asset (once); resolves with the bytes downloaded (0 when unknown or failed). */
export const load = (asset: Asset): Promise<number> => {
  const key = `${asset.kind}:${asset.url}`;
  const existing = loading.get(key);
  if (existing) return existing;
  const promise =
    asset.kind === 'image'
      ? new Promise<number>((resolve) => {
          const image = new Image();
          image.decoding = 'async';
          image.onload = () => {
            keepAlive.push(image);
            // Bytes from Resource Timing (0 when cached or not exposed cross-origin).
            const entry = performance.getEntriesByName(image.src)[0] as PerformanceResourceTiming | undefined;
            const bytes = entry?.encodedBodySize ?? 0;
            image.decode().catch(() => {}).finally(() => resolve(bytes));
          };
          image.onerror = () => resolve(0);
          image.src = asset.url;
        })
      : fetch(asset.url)
          .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(String(response.status)))))
          .then((blob) => {
            objectUrls.set(asset.url, URL.createObjectURL(blob));
            return blob.size;
          })
          .catch(() => 0); // CORS or network error: it will stream from the network instead.
  loading.set(key, promise);
  return promise;
};

export interface PreloadProgress {
  done: number;
  total: number;
  bytes: number;
}

/** Loads assets in order (4 at a time) and reports progress. */
export const preloadAll = async (assets: Asset[], onProgress: (p: PreloadProgress) => void) => {
  const unique = [...new Map(assets.filter((a) => a.url).map((a) => [`${a.kind}:${a.url}`, a])).values()];
  const progress: PreloadProgress = { done: 0, total: unique.length, bytes: 0 };
  onProgress({ ...progress });
  let next = 0;
  const worker = async () => {
    while (next < unique.length) {
      const asset = unique[next++];
      progress.bytes += await load(asset);
      progress.done += 1;
      onProgress({ ...progress });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
};

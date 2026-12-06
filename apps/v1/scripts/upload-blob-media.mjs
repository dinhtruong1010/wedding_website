// Upload production media to Vercel Blob at stable (non-random) paths.
// Usage (from repo root):
//   BLOB_READ_WRITE_TOKEN=vercel_blob_rw_... node apps/v1/scripts/upload-blob-media.mjs [--film]
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { put } from '@vercel/blob';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const CONTENT_TYPES = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
};

/** Every file under public/film/ → wedding/film/... (the film reads them from Blob on deploy). */
const filmFiles = async (dir = path.join(root, 'public/film')) => {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await filmFiles(full)));
    else if (CONTENT_TYPES[path.extname(entry.name).toLowerCase()]) {
      const local = path.relative(root, full).split(path.sep).join('/');
      out.push({ local, pathname: `wedding/${local.replace(/^public\//, '')}`, contentType: CONTENT_TYPES[path.extname(entry.name).toLowerCase()] });
    }
  }
  return out;
};

// `--film` uploads only the film folder.
const onlyFilm = process.argv.includes('--film');

const files = [
  ...(onlyFilm ? [] : [
    { local: 'public/audio/Audio.m4a', pathname: 'wedding/audio/Audio.m4a', contentType: 'audio/mp4' },
    { local: 'public/data/story_images/story_5.jpg', pathname: 'wedding/story/story_5.jpg', contentType: 'image/jpeg' },
    { local: 'public/data/story_images/story_7.jpg', pathname: 'wedding/story/story_7.jpg', contentType: 'image/jpeg' },
  ]),
  ...(await filmFiles()),
];

if (!process.env.BLOB_READ_WRITE_TOKEN) {
  console.error('Missing BLOB_READ_WRITE_TOKEN');
  process.exit(1);
}

for (const file of files) {
  const body = await readFile(path.join(root, file.local));
  const blob = await put(file.pathname, body, {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: file.contentType,
    cacheControlMaxAge: 60 * 60 * 24 * 30,
  });
  console.log(`${file.local} -> ${blob.url}`);
}

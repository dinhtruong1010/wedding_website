// Lists the film's photos and videos (apps/v1/public/film/) into src/film/media.json.
//
// public/film/ is git-ignored (the files live on Vercel Blob), so the deployed build can't
// look at the folder: this committed list tells it what each episode folder contains.
// Run it again whenever you add, remove or rename files:
//   node apps/v1/scripts/film-manifest.mjs
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const filmDir = path.join(root, 'public/film');

const IMAGE = /\.(jpe?g|png|webp)$/i;
const VIDEO = /\.(mp4|m4v|mov|webm)$/i;

/** Width × height from a JPEG's SOF marker (other formats: undefined). */
const jpegSize = (buf) => {
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return {};
};

/** Duration (from mvhd), whether it has a sound track and its size, from an MP4 / MOV file. */
const mp4Info = (buf) => {
  const info = { audio: false };
  for (let at = buf.indexOf('mvhd'); at !== -1; at = -1) {
    const v = buf[at + 4];
    const timescale = v === 1 ? buf.readUInt32BE(at + 24) : buf.readUInt32BE(at + 16);
    const duration = v === 1 ? Number(buf.readBigUInt64BE(at + 28)) : buf.readUInt32BE(at + 20);
    if (timescale) info.duration = Math.round((duration / timescale) * 10) / 10;
  }
  for (let at = buf.indexOf('hdlr'); at !== -1; at = buf.indexOf('hdlr', at + 4)) {
    const type = buf.toString('latin1', at + 12, at + 16);
    if (type === 'soun') info.audio = true;
  }
  for (let at = buf.indexOf('tkhd'); at !== -1; at = buf.indexOf('tkhd', at + 4)) {
    const v = buf[at + 4];
    const base = at + 4 + (v === 1 ? 88 : 76);
    const width = buf.readUInt32BE(base) / 65536;
    const height = buf.readUInt32BE(base + 4) / 65536;
    if (width && height) { info.width = Math.round(width); info.height = Math.round(height); break; }
  }
  return info;
};

const folders = {};
const files = {};
for (const entry of (await readdir(filmDir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'vi'))) {
  const full = path.join(filmDir, entry.name);
  if (entry.isDirectory()) {
    const list = [];
    for (const name of (await readdir(full)).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))) {
      if (!IMAGE.test(name) && !VIDEO.test(name)) continue;
      const buf = await readFile(path.join(full, name));
      list.push(IMAGE.test(name) ? { file: name, kind: 'image', ...jpegSize(buf) } : { file: name, kind: 'video', ...mp4Info(buf) });
    }
    folders[entry.name] = list;
  } else if (VIDEO.test(entry.name)) {
    files[entry.name] = { kind: 'video', ...mp4Info(await readFile(full)) };
  }
}

const out = path.join(root, 'src/film/media.json');
await writeFile(out, `${JSON.stringify({ folders, files }, null, 2)}\n`);
console.log(`${path.relative(root, out)}: ${Object.keys(folders).length} folders, ${Object.values(folders).flat().length + Object.keys(files).length} files`);

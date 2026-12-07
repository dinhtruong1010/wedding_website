/**
 * Content of the Netflix-style wedding film at /film.
 *
 * ▸ Photos and videos live in apps/v1/public/film/<episode folder>/ (git-ignored, served from
 *   Vercel Blob on deploy: `node apps/v1/scripts/upload-blob-media.mjs --film`).
 * ▸ After adding / renaming files, refresh the list: `node apps/v1/scripts/film-manifest.mjs`.
 * ▸ Each episode is a list of scenes; see `Scene` for what a scene can be.
 */
import { weddingConfig } from '../config';
import { translations } from '../i18n';
import { siteOverrides, siteTimeline } from '../site';
import media from './media.json';

/** How a group of photos comes on screen. */
export type PhotoEffect =
  /** Photos shot onto the screen one after another, landing scattered like prints. */
  | 'burst'
  /** A strip of photos drifting sideways, like a travel film reel. */
  | 'filmstrip'
  /** Prints dropped one by one onto a pile. */
  | 'stack'
  /** One photo at a time, slow zoom and cross-fade. */
  | 'slideshow';

export interface Scene {
  /** One photo (slow zoom). */
  image?: string;
  /** Several photos with an effect. */
  images?: string[];
  effect?: PhotoEffect;
  /** Video clip. */
  video?: string;
  /** Video only: second the cut starts at. */
  start?: number;
  /** Video only: play the clip's own sound (the music is turned down meanwhile). */
  sound?: boolean;
  /** Full-screen text card, e.g. "To be continued…". */
  card?: string;
  /** Seconds on screen. Default: the clip's length for videos, by photo count / text otherwise. */
  seconds?: number;
  /** Subtitle at the bottom of the screen. */
  text?: string;
}

const vi = translations.vi;
const { groomName, brideName } = weddingConfig;

/**
 * On the deployed site, /film/... files are served from Vercel Blob (same paths under
 * wedding/). Locally they come from apps/v1/public/film/. Paths are URL-encoded
 * because the folder names have spaces and Vietnamese letters.
 */
/** Public URL of the Blob store "weddingdatalake" (also allowed in vercel.json `remotePatterns`). */
const FILM_BLOB_DEFAULT = 'https://ysbdrn9l73bqap2q.public.blob.vercel-storage.com';
const blobBase = import.meta.env.PROD
  ? (import.meta.env.VITE_FILM_BLOB_BASE_URL || import.meta.env.VITE_BLOB_PUBLIC_BASE_URL || FILM_BLOB_DEFAULT).replace(/\/$/, '')
  : '';
const filmUrl = (path: string) => encodeURI(blobBase ? `${blobBase}/wedding/film/${path}` : `/film/${path}`);

type MediaFile = { file: string; kind: 'image' | 'video'; duration?: number; audio?: boolean; width?: number; height?: number };
const folders = media.folders as Record<string, MediaFile[]>;
const videoLength = new Map<string, number>();

/** Photos of an episode folder, in file-name order. */
const photos = (folder: string) => (folders[folder] ?? []).filter((f) => f.kind === 'image').map((f) => filmUrl(`${folder}/${f.file}`));
/** A video of an episode folder (the first one when no name is given). */
const video = (folder: string, name?: string) => {
  const file = (folders[folder] ?? []).find((f) => f.kind === 'video' && (!name || f.file === name));
  if (!file) return undefined;
  const url = filmUrl(`${folder}/${file.file}`);
  if (file.duration) videoLength.set(url, file.duration);
  return url;
};

const introFile = (media.files as Record<string, Omit<MediaFile, 'file'>>)['netflix_intro.mp4'];
/** The 4K outro made for the LED wall; outro.mp4 is the older 1024 px version. */
const OUTRO = 'outro_video_upscaled.mp4';
const outroFile = (media.files as Record<string, Omit<MediaFile, 'file'>>)[OUTRO];

/** Last word of each name, e.g. "Trường", "Ngà". */
const short = (name: string) => name.trim().split(/\s+/).pop() ?? name;

const albumOf = (id: 'sunset' | 'garden' | 'studio') =>
  weddingConfig.galleryConcepts.find((c) => c.id === id)?.rows.flat() ?? [];

const story = vi.story.timeline;
const naDate = (siteOverrides.na.weddingDate ?? '').split('-').reverse().join('.');

const SECONDS_PER_PHOTO: Record<PhotoEffect, number> = { burst: 0.9, filmstrip: 1.7, stack: 1.6, slideshow: 3.4 };

export const sceneSeconds = (scene: Scene) => {
  if (scene.seconds) return scene.seconds;
  if (scene.video) return Math.max(2, (videoLength.get(scene.video) ?? 6) - (scene.start ?? 0));
  if (scene.card) return 3.2;
  if (scene.images?.length) return Math.max(5, 2 + scene.images.length * SECONDS_PER_PHOTO[scene.effect ?? 'slideshow']);
  return Math.min(8, Math.max(4.5, (scene.text?.length ?? 0) / 15));
};

/** Photos for the album rows and fallbacks, from the main invitation. */
const fallback = weddingConfig.storyImages;

// ───────────────────────────── the 6 episodes ─────────────────────────────

const F1 = '1. làm quen';
const F2 = '2. tỏ tình';
const F3 = '3. hen ho o singapore';
const F4 = '4. cầu hôn';
const F5 = '5. ăn hỏi ở Nghệ An';
const F6 = '6. cưới ở Nghệ An';

const orFallback = (list: string[], index: number) => (list.length ? list : [fallback[index % fallback.length]]);

const episodes = [
  {
    title: 'Gặp gỡ',
    date: story[0].date,
    description: story[0].description,
    scenes: [
      // The chat is typed out inside the video (made with tools/chat-video): no subtitle.
      { video: video(F1, 'tam-ve-dinh-menh.mp4') },
      { card: 'To be continued…' },
      { images: orFallback(photos(F1), 0), effect: 'burst', text: 'Chẳng ai nghĩ rằng chuyến xe ấy không đưa ai đi đâu, mà lại đưa hai người tìm thấy nhau.' },
    ],
  },
  {
    title: 'Tỏ tình',
    date: story[1].date,
    description: story[1].description,
    scenes: orFallback(photos(F2), 1).map((image, i) => ({
      image,
      text: [
        'Từ một tin nhắn hỏi han, những cuộc trò chuyện cứ thế dài thêm mỗi tối.',
        'Rồi một ngày tháng Tư se lạnh, anh không muốn chỉ là “người mua lại vé xe” nữa. Một câu ngỏ lời, và ai đó đã gật đầu.',
      ][i],
    })),
  },
  {
    title: 'Hẹn hò khi yêu xa',
    date: 'HÀ NỘI ⇄ SINGAPORE',
    description:
      'Một người ở Hà Nội, một người ở Singapore. Yêu thương gửi qua màn hình nhỏ, và mỗi chuyến bay là một lần được ôm nhau thật chặt.',
    scenes: [
      { images: orFallback(photos(F3), 3), effect: 'filmstrip', text: 'Một người ở Hà Nội, một người ở Singapore.' },
      { card: 'Mỗi chuyến bay là một cái ôm', seconds: 2.8 },
    ],
  },
  {
    title: 'Cầu hôn',
    date: story[5].date,
    description: story[5].description,
    scenes: [
      { video: video(F4), sound: true },
      { card: 'Và em đã nói “Em đồng ý”', seconds: 3.2 },
    ],
  },
  {
    title: 'Ăn hỏi',
    date: 'NGHỆ AN',
    description:
      'Hai bên gia đình gặp mặt, mâm quả đỏ thắm và những lời chúc phúc đầu tiên. Từ hôm nay, hai đứa chính thức là “người một nhà”.',
    scenes: [
      { images: orFallback(photos(F5), 4), effect: 'stack', text: 'Mâm quả đỏ thắm, hai bên gia đình chung một niềm vui.' },
    ],
  },
  {
    title: 'Đám cưới ở quê',
    date: `${naDate} · NGHỆ AN`,
    description:
      'Ngày đón dâu ở quê nhà: họ hàng, làng xóm, tiếng cười và những giọt nước mắt hạnh phúc. Về chung một nhà, thật rồi.',
    scenes: [
      { images: orFallback(photos(F6), 6), effect: 'slideshow', text: 'Về chung một nhà, ở nơi mọi chuyện bắt đầu.' },
    ],
  },
].map((ep, index) => {
  // Drop scenes whose file is missing (e.g. a video not added yet).
  const scenes = (ep.scenes as Scene[]).filter((s) => !('video' in s) || s.video);
  const firstPhoto = scenes.find((s) => s.image)?.image ?? scenes.find((s) => s.images?.length)?.images?.[0];
  return { ...ep, scenes, thumbnail: firstPhoto ?? fallback[index % fallback.length] };
});

export const film = {
  /** Our own wordmark, not Netflix's logo. */
  wordmark: `${short(groomName)} ♥ ${short(brideName)}`.toUpperCase(),
  seriesLabel: 'LOVE SERIES',
  musicUrl: '/audio/Audio_ido.mp3',
  /** Opening video (plays with its own sound before the music). Empty = animated wordmark. */
  intro: introFile ? { video: filmUrl('netflix_intro.mp4'), seconds: introFile.duration ?? 4 } : null,
  /** Last screen: a 10 → 1 countdown, then this video (with its own sound). */
  countdownFrom: 10,
  outro: outroFile ? { video: filmUrl(OUTRO), seconds: outroFile.duration ?? 10 } : null,

  start: {
    title: 'Nhấn để bắt đầu',
    hint: 'Phim tự chạy · ← → chuyển cảnh · Space tạm dừng · F toàn màn hình',
  },

  profiles: {
    title: 'Ai đang xem?',
    /** Index of the profile the cursor picks. */
    pick: 2,
    people: [
      // focus = where the face is (x% y%), zoom = how close the square crop goes.
      { name: groomName, role: 'Chú rể', image: '/data/gallery/studio/05.jpg', focus: '46% 22%', zoom: 3.4, kind: 'photo' },
      { name: brideName, role: 'Cô dâu', image: '/data/gallery/studio/03.jpg', focus: '41% 27%', zoom: 3.4, kind: 'photo' },
      { name: 'Khách mời', role: 'Bạn', image: '', focus: 'center', zoom: 1, kind: 'guest' },
      { name: 'Ẩn danh', role: 'Người bí mật', image: '', focus: 'center', zoom: 1, kind: 'anonymous' },
    ],
  },

  nav: ['Trang chủ', 'Phim T.hình', 'Phim', 'Mới & Phổ biến', 'Danh sách của tôi'],

  billboard: {
    image: weddingConfig.heroImages.desktop.fallback,
    title: `${groomName} & ${brideName}`,
    match: '100% phù hợp',
    year: weddingConfig.weddingDate.slice(0, 4),
    rating: 'Mọi lứa tuổi',
    seasons: '1 mùa',
    genres: ['Lãng mạn', 'Yêu xa', 'Kết có hậu'],
    synopsis:
      'Một tấm vé xe, hai thành phố, hàng nghìn cây số và vô số cuộc gọi chẳng ai nỡ tắt trước. Series có thật về hai người tìm thấy nhau, và tập cuối là ngày về chung một nhà.',
    starring: `${groomName}, ${brideName}`,
  },

  season: 'Mùa 1: Chuyện chúng mình',
  episodes,

  rows: [
    { title: 'Top 10 khoảnh khắc hôm nay', top10: true, images: [
      ...albumOf('studio').slice(0, 4), ...albumOf('sunset'), ...albumOf('garden').slice(0, 3),
    ] },
    { title: 'Hậu trường: Khu vườn', images: albumOf('garden') },
    { title: 'Phần đặc biệt: Hoàng hôn & Studio', images: [...albumOf('sunset'), ...albumOf('studio')] },
  ],

  premiere: {
    eyebrow: 'SẮP CÔNG CHIẾU',
    title: 'Tập đặc biệt: Tiệc cưới Hà Nội',
    date: weddingConfig.weddingDate,
    venue: weddingConfig.locationName,
    address: weddingConfig.locationAddress,
    schedule: siteTimeline.hn.map((step) => ({ time: step.time, label: vi.details.timeline.steps[step.id] })),
  },

  credits: [
    { role: 'Một series của', names: [groomName, brideName] },
    { role: 'Diễn viên chính', names: [`${groomName} trong vai Chú rể`, `${brideName} trong vai Cô dâu`] },
    { role: 'Biên kịch', names: ['Định mệnh', 'Và một tấm vé xe'] },
    { role: 'Địa điểm quay', names: ['Hà Nội', 'Singapore', 'Tioman, Malaysia', 'Nghệ An'] },
    { role: 'Nhà sản xuất', names: ['Bố mẹ hai bên gia đình'] },
    { role: 'Khán giả đặc biệt', names: ['Bạn, người đang xem bộ phim này'] },
  ],
  thanks: vi.footer.thanks,
};

export type Episode = (typeof film.episodes)[number];

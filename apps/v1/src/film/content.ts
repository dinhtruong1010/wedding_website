/**
 * Content of the Netflix-style wedding film at /film.
 *
 * ▸ To add your own photos / video cuts to an episode, fill its list in `customScenes` below.
 *   Put the files in apps/v1/public/film/, e.g. public/film/ep1/01.jpg → '/film/ep1/01.jpg'.
 * ▸ An episode whose list is empty uses its Love Story photo and text (from the invitation).
 * ▸ Videos play muted under the music. Short H.264 MP4 cuts (≤ 10 s, 1080p, a few MB each)
 *   keep the page fast; trim with `start` + `seconds` instead of exporting many files.
 * ▸ public/film/ is not committed (git-ignored): before deploying, upload it to Vercel Blob
 *   with `node apps/v1/scripts/upload-blob-media.mjs` (see the script).
 */
import { weddingConfig } from '../config';
import { translations } from '../i18n';
import { siteTimeline } from '../site';

export interface Scene {
  /** Photo URL. Use `image` or `video`. */
  image?: string;
  /** Video clip URL (mp4/webm). */
  video?: string;
  /** Video only: second of the clip the cut starts at. Default 0. */
  start?: number;
  /** Seconds on screen. Default: by text length for photos (4.5–8 s), 6 s for videos. */
  seconds?: number;
  /** Subtitle shown at the bottom of the screen. */
  text?: string;
}

const customScenes: Scene[][] = [
  // Tập 1: Tấm vé định mệnh. Example (remove the // to use):
  // [
  //   { image: '/film/ep1/01.jpg', text: 'Một tấm vé xe cần người nhận lại…' },
  //   { video: '/film/ep1/cut1.mp4', start: 3, seconds: 6, text: '…và một tin nhắn lịch sự.' },
  // ],
  [],
  [], // Tập 2: Lời ngỏ đầu tiên
  [], // Tập 3: Chuyến đi đầu tiên
  [], // Tập 4: Bắt đầu yêu xa
  [], // Tập 5: Những chuyến bay mang theo cái ôm
  [], // Tập 6: Lời cầu hôn dưới hoàng hôn
  [], // Tập 7: Khép lại hành trình yêu xa
  [], // Tập 8: Về chung một nhà
];

const vi = translations.vi;
const { groomName, brideName } = weddingConfig;

/**
 * On the deployed site, /film/... files are served from Vercel Blob (upload them with
 * apps/v1/scripts/upload-blob-media.mjs). Locally they come from apps/v1/public/film/.
 */
const blobBase = import.meta.env.PROD ? (import.meta.env.VITE_BLOB_PUBLIC_BASE_URL ?? '').replace(/\/$/, '') : '';
const fromBlob = (path?: string) => (path && blobBase && path.startsWith('/film/') ? `${blobBase}/wedding${path}` : path);

/** Last word of each name, e.g. "Trường", "Ngà". */
const short = (name: string) => name.trim().split(/\s+/).pop() ?? name;

const albumOf = (id: 'sunset' | 'garden' | 'studio') =>
  weddingConfig.galleryConcepts.find((c) => c.id === id)?.rows.flat() ?? [];

/** Description → one subtitle per sentence (very short sentences are merged). */
const sentences = (text: string) =>
  text.split(/(?<=[.!?…])\s+/).reduce<string[]>((out, s) => {
    if (out.length && out[out.length - 1].length < 45) out[out.length - 1] += ` ${s}`;
    else out.push(s);
    return out;
  }, []);

export const sceneSeconds = (scene: Scene) =>
  scene.seconds ?? (scene.video ? 6 : Math.min(8, Math.max(4.5, (scene.text?.length ?? 0) / 15)));

export const film = {
  /** Our own wordmark, not Netflix's logo. */
  wordmark: `${short(groomName)} ♥ ${short(brideName)}`.toUpperCase(),
  seriesLabel: 'LOVE SERIES',
  musicUrl: '/audio/Audio_ido.mp3',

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
  episodes: vi.story.timeline.map((chapter, index) => {
    const photo = weddingConfig.storyImages[index % weddingConfig.storyImages.length];
    const custom = (customScenes[index] ?? []).map((s) => ({ ...s, image: fromBlob(s.image), video: fromBlob(s.video) }));
    const scenes: Scene[] = custom.length ? custom : sentences(chapter.description).map((text) => ({ image: photo, text }));
    return {
      title: chapter.title,
      date: chapter.date,
      description: chapter.description,
      thumbnail: custom.find((s) => s.image)?.image ?? photo,
      scenes,
    };
  }),

  rows: [
    { title: 'Top 10 khoảnh khắc hôm nay', top10: true, images: [
      ...albumOf('studio').slice(0, 4), ...albumOf('sunset'), ...albumOf('garden').slice(0, 3),
    ] },
    { title: 'Hậu trường: Khu vườn', images: albumOf('garden') },
    { title: 'Phần đặc biệt: Hoàng hôn & Studio', images: [...albumOf('sunset'), ...albumOf('studio')] },
  ],

  premiere: {
    eyebrow: 'SẮP CÔNG CHIẾU',
    title: 'Tập đặc biệt: Ngày cưới',
    date: weddingConfig.weddingDate,
    venue: weddingConfig.locationName,
    address: weddingConfig.locationAddress,
    schedule: siteTimeline.hn.map((step) => ({ time: step.time, label: vi.details.timeline.steps[step.id] })),
  },

  credits: [
    { role: 'Một series của', names: [groomName, brideName] },
    { role: 'Diễn viên chính', names: [`${groomName} trong vai Chú rể`, `${brideName} trong vai Cô dâu`] },
    { role: 'Biên kịch', names: ['Định mệnh', 'Và một tấm vé xe'] },
    { role: 'Địa điểm quay', names: ['Hà Nội', 'Singapore', 'Đà Nẵng – Hội An', 'Tioman, Malaysia'] },
    { role: 'Nhà sản xuất', names: ['Bố mẹ hai bên gia đình'] },
    { role: 'Khán giả đặc biệt', names: ['Bạn, người đang xem bộ phim này'] },
  ],
  thanks: vi.footer.thanks,
};

export type Episode = (typeof film.episodes)[number];

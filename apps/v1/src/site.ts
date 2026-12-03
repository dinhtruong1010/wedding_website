/**
 * One codebase, two invitations:
 *   /    → Hà Nội (default)
 *   /na  → Nghệ An (different date, time and venue; its own Neon database)
 * Either can end in a language: /en, /vi, /na/en, /na/vi.
 */
export type SiteId = 'hn' | 'na';
export type UrlLanguage = 'vi' | 'en';

const pathSegments = window.location.pathname.toLowerCase().split('/').filter(Boolean);

export const siteId: SiteId = pathSegments[0] === 'na' ? 'na' : 'hn';

/** Language forced by the URL (/en, /na/vi...), or null when the URL doesn't say. */
export const urlLanguage: UrlLanguage | null = (() => {
  const last = pathSegments[pathSegments.length - 1];
  return last === 'en' || last === 'vi' ? last : null;
})();

/** Path for this invitation in a given language, e.g. /na/en. Keeps the query string. */
export const languagePath = (language: UrlLanguage) =>
  `${siteId === 'na' ? '/na' : ''}/${language}${window.location.search}`;

/** Appends `?site=na` so the API reads/writes the Nghệ An database. */
export const apiUrl = (path: string) => (siteId === 'na' ? `${path}${path.includes('?') ? '&' : '?'}site=na` : path);

/** Keeps per-site browser state (saved RSVP etc.) from leaking between invitations. */
export const siteStorageKey = (key: string) => (siteId === 'na' ? `${key}-na` : key);

export type TimelineStepId = 'vows' | 'welcome' | 'dinner' | 'party';

export interface TimelineStep {
  /** HH:mm, Hà Nội time. */
  time: string;
  id: TimelineStepId;
  /** Shown as optional (the vows are for close friends). */
  optional?: boolean;
}

/** Programme of the day, per invitation. Empty = no timeline shown. */
export const siteTimeline: Record<SiteId, TimelineStep[]> = {
  hn: [
    { time: '16:00', id: 'vows' },
    { time: '16:30', id: 'welcome' },
    { time: '17:30', id: 'dinner' },
    { time: '18:30', id: 'party' },
  ],
  na: [],
};

/** Fields that differ from the Hà Nội content in wedding-content.json. */
export const siteOverrides: Record<SiteId, Partial<{
  weddingDate: string;
  weddingTime: string;
  locationName: string;
  locationAddress: string;
  googleMapsUrl: string;
}>> = {
  hn: {},
  na: {
    weddingDate: '2026-11-29',
    weddingTime: '11:00',
    locationName: 'UBND Xã Hưng Chính (cũ)',
    locationAddress: 'Khối 1, Phường Thành Vinh, Tỉnh Nghệ An',
    googleMapsUrl: 'https://maps.app.goo.gl/cdyDp5BrGJfeeeoBA',
  },
};

/**
 * Sound of the film, routed through Web Audio so it can be both heard and recorded:
 *   music <audio> ─┐
 *   "boom" ────────┼─► gain ─► speakers
 *                  └────────► MediaStream (for the video export)
 */

let ctx: AudioContext | null = null;
let musicGain: GainNode | null = null;
let recordOut: MediaStreamAudioDestinationNode | null = null;
let wiredElement: HTMLMediaElement | null = null;

const MUSIC_VOLUME = 0.7;

const context = () => {
  if (!ctx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctor();
    recordOut = ctx.createMediaStreamDestination();
  }
  return ctx;
};

/** Connects the music element once (an element can only have one source node). */
const wire = (music: HTMLMediaElement) => {
  const c = context();
  if (wiredElement !== music) {
    const source = c.createMediaElementSource(music);
    musicGain = c.createGain();
    musicGain.gain.value = 0;
    source.connect(musicGain);
    musicGain.connect(c.destination);
    musicGain.connect(recordOut!);
    wiredElement = music;
  }
  return c;
};

/** Original low "boom" (not Netflix's sound). */
const boom = (c: AudioContext) => {
  const now = c.currentTime;
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, now);
  out.gain.exponentialRampToValueAtTime(0.9, now + 0.02);
  out.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
  out.connect(c.destination);
  out.connect(recordOut!);
  for (const [freq, end] of [[110, 45], [165, 60], [55, 32]] as const) {
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(end, now + 1.6);
    osc.connect(out);
    osc.start(now);
    osc.stop(now + 2.5);
  }
};

/**
 * Starts the film's sound. Call from a click. With `boom`, the original boom plays first;
 * the music fades in after `musicAfter` seconds (e.g. once the intro video is over).
 */
export const startSound = (music: HTMLMediaElement, speed: number, { boom: withBoom = true, musicAfter = 2.2 } = {}) => {
  try {
    const c = wire(music);
    c.resume().catch(() => {});
    if (withBoom) boom(c);
    const at = c.currentTime + musicAfter / speed;
    musicGain!.gain.cancelScheduledValues(c.currentTime);
    musicGain!.gain.setValueAtTime(0, at);
    musicGain!.gain.linearRampToValueAtTime(MUSIC_VOLUME, at + 1.8 / speed);
    music.currentTime = 0;
    music.play().catch(() => {});
  } catch {
    // Web Audio unavailable: plain playback.
    music.play().catch(() => {});
  }
};

let muted = false;
let ducked = false;
const applyMusicLevel = () => {
  if (!ctx || !musicGain) return;
  musicGain.gain.cancelScheduledValues(ctx.currentTime);
  musicGain.gain.setTargetAtTime(muted ? 0 : ducked ? MUSIC_VOLUME * 0.15 : MUSIC_VOLUME, ctx.currentTime, 0.25);
};

export const setMuted = (value: boolean) => {
  muted = value;
  applyMusicLevel();
  if (voiceGain && ctx) voiceGain.gain.setTargetAtTime(value ? 0 : 1, ctx.currentTime, 0.08);
};

/** Turns the music down while a clip plays its own sound (the proposal video…). */
export const duckMusic = (on: boolean) => {
  ducked = on;
  applyMusicLevel();
};

let voiceGain: GainNode | null = null;
const wiredClips = new WeakSet<HTMLMediaElement>();

/** Routes a video's own sound to the speakers and the recording. Call once per element. */
export const playClipSound = (clip: HTMLMediaElement) => {
  if (wiredClips.has(clip)) return;
  try {
    const c = context();
    if (!voiceGain) {
      voiceGain = c.createGain();
      voiceGain.gain.value = muted ? 0 : 1;
      voiceGain.connect(c.destination);
      voiceGain.connect(recordOut!);
    }
    c.createMediaElementSource(clip).connect(voiceGain);
    wiredClips.add(clip);
  } catch {
    // Not routable (e.g. cross-origin without CORS): it still plays through the speakers.
  }
};

// ───────────── video export ─────────────

export interface Recording {
  stop: () => Promise<{ blob: Blob; extension: string }>;
  /** Fires if the person stops sharing from the browser bar. */
  onEnded: (callback: () => void) => void;
}

const MIME_TYPES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export const canRecord = () =>
  typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);

/**
 * Asks to capture this tab (Chrome / Edge show "this tab" first) and records it with the
 * film's own sound mixed in. The film must play in real time while recording.
 */
export const startRecording = async (music: HTMLMediaElement): Promise<Recording> => {
  const display = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false,
    // Chrome-only hints: offer the current tab, don't ask for system audio.
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
  } as DisplayMediaStreamOptions);
  wire(music);
  const tracks = [...display.getVideoTracks(), ...recordOut!.stream.getAudioTracks()];
  const stream = new MediaStream(tracks);
  const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 192_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.start(1000);
  const extension = recorder.mimeType.includes('mp4') ? 'mp4' : 'webm';
  return {
    stop: () =>
      new Promise((resolve) => {
        const finish = () => {
          display.getTracks().forEach((track) => track.stop());
          resolve({ blob: new Blob(chunks, { type: recorder.mimeType || 'video/webm' }), extension });
        };
        if (recorder.state === 'inactive') finish();
        else {
          recorder.onstop = finish;
          recorder.stop();
        }
      }),
    onEnded: (callback) => display.getVideoTracks()[0]?.addEventListener('ended', callback),
  };
};

export const download = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

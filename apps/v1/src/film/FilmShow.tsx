import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react';
import {
  ArrowLeft, Bell, Captions, ChevronDown, ChevronLeft, ChevronRight, Info, Layers, Maximize, Minimize,
  Circle, Download, Pause, Play, Plus, RotateCcw, RotateCw, Search, SkipForward, ThumbsUp, VenetianMask, Volume2, VolumeX,
} from 'lucide-react';
import { img, load, media, preloadAll, type Asset, type PreloadProgress } from './assets';
import {
  canRecord, clickSound, download, duckMusic, endMusic, initSound, playClipSound, setMuted as setSoundMuted, startMusic, startRecording,
  type Recording,
} from './audio';
import { film, sceneSeconds, type Episode, type Scene } from './content';
import { OutroScene } from './outro';
import './film.css';

/**
 * Netflix-inspired wedding film (/film), made to be projected at the venue.
 *
 * It plays like a screen recording: a scripted cursor picks a profile, opens the series,
 * plays each episode (photo / video scenes with subtitles) and clicks "Next episode".
 * The cursor really clicks the buttons, so a person can drive it by hand too.
 *
 * Keys: ← → previous / next screen · Space pause · F fullscreen · M mute.
 * `?speed=4` runs everything 4× faster (for rehearsing).
 */

const SPEED = Math.max(0.25, Number(new URLSearchParams(window.location.search).get('speed')) || 1);
const daysUntil = (isoDate: string) => Math.ceil((new Date(`${isoDate}T00:00:00+07:00`).getTime() - Date.now()) / 86_400_000);
const formatDate = (isoDate: string) => isoDate.split('-').reverse().join('.');
const clock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Extra seconds the episode title card stays on top of the first scene. */
const TITLE_EXTRA = 1.5;
/** Seconds of the "next episode" post-play screen at the end of each episode. */
const POSTPLAY = 5;
/** Seconds of the last screen: countdown, then the outro video. */
const OUTRO_SECONDS = film.countdownFrom + (film.outro?.seconds ?? 6) + 0.8;

const episodeTiming = (ep: Episode) => {
  const durations = ep.scenes.map((s, i) => sceneSeconds(s) + (i === 0 ? TITLE_EXTRA : 0));
  const body = durations.reduce((a, b) => a + b, 0);
  return { durations, body, total: body + POSTPLAY };
};

/** Photos fill the screen in a slideshow; in the other effects they are smaller prints. */
const photoWidth = (scene: Scene) => (scene.image || scene.effect === 'slideshow' || scene.effect === 'stack' ? 1600 : 960);

/** Everything one episode shows, at the sizes it shows them. */
const episodeAssets = (ep: Episode): Asset[] => [
  ...ep.scenes.flatMap((s): Asset[] =>
    s.video
      ? [{ kind: 'file', url: s.video }]
      : [...(s.image ? [s.image] : []), ...(s.images ?? [])].map((url): Asset => ({ kind: 'image', url: img(url, photoWidth(s)) })),
  ),
  { kind: 'image', url: img(ep.thumbnail, 960) },
];

/** Every file of the film, in the order it appears on screen. */
const filmAssets = (): Asset[] => [
  ...film.profiles.people.filter((p) => p.image).flatMap((p): Asset[] => [
    { kind: 'image', url: img(p.image, 960) },
    { kind: 'image', url: img(p.image, 480) },
  ]),
  ...(film.intro ? [{ kind: 'file', url: film.intro.video } as Asset] : []),
  ...(film.outro ? [{ kind: 'file', url: film.outro.video } as Asset] : []),
  { kind: 'file', url: film.musicUrl },
  { kind: 'image', url: img(film.billboard.image, 1600) },
  ...film.episodes.map((ep): Asset => ({ kind: 'image', url: img(ep.thumbnail, 480) })),
  ...film.rows.flatMap((row) => row.images.map((url): Asset => ({ kind: 'image', url: img(url, 480) }))),
  ...film.episodes.flatMap(episodeAssets),
  { kind: 'image', url: img(film.rows[0].images[0], 1600) },
];

const formatMB = (bytes: number) => `${(bytes / 1_048_576).toFixed(1).replace('.', ',')} MB`;

// ───────────────────────────── screens ─────────────────────────────

const Wordmark = ({ className = '' }: { className?: string }) => <span className={`film-wordmark ${className}`}>{film.wordmark}</span>;

const Intro = ({ onEnd }: { onEnd: () => void }) => {
  const [src] = useState(() => (film.intro ? media(film.intro.video) : ''));
  if (film.intro) {
    return (
      <div className="film-intro">
        <video
          className="film-intro__video"
          src={src}
          autoPlay
          playsInline
          crossOrigin="anonymous"
          ref={(el) => {
            if (!el) return;
            el.playbackRate = Math.min(SPEED, 4);
            playClipSound(el);
          }}
          onEnded={onEnd}
        />
      </div>
    );
  }
  return (
    <div className="film-intro">
      <motion.div
        className="film-wordmark film-wordmark--intro"
        initial={{ scale: 0.55, opacity: 0, letterSpacing: '0.4em' }}
        animate={{ scale: [0.55, 1, 1.04, 9], opacity: [0, 1, 1, 0], letterSpacing: ['0.4em', '0.02em', '0.02em', '0.02em'] }}
        transition={{ duration: 4 / SPEED, times: [0, 0.3, 0.75, 1], ease: 'easeInOut' }}
      >
        {film.wordmark}
      </motion.div>
    </div>
  );
};

const Avatar = ({ person, size = 'lg' }: { person: (typeof film.profiles.people)[number]; size?: 'lg' | 'sm' }) => (
  <span className={`film-avatar film-avatar--${size} film-avatar--${person.kind}`}>
    {person.kind === 'photo' ? (
      <img
        src={img(person.image, size === 'lg' ? 960 : 480)}
        alt=""
        style={{ objectPosition: person.focus, transformOrigin: person.focus, transform: `scale(${person.zoom})` }}
      />
    ) : person.kind === 'anonymous' ? (
      <VenetianMask strokeWidth={1.6} />
    ) : (
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="34" cy="40" r="6" fill="#fff" />
        <circle cx="66" cy="40" r="6" fill="#fff" />
        <path d="M28 62 Q50 82 72 62" stroke="#fff" strokeWidth="6" fill="none" strokeLinecap="round" />
      </svg>
    )}
  </span>
);

const Profiles = ({ onPick }: { onPick: (index: number) => void }) => (
  <div className="film-profiles">
    <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
      {film.profiles.title}
    </motion.h1>
    <div className="film-profiles__list">
      {film.profiles.people.map((person, i) => (
        <motion.button
          key={person.name}
          type="button"
          className="film-profile"
          data-cursor={`profile-${i}`}
          onClick={() => onPick(i)}
          initial={{ opacity: 0, scale: 0.85 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.3 + i * 0.12, duration: 0.5 }}
        >
          <Avatar person={person} />
          <span className="film-profile__name">{person.name}</span>
          <span className="film-profile__role">{person.role}</span>
        </motion.button>
      ))}
    </div>
    <motion.span className="film-profiles__manage" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }}>
      Quản lý hồ sơ
    </motion.span>
  </div>
);

const Loading = () => (
  <div className="film-loading">
    <span className="film-spinner" />
  </div>
);

const NavBar = ({ profile, onNew }: { profile: number; onNew: () => void }) => (
  <nav className="film-nav">
    <Wordmark className="film-wordmark--nav" />
    <ul>
      {film.nav.map((item, i) => (
        <li key={item}>
          <button
            type="button"
            className={i === 0 ? 'is-current' : ''}
            data-cursor={i === 3 ? 'nav-new' : `nav-${i}`}
            onClick={i === 3 ? onNew : undefined}
          >
            {item}
          </button>
        </li>
      ))}
    </ul>
    <div className="film-nav__right">
      <Search size={22} />
      <span className="film-nav__bell"><Bell size={22} /><i>8</i></span>
      <span className="film-nav__profile" data-cursor="nav-profile">
        <Avatar person={film.profiles.people[profile]} size="sm" />
        <ChevronDown size={16} />
      </span>
    </div>
  </nav>
);

const Billboard = ({ onPlay, onInfo }: { onPlay: () => void; onInfo: () => void }) => {
  const b = film.billboard;
  return (
    <section className="film-billboard">
      <img className="film-billboard__bg film-kenburns" src={img(b.image, 1600)} alt="" />
      <div className="film-billboard__shade" />
      <motion.div className="film-billboard__content" initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.9, delay: 0.3 }}>
        <div className="film-series"><span className="film-series__mark">{film.wordmark}</span> {film.seriesLabel}</div>
        <h1 className="film-title">{b.title}</h1>
        <div className="film-meta">
          <span className="film-meta__match">{b.match}</span>
          <span>{b.year}</span>
          <span className="film-meta__badge">{b.rating}</span>
          <span>{b.seasons}</span>
          <span className="film-meta__badge">HD</span>
        </div>
        <p className="film-synopsis">{b.synopsis}</p>
        <div className="film-buttons">
          <button type="button" className="film-btn film-btn--play" data-cursor="billboard-play" onClick={onPlay}>
            <Play size={22} fill="currentColor" /> Phát
          </button>
          <button type="button" className="film-btn film-btn--info" data-cursor="billboard-info" onClick={onInfo}>
            <Info size={22} /> Thông tin khác
          </button>
        </div>
      </motion.div>
      <span className="film-billboard__rating">{b.rating}</span>
    </section>
  );
};

const CardInfo = ({ label }: { label?: string }) => (
  <span className="film-card__info">
    <span className="film-card__actions">
      <span className="is-play"><Play size={14} fill="currentColor" /></span>
      <span><Plus size={14} /></span>
      <span><ThumbsUp size={13} /></span>
      <span className="is-more"><ChevronDown size={14} /></span>
    </span>
    <span className="film-card__meta"><b>98% phù hợp</b> <i>HD</i> {label}</span>
  </span>
);

const Row: React.FC<{ index: number; title: string; children?: React.ReactNode }> = ({ index, title, children }) => {
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const page = () => {
    if (!viewport.current || !track.current) return;
    const max = Math.max(0, track.current.scrollWidth - viewport.current.clientWidth);
    const step = viewport.current.clientWidth * 0.8;
    setOffset((o) => (o >= max ? 0 : Math.min(max, o + step)));
  };
  return (
    <section className="film-row">
      <h2>{title} <span>Xem tất cả <ChevronRight size={14} /></span></h2>
      <div className="film-row__viewport" ref={viewport}>
        <div className="film-row__track" ref={track} style={{ transform: `translateX(${-offset}px)` }}>
          {children}
        </div>
        <button type="button" className="film-row__arrow" data-cursor={`row-${index}-next`} onClick={page} aria-label="Xem thêm">
          <ChevronRight size={34} />
        </button>
      </div>
    </section>
  );
};

const Home = ({
  mode, profile, modal, onPlay, onInfo, onEpisode, onNew, onCloseModal,
}: {
  mode: 'start' | 'return';
  profile: number;
  modal: boolean;
  onPlay: () => void;
  onInfo: () => void;
  onEpisode: (ep: number) => void;
  onNew: () => void;
  onCloseModal: () => void;
}) => (
  <div className="film-home" data-scroll="home" data-mode={mode}>
    <NavBar profile={profile} onNew={onNew} />
    <Billboard onPlay={onPlay} onInfo={onInfo} />
    <div className="film-home__rows" data-cursor="rows">
      <Row index={0} title={`Tiếp tục xem nội dung của ${film.profiles.people[profile].name}`}>
        {film.episodes.map((ep, i) => (
          <button type="button" key={ep.title} className="film-card film-card--episode" data-cursor={`card-0-${i}`} onClick={() => onEpisode(i)}>
            <img src={img(ep.thumbnail, 480)} alt="" loading="lazy" />
            <span className="film-card__label">T{i + 1}: {ep.title}</span>
            <span className="film-card__bar"><span style={{ width: mode === 'return' ? '100%' : `${Math.max(8, 70 - i * 9)}%` }} /></span>
            <CardInfo label={`Tập ${i + 1}`} />
          </button>
        ))}
      </Row>
      {film.rows.map((row, r) => (
        <Row index={r + 1} title={row.title} key={row.title}>
          {row.images.map((url, i) => (
            <span key={url} className={`film-card${'top10' in row && row.top10 ? ' film-card--top10' : ''}`} data-cursor={`card-${r + 1}-${i}`}>
              {'top10' in row && row.top10 && <span className="film-card__rank">{i + 1}</span>}
              <img src={img(url, 480)} alt="" loading="lazy" />
              <CardInfo />
            </span>
          ))}
        </Row>
      ))}
    </div>
    <AnimatePresence>{modal && <Details onEpisode={onEpisode} onClose={onCloseModal} />}</AnimatePresence>
  </div>
);

const Details = ({ onEpisode, onClose }: { onEpisode: (ep: number) => void; onClose: () => void }) => {
  const b = film.billboard;
  return (
    <motion.div className="film-modal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        className="film-modal__box"
        data-scroll="modal"
        initial={{ y: 60, scale: 0.94 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="film-modal__hero">
          <img src={img(b.image, 1600)} alt="" />
          <div className="film-modal__hero-shade" />
          <div className="film-modal__hero-content">
            <div className="film-series"><span className="film-series__mark">{film.wordmark}</span> {film.seriesLabel}</div>
            <h2 className="film-title film-title--modal">{b.title}</h2>
            <div className="film-buttons">
              <button type="button" className="film-btn film-btn--play" onClick={() => onEpisode(0)}><Play size={20} fill="currentColor" /> Phát</button>
              <span className="film-circle"><Plus size={20} /></span>
              <span className="film-circle"><ThumbsUp size={18} /></span>
            </div>
          </div>
        </div>
        <div className="film-modal__body">
          <div>
            <div className="film-meta">
              <span className="film-meta__match">{b.match}</span>
              <span>{b.year}</span>
              <span>{film.episodes.length} tập</span>
              <span className="film-meta__badge">HD</span>
            </div>
            <span className="film-meta__badge film-meta__badge--block">{b.rating}</span>
            <p className="film-modal__synopsis">{b.synopsis}</p>
          </div>
          <div className="film-modal__side">
            <p><span>Diễn viên:</span> {b.starring}</p>
            <p><span>Thể loại:</span> {b.genres.join(', ')}</p>
            <p><span>Series này:</span> Ngọt ngào, Cảm động</p>
          </div>
        </div>
        <div className="film-modal__episodes" data-cursor="episodes">
          <div className="film-modal__episodes-head">
            <h3>Các tập</h3>
            <span>{film.season}</span>
          </div>
          {film.episodes.map((ep, i) => (
            <button type="button" key={ep.title} className="film-ep" data-cursor={`ep-${i}`} onClick={() => onEpisode(i)}>
              <span className="film-ep__num">{i + 1}</span>
              <span className="film-ep__thumb">
                <img src={img(ep.thumbnail, 480)} alt="" loading="lazy" />
                <span className="film-ep__play"><Play size={18} fill="currentColor" /></span>
              </span>
              <span className="film-ep__text">
                <span className="film-ep__title"><b>{ep.title}</b><i>{clock(episodeTiming(ep).body)}</i></span>
                <span className="film-ep__date">{ep.date}</span>
                <span className="film-ep__desc">{ep.description}</span>
              </span>
            </button>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
};

/** Seconds since the scene started, frozen while paused (drives the photo effects). */
const useSceneClock = (paused: boolean) => {
  const [elapsed, setElapsed] = useState(0);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  useEffect(() => {
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (!pausedRef.current) setElapsed((e) => e + ((now - last) / 1000) * SPEED);
      last = now;
    }, 80);
    return () => window.clearInterval(timer);
  }, []);
  return elapsed;
};

/** Stable pseudo-random numbers, so a scene looks the same on every run. */
const rand = (seed: number) => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/** Photos shot out from the centre of the screen, landing scattered like prints. */
const Burst = ({ images, seconds, paused }: { images: string[]; seconds: number; paused: boolean }) => {
  const t = useSceneClock(paused);
  const gap = Math.max(0.35, (seconds - 2.5) / images.length);
  const shown = images.filter((_, i) => t >= 0.3 + i * gap).length;
  return (
    <div className="film-fx film-fx--burst">
      {images.slice(0, shown).map((url, i) => (
        <motion.img
          key={url}
          className="film-print"
          src={img(url, 960)}
          alt=""
          style={{ zIndex: i }}
          initial={{ x: 0, y: 0, scale: 0.15, rotate: 0, opacity: 0 }}
          animate={{
            x: `${(rand(i) - 0.5) * 74}vw`,
            y: `${(rand(i + 40) - 0.62) * 32}vh`,
            scale: 1,
            rotate: (rand(i + 80) - 0.5) * 26,
            opacity: 1,
          }}
          transition={{ type: 'spring', stiffness: 260, damping: 18, mass: 0.7 }}
        />
      ))}
      {shown > 0 && (
        <motion.span key={shown} className="film-fx__flash" initial={{ opacity: 0.5 }} animate={{ opacity: 0 }} transition={{ duration: 0.35 }} />
      )}
    </div>
  );
};

/** A film reel drifting sideways under the route of the long-distance years. */
const Filmstrip = ({ images, seconds }: { images: string[]; seconds: number }) => (
  <div className="film-fx film-fx--strip">
    <div className="film-fx__route">
      <span>HÀ NỘI</span>
      <i>✈</i>
      <span>SINGAPORE</span>
    </div>
    <div className="film-strip" style={{ animationDuration: `${seconds / SPEED}s` }}>
      {images.map((url, i) => (
        <img key={url} src={img(url, 960)} alt="" style={{ transform: `rotate(${(rand(i + 7) - 0.5) * 3}deg)` }} />
      ))}
    </div>
  </div>
);

/** Prints dropped one by one onto a pile. */
const Stack = ({ images, seconds, paused }: { images: string[]; seconds: number; paused: boolean }) => {
  const t = useSceneClock(paused);
  const gap = Math.max(0.6, (seconds - 2) / images.length);
  return (
    <div className="film-fx film-fx--stack">
      {images.map((url, i) =>
        t >= 0.2 + i * gap ? (
          <motion.img
            key={url}
            className="film-print film-print--large"
            src={img(url, 1600)}
            alt=""
            style={{ zIndex: i }}
            initial={{ y: '-90vh', x: 0, rotate: (rand(i + 3) - 0.5) * 50, scale: 1.25 }}
            animate={{ y: `${(rand(i + 9) - 0.5) * 6 - 6}vh`, x: `${(rand(i + 5) - 0.5) * 10}vw`, rotate: (rand(i + 11) - 0.5) * 14, scale: 1 }}
            transition={{ type: 'spring', stiffness: 170, damping: 20 }}
          />
        ) : null,
      )}
    </div>
  );
};

/** One photo at a time, slow zoom and cross-fade. */
const Slideshow = ({ images, seconds, paused }: { images: string[]; seconds: number; paused: boolean }) => {
  const t = useSceneClock(paused);
  const each = seconds / images.length;
  const index = Math.min(images.length - 1, Math.floor(t / each));
  return (
    <AnimatePresence>
      <motion.div key={index} className="film-scene" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1 / SPEED }}>
        <Photo url={images[index]} seconds={each} flip={index % 2 === 1} />
      </motion.div>
    </AnimatePresence>
  );
};

const Photo = ({ url, seconds, flip }: { url: string; seconds: number; flip: boolean }) => {
  const src = img(url, 1600);
  return (
    <>
      <img className="film-scene__blur" src={src} alt="" />
      <img
        className={`film-scene__photo film-kb${flip ? ' film-kb--out' : ''}`}
        style={{ animationDuration: `${(seconds + 1.5) / SPEED}s` }}
        src={src}
        alt=""
      />
    </>
  );
};

/** Full-screen text, e.g. "To be continued…". */
const Card = ({ text }: { text: string }) => (
  <div className="film-card-text">
    <motion.span initial={{ width: 0 }} animate={{ width: '6rem' }} transition={{ duration: 0.8 / SPEED }} />
    <motion.p
      initial={{ opacity: 0, letterSpacing: '0.35em' }}
      animate={{ opacity: 1, letterSpacing: '0.06em' }}
      transition={{ duration: 1.4 / SPEED, ease: 'easeOut' }}
    >
      {text}
    </motion.p>
  </div>
);

/** A video cut; a blurred copy fills the sides of portrait clips. */
const Clip = ({ scene, paused }: { scene: Scene; paused: boolean }) => {
  const video = useRef<HTMLVideoElement | null>(null);
  const backdrop = useRef<HTMLVideoElement | null>(null);
  // Pick the preloaded copy once, so the element never switches source mid-scene.
  const [src] = useState(() => media(scene.video ?? ''));
  useEffect(() => {
    for (const v of [video.current, backdrop.current]) {
      if (!v) continue;
      if (paused) v.pause();
      else v.play().catch(() => {});
    }
  }, [paused]);
  useEffect(() => {
    if (!scene.sound) return;
    duckMusic(true);
    return () => duckMusic(false);
  }, [scene.sound]);
  const start = (el: HTMLVideoElement) => {
    el.currentTime = scene.start ?? 0;
    el.playbackRate = Math.min(SPEED, 4);
  };
  return (
    <>
      <video
        ref={backdrop}
        className="film-scene__blur"
        src={src}
        muted
        playsInline
        autoPlay
        aria-hidden="true"
        onLoadedMetadata={(e) => start(e.currentTarget)}
      />
      <video
        ref={(el) => {
          video.current = el;
          if (el && scene.sound) playClipSound(el);
        }}
        className="film-scene__video"
        src={src}
        muted={!scene.sound}
        crossOrigin="anonymous"
        playsInline
        autoPlay
        preload="auto"
        onLoadedMetadata={(e) => start(e.currentTarget)}
      />
    </>
  );
};

const SceneMedia = ({ scene, seconds, flip, paused }: { scene: Scene; seconds: number; flip: boolean; paused: boolean }) => {
  if (scene.video) return <Clip scene={scene} paused={paused} />;
  if (scene.card) return <Card text={scene.card} />;
  if (scene.images?.length) {
    switch (scene.effect) {
      case 'burst':
        return <Burst images={scene.images} seconds={seconds} paused={paused} />;
      case 'filmstrip':
        return <Filmstrip images={scene.images} seconds={seconds} />;
      case 'stack':
        return <Stack images={scene.images} seconds={seconds} paused={paused} />;
      default:
        return <Slideshow images={scene.images} seconds={seconds} paused={paused} />;
    }
  }
  return <Photo url={scene.image ?? ''} seconds={seconds} flip={flip} />;
};

const Player = ({
  episode, paused, chrome, onNext, onBack,
}: {
  episode: number;
  paused: boolean;
  chrome: boolean;
  onNext: () => void;
  onBack: () => void;
}) => {
  const ep = film.episodes[episode];
  const next = film.episodes[episode + 1];
  const { durations, body, total } = useMemo(() => episodeTiming(ep), [ep]);
  const [t, setT] = useState(0);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const done = useRef(false);

  // Fetch the next episode now, in case the full preload hasn't reached it yet.
  useEffect(() => {
    if (next) episodeAssets(next).forEach((asset) => void load(asset));
  }, [next]);

  useEffect(() => {
    // An interval with real elapsed time keeps the clock right even when frames are throttled.
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = ((now - last) / 1000) * SPEED;
      last = now;
      if (!pausedRef.current) setT((x) => Math.min(total, x + dt));
    }, 50);
    return () => window.clearInterval(timer);
  }, [total]);

  useEffect(() => {
    if (t >= total && !done.current) {
      done.current = true;
      onNext();
    }
  }, [t, total, onNext]);

  let sceneIndex = 0;
  for (let acc = 0; sceneIndex < durations.length - 1 && t >= acc + durations[sceneIndex]; sceneIndex++) acc += durations[sceneIndex];
  const scene = ep.scenes[sceneIndex];
  const postplay = t >= body;
  const remaining = Math.ceil(total - t);

  return (
    <div className={`film-player${chrome ? ' has-chrome' : ''}${postplay ? ' is-postplay' : ''}`}>
      <div className="film-player__stage">
        <AnimatePresence>
          <motion.div
            key={sceneIndex}
            className="film-scene"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.9 / SPEED }}
          >
            <SceneMedia scene={scene} seconds={durations[sceneIndex]} flip={sceneIndex % 2 === 1} paused={paused} />
          </motion.div>
        </AnimatePresence>
        <AnimatePresence mode="wait">
          {scene.text && !postplay && (
            <motion.p key={sceneIndex} className="film-subtitle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
              {scene.text}
            </motion.p>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {t < 3.5 + TITLE_EXTRA && (
            <motion.div className="film-epcard" initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.7, delay: 0.4 }}>
              <span className="film-epcard__series"><span className="film-series__mark">{film.wordmark}</span></span>
              <span className="film-epcard__num">Tập {episode + 1}</span>
              <span className="film-epcard__title">{ep.title}</span>
              <span className="film-epcard__date">{ep.date}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {postplay && (
          <motion.aside className="film-postplay" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6 }}>
            {next ? (
              <>
                <span className="film-postplay__eyebrow">Tập tiếp theo</span>
                <img src={img(next.thumbnail, 960)} alt="" />
                <span className="film-postplay__title">T{episode + 2}: {next.title}</span>
                <span className="film-postplay__desc">{next.description}</span>
                <button type="button" className="film-postplay__btn" data-cursor="next-episode" onClick={onNext}>
                  <span className="film-postplay__fill" style={{ animationDuration: `${POSTPLAY / SPEED}s` }} />
                  <Play size={20} fill="currentColor" /> Tập tiếp theo · {remaining}
                </button>
              </>
            ) : (
              <>
                <span className="film-postplay__eyebrow">Hết {film.season.split(':')[0]}</span>
                <span className="film-postplay__title">Tập đặc biệt sắp công chiếu</span>
                <span className="film-postplay__desc">Cảm ơn bạn đã xem hết hành trình của chúng mình. Phần hay nhất vẫn còn ở phía trước.</span>
                <button type="button" className="film-postplay__btn" data-cursor="back-browse" onClick={onNext}>
                  <ArrowLeft size={20} /> Quay lại duyệt
                </button>
              </>
            )}
          </motion.aside>
        )}
      </AnimatePresence>

      <div className="film-player__chrome">
        <button type="button" className="film-player__back" data-cursor="player-back" onClick={onBack} aria-label="Quay lại"><ArrowLeft size={34} /></button>
        <div className="film-player__bottom">
          <div className="film-player__timeline">
            <span className="film-player__track">
              <span className="film-player__played" style={{ width: `${(t / total) * 100}%` }} />
              <span className="film-player__knob" style={{ left: `${(t / total) * 100}%` }} />
            </span>
            <span className="film-player__time">{clock(total - t)}</span>
          </div>
          <div className="film-player__buttons">
            {paused ? <Play size={30} fill="currentColor" /> : <Pause size={30} fill="currentColor" />}
            <RotateCcw size={28} />
            <RotateCw size={28} />
            <Volume2 size={28} />
            <span className="film-player__name"><b>{film.wordmark}</b> T{episode + 1}: {ep.title}</span>
            <SkipForward size={28} />
            <Layers size={28} />
            <Captions size={28} />
            <Maximize size={28} />
          </div>
        </div>
      </div>
    </div>
  );
};

const Premiere = () => {
  const p = film.premiere;
  const days = daysUntil(p.date);
  const countdown = days > 1 ? `Còn ${days} ngày` : days === 1 ? 'Ngày mai' : days === 0 ? 'Hôm nay' : 'Đã công chiếu';
  return (
    <div className="film-premiere">
      <img className="film-premiere__bg film-kenburns" src={img(film.rows[0].images[0], 1600)} alt="" />
      <div className="film-premiere__shade" />
      <motion.div className="film-premiere__content" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.8 }}>
        <div className="film-premiere__eyebrow">{p.eyebrow} · {countdown}</div>
        <h1 className="film-title">{p.title}</h1>
        <div className="film-premiere__date">{formatDate(p.date)}</div>
        <div className="film-premiere__venue">{p.venue}</div>
        <div className="film-premiere__address">{p.address}</div>
        {p.schedule.length > 0 && (
          <ol className="film-premiere__schedule">
            {p.schedule.map((step, i) => (
              <motion.li key={step.time} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 + i * 0.15 }}>
                <span>{step.time}</span>
                {step.label}
              </motion.li>
            ))}
          </ol>
        )}
      </motion.div>
    </div>
  );
};

/** 10 → 1 countdown, then the outro video with its own sound. */
const Outro = ({ paused, onEnd }: { paused: boolean; onEnd: () => void }) => {
  const t = useSceneClock(paused);
  const from = film.countdownFrom;
  const left = Math.max(0, Math.ceil(from - t));
  const video = useRef<HTMLVideoElement | null>(null);
  const [src] = useState(() => (film.outro ? media(film.outro.video) : ''));
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (paused) v.pause();
    else v.play().catch(() => {});
  }, [paused, left]);
  if (left > 0 || !film.outro) {
    return (
      <div className="film-countdown">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="44" className="film-countdown__track" />
          <circle
            key={left}
            cx="50"
            cy="50"
            r="44"
            className="film-countdown__ring"
            style={{ animationDuration: `${1 / SPEED}s` }}
          />
        </svg>
        <AnimatePresence mode="popLayout">
          <motion.span
            key={left}
            className="film-countdown__num"
            initial={{ scale: 1.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ duration: 0.35 / SPEED }}
          >
            {left || ''}
          </motion.span>
        </AnimatePresence>
        <span className="film-countdown__label">{film.wordmark}</span>
      </div>
    );
  }
  // The picture is drawn live (sharp at any size); outro.mp4 only gives the sound.
  return (
    <div className="film-intro">
      <OutroScene t={t - from} total={film.outro.seconds} />
      <video
        ref={(el) => {
          video.current = el;
          if (!el) return;
          el.playbackRate = Math.min(SPEED, 4);
          playClipSound(el);
        }}
        className="film-outro__sound"
        src={src}
        autoPlay
        playsInline
        crossOrigin="anonymous"
        onEnded={onEnd}
        aria-hidden="true"
      />
    </div>
  );
};

// ───────────────────────────── steps & cursor script ─────────────────────────────

type StepId = 'intro' | 'profiles' | 'loading' | 'home' | 'details' | 'player' | 'browse' | 'premiere' | 'outro';
interface Step { id: StepId; ep?: number; label: string }

const STEPS: Step[] = [
  { id: 'intro', label: 'Mở đầu' },
  { id: 'profiles', label: 'Ai đang xem?' },
  { id: 'loading', label: 'Đang tải' },
  { id: 'home', label: 'Trang chủ' },
  { id: 'details', label: 'Danh sách tập' },
  ...film.episodes.map((ep, i) => ({ id: 'player' as const, ep: i, label: `Tập ${i + 1}: ${ep.title}` })),
  { id: 'browse', label: 'Album' },
  { id: 'premiere', label: 'Sắp công chiếu' },
  { id: 'outro', label: 'Kết thúc' },
];
/** Steps that share a mounted screen (home + its details modal) share a key. */
const screenKeyOf = (step: Step) => (step.id === 'details' ? 'home' : step.id === 'player' ? `player-${step.ep}` : step.id);
const stepIndexOf = (id: StepId, ep?: number) => STEPS.findIndex((s) => s.id === id && (ep === undefined || s.ep === ep));

const ABORT = Symbol('abort');

interface Director {
  wait: (seconds: number) => Promise<void>;
  /** Waits until a [data-cursor] element exists (e.g. the post-play button). */
  find: (id: string, timeoutSeconds?: number) => Promise<HTMLElement>;
  move: (id: string, seconds?: number) => Promise<void>;
  moveTo: (xFraction: number, yFraction: number, seconds?: number) => Promise<void>;
  click: (id: string) => Promise<void>;
  scroll: (container: string, targetId: string | null, seconds?: number, offset?: number) => Promise<void>;
  show: () => void;
  hide: () => void;
  next: () => void;
  /** End of the film (stops a recording). */
  finish: () => void;
}

type Script = (d: Director, step: Step) => Promise<void>;

const SCRIPTS: Partial<Record<StepId, Script>> = {
  intro: async (d) => {
    // The intro video also moves on by itself when it ends; this is the safety net.
    await d.wait((film.intro?.seconds ?? 4) + 0.6);
    d.next();
  },
  profiles: async (d) => {
    await d.wait(1.4);
    d.show();
    await d.move('profile-0', 1.1);
    await d.wait(0.7);
    await d.move('profile-1');
    await d.wait(0.7);
    await d.move('profile-3');
    await d.wait(1);
    await d.click(`profile-${film.profiles.pick}`);
  },
  loading: async (d) => {
    d.hide();
    await d.wait(1.8);
    d.next();
  },
  home: async (d) => {
    await d.wait(1.4);
    d.show();
    await d.move('billboard-play', 1.2);
    await d.wait(0.6);
    await d.click('billboard-play');
  },
  details: async (d) => {
    await d.wait(1.6);
    await d.moveTo(0.7, 0.4, 0.8);
    await d.wait(1.8);
    await d.scroll('modal', 'episodes', 1.4, 20);
    await d.move('ep-0', 0.8);
    await d.wait(0.8);
    await d.move('ep-1', 0.6);
    await d.wait(0.6);
    await d.move('ep-2', 0.6);
    await d.wait(0.7);
    await d.click('ep-0');
  },
  player: async (d, step) => {
    d.show();
    await d.moveTo(0.55, 0.62, 0.6);
    await d.wait(1.6);
    await d.moveTo(0.96, 0.5, 0.9);
    d.hide();
    const last = step.ep === film.episodes.length - 1;
    await d.find(last ? 'back-browse' : 'next-episode', Infinity);
    await d.wait(0.8);
    d.show();
    await d.click(last ? 'back-browse' : 'next-episode');
  },
  browse: async (d) => {
    await d.wait(0.8);
    d.show();
    await d.moveTo(0.5, 0.7, 0.8);
    await d.scroll('home', 'rows', 1.6, 90);
    await d.move(`card-0-${film.episodes.length - 1}`, 0.9);
    await d.wait(1.2);
    await d.move('card-1-0', 0.9);
    await d.wait(1.2);
    await d.move('card-1-1', 0.5);
    await d.wait(1);
    await d.click('row-1-next');
    await d.wait(1.2);
    await d.move('card-1-6', 0.8);
    await d.wait(1.2);
    await d.move('card-2-2', 0.8);
    await d.wait(1.2);
    await d.move('card-3-4', 0.8);
    await d.wait(1.4);
    await d.scroll('home', null, 1.2);
    await d.move('nav-new', 1);
    await d.wait(0.6);
    await d.click('nav-new');
  },
  premiere: async (d) => {
    d.hide();
    await d.wait(13);
    d.next();
  },
  outro: async (d) => {
    d.hide();
    await d.wait(OUTRO_SECONDS);
    d.finish();
  },
};

// ───────────────────────────── player shell ─────────────────────────────

const useFontLinks = () => {
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Anton&family=Be+Vietnam+Pro:wght@400;500;700;800&display=swap';
    document.head.appendChild(link);
    document.title = `${film.billboard.title} · ${film.seriesLabel}`;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#000000');
    return () => link.remove();
  }, []);
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function FilmShow() {
  useFontLinks();
  const [started, setStarted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [profile, setProfile] = useState(film.profiles.pick);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [cursorShown, setCursorShown] = useState(false);
  const [pressing, setPressing] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const startedRef = useRef(false);
  const [progress, setProgress] = useState<PreloadProgress>({ done: 0, total: 1, bytes: 0 });
  const [musicSrc, setMusicSrc] = useState(film.musicUrl);
  const [recording, setRecording] = useState<'idle' | 'recording' | 'saving' | 'saved' | 'error'>('idle');
  const recorderRef = useRef<Recording | null>(null);
  const onFinishRef = useRef<() => void>(() => {});
  const hideTimer = useRef<number>();
  const swipeStart = useRef<number | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const tokenRef = useRef(0);
  const cx = useMotionValue(window.innerWidth * 0.5);
  const cy = useMotionValue(window.innerHeight * 0.75);

  const step = STEPS[stepIndex];
  const go = useCallback((to: number) => setStepIndex(Math.max(0, Math.min(STEPS.length - 1, to))), []);
  const next = useCallback(() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1)), []);
  const prev = useCallback(() => setStepIndex((i) => Math.max(0, i - 1)), []);

  // Run the cursor script of each screen; a newer screen aborts the older script.
  useEffect(() => {
    if (!started) return;
    const token = ++tokenRef.current;
    const alive = () => {
      if (tokenRef.current !== token) throw ABORT;
    };
    let hovered: HTMLElement | null = null;
    const setHover = (el: HTMLElement | null) => {
      if (hovered && hovered !== el) delete hovered.dataset.hover;
      hovered = el;
      if (el) el.dataset.hover = '';
    };
    // Only the current screen: the previous one is still fading out with the same buttons.
    const scope = `[data-screen="${screenKeyOf(step)}"]`;
    const query = (id: string) => document.querySelector<HTMLElement>(`${scope} [data-cursor="${id}"]`);
    const wait = async (seconds: number) => {
      // Counts real time (timers are throttled in background tabs), minus time spent paused.
      let left = (seconds * 1000) / SPEED;
      let last = performance.now();
      while (left > 0) {
        await sleep(Math.min(50, left));
        alive();
        const now = performance.now();
        if (!pausedRef.current) left -= now - last;
        last = now;
      }
    };
    const glide = async (x: number, y: number, seconds: number) => {
      while (pausedRef.current) await wait(0.1);
      if (document.hidden) {
        // No animation frames in a hidden tab: jump instead of stalling.
        cx.set(x);
        cy.set(y);
        await wait(seconds);
        return;
      }
      const duration = seconds / SPEED;
      // Different easings on x and y make the path curve a little, like a hand.
      const ax = animate(cx, x, { duration, ease: [0.45, 0, 0.2, 1] });
      const ay = animate(cy, y, { duration, ease: [0.2, 0.55, 0.3, 1] });
      // If the browser stops animation frames (tab hidden), don't hang: land on the target.
      await Promise.race([Promise.all([ax, ay]), sleep(duration * 1000 + 400)]);
      ax.stop();
      ay.stop();
      cx.set(x);
      cy.set(y);
      alive();
    };
    const find = async (id: string, timeoutSeconds = 12) => {
      const until = Date.now() + timeoutSeconds * 1000;
      for (;;) {
        const el = query(id);
        if (el) return el;
        if (Date.now() > until) throw new Error(`film cursor: [data-cursor="${id}"] not found`);
        await sleep(100);
        alive();
      }
    };
    /** Missing targets are skipped (a slow screen must not stop the whole film). */
    const tryFind = (id: string) =>
      find(id).catch((error: unknown) => {
        if (error === ABORT) throw error;
        console.warn(error);
        return null;
      });
    const move = async (id: string, seconds = 0.9) => {
      const el = await tryFind(id);
      if (!el) return;
      const r = el.getBoundingClientRect();
      await glide(r.left + r.width * 0.5, r.top + r.height * 0.55, seconds);
      setHover(el);
    };
    const director: Director = {
      wait,
      find,
      move,
      moveTo: async (xf, yf, seconds = 0.9) => {
        setHover(null);
        await glide(window.innerWidth * xf, window.innerHeight * yf, seconds);
      },
      click: async (id) => {
        if (!(await tryFind(id))) {
          next(); // the click would have moved on; keep the film going
          return;
        }
        await move(id);
        await wait(0.25);
        setPressing((n) => n + 1);
        await wait(0.15);
        setHover(null);
        clickSound();
        query(id)?.click();
      },
      scroll: async (container, targetId, seconds = 1.2, offset = 0) => {
        const el = document.querySelector<HTMLElement>(`${scope} [data-scroll="${container}"]`);
        if (!el) return;
        setHover(null);
        const target = targetId ? await tryFind(targetId) : null;
        if (targetId && !target) return;
        const to = target ? el.scrollTop + target.getBoundingClientRect().top - el.getBoundingClientRect().top - offset : 0;
        if (document.hidden) {
          el.scrollTop = to;
          await wait(seconds);
          return;
        }
        const scrolling = animate(el.scrollTop, to, { duration: seconds / SPEED, ease: [0.4, 0, 0.2, 1], onUpdate: (v) => { el.scrollTop = v; } });
        await Promise.race([scrolling, sleep((seconds / SPEED) * 1000 + 400)]);
        scrolling.stop();
        el.scrollTop = to;
        alive();
      },
      show: () => setCursorShown(true),
      hide: () => setCursorShown(false),
      next,
      finish: () => onFinishRef.current(),
    };
    SCRIPTS[step.id]?.(director, step).catch((error) => {
      if (error !== ABORT) console.warn(error);
    });
    return () => setHover(null);
  }, [started, stepIndex, step, next, cx, cy]);

  // Preload the whole film from the start screen; use the local copy of the music if it
  // arrives before the film starts (switching later would restart the song).
  useEffect(() => {
    void load({ kind: 'file', url: film.musicUrl }).then(() => {
      if (!startedRef.current) setMusicSrc(media(film.musicUrl));
    });
    void preloadAll(filmAssets(), setProgress);
  }, []);

  // Music: starts with the profile click (or when the profile screen is skipped with →),
  // and fades out at the end of the countdown so the outro's own sound plays alone.
  const musicStarted = useRef(false);
  useEffect(() => {
    const audio = audioRef.current;
    if (!started || !audio) return;
    if (step.id === 'outro') {
      musicStarted.current = false;
      const timer = window.setTimeout(() => endMusic(audio, 2 / SPEED), Math.max(0, (film.countdownFrom - 2) / SPEED) * 1000);
      return () => window.clearTimeout(timer);
    }
    if (!musicStarted.current && stepIndex > stepIndexOf('profiles')) {
      musicStarted.current = true;
      startMusic(audio, SPEED);
    }
  }, [started, step.id, stepIndex]);

  const start = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    setStarted(true);
    setStepIndex(0);
    if (audioRef.current) initSound(audioRef.current);
  }, []);

  // End of the credits: save the recording, if one is running.
  onFinishRef.current = async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorderRef.current = null;
    setRecording('saving');
    await sleep(1500);
    const { blob, extension } = await recorder.stop();
    download(blob, `truong-nga-love-series.${extension}`);
    setRecording('saved');
  };

  const record = useCallback(async () => {
    if (startedRef.current || !audioRef.current) return;
    try {
      await document.documentElement.requestFullscreen?.().catch(() => {});
      const recorder = await startRecording(audioRef.current);
      recorderRef.current = recorder;
      recorder.onEnded(() => void onFinishRef.current());
      setRecording('recording');
      await sleep(600); // let the "sharing this tab" prompt close before the first frame
      start();
    } catch {
      setRecording('error'); // permission denied or unsupported
    }
  }, [start]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    setSoundMuted(muted);
  }, [muted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !started) return;
    if (paused) audio.pause();
    else if (musicStarted.current) audio.play().catch(() => {});
  }, [paused, started]);

  const showControls = useCallback(() => {
    setControlsVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setControlsVisible(false), 2800);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!started) {
        if (['Enter', ' ', 'ArrowRight', 'PageDown'].includes(event.key)) {
          event.preventDefault();
          start();
        }
        return;
      }
      switch (event.key) {
        case 'ArrowRight':
        case 'PageDown':
          event.preventDefault();
          next();
          break;
        case 'ArrowLeft':
        case 'PageUp':
          event.preventDefault();
          prev();
          break;
        case ' ':
          event.preventDefault();
          setPaused((p) => !p);
          break;
        case 'Home':
          go(0);
          break;
        case 'End':
          go(STEPS.length - 1);
          break;
        case 'f':
        case 'F':
          toggleFullscreen();
          break;
        case 'm':
        case 'M':
          setMuted((m) => !m);
          break;
        default:
          return;
      }
      showControls();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [started, start, next, prev, go, toggleFullscreen, showControls]);

  const screenKey = screenKeyOf(step);
  const homeProps = {
    profile,
    onPlay: () => go(stepIndexOf('player', 0)),
    onInfo: () => go(stepIndexOf('details')),
    onEpisode: (ep: number) => go(stepIndexOf('player', ep)),
    onNew: () => go(stepIndexOf('premiere')),
    onCloseModal: () => go(stepIndexOf('home')),
  };

  const renderScreen = () => {
    switch (step.id) {
      case 'intro':
        return <Intro onEnd={() => go(stepIndexOf('profiles'))} />;
      case 'profiles':
        return (
          <Profiles
            onPick={(i) => {
              setProfile(i);
              if (audioRef.current && !musicStarted.current) {
                musicStarted.current = true;
                startMusic(audioRef.current, SPEED);
              }
              next();
            }}
          />
        );
      case 'loading':
        return <Loading />;
      case 'home':
      case 'details':
        return <Home mode="start" modal={step.id === 'details'} {...homeProps} />;
      case 'browse':
        return <Home mode="return" modal={false} {...homeProps} />;
      case 'player':
        return (
          <Player
            episode={step.ep ?? 0}
            paused={paused}
            chrome={cursorShown}
            onNext={() => go(stepIndex + 1)}
            onBack={() => go(stepIndexOf('browse'))}
          />
        );
      case 'premiere':
        return <Premiere />;
      case 'outro':
        return <Outro paused={paused} onEnd={() => onFinishRef.current()} />;
    }
  };

  return (
    <div
      className={`film${(controlsVisible || paused) && recording !== 'recording' ? '' : ' film--idle'}${paused ? ' film--paused' : ''}${recording === 'recording' ? ' film--recording' : ''}`}
      onPointerMove={started && recording !== 'recording' ? showControls : undefined}
      onPointerDown={(e) => { swipeStart.current = e.clientX; }}
      onPointerUp={(e) => {
        if (swipeStart.current === null || !started) return;
        const dx = e.clientX - swipeStart.current;
        swipeStart.current = null;
        if (Math.abs(dx) > 60) (dx < 0 ? next : prev)();
      }}
    >
      <audio ref={audioRef} src={musicSrc} loop preload="auto" />

      {!started ? (
        <div className="film-start">
          <Wordmark />
          <button type="button" className="film-start__play" onClick={start} aria-label={film.start.title}>
            <Play size={34} fill="currentColor" />
          </button>
          <span className="film-start__title">{film.start.title}</span>
          <div className={`film-preload${progress.done >= progress.total ? ' is-done' : ''}`}>
            <span className="film-preload__bar"><span style={{ width: `${(progress.done / progress.total) * 100}%` }} /></span>
            <span className="film-preload__text">
              {progress.done >= progress.total
                ? `Đã tải xong ${progress.total} tệp · ${formatMB(progress.bytes)} · chiếu được cả khi mất mạng`
                : `Đang tải trước phim · ${progress.done}/${progress.total} tệp · ${formatMB(progress.bytes)}`}
            </span>
          </div>
          <span className="film-start__hint">{film.start.hint}</span>
          {canRecord() && (
            <button type="button" className="film-start__record" onClick={record} disabled={progress.done < progress.total}>
              <Circle size={14} fill="currentColor" /> Xuất thành video
            </button>
          )}
          {recording === 'error' && <span className="film-start__error">Không ghi được: cần Chrome hoặc Edge và cho phép chia sẻ tab này.</span>}
          <span className="film-start__note">
            Xuất video: chọn <b>tab này</b> khi trình duyệt hỏi, để nguyên cửa sổ trong lúc phim chạy (~4 phút), file sẽ tự tải về khi hết phim.
          </span>
        </div>
      ) : (
        <>
          <AnimatePresence mode="wait">
            <motion.div
              key={screenKey}
              data-screen={screenKey}
              className="film-screen"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5 / SPEED }}
            >
              {renderScreen()}
            </motion.div>
          </AnimatePresence>

          {/* Scripted cursor. Its tip is the element's top-left corner. */}
          <motion.div className="film-cursor" style={{ x: cx, y: cy }} animate={{ opacity: cursorShown ? 1 : 0 }} transition={{ duration: 0.3 }}>
            <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
              <path d="M3 2 L3 19 L7.6 14.8 L10.6 21.6 L13.7 20.3 L10.8 13.6 L17 13.6 Z" fill="#fff" stroke="#000" strokeWidth="1.3" strokeLinejoin="round" />
            </svg>
            {pressing > 0 && <span key={pressing} className="film-cursor__ripple" />}
          </motion.div>

          {(recording === 'saving' || recording === 'saved') && (
            <div className="film-saved">
              <Download size={18} />
              {recording === 'saving' ? 'Đang lưu video…' : 'Đã lưu video vào thư mục Tải xuống'}
            </div>
          )}

          <div className="film-controls" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" onClick={prev} disabled={stepIndex === 0} aria-label="Cảnh trước"><ChevronLeft /></button>
            <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Tiếp tục' : 'Tạm dừng'}>
              {paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}
            </button>
            <button type="button" onClick={next} disabled={stepIndex === STEPS.length - 1} aria-label="Cảnh sau"><ChevronRight /></button>
            <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}>
              {muted ? <VolumeX /> : <Volume2 />}
            </button>
            <div className="film-controls__label">
              {stepIndex + 1}/{STEPS.length} · {step.label}
              {paused && <b> · Đã tạm dừng</b>}
            </div>
            <button type="button" onClick={toggleFullscreen} aria-label="Toàn màn hình">
              {fullscreen ? <Minimize /> : <Maximize />}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

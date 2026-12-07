import React, { useEffect, useRef } from 'react';
import { weddingConfig } from '../config';

/**
 * Closing "save the date" scene, drawn live at the screen's own resolution (sharp on a
 * large LED wall): a starfield, a glowing galaxy disc, the couple's monogram, names and
 * date, then a short quote. Everything is a function of `t` (seconds into the scene), so
 * it pauses and speeds up with the film.
 */

const { groomName, brideName, weddingDate } = weddingConfig;
const initial = (name: string) => name.trim().split(/\s+/).pop()?.[0] ?? '';
const MONOGRAM = `${initial(groomName)}${initial(brideName)}`;
const DATE = weddingDate.split('-').reverse().join('.');
const QUOTE = 'True love is eternal, infinite, and always like itself.';

/** 0 → 1 between a and b. */
const ramp = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
/** Fades in over [inA, inB], out over [outA, outB]. */
const window_ = (t: number, inA: number, inB: number, outA: number, outB: number) => ramp(t, inA, inB) * (1 - ramp(t, outA, outB));

interface Star { x: number; y: number; r: number; tw: number; ph: number; drift: number }

const Starfield = ({ t, total }: { t: number; total: number }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stars = useRef<Star[]>([]);
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    let frame = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      el.width = el.clientWidth * dpr;
      el.height = el.clientHeight * dpr;
      const count = Math.round((el.width * el.height) / 5200);
      stars.current = Array.from({ length: count }, (_, i) => {
        const rnd = (k: number) => {
          const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
          return x - Math.floor(x);
        };
        return { x: rnd(1), y: rnd(2), r: (rnd(3) ** 3 * 1.6 + 0.35) * dpr, tw: 0.6 + rnd(4) * 2.2, ph: rnd(5) * 6.28, drift: rnd(6) };
      });
    };
    resize();
    window.addEventListener('resize', resize);
    const draw = () => {
      const time = tRef.current;
      const { width: w, height: h } = el;
      ctx.clearRect(0, 0, w, h);
      const fade = ramp(time, 0, 1.2) * (1 - ramp(time, total - 1.2, total));
      for (const s of stars.current) {
        const twinkle = 0.55 + 0.45 * Math.sin(time * s.tw + s.ph);
        // Slow drift up and towards the centre, as if the camera pushes in.
        const y = ((s.y - time * 0.004 * (0.3 + s.drift)) % 1 + 1) % 1;
        const x = 0.5 + (s.x - 0.5) * (1 + time * 0.012);
        ctx.globalAlpha = fade * twinkle * (0.35 + s.drift * 0.65);
        ctx.fillStyle = s.drift > 0.85 ? '#cfe0ff' : '#ffffff';
        ctx.beginPath();
        ctx.arc(x * w, y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [total]);

  return <canvas ref={canvas} className="outro__stars" aria-hidden="true" />;
};

export const OutroScene = ({ t, total }: { t: number; total: number }) => {
  const end = 1 - ramp(t, total - 1.2, total);
  const glow = ramp(t, 0.3, 2.2) * end;
  const title = window_(t, 1.6, 3.2, 5.6, 6.3);
  const quote = window_(t, 6.8, 8, 10.6, 11.4);
  const spark = window_(t, 0.2, 0.6, 1.2, 1.9);
  return (
    <div className="outro">
      <Starfield t={t} total={total} />
      <div className="outro__haze outro__haze--top" style={{ opacity: 0.55 * end }} />
      <div className="outro__haze outro__haze--mid" style={{ opacity: 0.4 * end }} />
      <div className="outro__pillar outro__pillar--l" style={{ opacity: 0.5 * glow }} />
      <div className="outro__pillar outro__pillar--r" style={{ opacity: 0.5 * glow }} />
      <div className="outro__spark" style={{ opacity: spark, transform: `translate(-50%, -50%) scale(${0.6 + spark})` }} />

      <div className="outro__galaxy" style={{ opacity: glow }}>
        <div className="outro__disc">
          <span className="outro__ring outro__ring--a" style={{ transform: `rotate(${t * 14}deg)` }} />
          <span className="outro__ring outro__ring--b" style={{ transform: `rotate(${-t * 9}deg)` }} />
          <span className="outro__ring outro__ring--c" style={{ transform: `rotate(${t * 5}deg)` }} />
        </div>
        <span className="outro__core" style={{ transform: `translate(-50%, -50%) scale(${1 + 0.06 * Math.sin(t * 2.4)})` }} />
      </div>

      <div className="outro__title" style={{ opacity: title, transform: `translateY(${(1 - ramp(t, 1.6, 3.2)) * 2}vh)` }}>
        <span className="outro__monogram">{MONOGRAM[0]}<i>&</i>{MONOGRAM[1]}</span>
        <span className="outro__eyebrow" style={{ letterSpacing: `${0.55 - 0.2 * ramp(t, 1.6, 3.6)}em` }}>SAVE THE DATE</span>
        <span className="outro__names">{groomName} <i>&</i> {brideName}</span>
        <span className="outro__date">{DATE}</span>
      </div>

      <div className="outro__quote" style={{ opacity: quote }}>
        <span className="outro__monogram outro__monogram--small">{MONOGRAM[0]}<i>&</i>{MONOGRAM[1]}</span>
        <p style={{ letterSpacing: `${0.32 - 0.14 * ramp(t, 6.8, 9)}em` }}>{QUOTE}</p>
        <span className="outro__hearts">♥ ♥ ♥</span>
      </div>
    </div>
  );
};

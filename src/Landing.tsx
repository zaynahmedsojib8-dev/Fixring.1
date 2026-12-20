import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Check, Headphones, ListMusic, Mic2, Play, Radio, Share2, Sparkles, Timer, Users, Volume2 } from 'lucide-react';
import { allFeaturedTracks, defaultCover, logoUrl, newMusic, topHits, trending, type Track } from './data';
import { COUNTRY_OPTIONS } from './api';
import { useCoverPalette } from './LyricsPanel';
import './landing.css';

type LandingActions = { play: (track: Track, list?: Track[]) => void };

/* ---------------------------------- utils ---------------------------------- */

function handleImgError(event: React.SyntheticEvent<HTMLImageElement>) {
  const img = event.currentTarget;
  if (img.src && !img.src.endsWith(defaultCover)) img.src = defaultCover;
}

function useInView<T extends HTMLElement>(threshold = 0.22) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return { ref, inView };
}

function SectionLabel({ index, name, meta }: { index: string; name: string; meta?: string }) {
  return (
    <div className="lg-label">
      <span>{index} — {name}</span>
      {meta && <span>{meta}</span>}
    </div>
  );
}

/** Editorial text whose words light up line-by-line as the section scrolls into view. */
function EditorialText({ segments, inView }: {
  segments: ({ kind: 'text'; words: string; dim?: boolean } | { kind: 'img'; src: string })[];
  inView: boolean;
}) {
  let wordIndex = 0;
  return (
    <p className={`ed-text ${inView ? 'in-view' : ''}`}>
      {segments.map((seg, si) => {
        if (seg.kind === 'img') {
          return <img key={si} className="ed-inline-art" src={seg.src} alt="" loading="lazy" onError={handleImgError} />;
        }
        return (
          <span key={si} className={seg.dim ? 'ed-dim' : undefined}>
            {seg.words.split(' ').map((word) => {
              const delay = wordIndex++ * 26;
              return (
                <span key={`${si}-${word}-${delay}`} className="ed-word" style={{ transitionDelay: `${delay}ms` }}>
                  {word}{' '}
                </span>
              );
            })}
          </span>
        );
      })}
    </p>
  );
}

/* ------------------------------- sound tiers ------------------------------- */

const SOUND_TIERS = [
  { id: '128', big: '128', unit: 'KBPS', tag: '01 / 04 — DATA SAVER', name: 'Data Saver', desc: 'Thin signal, long commute. It still sounds like music.' },
  { id: '320', big: '320', unit: 'KBPS', tag: '02 / 04 — HIGH', name: 'High', desc: 'Higher than any free tier anywhere else goes.' },
  { id: 'flac', big: 'FLAC', unit: 'LOSSLESS', tag: '03 / 04 — LOSSLESS', name: 'Lossless', desc: 'Bit for bit what the studio sent out. Nothing thrown away.' },
  { id: 'atmos', big: 'Atmos', unit: 'SPATIAL', tag: '04 / 04 — DOLBY ATMOS', name: 'Dolby Atmos', desc: 'Where a song was mixed for it, the sound moves around you.' },
] as const;

/** Procedural wireframe line-art per tier (stepped terrain → flowing waves). */
function TierWires({ tier }: { tier: string }) {
  const paths = useMemo(() => {
    const rows = 13;
    const lines: string[] = [];
    for (let r = 0; r < rows; r++) {
      const pts: string[] = [];
      const yBase = 30 + r * 16;
      for (let x = 0; x <= 360; x += 12) {
        const t = x / 360;
        const bell = Math.exp(-Math.pow((t - 0.5) * 2.6, 2));
        const amp = tier === '128' ? 26 : tier === '320' ? 34 : tier === 'flac' ? 42 : 52;
        const wobble = Math.sin(t * Math.PI * (tier === 'atmos' ? 7 : 4) + r * 0.9) * amp * bell;
        const step = tier === '128'
          ? Math.round(wobble / 12) * 12
          : tier === '320'
            ? Math.round(wobble / 7) * 7
            : wobble;
        pts.push(`${x},${(yBase - step).toFixed(1)}`);
      }
      lines.push(`M ${pts.join(' L ')}`);
    }
    return lines;
  }, [tier]);

  return (
    <svg className="tier-wires" viewBox="0 0 360 260" preserveAspectRatio="none" aria-hidden="true">
      {paths.map((d, i) => (
        <path key={i} d={d} className={`tier-wire ${i === 9 && tier === 'atmos' ? 'tier-wire-accent' : ''}`} style={{ animationDelay: `${i * 70}ms` }} />
      ))}
    </svg>
  );
}

function SoundTiers() {
  const [active, setActive] = useState(0);
  const { ref, inView } = useInView<HTMLElement>(0.18);
  const tier = SOUND_TIERS[active];
  return (
    <section className="lg-section sound-section" ref={ref}>
      <SectionLabel index="04" name="SOUND" meta="PICK YOUR TIER" />
      <div className={`sound-stage ${inView ? 'in-view' : ''}`}>
        <div className="sound-wires-wrap"><TierWires tier={tier.id} /></div>
        <div className="sound-readout">
          <span className="sound-tag">{tier.tag}</span>
          <h3 className="sound-big">{tier.big}<small>{tier.unit}</small></h3>
          <p className="sound-desc">{tier.desc}</p>
          <div className="sound-tabs" role="tablist" aria-label="Sound quality tiers">
            {SOUND_TIERS.map((t, i) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={i === active}
                className={`sound-tab ${i === active ? 'is-active' : ''}`}
                onClick={() => setActive(i)}
              >
                <span>{i + 1}</span> {t.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* --------------------------- wears the record --------------------------- */

function WearsTheRecord({ records, actions }: { records: Track[]; actions: LandingActions }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const sectionRef = useRef<HTMLElement | null>(null);
  const active = records[Math.min(activeIdx, records.length - 1)];
  const palette = useCoverPalette(active?.image, active?.id);

  useEffect(() => {
    const scroller = document.querySelector('.main-scroll');
    const section = sectionRef.current;
    if (!scroller || !section) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const rect = section.getBoundingClientRect();
        const total = rect.height - window.innerHeight;
        const progress = Math.min(1, Math.max(0, -rect.top / (total || 1)));
        const idx = Math.min(records.length - 1, Math.floor(progress * records.length * 0.999));
        setActiveIdx((prev) => (prev === idx ? prev : idx));
      });
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [records.length]);

  return (
    <section
      ref={sectionRef}
      className={`wr-section ${records.length > 0 ? '' : 'is-empty'}`}
      style={{ backgroundColor: palette.c1, transition: 'background-color 1.1s ease' }}
    >
      <div className="wr-sticky">
        <div className="wr-shade" aria-hidden="true" />
        <div className="wr-head">
          <span className="wr-kicker">03 — THE RECORD</span>
          <h2>The whole app<br />wears the record.</h2>
          <p>Scroll — the surface takes the colour of whatever is playing.</p>
        </div>
        <div className="wr-stage">
          {records.slice(0, 8).map((track, i) => (
            <button
              key={track.id}
              type="button"
              className={`wr-record ${i === activeIdx ? 'is-active' : ''}`}
              style={{
                transform: `translateX(${(i - activeIdx) * 26}%) scale(${1 - Math.min(0.38, Math.abs(i - activeIdx) * 0.13)}) rotate(${(i - activeIdx) * -4}deg)`,
                opacity: 1 - Math.min(0.72, Math.abs(i - activeIdx) * 0.34),
                zIndex: 10 - Math.abs(i - activeIdx),
              }}
              onClick={() => actions.play(track, records)}
              aria-label={`Play ${track.title}`}
            >
              <img src={track.image || defaultCover} alt="" loading="lazy" onError={handleImgError} />
            </button>
          ))}
        </div>
        <div className="wr-player">
          <img src={active?.image || defaultCover} alt="" onError={handleImgError} />
          <div className="wr-meta">
            <strong>{active?.title}</strong>
            <small>{active?.artist}</small>
            <div className="wr-bar"><i /></div>
          </div>
          <button type="button" className="wr-play" onClick={() => active && actions.play(active, records)} aria-label="Play">
            <Play size={17} fill="currentColor" />
          </button>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ collage parallax ------------------------------ */

function CollageWall({ covers }: { covers: string[] }) {
  const { ref, inView } = useInView<HTMLDivElement>(0.1);
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const [par, setPar] = useState(0);

  useEffect(() => {
    const scroller = document.querySelector('.main-scroll');
    const el = sectionRef.current;
    if (!scroller || !el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        const viewH = window.innerHeight || 1;
        const p = Math.min(1, Math.max(0, (viewH - rect.top) / (viewH + rect.height)));
        setPar(p);
      });
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  const columns = [0, 1, 2, 3].map((col) => covers.filter((_, i) => i % 4 === col));
  return (
    <section className="lg-section wall-section" ref={sectionRef}>
      <SectionLabel index="02" name="THE WALL" meta="SCROLL TO REVEAL" />
      <div className={`wall-frame ${inView ? 'in-view' : ''}`} ref={ref}>
        <div className="wall-cols" aria-hidden="true">
          {columns.map((col, ci) => (
            <div
              key={ci}
              className="wall-col"
              style={{ transform: `translate3d(0, ${(par - 0.5) * (ci % 2 === 0 ? -110 : 90)}px, 0)` }}
            >
              {[...col, ...col].map((src, i) => (
                <img key={`${ci}-${i}`} src={src} alt="" loading="lazy" decoding="async" onError={handleImgError} />
              ))}
            </div>
          ))}
        </div>
        <div className="wall-shade" aria-hidden="true" />
        <div className="wall-copy">
          <h2>Every cover, alive.</h2>
          <p>Scroll and the wall breathes — layered depth, crisp type, nothing in the way.</p>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ lyrics & vocals ------------------------------ */

const DEMO_LYRICS = [
  'Turn the lights down low, the city hums in blue',
  'Every word arrives exactly when it should',
  'No ads between the verses, no paywall on the chorus',
  'Sing it back — the next line is yours',
];

function LyricsVocal() {
  const { ref, inView } = useInView<HTMLElement>(0.25);
  const [line, setLine] = useState(0);
  const [vocals, setVocals] = useState(100);

  useEffect(() => {
    const timer = window.setInterval(() => setLine((l) => (l + 1) % DEMO_LYRICS.length), 2400);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section className="lg-section lyrics-section" ref={ref}>
      <SectionLabel index="05" name="LYRICS" meta="SCROLL TO PLAY" />
      <div className={`lyrics-showcase ${inView ? 'in-view' : ''}`}>
        <h2 className="lyrics-head">
          Every word, <em>right on time.</em>
        </h2>

        <div className="lyrics-demo">
          <div className="lyrics-demo-card">
            {DEMO_LYRICS.map((text, i) => (
              <p key={text} className={`lyric-line ${i === line ? 'is-active' : i < line ? 'is-past' : ''}`}>{text}</p>
            ))}
          </div>

          <div className="vocal-card">
            <div className="vocal-head">
              <span><Mic2 size={14} /> VOCALS</span>
              <strong>{vocals}%</strong>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={vocals}
              aria-label="Vocal level"
              onChange={(e) => setVocals(Number(e.target.value))}
              style={{ '--progress': `${vocals}%` } as React.CSSProperties}
            />
            <p>Turn the vocals down — the next line is yours.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* --------------------------------- eight notes --------------------------------- */

const FEATURES = [
  { note: 'C01', title: 'Lossless & Dolby Atmos', desc: 'FLAC, bit for bit what the studio sent out. Atmos where the song was mixed for it.', icon: Sparkles },
  { note: 'D02', title: 'Lyrics, word by word', desc: 'Synced lyrics that follow the singer syllable by syllable. Tap a line to jump.', icon: ListMusic },
  { note: 'E03', title: 'Sing', desc: 'Pull the vocals down with a slider and take the lead.', icon: Mic2 },
  { note: 'F04', title: 'AutoMix', desc: 'Beat-matched transitions between songs, like someone decent is on the decks.', icon: Volume2 },
  { note: 'G05', title: 'Listening parties', desc: 'Share a room code and everyone hears the same second of the same song.', icon: Users },
  { note: 'A06', title: 'Podcasts', desc: 'The podcast catalogue, in the same player as your music. Same queue, same speed control.', icon: Radio },
  { note: 'B07', title: 'Bring your playlists', desc: 'Paste an export or a CSV and your library comes with you.', icon: Share2 },
  { note: "C'08", title: 'Wrapped, any day', desc: 'Your top songs, artists and hours, whenever you want to look — not once a year.', icon: Timer },
];

function EightNotes({ onNote }: { onNote: (index: number) => void }) {
  const { ref, inView } = useInView<HTMLElement>(0.12);
  return (
    <section className="lg-section notes-section" ref={ref}>
      <SectionLabel index="06" name="THE APP" meta="EIGHT NOTES" />
      <div className={`notes-head ${inView ? 'in-view' : ''}`}>
        <h2>Eight notes.<br />One Midnight.</h2>
        <p>Turn the sound on and each one plays its note.</p>
      </div>
      <div className="notes-grid">
        {FEATURES.map((f, i) => {
          const Icon = f.icon;
          return (
            <button key={f.note} type="button" className="note-card" style={{ animationDelay: `${i * 55}ms` }} onClick={() => onNote(i)}>
              <span className="note-tag">{i + 1}. {f.note}</span>
              <Icon size={18} className="note-icon" />
              <h3>{f.title}</h3>
              <p>{f.desc}</p>
              <span className="note-arrow"><ArrowUpRight size={16} /></span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------ piano keyboard ------------------------------ */

type PianoKey = { note: string; freq: number; black: boolean; pos: number };

const PIANO_KEYS: PianoKey[] = [
  { note: 'C', freq: 261.63, black: false, pos: 0 },
  { note: 'C#', freq: 277.18, black: true, pos: 0.62 },
  { note: 'D', freq: 293.66, black: false, pos: 1 },
  { note: 'D#', freq: 311.13, black: true, pos: 1.72 },
  { note: 'E', freq: 329.63, black: false, pos: 2 },
  { note: 'F', freq: 349.23, black: false, pos: 3 },
  { note: 'F#', freq: 369.99, black: true, pos: 3.62 },
  { note: 'G', freq: 392.0, black: false, pos: 4 },
  { note: 'G#', freq: 415.3, black: true, pos: 4.72 },
  { note: 'A', freq: 440.0, black: false, pos: 5 },
  { note: 'A#', freq: 466.16, black: true, pos: 5.72 },
  { note: 'B', freq: 493.88, black: false, pos: 6 },
  { note: "C'", freq: 523.25, black: false, pos: 7 },
];

class PianoEngine {
  private ctx: AudioContext | null = null;

  private ensure(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  play(freq: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.22, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.1);
  }
}

function PianoKeyboard({ onNote }: { onNote?: (index: number) => void }) {
  const engineRef = useRef<PianoEngine | null>(null);
  const dragRef = useRef(false);
  const lastNoteRef = useRef('');
  const [active, setActive] = useState('');

  const engine = () => {
    if (!engineRef.current) engineRef.current = new PianoEngine();
    return engineRef.current;
  };

  const strike = useCallback((key: PianoKey | undefined) => {
    if (!key) return;
    engine().play(key.freq);
    setActive(key.note);
    lastNoteRef.current = key.note;
    window.setTimeout(() => {
      setActive((cur) => (cur === key.note ? '' : cur));
    }, 180);
    const idx = PIANO_KEYS.findIndex((k) => k.note === key.note);
    if (idx >= 0 && onNote) onNote(idx);
  }, [onNote]);

  const keyFromPoint = (x: number, y: number): PianoKey | undefined => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const holder = el?.closest?.('[data-piano-key]') as HTMLElement | null;
    const note = holder?.dataset.pianoKey;
    return PIANO_KEYS.find((k) => k.note === note);
  };

  const whiteKeys = PIANO_KEYS.filter((k) => !k.black);
  const blackKeys = PIANO_KEYS.filter((k) => k.black);

  return (
    <section className="lg-section piano-section">
      <SectionLabel index="07" name="THE PIANO" meta="TAP · DRAG · PLAY" />
      <div className="piano-head">
        <h2>Play the octave.</h2>
        <p>Tap a key — or drag across the keys like a glissando.</p>
      </div>
      <div
        className="piano"
        onPointerDown={(e) => {
          dragRef.current = true;
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          strike(keyFromPoint(e.clientX, e.clientY));
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const key = keyFromPoint(e.clientX, e.clientY);
          if (key && key.note !== lastNoteRef.current) strike(key);
        }}
        onPointerUp={() => { dragRef.current = false; lastNoteRef.current = ''; }}
        onPointerCancel={() => { dragRef.current = false; lastNoteRef.current = ''; }}
        onPointerLeave={() => { dragRef.current = false; lastNoteRef.current = ''; }}
      >
        <div className="piano-whites">
          {whiteKeys.map((key) => (
            <button
              key={key.note}
              type="button"
              data-piano-key={key.note}
              className={`piano-key ${active === key.note ? 'is-down' : ''}`}
              onPointerEnter={(e) => { if (dragRef.current) strike(key); }}
              aria-label={`Play ${key.note}`}
            >
              <span>{key.note}</span>
            </button>
          ))}
        </div>
        <div className="piano-blacks">
          {blackKeys.map((key) => (
            <button
              key={key.note}
              type="button"
              data-piano-key={key.note}
              className={`piano-black ${active === key.note ? 'is-down' : ''}`}
              style={{ left: `calc(100% / 8 * ${key.pos} - 2.9%)` }}
              onPointerEnter={(e) => { if (dragRef.current) strike(key); }}
              aria-label={`Play ${key.note}`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

/* --------------------------------- landing --------------------------------- */

export function LandingView({ actions }: { actions: LandingActions }) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [regionOpen, setRegionOpen] = useState(false);
  const [region, setRegion] = useState(() => {
    try { return localStorage.getItem('midnight-home-country') || 'BD'; } catch { return 'BD'; }
  });
  const selectedRegion = COUNTRY_OPTIONS.find((c) => c.code === region) || COUNTRY_OPTIONS[0];
  const [scrolled, setScrolled] = useState(false);
  const pianoRef = useRef<PianoEngine | null>(null);
  const { ref: linerRef, inView: linerIn } = useInView<HTMLElement>(0.2);
  const { ref: ctaRef, inView: ctaIn } = useInView<HTMLElement>(0.25);

  const collageCovers = useMemo(() => {
    const seen = new Set<string>();
    const covers: string[] = [];
    for (const track of [...allFeaturedTracks, ...topHits, ...trending, ...newMusic]) {
      const src = track.image;
      if (src && src !== defaultCover && !seen.has(src)) {
        seen.add(src);
        covers.push(src);
      }
      if (covers.length >= 28) break;
    }
    return covers;
  }, []);

  const recordTracks = useMemo(
    () => [...topHits, ...trending, ...newMusic, ...allFeaturedTracks]
      .filter((t, i, list) => t.image && list.findIndex((x) => x.id === t.id) === i)
      .slice(0, 8),
    [],
  );

  const columns = useMemo(() => [0, 1, 2].map((col) => collageCovers.filter((_, idx) => idx % 3 === col)), [collageCovers]);

  useEffect(() => {
    const scroller = document.querySelector('.main-scroll');
    if (!scroller) return;
    const onScroll = () => setScrolled(scroller.scrollTop > 24);
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, []);

  const playPianoNote = useCallback((index: number) => {
    const key = PIANO_KEYS[index % PIANO_KEYS.length];
    if (!pianoRef.current) pianoRef.current = new PianoEngine();
    pianoRef.current.play(key.freq);
  }, []);

  return (
    <div className="landing">
      <header className={`landing-nav ${scrolled ? 'is-scrolled' : ''}`}>
        <button type="button" className="landing-brand" onClick={() => navigate('/')}>
          <img src={logoUrl} alt="" />
          <span>Zynx Player <span className="build-badge">v2026.12i</span></span>
        </button>
        <div className="landing-nav-right">
          <span className="landing-dots" aria-hidden="true">····</span>
          <span className="landing-dot" aria-hidden="true" />
          <button type="button" className="landing-open-pill" onClick={() => navigate('/home')}>
            Open <ArrowUpRight size={15} />
          </button>
          <button type="button" className="landing-menu-btn" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
            <span /><span />
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="landing-menu" role="menu">
          {([
            ['Search', '/search'],
            ['New & Trending', '/browse'],
            ['Radio', '/radio'],
            ['Podcasts', '/podcasts'],
            ['Library', '/library'],
            ['Lyrics', '/lyrics'],
            ['Listening Party', '/party'],
          ] as const).map(([label, to]) => (
            <button key={to} type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate(to); }}>
              {label} <ArrowUpRight size={13} />
            </button>
          ))}
        </div>
      )}

      {/* Hero */}
      <div className="landing-hero-stage">
        <div className="landing-collage" aria-hidden="true">
          {columns.map((col, ci) => (
            <div key={ci} className={`landing-col landing-col-${ci + 1}`}>
              {[...col, ...col].map((src, idx) => (
                <img
                  key={`${ci}-${idx}`}
                  src={src}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onError={handleImgError}
                  style={{ animationDelay: `${(idx * 3 + ci) * 90}ms` }}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="landing-scrim" aria-hidden="true" />
        <section className="landing-hero">
          <p className="landing-status"><span className="landing-status-dot" /> FREE • FULL TRACKS • NO ADS, EVER</p>
          <h1 className="landing-title">Every song.<br />Nothing in the way.</h1>
          <p className="landing-sub">
            A music player that feels like it costs something and doesn&apos;t. Lyrics that sing along,
            a player that wears the album, and the whole catalogue in full.
          </p>
          <div className="landing-actions">
            <button type="button" className="landing-primary" onClick={() => navigate('/home')}>
              <Play size={17} fill="currentColor" /> Open Player
            </button>
            <button type="button" className="landing-secondary" onClick={() => navigate('/party')}>
              Start Group Room <ArrowUpRight size={15} />
            </button>
            <div className="landing-region-wrap">
              <button
                type="button"
                className="landing-secondary landing-region-pill"
                aria-expanded={regionOpen}
                onClick={() => setRegionOpen((v) => !v)}
              >
                <img src={selectedRegion.flagSvg} alt="" className="country-flag" />
                {selectedRegion.name}
                <span className="landing-region-caret">▾</span>
              </button>
              {regionOpen && (
                <div className="landing-region-menu" role="listbox" aria-label="Choose your country">
                  {COUNTRY_OPTIONS.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      role="option"
                      aria-selected={opt.code === region}
                      className="landing-region-item"
                      onClick={() => {
                        setRegion(opt.code);
                        setRegionOpen(false);
                        try { localStorage.setItem('midnight-home-country', opt.code); } catch { /* ignore */ }
                        navigate('/home');
                      }}
                    >
                      <img src={opt.flagSvg} alt="" className="country-flag" />
                      <span>{opt.name}</span>
                      {opt.code === region && <Check size={13} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* 01 — Liner notes */}
      <section className="lg-section liner-section" ref={linerRef}>
        <SectionLabel index="01" name="LINER NOTES" meta="SIDE A" />
        <EditorialText
          inView={linerIn}
          segments={[
            { kind: 'text', words: 'Zynx Player is a music player that doesn’t want anything from you. No ads between songs' },
            { kind: 'img', src: topHits[0]?.image || defaultCover },
            { kind: 'text', words: 'no paywall on lossless, no cap on skips. Just every song you’ve ever loved' },
            { kind: 'img', src: trending[1]?.image || defaultCover },
            { kind: 'text', words: 'and the ones you haven’t found yet.', dim: true },
          ]}
        />
      </section>

      {/* 02/03 — The wall + the record */}
      <CollageWall covers={collageCovers} />
      <WearsTheRecord records={recordTracks} actions={actions} />

      {/* 04 — Sound */}
      <SoundTiers />

      {/* 05 — Lyrics + vocals */}
      <LyricsVocal />

      {/* 06 — Eight notes */}
      <EightNotes onNote={playPianoNote} />

      {/* 07 — Piano */}
      <PianoKeyboard onNote={() => { /* notes already sound via engine */ }} />

      {/* 08 — Get in */}
      <section className="lg-section cta-section" ref={ctaRef}>
        <SectionLabel index="08" name="GET IN" meta="FREE · ALWAYS" />
        <div className={`cta-block ${ctaIn ? 'in-view' : ''}`}>
          <h2>Press play.</h2>
          <p>No accounts, no cards, no waiting. The whole catalogue is yours — open the player and go.</p>
          <div className="landing-actions">
            <button type="button" className="landing-primary" onClick={() => navigate('/home')}>
              <Play size={17} fill="currentColor" /> Open Player
            </button>
            <button type="button" className="landing-secondary" onClick={() => navigate('/party')}>
              Start Group Room <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="cta-foot">
            <img src={logoUrl} alt="" />
            <span>Zynx Player · full tracks · no ads, ever</span>
            <span className="cta-check"><Check size={13} /> Lossless</span>
            <span className="cta-check"><Headphones size={13} /> Synced listening</span>
          </div>
        </div>
      </section>
    </div>
  );
}

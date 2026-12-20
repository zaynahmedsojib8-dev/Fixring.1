import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Captions, ClipboardPaste, Copy, Download, Droplets, FileText,
  Maximize2, Minus, Plus, RefreshCw, Sparkles,
} from 'lucide-react';
import { scaleAutoTimedLyrics, type LyricLine, type LyricsData } from './lyrics';

export type CoverPalette = {
  c1: string;
  c2: string;
  c3: string;
  c4: string;
  bg: string;
  glow: string;
};

const FALLBACK_PALETTES: CoverPalette[] = [
  { c1: '#c82548', c2: '#5b21b6', c3: '#0e7490', c4: '#3b0a1e', bg: '#0c0509', glow: 'rgba(200, 37, 72, 0.45)' },
  { c1: '#be123c', c2: '#1d4ed8', c3: '#6d28d9', c4: '#2e0919', bg: '#0b050a', glow: 'rgba(190, 18, 60, 0.45)' },
  { c1: '#9f1239', c2: '#0f766e', c3: '#4338ca', c4: '#270814', bg: '#090509', glow: 'rgba(159, 18, 57, 0.45)' },
  { c1: '#b91c1c', c2: '#7e22ce', c3: '#0369a1', c4: '#2c0712', bg: '#0b0407', glow: 'rgba(185, 28, 28, 0.45)' },
];

export function useCoverPalette(imageUrl?: string, seed = ''): CoverPalette {
  const [palette, setPalette] = useState<CoverPalette>(() => {
    const hash = [...(seed || imageUrl || 'midnight')].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    return FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];
  });

  useEffect(() => {
    const hash = [...(seed || imageUrl || 'midnight')].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const fallback = FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];
    setPalette(fallback);
    if (!imageUrl || typeof document === 'undefined') return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        const sample = (x: number, y: number, boost = 1.22, floor = 28) => {
          const idx = (y * 24 + x) * 4;
          const r = Math.min(245, Math.max(floor, Math.round(data[idx] * boost)));
          const g = Math.min(245, Math.max(floor, Math.round(data[idx + 1] * boost)));
          const b = Math.min(245, Math.max(floor, Math.round(data[idx + 2] * boost)));
          return `rgb(${r}, ${g}, ${b})`;
        };
        setPalette({
          c1: sample(5, 5, 1.3),
          c2: sample(18, 6, 1.25),
          c3: sample(18, 18, 1.15),
          c4: sample(6, 18, 0.9),
          bg: sample(12, 20, 0.28, 8),
          glow: sample(12, 10, 1.35),
        });
      } catch {
        // Keep deterministic fallback when cross-origin pixel read is restricted
      }
    };
    img.src = imageUrl;
    return () => {
      cancelled = true;
    };
  }, [imageUrl, seed]);

  return palette;
}

export function AmbientBackdrop({ cover, palette, paused = false }: {
  cover?: string;
  palette: CoverPalette;
  paused?: boolean;
}) {
  const background = useMemo(
    () =>
      [
        `radial-gradient(78% 74% at 15% 12%, ${palette.c1}, transparent 60%)`,
        `radial-gradient(72% 66% at 88% 8%, ${palette.c2}, transparent 58%)`,
        `radial-gradient(74% 70% at 86% 88%, ${palette.c3}, transparent 60%)`,
        `radial-gradient(66% 62% at 12% 92%, ${palette.c4}, transparent 58%)`,
        palette.bg,
      ].join(','),
    [palette],
  );

  return (
    <div className="np-ambient-backdrop" style={{ background }} aria-hidden="true">
      {cover && (
        <div className="np-ambient-art-layers">
          <div
            className="np-ambient-orb np-ambient-orb-1"
            style={{ animationPlayState: paused ? 'paused' : 'running' }}
          >
            <img src={cover} alt="" loading="lazy" decoding="async" />
          </div>
          <div
            className="np-ambient-orb np-ambient-orb-2"
            style={{ animationPlayState: paused ? 'paused' : 'running' }}
          >
            <img src={cover} alt="" loading="lazy" decoding="async" />
          </div>
          <div
            className="np-ambient-orb np-ambient-orb-3"
            style={{ animationPlayState: paused ? 'paused' : 'running' }}
          >
            <img src={cover} alt="" loading="lazy" decoding="async" />
          </div>
        </div>
      )}
      <div className="np-ambient-scrim" />
    </div>
  );
}

function WaterFlowLine({ line, isCurrent, isPast, currentTime, nextLineTime }: {
  line: LyricLine;
  isCurrent: boolean;
  isPast: boolean;
  currentTime: number;
  nextLineTime: number;
}) {
  const words = line.words;
  if (!words || !words.length) return <>{line.text || '♪'}</>;

  const lineEnd = line.end && line.end > line.time ? line.end : Math.max(line.time + 2.8, nextLineTime);

  return (
    <>
      {words.map((word, idx) => {
        const start = word.time;
        const end = word.end ?? words[idx + 1]?.time ?? lineEnd;
        const span = Math.max(0.08, end - start);

        if (isPast || (isCurrent && currentTime >= end)) {
          return (
            <span key={`${idx}-${start}`} className="lyric-word lyric-word-past">
              {word.text}
            </span>
          );
        }

        if (!isCurrent || currentTime < start) {
          return (
            <span key={`${idx}-${start}`} className="lyric-word lyric-word-upcoming">
              {word.text}
            </span>
          );
        }

        const fill = Math.min(100, Math.max(0, ((currentTime - start) / span) * 100));
        return (
          <span
            key={`${idx}-${start}`}
            className="lyric-word lyric-word-current"
            style={{ '--water-fill': `${fill.toFixed(1)}%` } as CSSProperties}
          >
            {word.text}
          </span>
        );
      })}
    </>
  );
}

export default function LyricsPanel({
  audioRef,
  lyrics,
  loading,
  losslessLabel,
  onSeek,
  onImport,
  onOpenPaste,
  onOpenFullScreen,
  onFind,
  onSaveLyrics,
}: {
  audioRef: { current: HTMLAudioElement | null };
  lyrics: LyricsData | null;
  loading: boolean;
  preview?: boolean;
  losslessLabel?: string;
  onSeek: (time: number) => void;
  onImport: () => void;
  onOpenPaste: () => void;
  onOpenFullScreen?: () => void;
  onFind?: () => void;
  onSaveLyrics?: (lrcText: string) => void;
}) {
  const [rawTime, setRawTime] = useState(0);
  const [syncOffset, setSyncOffset] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [userScrolling, setUserScrolling] = useState(false);
  const [copiedToast, setCopiedToast] = useState(false);
  const [tapSyncIndex, setTapSyncIndex] = useState<number | null>(null);
  const [tapTimes, setTapTimes] = useState<number[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const scrollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    let rafId = 0;
    let lastTime = -1;

    const sync = () => {
      const current = audio.currentTime || 0;
      if (Math.abs(current - lastTime) >= 0.032) {
        lastTime = current;
        setRawTime(current);
      }
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setAudioDuration((prev) => (Math.abs(prev - audio.duration) > 0.5 ? audio.duration : prev));
      }
    };

    const tick = () => {
      sync();
      if (!audio.paused) rafId = requestAnimationFrame(tick);
    };

    const onPlay = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(tick);
    };
    const onPause = () => {
      cancelAnimationFrame(rafId);
      sync();
    };

    sync();
    if (!audio.paused) rafId = requestAnimationFrame(tick);

    audio.addEventListener('timeupdate', sync);
    audio.addEventListener('seeked', sync);
    audio.addEventListener('loadedmetadata', sync);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    return () => {
      cancelAnimationFrame(rafId);
      audio.removeEventListener('timeupdate', sync);
      audio.removeEventListener('seeked', sync);
      audio.removeEventListener('loadedmetadata', sync);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
    };
  }, [audioRef]);

  useEffect(() => () => {
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
  }, []);

  const markUserScroll = useCallback(() => {
    setUserScrolling(true);
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => setUserScrolling(false), 4500);
  }, []);

  const time = Math.max(0, rawTime + syncOffset + 0.18);

  const activeLyrics = useMemo(() => {
    if (!lyrics) return null;
    if (lyrics.autoTimed && audioDuration > 2) {
      return scaleAutoTimedLyrics(lyrics, audioDuration);
    }
    return lyrics;
  }, [lyrics, audioDuration]);

  let activeLine = -1;
  if (activeLyrics) {
    for (let index = 0; index < activeLyrics.lines.length; index++) {
      if (time >= activeLyrics.lines[index].time) activeLine = index;
      else break;
    }
  }

  useEffect(() => {
    if (userScrolling || activeLine < 0) return;
    const list = listRef.current;
    const target = lineRefs.current[activeLine];
    if (list && target) {
      const top = target.offsetTop - list.clientHeight * 0.38 + target.clientHeight * 0.5;
      list.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  }, [activeLine, userScrolling]);

  const handleCopyLyrics = async () => {
    if (!activeLyrics) return;
    const text = activeLyrics.lines.map((l) => l.text).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedToast(true);
      window.setTimeout(() => setCopiedToast(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const formatLrcLines = (lines: LyricLine[], overrideTimes?: number[]) =>
    lines
      .map((l, idx) => {
        const stamp = overrideTimes && overrideTimes[idx] !== undefined ? overrideTimes[idx] : l.time;
        const m = Math.floor(stamp / 60).toString().padStart(2, '0');
        const s = (stamp % 60).toFixed(2).padStart(5, '0');
        return `[${m}:${s}] ${l.text}`;
      })
      .join('\n');

  const handleDownloadLrc = () => {
    if (!activeLyrics) return;
    const lrc = formatLrcLines(activeLyrics.lines, tapTimes.length ? tapTimes : undefined);
    const blob = new Blob([lrc], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lyrics.lrc';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleTapSync = () => {
    if (!activeLyrics) return;
    if (tapSyncIndex === null) {
      setTapTimes(activeLyrics.lines.map((l) => l.time));
      setTapSyncIndex(Math.max(0, activeLine));
      return;
    }
    const lrc = formatLrcLines(activeLyrics.lines, tapTimes);
    onSaveLyrics?.(lrc);
    setTapSyncIndex(null);
  };

  const handleTapLine = (idx: number) => {
    if (tapSyncIndex === null || !activeLyrics) return;
    const stamped = Math.max(0, rawTime);
    const nextTimes = [...tapTimes];
    nextTimes[idx] = stamped;
    setTapTimes(nextTimes);
    const nextIdx = idx + 1;
    if (nextIdx >= activeLyrics.lines.length) {
      onSaveLyrics?.(formatLrcLines(activeLyrics.lines, nextTimes));
      setTapSyncIndex(null);
    } else {
      setTapSyncIndex(nextIdx);
    }
  };

  if (loading) {
    return (
      <div className="lyrics-empty">
        <div className="np-lyrics-skeleton" style={{ width: '100%' }}>
          {[62, 79, 54, 86, 68, 74, 58].map((w, idx) => (
            <div key={idx} className="np-skeleton-bar" style={{ width: `${w}%` }} />
          ))}
        </div>
      </div>
    );
  }

  if (!activeLyrics) {
    return (
      <div className="lyrics-empty">
        <Captions size={28} />
        <h3>No lyrics</h3>
        <div className="lyrics-empty-actions">
          <button type="button" onClick={onOpenPaste}><ClipboardPaste size={14} /> Paste</button>
          <button type="button" onClick={onImport}><FileText size={14} /> Import</button>
          {onFind && <button type="button" onClick={onFind}><RefreshCw size={14} /> Retry</button>}
        </div>
      </div>
    );
  }

  const syncLabel = syncOffset === 0 ? '0.0s' : `${syncOffset > 0 ? '+' : ''}${syncOffset.toFixed(1)}s`;

  return (
    <div className="lyrics-panel">
      <div className="lyrics-meta">
        <span>
          <Droplets size={13} /> WATER-FLOW SYNC
          {losslessLabel ? ` · ${losslessLabel.toUpperCase()}` : ''}
        </span>
        <div className="lyrics-meta-right">
          <div className="lyric-offset-controls" role="group" aria-label="Offset">
            <button
              type="button"
              aria-label="Offset -0.1s"
              title="-0.1s"
              onClick={() => setSyncOffset((v) => Number((v - 0.1).toFixed(2)))}
            >
              <Minus size={11} />
            </button>
            <button
              type="button"
              title="Reset offset"
              onClick={() => setSyncOffset(0)}
            >
              {syncLabel}
            </button>
            <button
              type="button"
              aria-label="Offset +0.1s"
              title="+0.1s"
              onClick={() => setSyncOffset((v) => Number((v + 0.1).toFixed(2)))}
            >
              <Plus size={11} />
            </button>
          </div>
          <button
            type="button"
            className="full-lyric-view-btn"
            title={tapSyncIndex !== null ? 'Finish' : 'Tap-sync'}
            onClick={handleToggleTapSync}
          >
            <Sparkles size={11} /> {tapSyncIndex !== null ? 'Finish' : 'Tap-sync'}
          </button>
          {tapSyncIndex !== null && (
            <button
              type="button"
              className="full-lyric-view-btn"
              title="Cancel"
              onClick={() => setTapSyncIndex(null)}
            >
              Cancel
            </button>
          )}
          {onOpenFullScreen && (
            <button
              type="button"
              className="full-lyric-view-btn"
              title="Lyrics"
              onClick={onOpenFullScreen}
            >
              <Maximize2 size={11} /> Lyrics
            </button>
          )}
        </div>
      </div>

      <div
        ref={listRef}
        className="lyrics-list"
        onWheel={markUserScroll}
        onTouchMove={markUserScroll}
      >
        {activeLyrics.lines.map((line, idx) => {
          const isCurrent = tapSyncIndex !== null ? idx === tapSyncIndex : idx === activeLine;
          const isPast = tapSyncIndex !== null ? idx < tapSyncIndex : activeLine > idx;

          const nextLineTime = activeLyrics.lines[idx + 1]?.time ?? (line.time + 3.5);
          const lineEnd = line.end && line.end > line.time ? line.end : Math.max(line.time + 2.5, nextLineTime);
          const lineSpan = Math.max(0.2, lineEnd - line.time);
          const lineWater = isCurrent
            ? Math.min(100, Math.max(8, ((time - line.time) / lineSpan) * 100))
            : isPast
              ? 100
              : 0;

          return (
            <button
              key={`${line.time}-${idx}`}
              ref={(el) => { lineRefs.current[idx] = el; }}
              type="button"
              onClick={() => {
                if (tapSyncIndex !== null) {
                  handleTapLine(idx);
                  return;
                }
                setUserScrolling(false);
                onSeek(Math.max(0, line.time - syncOffset));
              }}
              className={`lyric-line ${isCurrent ? 'lyric-line-current' : isPast ? 'lyric-line-past' : ''}`}
              style={
                {
                  '--line-water': `${lineWater.toFixed(1)}%`,
                } as CSSProperties
              }
              data-lyric-i={idx}
              data-active={isCurrent ? 1 : 0}
            >
              <WaterFlowLine
                line={line}
                isCurrent={isCurrent}
                isPast={isPast}
                currentTime={time}
                nextLineTime={nextLineTime}
              />
            </button>
          );
        })}
      </div>

      <div className="lyrics-footer-actions">
        <button type="button" className="lyrics-import-link" onClick={onOpenPaste}>
          <ClipboardPaste size={13} /> Paste
        </button>
        <button type="button" className="lyrics-import-link" onClick={onImport}>
          <FileText size={13} /> Import
        </button>
        <button type="button" className="lyrics-import-link" onClick={handleDownloadLrc}>
          <Download size={13} /> Export
        </button>
        <button type="button" className="lyrics-import-link" onClick={() => { void handleCopyLyrics(); }}>
          <Copy size={13} /> {copiedToast ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}

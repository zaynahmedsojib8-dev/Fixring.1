import { parse as parseYaml } from 'yaml';
import type { Track } from './data';

export type LyricWord = { time: number; end?: number; text: string };
export type LyricLine = { time: number; text: string; end?: number; words?: LyricWord[] };
export type LyricsData = {
  lines: LyricLine[];
  mode: 'word' | 'line' | 'plain';
  source: string;
  autoTimed?: boolean;
  baseDuration?: number;
};

type WordFile = {
  lines?: { text?: string; start_ms?: number; end_ms?: number; words?: { text?: string; start_ms?: number; end_ms?: number }[] }[];
};

export function buildWordsForLine(text: string, startSec: number, endSec: number): LyricWord[] {
  const tokens = text.match(/\S+\s*/g) || [text];
  const rawSpan = Math.max(0.28, endSec - startSec);
  const span = Math.max(0.26, rawSpan * 0.92);
  const weights = tokens.map((token) => {
    const clean = token.trim().replace(/[^a-zA-Z0-9\u0980-\u09FF\u0900-\u097F]/g, '');
    const pauseBonus = /[,;:.!?]$/.test(token.trim()) ? 1.8 : 0;
    return Math.max(1.2, Math.pow(Math.max(1, clean.length), 0.78) + pauseBonus);
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0) || 1;
  let cursor = startSec;
  return tokens.map((token, idx) => {
    const wordStart = cursor;
    const step = (weights[idx] / totalWeight) * span;
    cursor += step;
    return {
      time: Number(wordStart.toFixed(3)),
      end: Number(cursor.toFixed(3)),
      text: token,
    };
  });
}

function enrichLinesWithWordSync(lines: LyricLine[], totalDuration = 180): LyricLine[] {
  return lines.map((line, index) => {
    const tokens = line.text.match(/\S+\s*/g) || [line.text];
    const nextStart = lines[index + 1]?.time ?? Math.max(line.time + 3.5, totalDuration);
    const gapToNext = Math.max(0.4, nextStart - line.time);
    const naturalVocalSpan = Math.min(
      Math.max(1.2, tokens.length * 0.68),
      Math.max(0.45, gapToNext * 0.9),
    );
    const maxAllowedEnd = Math.max(line.time + 0.35, nextStart - 0.06);
    const lineEnd = line.end && line.end > line.time
      ? Math.min(line.end, maxAllowedEnd)
      : Math.min(maxAllowedEnd, line.time + naturalVocalSpan);

    if (line.words && line.words.length > 0) {
      const words = line.words.map((w, wIdx) => {
        const nextWordTime = line.words?.[wIdx + 1]?.time;
        const fallbackEnd = nextWordTime ? Math.min(nextWordTime, w.time + 1.4) : lineEnd;
        const wordEnd = w.end && w.end > w.time ? w.end : Math.max(w.time + 0.08, fallbackEnd);
        return {
          ...w,
          end: Number(wordEnd.toFixed(3)),
        };
      });
      return { ...line, end: Number(lineEnd.toFixed(3)), words };
    }
    return {
      ...line,
      end: Number(lineEnd.toFixed(3)),
      words: buildWordsForLine(line.text, line.time, lineEnd),
    };
  });
}

export function fitLyricsToDuration(lyrics: LyricsData, realDuration: number): LyricsData {
  if (!Number.isFinite(realDuration) || realDuration <= 2) return lyrics;
  if (/custom|tap|import/i.test(lyrics.source || '')) return lyrics;
  if (lyrics.autoTimed) return scaleAutoTimedLyrics(lyrics, realDuration);

  const lastLine = lyrics.lines[lyrics.lines.length - 1];
  const span = (lyrics.baseDuration && lyrics.baseDuration > 2)
    ? lyrics.baseDuration
    : lastLine
      ? (lastLine.end || lastLine.time + 4)
      : 0;
  if (!span || span <= 2) return lyrics;

  const diff = Math.abs(span - realDuration);
  if (diff <= Math.max(2, realDuration * 0.04)) return lyrics;

  const k = realDuration / span;
  if (!Number.isFinite(k) || k <= 0.25 || k >= 4) return lyrics;

  return {
    ...lyrics,
    baseDuration: realDuration,
    lines: lyrics.lines.map((line) => ({
      ...line,
      time: Number((line.time * k).toFixed(3)),
      end: line.end ? Number((line.end * k).toFixed(3)) : undefined,
      words: line.words?.map((word) => ({
        ...word,
        time: Number((word.time * k).toFixed(3)),
        end: word.end ? Number((word.end * k).toFixed(3)) : undefined,
      })),
    })),
  };
}

export function scaleAutoTimedLyrics(lyrics: LyricsData, targetDuration: number): LyricsData {
  if (!lyrics.autoTimed || !Number.isFinite(targetDuration) || targetDuration <= 2) return lyrics;
  const currentSpan = lyrics.baseDuration || 30;
  if (Math.abs(currentSpan - targetDuration) < 0.5) return lyrics;
  const startPad = Math.min(2.2, targetDuration * 0.045);
  const usable = Math.max(2, targetDuration - startPad - Math.min(2.0, targetDuration * 0.045));
  const weights = lyrics.lines.map((line) => Math.max(3, line.text.trim().length));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  let cursor = startPad;
  const scaledLines: LyricLine[] = lyrics.lines.map((line, index) => {
    const lineStart = cursor;
    const duration = (weights[index] / totalWeight) * usable;
    const lineEnd = lineStart + duration;
    cursor = lineEnd;
    return {
      time: Number(lineStart.toFixed(3)),
      end: Number(lineEnd.toFixed(3)),
      text: line.text,
      words: buildWordsForLine(line.text, lineStart, lineEnd),
    };
  });
  return {
    ...lyrics,
    lines: scaledLines,
    mode: 'word',
    baseDuration: targetDuration,
  };
}

function parseWordFile(text: string, source: string, durationHint = 180): LyricsData | null {
  try {
    const file = parseYaml(text) as WordFile;
    if (!Array.isArray(file?.lines)) return null;
    const rawLines = file.lines
      .filter((line) => typeof line.start_ms === 'number' && typeof line.text === 'string' && line.text.trim())
      .map((line) => ({
        time: line.start_ms! / 1000,
        text: line.text!,
        end: typeof line.end_ms === 'number' ? line.end_ms / 1000 : undefined,
        words: line.words
          ?.filter((word) => typeof word.start_ms === 'number' && typeof word.text === 'string')
          .map((word) => ({
            time: word.start_ms! / 1000,
            end: typeof word.end_ms === 'number' ? word.end_ms / 1000 : undefined,
            text: word.text!,
          })),
      }));
    if (!rawLines.length) return null;
    return {
      lines: enrichLinesWithWordSync(rawLines, durationHint),
      mode: 'word',
      source,
    };
  } catch {
    return null;
  }
}

function timestamp(minutes: string, seconds: string) {
  return Number(minutes) * 60 + Number(seconds);
}

export function parseImportedLyrics(text: string, source = 'Custom Lyrics', durationHint = 180): LyricsData | null {
  if (!text || !text.trim()) return null;
  if (/^\s*version:/m.test(text) && /^lines:/m.test(text)) {
    const wordFile = parseWordFile(text, source, durationHint);
    if (wordFile) return wordFile;
  }

  const offset = Number(text.match(/^\[offset:([+-]?\d+)\]/im)?.[1] || 0) / 1000;
  const lines: LyricLine[] = [];
  for (const row of text.split(/\r?\n/)) {
    const tags = [...row.matchAll(/\[(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)\]/g)];
    if (!tags.length) continue;
    const content = row.replace(/\[(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)\]/g, '');
    const wordTags = [...content.matchAll(/<(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)>/g)];
    const plain = content.replace(/<(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)>/g, '').trim();
    if (!plain) continue;

    for (const tag of tags) {
      const time = Math.max(0, timestamp(tag[1], tag[2]) + offset);
      const words: LyricWord[] = [];
      if (wordTags.length) {
        const prefix = content.slice(0, wordTags[0].index);
        if (prefix.trim()) words.push({ time, text: prefix });
        wordTags.forEach((word, index) => {
          const start = word.index! + word[0].length;
          const end = wordTags[index + 1]?.index ?? content.length;
          const fragment = content.slice(start, end);
          if (fragment.trim()) words.push({ time: Math.max(0, timestamp(word[1], word[2]) + offset), text: fragment });
        });
      }
      lines.push({ time, text: plain, words: words.length ? words : undefined });
    }
  }

  if (lines.length) {
    lines.sort((a, b) => a.time - b.time);
    return {
      lines: enrichLinesWithWordSync(lines, durationHint),
      mode: 'word',
      source,
    };
  }

  const plainLines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^\[(?:ti|ar|al|by|offset|length|re|ve):/i.test(line) && !/^(?:\[(?:verse|chorus|intro|outro|bridge|pre-chorus|hook|refrain|instrumental)[^\]]*\])$/i.test(line));

  if (!plainLines.length) return null;

  const target = durationHint && Number.isFinite(durationHint) && durationHint > 4 ? durationHint : 180;
  const initial: LyricsData = {
    lines: plainLines.map((line) => ({ time: 0, text: line })),
    mode: 'word',
    source,
    autoTimed: true,
    baseDuration: 0,
  };
  return scaleAutoTimedLyrics(initial, target);
}

function cleanLyricTitle(raw: string): string {
  return raw
    .replace(/\s*\((?:from|feat\.?|ft\.?|official|video|audio|lyric|remastered|version|live)[^)]*\)/gi, '')
    .replace(/\s*\[(?:from|feat\.?|ft\.?|official|video|audio|lyric|remastered|version|live)[^\]]*\]/gi, '')
    .replace(/\s*-\s*(?:single|remastered|from\s+.*)$/i, '')
    .trim();
}

function cleanLyricArtist(raw: string): string {
  return raw
    .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]
    .trim();
}

export async function fetchLyrics(track: Track, signal: AbortSignal): Promise<LyricsData | null> {
  // Hard deadline: LRCLIB/Octave requests can hang on slow networks, and
  // without a timeout the lyrics UI spins forever. Combine the caller's
  // signal with a 12s deadline for every fetch below.
  const timeoutController = new AbortController();
  window.setTimeout(() => timeoutController.abort(), 9000);
  if (signal.aborted) {
    timeoutController.abort();
  } else {
    signal.addEventListener('abort', () => timeoutController.abort(), { once: true });
  }
  signal = timeoutController.signal;
  const durationHint = track.duration && track.duration > 35 ? track.duration : 180;
  const cleanTitle = cleanLyricTitle(track.title) || track.title;
  const cleanArtist = cleanLyricArtist(track.artist) || track.artist;

  type LrcLibResult = {
    id?: number;
    trackName?: string;
    artistName?: string;
    duration?: number;
    instrumental?: boolean;
    hasWordSync?: boolean;
    lyricsfile?: string;
    syncedLyrics?: string;
    plainLyrics?: string;
  };

  const fetchLrcLibBest = async (): Promise<{ parsed: LyricsData; durationDiff: number } | null> => {
    try {
      const durationParam = track.duration && track.duration > 35 ? String(Math.round(track.duration)) : '';
      const exactParams = new URLSearchParams({ track_name: cleanTitle, artist_name: cleanArtist });
      const queryParams = new URLSearchParams({ q: `${cleanTitle} ${cleanArtist}`.trim() });
      if (durationParam) {
        // Duration filter makes LRCLIB return the EXACT recording version (remixes/live cuts ruled out)
        exactParams.set('duration', durationParam);
        queryParams.set('duration', durationParam);
      }

      const [getRes, exactRes, queryRes] = await Promise.allSettled([
        fetch(`https://lrclib.net/api/get?${exactParams}`, { signal }),
        fetch(`https://lrclib.net/api/search?${exactParams}`, { signal }),
        fetch(`https://lrclib.net/api/search?${queryParams}`, { signal }),
      ]);

      const combined: LrcLibResult[] = [];
      if (getRes.status === 'fulfilled' && getRes.value.ok) {
        const single = (await getRes.value.json().catch(() => null)) as LrcLibResult | null;
        if (single && (single.syncedLyrics || single.hasWordSync || single.plainLyrics)) {
          combined.push(single);
        }
      }
      if (exactRes.status === 'fulfilled' && exactRes.value.ok) {
        const list = (await exactRes.value.json().catch(() => [])) as LrcLibResult[];
        if (Array.isArray(list)) combined.push(...list);
      }
      if (queryRes.status === 'fulfilled' && queryRes.value.ok) {
        const list = (await queryRes.value.json().catch(() => [])) as LrcLibResult[];
        if (Array.isArray(list)) combined.push(...list);
      }
      if (!combined.length) return null;

      const norm = (value: string) => value.toLowerCase().normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[^a-z0-9]/g, '');
      const titleNorm = norm(cleanTitle);
      const artistNorm = norm(cleanArtist);

      const candidates = combined.filter((item) => {
        const rTitle = norm(item.trackName || '');
        const rArtist = norm(item.artistName || '');
        return (rTitle === titleNorm || rTitle.includes(titleNorm) || titleNorm.includes(rTitle))
          && (!artistNorm || artistNorm === 'unknownartist' || rArtist.includes(artistNorm) || artistNorm.includes(rArtist));
      });

      const pool = (candidates.length ? candidates : combined).filter(
        (item) => item.syncedLyrics || item.hasWordSync || item.plainLyrics || item.instrumental,
      );
      if (!pool.length) return null;

      const score = (item: LrcLibResult) => {
        const durDiff = track.duration && track.duration > 35 && item.duration
          ? Math.abs(track.duration - item.duration)
          : 4;
        const syncPenalty = item.hasWordSync ? 0 : item.syncedLyrics ? 4 : 45;
        const exactTitleBonus = norm(item.trackName || '') === titleNorm ? 0 : 8;
        return durDiff * 6 + syncPenalty + exactTitleBonus;
      };

      const best = pool.sort((a, b) => score(a) - score(b))[0];
      if (!best) return null;

      const durationDiff = track.duration && track.duration > 35 && best.duration
        ? Math.abs(track.duration - best.duration)
        : 5;

      if (best.instrumental) {
        return {
          parsed: {
            lines: enrichLinesWithWordSync([{ time: 0, text: 'Instrumental ♪' }], durationHint),
            mode: 'word',
            source: 'LRCLIB',
            baseDuration: best.duration || durationHint,
          },
          durationDiff,
        };
      }

      if (best.hasWordSync && best.id) {
        try {
          const detailRes = await fetch(`https://lrclib.net/api/get/${best.id}`, { signal });
          if (detailRes.ok) {
            const detail = (await detailRes.json()) as LrcLibResult;
            if (detail.lyricsfile) {
              const wordLyrics = parseWordFile(detail.lyricsfile, 'LRCLIB Word Sync', detail.duration || durationHint);
              if (wordLyrics) {
                return {
                  parsed: { ...wordLyrics, baseDuration: detail.duration || best.duration || durationHint },
                  durationDiff,
                };
              }
            }
          }
        } catch {
          // Fall back to syncedLyrics below
        }
      }

      const parsed = parseImportedLyrics(best.syncedLyrics || best.plainLyrics || '', 'LRCLIB Sync', best.duration || durationHint);
      if (!parsed) return null;
      return {
        parsed: { ...parsed, baseDuration: best.duration || parsed.baseDuration || durationHint },
        durationDiff: best.syncedLyrics ? durationDiff : 30,
      };
    } catch {
      return null;
    }
  };

  const fetchOctaveBest = async (): Promise<{ parsed: LyricsData; durationDiff: number } | null> => {
    try {
      const response = await fetch('https://api.octavestreaming.com/api/lyrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: track.id.startsWith('dz-') ? track.id.slice(3) : '',
          title: cleanTitle,
          artist: cleanArtist,
          album: track.album || cleanTitle,
          duration: durationHint,
        }),
        signal,
      });
      if (!response.ok) return null;
      const data = (await response.json()) as {
        success?: boolean;
        source?: string;
        lyrics?: string;
        richSync?: { start: number; end: number; text: string; words?: { start: number; end: number; word: string }[] }[];
      };
      if (data.success && Array.isArray(data.richSync) && data.richSync.length > 0) {
        const filteredRich = data.richSync.filter(
          (line, idx) => !(idx === 0 && /^[^/]+\/[^/]+\/[^/]+/.test(line.text || '')),
        );
        const lines: LyricLine[] = filteredRich.map((line) => ({
          time: Number(line.start.toFixed(3)),
          end: Number(line.end.toFixed(3)),
          text: line.text,
          words: line.words?.map((w) => ({
            time: Number(w.start.toFixed(3)),
            end: Number(w.end.toFixed(3)),
            text: w.word.endsWith(' ') ? w.word : `${w.word} `,
          })),
        }));
        if (lines.length > 0) {
          const lastEnd = lines[lines.length - 1].end || lines[lines.length - 1].time + 4;
          const durationDiff = track.duration && track.duration > 35 ? Math.abs(track.duration - lastEnd) : 6;
          return {
            parsed: {
              lines: enrichLinesWithWordSync(lines, durationHint),
              mode: 'word',
              source: 'Studio Word Sync',
              baseDuration: lastEnd,
            },
            durationDiff,
          };
        }
      }
      if (data.success && data.lyrics && data.lyrics.includes('[')) {
        const parsed = parseImportedLyrics(data.lyrics, 'Studio Synced', durationHint);
        if (parsed && parsed.lines.length > 0) {
          const lastEnd = parsed.lines[parsed.lines.length - 1].end || parsed.lines[parsed.lines.length - 1].time + 4;
          const durationDiff = track.duration && track.duration > 35 ? Math.abs(track.duration - lastEnd) : 8;
          return { parsed, durationDiff };
        }
      }
    } catch {
      // Ignore network error
    }
    return null;
  };

  // First source to return lyrics wins - waiting for BOTH made the UI
  // spin until the slower source finished (users saw endless loading).
  const lrcPromise = fetchLrcLibBest();
  const octPromise = fetchOctaveBest();
  const first = await Promise.race([
    lrcPromise.then((r) => ({ r, other: octPromise })),
    octPromise.then((r) => ({ r, other: lrcPromise })),
  ]);
  if (signal.aborted) return null;
  if (first.r?.parsed) return first.r.parsed;
  const otherRes = await first.other.catch(() => null);
  return otherRes?.parsed || null;
}

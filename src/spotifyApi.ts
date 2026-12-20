import type { Track } from './data';
import { apiUrl, nativeGetJson, nativePostJson } from './apiBase';

export type SpotifyArtist = {
  id: string;
  name: string;
  image: string;
  followers?: number;
  genres?: string[];
  queryName?: string;
};

export type SpotifyPlaylistRef = {
  id: string;
  name: string;
  description?: string;
  image: string;
  total?: number;
};

export type DiscoverCategory = {
  category: { id: string; name: string; query: string };
  playlists: SpotifyPlaylistRef[];
};

export type DiscoverData = {
  configured: boolean;
  bands?: SpotifyArtist[];
  categories?: DiscoverCategory[];
  error?: string;
};

const YT_CACHE_KEY = 'mg-yt-video-cache-v1';

/** Maps a primary cover URL to its YouTube thumbnail fallback so covers never render blank. */
const imageFallbackMap = new Map<string, string>();

export function registerImageFallback(src: string, fallback: string) {
  if (src && fallback && src !== fallback) imageFallbackMap.set(src, fallback);
}

export function takeImageFallback(src: string): string | null {
  return imageFallbackMap.get(src) || null;
}

type YtCacheMap = Record<string, { videoId: string; title?: string; at: number }>;

export function getYtCache(): YtCacheMap {
  try {
    return JSON.parse(localStorage.getItem(YT_CACHE_KEY) || '{}') as YtCacheMap;
  } catch {
    return {};
  }
}

export function getCachedVideoId(key: string): string | null {
  const entry = getYtCache()[key.toLowerCase()];
  return entry?.videoId || null;
}

export function cacheVideoId(key: string, videoId: string, title = '') {
  try {
    const cache = getYtCache();
    cache[key.toLowerCase()] = { videoId, title, at: Date.now() };
    const entries = Object.entries(cache);
    if (entries.length > 600) {
      entries.sort((a, b) => a[1].at - b[1].at);
      for (const [oldKey] of entries.slice(0, entries.length - 600)) delete cache[oldKey];
    }
    localStorage.setItem(YT_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

async function getJson<T>(url: string, signal?: AbortSignal, retries = 2): Promise<T | null> {
  // Native (APK): CapacitorHttp first so backend /api/* calls are not
  // CORS-blocked from the WebView origin.
  try {
    if (url.startsWith('/api/')) {
      const native = await nativeGetJson<T>(apiUrl(url), 8000);
      if (native) return native;
    }
  } catch { /* fall through to fetch */ }
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url.startsWith('/api/') ? apiUrl(url) : url, { signal });
      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) return (await res.json()) as T;
        return null;
      }
      if (res.status < 500) return null;
    } catch {
      if (signal?.aborted) return null;
    }
    if (attempt < retries) await new Promise((r) => window.setTimeout(r, 250 * (attempt + 1)));
  }
  return null;
}

const searchMemory = new Map<string, { at: number; data: SpotifySearchResult }>();

export async function fetchEngineStatus(signal?: AbortSignal): Promise<{ configured: boolean; youtube: boolean }> {
  return (await getJson<{ configured: boolean; youtube: boolean }>('/api/spotify/status', signal))
    || { configured: false, youtube: false };
}

export type SpotifySearchResult = {
  configured: boolean;
  tracks: Track[];
  artists: SpotifyArtist[];
  albums: { id: string; name: string; image: string; artist: string }[];
  playlists: SpotifyPlaylistRef[];
};

export async function spotifySearch(term: string, signal?: AbortSignal): Promise<SpotifySearchResult | null> {
  const trimmed = term.trim();
  if (!trimmed) return null;
  const cacheKey = trimmed.toLowerCase();
  const cached = searchMemory.get(cacheKey);
  if (cached && Date.now() - cached.at < 90 * 1000) return cached.data;
  const result = await getJson<SpotifySearchResult>(`/api/spotify/search?q=${encodeURIComponent(trimmed)}`, signal);
  if (result && (result.tracks?.length || result.artists?.length)) {
    searchMemory.set(cacheKey, { at: Date.now(), data: result });
    if (searchMemory.size > 40) {
      const oldest = [...searchMemory.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (oldest) searchMemory.delete(oldest[0]);
    }
  }
  return result;
}

export async function fetchDiscoverTab(tab: 'all' | 'bands' | 'bangla' | 'english', signal?: AbortSignal): Promise<DiscoverData | null> {
  return getJson<DiscoverData>(`/api/spotify/discover?tab=${tab}`, signal);
}

export async function fetchArtistBundle(idOrName: string, byName = false, signal?: AbortSignal) {
  const param = byName ? `name=${encodeURIComponent(idOrName)}` : `id=${encodeURIComponent(idOrName)}`;
  return getJson<{ configured: boolean; artist: SpotifyArtist; tracks: Track[]; albums: { id: string; name: string; image: string; releaseDate: string }[] }>(
    `/api/spotify/artist?${param}`,
    signal,
  );
}

export async function fetchPlaylistTracks(playlistId: string, signal?: AbortSignal) {
  return getJson<{ configured: boolean; playlist: SpotifyPlaylistRef; tracks: Track[] }>(
    `/api/spotify/playlist?id=${encodeURIComponent(playlistId)}`,
    signal,
  );
}

export type YouTubeMatch = { videoId: string | null; title?: string; channel?: string; error?: string };

type InnertubeVideo = { videoId: string; title: string; channel: string; durationSec?: number };

function ytNorm(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function ytWordSimilarity(a: string, b: string): number {
  const setA = new Set(a.split(/\s+/).filter(Boolean));
  const wordsB = b.split(/\s+/).filter(Boolean);
  if (!setA.size || !wordsB.length) return 0;
  const hits = wordsB.filter((w) => setA.has(w)).length;
  return hits / Math.max(setA.size, wordsB.length);
}

function parseInnertubeVideos(json: unknown): InnertubeVideo[] {
  const out: InnertubeVideo[] = [];
  const root = (json ?? {}) as {
    contents?: {
      twoColumnSearchResultsRenderer?: { primaryContents?: { sectionListRenderer?: { contents?: unknown[] } } };
      sectionListRenderer?: { contents?: unknown[] };
    };
  };
  const sectionLists: unknown[][] = [];
  const twoCol = root.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents;
  if (Array.isArray(twoCol)) sectionLists.push(twoCol);
  const direct = root.contents?.sectionListRenderer?.contents;
  if (Array.isArray(direct)) sectionLists.push(direct);
  const runsText = (runs: unknown): string => (Array.isArray(runs)
    ? runs.map((r) => String((r as { text?: unknown } | undefined)?.text ?? '')).join('').trim()
    : '');
  const collect = (items: unknown[] | undefined) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      const v = (item as { videoRenderer?: Record<string, unknown>; compactVideoRenderer?: Record<string, unknown> } | undefined)?.videoRenderer
        || (item as { compactVideoRenderer?: Record<string, unknown> } | undefined)?.compactVideoRenderer;
      if (!v || typeof v.videoId !== 'string') continue;
      const title = runsText((v.title as { runs?: unknown } | undefined)?.runs);
      const channel = runsText((v.longBylineText as { runs?: unknown } | undefined)?.runs)
        || runsText((v.ownerText as { runs?: unknown } | undefined)?.runs)
        || runsText((v.shortBylineText as { runs?: unknown } | undefined)?.runs);
      let durationSec: number | undefined;
      const lenText = (v.lengthText as { simpleText?: unknown } | undefined)?.simpleText;
      if (typeof lenText === 'string' && lenText) {
        const parts = lenText.split(':').map((n) => Number(n));
        if (parts.length > 0 && parts.every((n) => Number.isFinite(n))) {
          durationSec = parts.reduce((acc, n) => acc * 60 + n, 0);
        }
      }
      if (!durationSec && v.lengthSeconds) {
        const n = Number(v.lengthSeconds);
        if (Number.isFinite(n) && n > 0) durationSec = n;
      }
      if (title) out.push({ videoId: v.videoId, title, channel, durationSec });
    }
  };
  for (const section of sectionLists) {
    collect((section as { itemSectionRenderer?: { contents?: unknown[] } }).itemSectionRenderer?.contents);
    collect(section as unknown[]);
  }
  return out;
}

function scoreYouTubeCandidates(candidates: InnertubeVideo[], track: Track): { video: InnertubeVideo; score: number }[] {
  const tTitle = ytNorm(track.title);
  const tArtist = ytNorm(track.artist || '');
  if (!tTitle) return [];
  const scored: { video: InnertubeVideo; score: number }[] = [];
  for (const cand of candidates) {
    const cTitle = ytNorm(cand.title);
    const cChan = ytNorm(cand.channel);
    // Hard reject: Shorts/previews when a full song is expected, and
    // karaoke/instrumental versions the user did not ask for.
    if (track.duration && cand.durationSec && track.duration >= 90 && cand.durationSec < 60) continue;
    const candRaw = cand.title.toLowerCase();
    const trackRaw = track.title.toLowerCase();
    if ((candRaw.includes('karaoke') && !trackRaw.includes('karaoke')) || (candRaw.includes('instrumental') && !trackRaw.includes('instrumental'))) continue;
    let score = 0;
    if (cTitle === tTitle) score += 4;
    else {
      const shortC = Math.min(cTitle.length, tTitle.length);
      const longC = Math.max(cTitle.length, tTitle.length);
      if ((cTitle.includes(tTitle) || tTitle.includes(cTitle)) && longC > 0 && shortC / longC >= 0.5) score += 3;
      else score += ytWordSimilarity(cTitle, tTitle) * 2;
    }
    const artistHaystack = `${cTitle} ${cChan}`;
    if (tArtist) {
      if (artistHaystack.includes(tArtist)) score += 2;
      else if (ytWordSimilarity(artistHaystack, tArtist) >= 0.5) score += 1.5;
      else if (tArtist.split(/\s+/).some((w) => w.length > 2 && artistHaystack.includes(w))) score += 0.5;
    }
    if (track.duration && cand.durationSec) {
      const diff = Math.abs(cand.durationSec - track.duration);
      if (diff <= 8) score += 2;
      else if (diff <= 20) score += 1;
      else if (diff > Math.max(45, track.duration * 0.4)) score -= 3;
    }
    if (/live at|concert|reaction/i.test(cand.title) && !/live/i.test(track.title)) score -= 1.5;
    for (const bad of ['cover', 'remix', 'lofi', 'lo-fi', 'sped up', 'slowed', 'reverb', 'nightcore', '8d', 'piano', 'guitar', 'flute', 'jukebox']) {
      if (candRaw.includes(bad) && !trackRaw.includes(bad)) score -= 2.5;
    }
    if (/\blive\b/.test(candRaw) && !/\blive\b/.test(trackRaw)) score -= 1;
    scored.push({ video: cand, score });
  }
  return scored.sort((a, b) => b.score - a.score);
}

function pickBestYouTubeVideo(candidates: InnertubeVideo[], track: Track): InnertubeVideo | null {
  const scored = scoreYouTubeCandidates(candidates, track);
  return scored[0] && scored[0].score >= 3 ? scored[0].video : null;
}

/**
 * Keyless YouTube search via the public Innertube web API (same endpoint
 * youtube.com itself uses). This is what makes full-length playback work
 * inside the APK where no backend / API key is configured.
 */
async function findYouTubeMatchKeyless(track: Track, signal?: AbortSignal): Promise<InnertubeVideo[]> {
  const queries = [...new Set([
    `${track.title} ${track.artist}`.trim(),
    `${track.title} ${track.artist} official audio`.trim(),
    `${track.title} ${track.artist} audio`.trim(),
  ].filter(Boolean))];
  const primary = queries[0] || `${track.title} ${track.artist}`.trim();
  const webKey = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';
  const androidKey = 'AIzaSyA8eiZmM1FaDVjRy-df2KTyQ_vz_yYM39w';
  const webBody = (query: string) => ({
    context: { client: { clientName: 'WEB', clientVersion: '2.20240726.09.00', hl: 'en', gl: 'US', utcOffsetMinutes: 0 } },
    query,
  });
  const androidBody = (query: string) => ({
    context: {
      client: {
        clientName: 'ANDROID', clientVersion: '19.09.37', deviceMake: 'Google', deviceModel: 'Pixel 6',
        osVersion: '13', androidSdkVersion: 33, hl: 'en', gl: 'US', utcOffsetMinutes: 0,
      },
    },
    query,
    params: 'EgIQAQ==',
  });
  const ua = 'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
  const searchInnertube = async (client: 'WEB' | 'ANDROID', query: string): Promise<InnertubeVideo[]> => {
    const key = client === 'WEB' ? webKey : androidKey;
    const endpoint = `https://www.youtube.com/youtubei/v1/search?key=${key}`;
    const body = client === 'WEB' ? webBody(query) : androidBody(query);
    const native = await nativePostJson<unknown>(endpoint, body, 6000, { 'X-Goog-Api-Key': key, 'User-Agent': ua });
    if (native) return parseInnertubeVideos(native);
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 8000);
      const onAbort = () => controller.abort();
      signal?.addEventListener('abort', onAbort, { once: true });
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'User-Agent': ua },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (!res.ok) return [];
      return parseInnertubeVideos(await res.json().catch(() => null));
    } catch {
      return [];
    }
  };
  const fromPiped = async (base: string): Promise<InnertubeVideo[]> => {
    const json = await nativeGetJson<{ items?: Record<string, unknown>[] }>(
      `${base}/search?q=${encodeURIComponent(primary)}&filter=videos`, 5000,
    );
    const items = json?.items || [];
    const out: InnertubeVideo[] = [];
    for (const item of items) {
      const rawUrl = String(item.url || '');
      const videoId = rawUrl.includes('v=') ? rawUrl.split('v=')[1].split('&')[0] : '';
      const title = String(item.title || '');
      if (!videoId || !title) continue;
      const dur = Number(item.duration);
      out.push({ videoId, title, channel: String(item.uploaderName || ''), durationSec: Number.isFinite(dur) && dur > 0 ? dur : undefined });
    }
    return out;
  };
  const fromInvidious = async (base: string): Promise<InnertubeVideo[]> => {
    const json = await nativeGetJson<Record<string, unknown>[]>(
      `${base}/api/v1/search?q=${encodeURIComponent(primary)}&type=video`, 5000,
    );
    if (!Array.isArray(json)) return [];
    const out: InnertubeVideo[] = [];
    for (const item of json) {
      const videoId = String(item.videoId || '');
      const title = String(item.title || '');
      if (!videoId || !title) continue;
      const dur = Number(item.lengthSeconds);
      out.push({ videoId, title, channel: String(item.author || ''), durationSec: Number.isFinite(dur) && dur > 0 ? dur : undefined });
    }
    return out;
  };
  // WEB + ANDROID clients (different result shapes, both parsed), extra
  // phrasings on WEB, plus Piped/Invidious mirrors — all in parallel.
  const attempts: Promise<InnertubeVideo[]>[] = [
    searchInnertube('WEB', primary),
    searchInnertube('ANDROID', primary),
    fromPiped('https://pipedapi.adminforge.de'),
    fromPiped('https://pipedapi.reallyaweso.me'),
    fromInvidious('https://inv.nadeko.net'),
  ];
  for (const q of queries.slice(1)) attempts.push(searchInnertube('WEB', q));
  const settled = await Promise.allSettled(attempts);
  if (signal?.aborted) return [];
  const all: InnertubeVideo[] = [];
  for (const r of settled) if (r.status === 'fulfilled') all.push(...r.value);
  return all;
}

async function scoredYouTubeCandidates(track: Track, signal?: AbortSignal): Promise<{ match: YouTubeMatch; score: number }[]> {
  const all = await findYouTubeMatchKeyless(track, signal);
  return scoreYouTubeCandidates(all, track)
    .filter((s) => s.score >= 2)
    .map((s) => ({ match: { videoId: s.video.videoId, title: s.video.title, channel: s.video.channel }, score: s.score }));
}

/** Ranked full-length YouTube candidates (best first) for embed-retry playback. */
export async function findYouTubeMatchCandidates(track: Track, signal?: AbortSignal): Promise<YouTubeMatch[]> {
  const scored = await scoredYouTubeCandidates(track, signal);
  return scored.slice(0, 4).map((s) => s.match);
}

/** Find the full-length YouTube video for a track. Backend first (when
 * configured), then keyless Innertube search. Cached per track. */
export async function findYouTubeMatch(track: Track, signal?: AbortSignal): Promise<YouTubeMatch | null> {
  const cacheKey = track.spotifyId || `${track.title}::${track.artist}`;
  const cached = getCachedVideoId(cacheKey);
  if (cached) return { videoId: cached };
  const durationParam = track.duration ? `&duration=${Math.round(track.duration)}` : '';
  const remote = await getJson<YouTubeMatch>(
    `/api/spotify/youtube-match?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}${durationParam}`,
    signal,
  ).catch(() => null);
  if (remote?.videoId) {
    cacheVideoId(cacheKey, remote.videoId, remote.title || '');
    return remote;
  }
  const scored = await scoredYouTubeCandidates(track, signal);
  const best = scored[0];
  if (best && best.score >= 3 && best.match.videoId) {
    cacheVideoId(cacheKey, best.match.videoId, best.match.title || '');
    return best.match;
  }
  return remote;
}

export type DirectAudioStream = { url: string; videoId: string; duration?: number };

const PIPED_STREAM_INSTANCES = [
  'https://pipedapi.adminforge.de',
  'https://pipedapi.reallyaweso.me',
  'https://api.piped.private.coffee',
  'https://pipedapi.drg.li',
];
const INVIDIOUS_STREAM_INSTANCES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://inv.tux.pizza',
  'https://invidious.private.coffee',
];

function pickAudioUrl(formats: Record<string, unknown>[] | undefined, mimeKeys: string[], preferMp4: boolean): string | null {
  let best: { url: string; score: number } | null = null;
  for (const f of formats || []) {
    const url = String(f.url || '');
    if (!url.startsWith('http')) continue;
    const mime = mimeKeys.map((k) => String(f[k] || '')).join(' ');
    if (mime && !/audio/i.test(mime)) continue;
    const bitrate = Number(f.bitrate || 0);
    let score = Number.isFinite(bitrate) ? bitrate : 0;
    if (preferMp4 && /mp4/i.test(mime)) score += 500000;
    if (!best || score > best.score) best = { url, score };
  }
  return best?.url || null;
}

async function getJsonAny(url: string, timeoutMs = 6000): Promise<unknown> {
  const native = await nativeGetJson<unknown>(url, timeoutMs);
  if (native) return native;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs + 1000);
    const res = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json().catch(() => null)) as unknown;
  } catch { return null; }
}

const YT_PLAYER_KEY = 'AIzaSyAO_FJ2Slq4lhVKiovUEw3rVkRyzt4Yc54';

/** Device-direct Innertube player: asks YouTube itself (ANDROID then WEB
 * client) for a direct audio stream URL. Runs from the phone's own IP via
 * native HTTP, so it keeps working when the backend/mirrors are down. */
async function innertubePlayerAudio(videoId: string): Promise<DirectAudioStream | null> {
  const attempts: { body: unknown; headers: Record<string, string> }[] = [
    {
      body: { context: { client: { clientName: 'ANDROID', clientVersion: '19.09.37', androidSdkVersion: 30, hl: 'en', gl: 'US', deviceMake: 'Samsung', deviceModel: 'SM-G991B', osName: 'Android', osVersion: '11' } }, videoId, playbackContext: { contentPlaybackContext: { vis: 0 } } },
      headers: { 'User-Agent': 'com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip', 'X-YouTube-Client-Name': '3', 'X-YouTube-Client-Version': '19.09.37' },
    },
    {
      body: { context: { client: { clientName: 'WEB', clientVersion: '2.20240101.00.00', hl: 'en', gl: 'US' } }, videoId, playbackContext: { contentPlaybackContext: { vis: 0 } } },
      headers: {},
    },
  ];
  const playerUrl = `https://www.youtube.com/youtubei/v1/player?key=${YT_PLAYER_KEY}`;
  for (const attempt of attempts) {
    let data = await nativePostJson<unknown>(playerUrl, attempt.body, 7000, attempt.headers).catch(() => null);
    if (!data) {
      try {
        const res = await fetch(playerUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', ...attempt.headers }, body: JSON.stringify(attempt.body) });
        if (res.ok) data = await res.json().catch(() => null);
      } catch { data = null; }
    }
    const parsed = data as { streamingData?: { adaptiveFormats?: Record<string, unknown>[] }; videoDetails?: { lengthSeconds?: string | number } } | null;
    const audioUrl = pickAudioUrl(parsed?.streamingData?.adaptiveFormats, ['mimeType'], true);
    if (audioUrl) return { url: audioUrl, videoId, duration: Number(parsed?.videoDetails?.lengthSeconds || 0) || undefined };
  }
  return null;
}

/**
 * Resolve a DIRECT audio-file URL for a YouTube video via Piped/Invidious
 * mirrors. This plays in a plain <audio> element, so YouTube's embed
 * restrictions (which silently kill the IFrame player for many label
 * videos) cannot block playback. First success across instances wins.
 */
export async function resolveDirectAudioStream(videoIds: string[]): Promise<DirectAudioStream | null> {
  const ids = [...new Set(videoIds.filter(Boolean))].slice(0, 3);
  if (!ids.length) return null;
  const attempts: Promise<DirectAudioStream | null>[] = [];
  for (const id of ids) {
    attempts.push(innertubePlayerAudio(id));
    for (const base of PIPED_STREAM_INSTANCES) {
      attempts.push((async () => {
        const json = await getJsonAny(`${base}/streams/${id}`, 6000);
        const streams = (json as { audioStreams?: Record<string, unknown>[]; duration?: number } | null)?.audioStreams;
        const url = pickAudioUrl(streams, ['mimeType', 'type'], true);
        const duration = Number((json as { duration?: number } | null)?.duration || 0) || undefined;
        return url ? { url, videoId: id, duration } : null;
      })());
    }
    for (const base of INVIDIOUS_STREAM_INSTANCES) {
      attempts.push((async () => {
        const json = await getJsonAny(`${base}/api/v1/videos/${id}`, 6000);
        const formats = (json as { adaptiveFormats?: Record<string, unknown>[] } | null)?.adaptiveFormats;
        const url = pickAudioUrl(formats, ['type', 'mimeType'], true);
        const duration = Number((json as { lengthSeconds?: number | string } | null)?.lengthSeconds || 0) || undefined;
        return url ? { url, videoId: id, duration } : null;
      })());
    }
  }
  return new Promise((resolve) => {
    let pending = attempts.length;
    let settled = false;
    const timer = window.setTimeout(() => { if (!settled) { settled = true; resolve(null); } }, 9000);
    const miss = () => {
      pending -= 1;
      if (!settled && pending <= 0) { settled = true; window.clearTimeout(timer); resolve(null); }
    };
    for (const p of attempts) {
      p.then((v) => {
        if (settled) return;
        if (v) { settled = true; window.clearTimeout(timer); resolve(v); }
        else miss();
      }).catch(miss);
    }
  });
}

/** Resolve a playable full-length version of any Spotify-catalog track (YouTube match, cached). */
export async function resolvePlayableTrack(track: Track, signal?: AbortSignal): Promise<Track | null> {
  const match = await findYouTubeMatch(track, signal);
  if (!match?.videoId) return null;
  const ytThumb = `https://i.ytimg.com/vi/${match.videoId}/hqdefault.jpg`;
  const image = track.image || ytThumb;
  if (track.image && track.image !== ytThumb) registerImageFallback(track.image, ytThumb);
  return {
    ...track,
    id: track.id,
    image,
    source: 'youtube',
    youtubeId: match.videoId,
    spotifyId: track.spotifyId || track.id.replace(/^sp-/, ''),
    previewUrl: undefined,
  };
}


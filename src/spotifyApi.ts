import type { Track } from './data';
import { apiUrl, nativePostJson } from './apiBase';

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
      const v = (item as { videoRenderer?: Record<string, unknown> } | undefined)?.videoRenderer;
      if (!v || typeof v.videoId !== 'string') continue;
      const title = runsText((v.title as { runs?: unknown } | undefined)?.runs);
      const channel = runsText((v.longBylineText as { runs?: unknown } | undefined)?.runs)
        || runsText((v.ownerText as { runs?: unknown } | undefined)?.runs);
      let durationSec: number | undefined;
      const lenText = (v.lengthText as { simpleText?: unknown } | undefined)?.simpleText;
      if (typeof lenText === 'string' && lenText) {
        const parts = lenText.split(':').map((n) => Number(n));
        if (parts.length > 0 && parts.every((n) => Number.isFinite(n))) {
          durationSec = parts.reduce((acc, n) => acc * 60 + n, 0);
        }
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

function pickBestYouTubeVideo(candidates: InnertubeVideo[], track: Track): InnertubeVideo | null {
  const tTitle = ytNorm(track.title);
  const tArtist = ytNorm(track.artist || '');
  if (!tTitle) return null;
  let best: { video: InnertubeVideo; score: number } | null = null;
  for (const cand of candidates) {
    const cTitle = ytNorm(cand.title);
    const cChan = ytNorm(cand.channel);
    let score = 0;
    if (cTitle === tTitle) score += 4;
    else if (cTitle.includes(tTitle) || tTitle.includes(cTitle)) score += 3;
    else score += ytWordSimilarity(cTitle, tTitle) * 2;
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
    if (!best || score > best.score) best = { video: cand, score };
  }
  return best && best.score >= 3 ? best.video : null;
}

/**
 * Keyless YouTube search via the public Innertube web API (same endpoint
 * youtube.com itself uses). This is what makes full-length playback work
 * inside the APK where no backend / API key is configured.
 */
async function findYouTubeMatchKeyless(track: Track, signal?: AbortSignal): Promise<YouTubeMatch | null> {
  const queries = [...new Set([
    `${track.title} ${track.artist}`.trim(),
    `${track.title} ${track.artist} official audio`.trim(),
    `${track.title} ${track.artist} audio`.trim(),
  ].filter(Boolean))];
  const endpoint = 'https://www.youtube.com/youtubei/v1/search?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';
  const bodyFor = (query: string) => ({
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: '2.20240726.09.00',
        hl: 'en',
        gl: 'US',
        utcOffsetMinutes: 0,
      },
    },
    query,
  });
  const searchOne = async (query: string): Promise<ReturnType<typeof parseInnertubeVideos>> => {
    // Native HTTP first on Android: bypasses WebView CORS/origin blocks that
    // silently killed the keyless search inside the APK.
    const native = await nativePostJson<unknown>(endpoint, bodyFor(query), 6000);
    if (native) return parseInnertubeVideos(native);
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 8000);
      const onAbort = () => controller.abort();
      signal?.addEventListener('abort', onAbort, { once: true });
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyFor(query)),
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
  // All phrasings in parallel; candidates compete and the best-scoring wins.
  const settled = await Promise.allSettled(queries.map(searchOne));
  if (signal?.aborted) return null;
  const all = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const best = pickBestYouTubeVideo(all, track);
  return best ? { videoId: best.videoId, title: best.title, channel: best.channel } : null;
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
  const local = await findYouTubeMatchKeyless(track, signal);
  if (local?.videoId) {
    cacheVideoId(cacheKey, local.videoId, local.title || '');
    return local;
  }
  return remote;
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


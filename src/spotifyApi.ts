import type { Track } from './data';
import { apiUrl } from './apiBase';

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

/** Find the full-length YouTube video for a Spotify track. Result is cached per track ID to save API quota. */
export async function findYouTubeMatch(track: Track, signal?: AbortSignal): Promise<YouTubeMatch | null> {
  const cacheKey = track.spotifyId || `${track.title}::${track.artist}`;
  const cached = getCachedVideoId(cacheKey);
  if (cached) return { videoId: cached };
  const durationParam = track.duration ? `&duration=${Math.round(track.duration)}` : '';
  const result = await getJson<YouTubeMatch>(
    `/api/spotify/youtube-match?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}${durationParam}`,
    signal,
  );
  if (result?.videoId) {
    cacheVideoId(cacheKey, result.videoId, result.title || '');
  }
  return result;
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


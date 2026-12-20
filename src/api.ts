import { allFeaturedTracks, defaultCover, type Track } from './data';
import { expandRegionalSearchTerm } from './catalogExtras';
import { absoluteApiUrl, apiUrl, nativeGetJson } from './apiBase';
import { cloudBaseUrl } from './cloudAuth';
import { Capacitor, CapacitorHttp } from '@capacitor/core';

type ItunesSong = {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
  primaryGenreName?: string;
};

type OctaveSearchTrack = {
  id?: string | number;
  title?: string;
  artist?: { id?: string | number; name?: string } | string;
  album?: {
    id?: string | number;
    title?: string;
    cover_xl?: string;
    cover_big?: string;
    cover_medium?: string;
  };
  duration?: number;
  previewUrl?: string;
};

const CATALOG_CACHE_KEY = 'midnight-cached-catalog';

export const popularSearchQueries = [
  'Artcell Oniket Prantor',
  'Shironamhin Hashimukh',
  'Warfaze Purnota',
  'Espresso Sabrina Carpenter',
  'Blinding Lights The Weeknd',
  'Kesariya Arijit Singh',
  'Sairat Ajay Atul',
  'Gulabi Sadi Sanju Rathod',
  'BIRDS OF A FEATHER Billie Eilish',
  'Amake Amar Moto Anupam Roy',
];

function artwork(url?: string) {
  return url?.replace(/\d+x\d+(?:bb|sr)\.jpg/, '600x600bb.jpg') || '';
}

function normalize(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
}

function strictNormalize(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
}

export function isFullLengthStream(url?: string) {
  if (!url) return false;
  return url.includes('saavncdn.com') || url.includes('/api/fullmusic/stream') || url.startsWith('blob:');
}

/**
 * Duration proof that a resolved stream is the FULL song, not a 30-second
 * preview: candidates under 40s are previews; when the expected duration
 * is known the stream must cover at least 60% of it.
 */
export function isVerifiedFullDuration(candidateDuration?: number, expectedDuration?: number) {
  const a = Number(candidateDuration || 0);
  const b = Number(expectedDuration || 0);
  if (!a || a < 40) return false;
  if (b >= 90) return a >= b * 0.6;
  return a >= 45;
}

export function cleanFileTitle(raw: string) {
  return raw
    .replace(/^(?:y2mate\.com|spotidown\.com|spotifydown\.com|savefrom\.net|snapinsta)\s*[-_]+\s*/i, '')
    .replace(/^\d{1,3}\s*[._-]\s*/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s*(?:\((?:official|lyric|lyrics|audio|video|music video|visualizer|hd|hq|4k|live|remastered|slowed|reverb|\d+kbps)[^)]*\)|\[(?:official|lyric|lyrics|audio|video|music video|visualizer|hd|hq|4k|\d+kbps)[^\]]*\])\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function loadCachedCatalog(): Track[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(CATALOG_CACHE_KEY) || '[]');
    return Array.isArray(parsed) ? (parsed as Track[]) : [];
  } catch {
    return [];
  }
}

export function saveToCachedCatalog(tracks: Track[]) {
  if (!tracks.length) return;
  try {
    const existing = loadCachedCatalog();
    const map = new Map<string, Track>();
    for (const track of [...tracks, ...existing]) {
      const key = `${strictNormalize(track.title)}:${strictNormalize(track.artist)}`;
      const prev = map.get(key);
      if (!prev || (!isFullLengthStream(prev.previewUrl) && isFullLengthStream(track.previewUrl))) {
        map.set(key, track);
      }
      if (map.size >= 350) break;
    }
    localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify([...map.values()]));
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncDatabaseCatalog(): Promise<Track[]> {
  try {
    const response = await fetchWithTimeout('/api/fullmusic/db', undefined, 6000);
    if (!response.ok) return loadCachedCatalog();
    const data = (await response.json()) as { tracks?: Track[] };
    if (Array.isArray(data?.tracks) && data.tracks.length > 0) {
      const tracks = data.tracks.map((t) => ({ ...t, previewUrl: absoluteApiUrl(t.previewUrl) }));
      saveToCachedCatalog(tracks);
      return tracks;
    }
  } catch {
    // Ignore network error when offline
  }
  return loadCachedCatalog();
}

const searchMemoryCache = new Map<string, Track[]>();

/**
 * Strict verifier: is `candidate` really the same song as the requested
 * one? Scored title+artist match with a heavy penalty for cover /
 * karaoke / live / remix-style versions the user did not ask for, so a
 * different recording can never sneak in under this song's title. The
 * exported score also ranks candidates so the BEST match wins instead
 * of the first merely-passable one.
 */
function songMatchParts(candidate: { title: string; artist: string }, target: { title: string; artist: string }) {
  const norm = (v: string) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\b(?:feat|ft|featuring)\b[\s\S]*$/, ' ').replace(/\s+/g, ' ').trim();
  const tokenSim = (a: string, b: string) => {
    const setA = new Set(a.split(' ').filter(Boolean));
    const wordsB = b.split(' ').filter(Boolean);
    if (!setA.size || !wordsB.length) return 0;
    let hits = 0;
    for (const word of wordsB) if (setA.has(word)) hits++;
    return hits / Math.max(setA.size, wordsB.length);
  };
  const containSim = (a: string, b: string, minRatio: number) => {
    if (!a || !b) return 0;
    const short = a.length <= b.length ? a : b;
    const long = a.length <= b.length ? b : a;
    return long.includes(short) && short.length / long.length >= minRatio ? 0.85 : 0;
  };
  const cTitle = norm(candidate.title || '');
  const tTitle = norm(target.title || '');
  const cArtist = norm(candidate.artist || '');
  const tArtist = norm(target.artist || '');
  if (!tTitle || !cTitle) return { score: 0, titleSim: 0, artistSim: 0, hasTargetArtist: !!tArtist };
  const titleSim = cTitle === tTitle ? 1 : Math.max(tokenSim(cTitle, tTitle), containSim(cTitle, tTitle, 0.6));
  const artistSim = !tArtist ? 0.7 : (cArtist === tArtist ? 1 : Math.max(tokenSim(cArtist, tArtist), containSim(cArtist, tArtist, 0.5)));
  let score = 0.62 * titleSim + 0.38 * artistSim;
  const cRaw = (candidate.title || '').toLowerCase();
  const tRaw = (target.title || '').toLowerCase();
  for (const bad of ['karaoke', 'instrumental']) {
    if (cRaw.includes(bad) && !tRaw.includes(bad)) score -= 0.45;
  }
  for (const bad of ['cover', 'remix', 'unplugged', 'acoustic', 'lofi', 'lo-fi', 'sped up', 'slowed', 'reverb', 'nightcore', '8d', 'piano', 'guitar', 'flute', 'jukebox', 'bass boosted']) {
    if (cRaw.includes(bad) && !tRaw.includes(bad)) score -= 0.22;
  }
  if (/\blive\b/.test(cRaw) && !/\blive\b/.test(tRaw)) score -= 0.18;
  return { score: Math.max(0, Math.min(1, score)), titleSim, artistSim, hasTargetArtist: !!tArtist };
}

export function sameSongScore(candidate: { title: string; artist: string }, target: { title: string; artist: string }): number {
  return songMatchParts(candidate, target).score;
}

export function isLikelySameSong(candidate: Track, target: { title: string; artist: string }): boolean {
  const parts = songMatchParts(candidate, target);
  return parts.score >= 0.72 && parts.titleSim >= 0.5 && (!parts.hasTargetArtist || parts.artistSim >= 0.4);
}

async function fetchWithTimeout(url: string, signal?: AbortSignal, timeoutMs = 8000): Promise<Response> {
  const fullUrl = url.startsWith('/api/') ? apiUrl(url) : url;
  // Native (Android APK): go through CapacitorHttp FIRST. A plain WebView
  // fetch to the backend origin is cross-origin and gets CORS-blocked
  // (the legacy fullmusic/spotify functions send no CORS headers), which
  // silently killed every server lane in the APK and left only 30s
  // previews. Native HTTP bypasses CORS entirely; the result is wrapped
  // in a real Response so existing callers (.ok/.json()) keep working.
  try {
    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.request({
        url: fullUrl,
        method: 'GET',
        headers: { Accept: 'application/json' },
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
      });
      const status = Number(res?.status || 0);
      if (status > 0) {
        const bodyText = status === 204 || status === 304
          ? null
          : (typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? null));
        return new Response(bodyText, { status, headers: { 'Content-Type': 'application/json' } });
      }
    }
  } catch { /* fall through to fetch */ }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onOuterAbort = () => controller.abort();
  signal?.addEventListener('abort', onOuterAbort);
  try {
    return await fetch(fullUrl, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onOuterAbort);
  }
}

function isOneEditAway(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let edits = 0;
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < a.length || j < b.length) edits++;
  return edits <= 1;
}

export function scoreTrackForQuery(track: Track, rawQuery: string): number {
  const trimmed = rawQuery.trim();
  if (!trimmed) return 0;

  const qStrict = strictNormalize(trimmed);
  const qNorm = normalize(trimmed);
  const tokens = trimmed
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (!qStrict) return 0;

  const tStrict = strictNormalize(track.title);
  const tNorm = normalize(track.title);
  const aStrict = strictNormalize(track.artist);
  const aNorm = normalize(track.artist);
  const albNorm = normalize(track.album || '');

  const titleWords = track.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const artistWords = track.artist
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const wantsKaraoke = /karaoke|instrumental|ringtone|8bit/i.test(trimmed);
  const isCoverSpam = !wantsKaraoke && /karaoke|originallyperformed|inthestyleof|ringtone|lullaby|tributeto|demonstrationvocals/i.test(tStrict + aStrict + albNorm);

  let score = 0;

  // 1. Whole-phrase exact & prefix matches
  if (`${tNorm}${aNorm}` === qNorm || `${aNorm}${tNorm}` === qNorm || `${tStrict}${aStrict}` === qStrict) {
    score += 1200;
  } else if (tStrict === qStrict || (tNorm === qNorm && qNorm.length >= 2)) {
    score += 1000;
  } else if (aStrict === qStrict || (aNorm === qNorm && qNorm.length >= 2)) {
    score += 880;
  } else if (qNorm.length >= 2 && tNorm.startsWith(qNorm)) {
    score += 760;
  } else if (qNorm.length >= 2 && aNorm.startsWith(qNorm)) {
    score += 720;
  } else if (qNorm.length >= 3 && `${tNorm}${aNorm}`.includes(qNorm)) {
    score += 540;
  } else if (qNorm.length >= 3 && `${aNorm}${tNorm}`.includes(qNorm)) {
    score += 520;
  }

  // 2. Token-level matching (Spotify-style multi-word & typo tolerance)
  let matchedTokens = 0;
  let titleTokenHits = 0;
  let artistTokenHits = 0;

  for (const tok of tokens) {
    let tokScore = 0;
    if (titleWords.some((w) => w === tok)) {
      tokScore = 190;
      titleTokenHits++;
    } else if (artistWords.some((w) => w === tok)) {
      tokScore = 175;
      artistTokenHits++;
    } else if (titleWords.some((w) => w.startsWith(tok))) {
      tokScore = 140;
      titleTokenHits++;
    } else if (artistWords.some((w) => w.startsWith(tok))) {
      tokScore = 130;
      artistTokenHits++;
    } else if (tok.length >= 4 && titleWords.some((w) => w.length >= 4 && isOneEditAway(w, tok))) {
      tokScore = 105;
      titleTokenHits++;
    } else if (tok.length >= 4 && artistWords.some((w) => w.length >= 4 && isOneEditAway(w, tok))) {
      tokScore = 95;
      artistTokenHits++;
    } else if (tok.length >= 3 && tNorm.includes(tok)) {
      tokScore = 75;
      titleTokenHits++;
    } else if (tok.length >= 3 && aNorm.includes(tok)) {
      tokScore = 70;
      artistTokenHits++;
    } else if (tok.length >= 3 && albNorm.includes(tok)) {
      tokScore = 40;
    }

    if (tokScore > 0) {
      matchedTokens++;
      score += tokScore;
    }
  }

  if (tokens.length > 1 && matchedTokens === tokens.length) {
    score += 440;
    if (titleTokenHits > 0 && artistTokenHits > 0) {
      score += 260; // Query matched both song title AND artist name
    }
  } else if (tokens.length > 1 && matchedTokens < Math.ceil(tokens.length * 0.6)) {
    score -= 180;
  }

  if (score <= 0) return 0;

  if (isCoverSpam) score -= 900;

  // Prefer ORIGINAL studio versions: penalize remix/cover/live/foreign-version titles
  // unless the query itself explicitly asks for that kind of version.
  const wantsVersion = /remix|cover|live|acoustic|karaoke|nightcore|slowed|reverb|sped|8d|lofi|unplugged|version|remaster/i.test(trimmed);
  if (!wantsVersion) {
    const versionNoise = /remix|cover|live|acoustic|karaoke|nightcore|slowed|reverb|sped ?up|8d|lofi|unplugged|reprise|remaster(ed)?|re-recorded|from .+|male version|female version|bengali|bangla|hindi|marathi|tamil|telugu|punjabi|bhojpuri|odia|gujarati|kannada|malayalam/i;
    const noiseCount = (track.title.match(new RegExp(versionNoise.source, 'gi')) || []).length;
    score -= 240 * noiseCount;
    // Title base equals the query but carries extra version words (e.g. "X (NOTD Remix)") — penalize
    const baseOnly = strictNormalize(track.title.replace(/\s*[\(\[][^\)\]]*[\)\]]\s*/g, ' ').replace(/[-–—]\s*\S+\s*$/, ''));
    if (tStrict !== qStrict && baseOnly === qStrict) score -= 120;
  }

  if (isFullLengthStream(track.previewUrl)) score += 45;
  if (track.source === 'local') score += 55;
  if (track.image && track.image !== defaultCover) score += 12;

  return score;
}

export function searchOfflineCatalog(term: string, extraTracks: Track[] = []): Track[] {
  const trimmed = term.trim();
  const pool = [...extraTracks, ...allFeaturedTracks, ...loadCachedCatalog()];
  const unique = new Map<string, Track>();
  for (const item of pool) {
    const key = item.source === 'local' ? item.id : `${strictNormalize(item.title)}:${strictNormalize(item.artist)}`;
    const prev = unique.get(key);
    if (!prev || (!isFullLengthStream(prev.previewUrl) && isFullLengthStream(item.previewUrl))) {
      unique.set(key, item);
    }
  }
  const all = [...unique.values()];
  if (!trimmed) return all.slice(0, 36);

  return all
    .map((track) => ({ track, score: scoreTrackForQuery(track, trimmed) }))
    .filter((entry) => entry.score > 40)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.track);
}

export function getSearchSuggestions(query: string, extraTracks: Track[] = []): string[] {
  const trimmed = query.trim();
  if (!trimmed) return popularSearchQueries.slice(0, 8);
  const q = strictNormalize(trimmed);
  const candidates = new Set<string>();
  for (const preset of popularSearchQueries) {
    if (strictNormalize(preset).includes(q)) candidates.add(preset);
  }
  for (const track of [...extraTracks, ...allFeaturedTracks, ...loadCachedCatalog()]) {
    if (strictNormalize(track.title).includes(q) || strictNormalize(track.artist).includes(q)) {
      candidates.add(`${track.title} ${track.artist}`);
      candidates.add(track.artist);
    }
    if (candidates.size >= 8) break;
  }
  return [...candidates].slice(0, 8);
}

async function fetchFullMusicOnce(term: string, signal?: AbortSignal): Promise<Track[]> {
  try {
    const params = new URLSearchParams({ q: term, limit: '24' });
    const response = await fetchWithTimeout(`/api/fullmusic/search?${params}`, signal);
    const contentType = response.headers.get('content-type') || '';
    if (response.ok && contentType.includes('application/json')) {
      const data = (await response.json()) as { results?: Track[] };
      if (Array.isArray(data?.results) && data.results.length > 0) {
        return data.results.map((t) => ({ ...t, previewUrl: absoluteApiUrl(t.previewUrl) }));
      }
    }
  } catch {
    if (signal?.aborted) return [];
  }

  // Both public full-stream sources run IN PARALLEL and their results merge.
  // (Previously a saavn.dev error returned [] instantly and the official
  // JioSaavn fallback was never tried — one flaky source killed the hunt.)
  // Native HTTP goes first on Android so CORS/origin blocks cannot stop it.
  const merged: Track[] = [];
  const seen = new Set<string>();
  const pushAll = (list: Track[]) => {
    for (const t of list) {
      const key = t.previewUrl || t.id;
      if (t.previewUrl && !seen.has(key)) { seen.add(key); merged.push(t); }
    }
  };
  const decodeEntities = (v: unknown) => String(v ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;|&#x27;/g, "'")
    .replace(/&amp;/g, '&');

  const fromSaavnDev = async (): Promise<Track[]> => {
    const url = `https://saavn.dev/api/search/songs?query=${encodeURIComponent(term)}&limit=20`;
    type SaavnResp = {
      data?: {
        results?: {
          id?: string; name?: string; duration?: number;
          album?: { name?: string };
          artists?: { primary?: { name?: string }[] };
          image?: { url?: string }[];
          downloadUrl?: { quality?: string; url?: string }[];
        }[];
      };
    };
    let json: SaavnResp | null = await nativeGetJson<SaavnResp>(url, 7000);
    if (!json) {
      const res = await fetchWithTimeout(url, signal, 7000);
      if (!res.ok) return [];
      json = (await res.json().catch(() => null)) as SaavnResp | null;
    }
    const list = json?.data?.results || [];
    return list
      .map((item): Track | null => {
        const dl = item.downloadUrl?.find((d) => d.quality === '320kbps') || item.downloadUrl?.[item.downloadUrl.length - 1];
        if (!item.id || !item.name || !dl?.url) return null;
        const art = item.image?.[item.image.length - 1]?.url || defaultCover;
        const artistName = item.artists?.primary?.map((a) => a.name).filter(Boolean).join(', ') || 'Unknown Artist';
        return {
          id: `saavn-${item.id}`,
          title: decodeEntities(item.name),
          artist: decodeEntities(artistName),
          album: decodeEntities(item.album?.name || item.name),
          image: art,
          previewUrl: dl.url,
          duration: Number(item.duration) || 200,
        };
      })
      .filter((t): t is Track => Boolean(t));
  };

  const fromOfficialSaavn = async (): Promise<Track[]> => {
    const params = new URLSearchParams({
      __call: 'search.getResults',
      q: term,
      _format: 'json',
      _marker: '0',
      api_version: '6',
    });
    const url = `https://www.jiosaavn.com/api.php?${params.toString()}`;
    type OfficialResp = { results?: Record<string, unknown>[] };
    let json: OfficialResp | null = await nativeGetJson<OfficialResp>(url, 7000);
    if (!json) {
      const res = await fetchWithTimeout(url, signal, 7000);
      if (!res.ok) return [];
      json = (await res.json().catch(() => null)) as OfficialResp | null;
    }
    return (json?.results || [])
      .map((item): Track | null => {
        const url2 = typeof item.media_url === 'string' ? item.media_url : '';
        const title = decodeEntities(item.title || item.name);
        if (!url2.startsWith('http') || !title) return null;
        const artist = decodeEntities(item.primary_artists || item.singers || item.subtitle) || 'Unknown Artist';
        const image = decodeEntities(item.image).replace(/150x150/g, '500x500');
        const songId = String(item.id || '');
        return {
          id: songId ? `saavn-${songId}` : `saavn-${albumFallbackKey(title, artist)}`,
          title,
          artist,
          album: decodeEntities(item.album),
          image: image || defaultCover,
          previewUrl: url2,
          duration: Number(item.duration) || undefined,
        };
      })
      .filter((song): song is Track => Boolean(song));
  };

  const [devResult, officialResult] = await Promise.allSettled([fromSaavnDev(), fromOfficialSaavn()]);
  if (devResult.status === 'fulfilled') pushAll(devResult.value);
  if (officialResult.status === 'fulfilled') pushAll(officialResult.value);
  return merged;
}

function albumFallbackKey(title: string, artist: string): string {
  return `${title}:${artist}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48);
}

async function fetchFullMusicTracks(term: string, signal?: AbortSignal): Promise<Track[]> {
  const variants = [...new Set([term, cleanFileTitle(term).trim()].filter(Boolean))];
  for (const variant of variants) {
    const results = await fetchFullMusicOnce(variant, signal);
    if (results.length > 0) return results;
    if (signal?.aborted) return [];
  }
  return [];
}

export async function findAnyStreamFallback(track: Track): Promise<string | undefined> {
  // Absolute last resort: iTunes 30s previews (CORS-enabled, works without any backend)
  try {
    const params = new URLSearchParams({ term: `${track.title} ${track.artist}`.trim(), media: 'music', entity: 'song', limit: '6' });
    const res = await fetchWithTimeout(`https://itunes.apple.com/search?${params}`, undefined, 7000);
    if (res.ok) {
      const data = (await res.json()) as { results?: { trackName?: string; artistName?: string; previewUrl?: string }[] };
      const results = (data.results || []).filter((song) => song.previewUrl);
      const verified = results.filter((song) => isLikelySameSong(
        { id: '', title: song.trackName || '', artist: song.artistName || '', image: '' },
        track,
      ));
      const match = verified[0];
      return match?.previewUrl;
    }
  } catch {
    // Ignore preview lookup errors
  }
  return undefined;
}

async function fetchItunesTracks(term: string, signal?: AbortSignal, country = 'US'): Promise<Track[]> {
  const params = new URLSearchParams({ term, media: 'music', entity: 'song', limit: '24', country });
  const response = await fetch(`https://itunes.apple.com/search?${params}`, { signal });
  if (!response.ok) return [];
  const data = (await response.json()) as { results?: ItunesSong[] };
  return (data.results || [])
    .filter((song) => song.trackId && song.trackName && song.artistName)
    .map((song) => ({
      id: `itunes-${song.trackId}`,
      title: song.trackName!,
      artist: song.artistName!,
      album: song.collectionName || '',
      image: artwork(song.artworkUrl100) || defaultCover,
      previewUrl: undefined,
      duration: song.trackTimeMillis ? Math.round(song.trackTimeMillis / 1000) : undefined,
      genre: song.primaryGenreName,
    }));
}

async function fetchOctaveCatalogTracks(term: string, signal?: AbortSignal): Promise<Track[]> {
  const params = new URLSearchParams({ query: term, limit: '20' });
  const effectiveSignal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(3500) : signal;
  const response = await fetch(`https://api.octavestreaming.com/api/search/tracks?${params}`, { signal: effectiveSignal });
  if (!response.ok) return [];
  const data = (await response.json()) as { results?: OctaveSearchTrack[] };
  return (data.results || [])
    .filter((song) => song.id && song.title)
    .map((song) => {
      const artistName = typeof song.artist === 'string' ? song.artist : song.artist?.name || 'Unknown Artist';
      const cover = song.album?.cover_xl || song.album?.cover_big || song.album?.cover_medium || defaultCover;
      return {
        id: `dz-${song.id}`,
        title: song.title!,
        artist: artistName,
        album: song.album?.title || song.title || '',
        image: cover,
        previewUrl: undefined,
        duration: typeof song.duration === 'number' && song.duration > 0 ? Math.round(song.duration) : undefined,
      };
    });
}

function mergeAndRankTracks(term: string, batches: Track[][]): Track[] {
  const merged = new Map<string, Track>();
  for (const list of batches) {
    for (const track of list) {
      const key = track.source === 'local' ? track.id : `${normalize(track.title)}:${normalize(track.artist)}`;
      const prev = merged.get(key);
      if (!prev) {
        merged.set(key, track);
      } else {
        const preferNewStream = !isFullLengthStream(prev.previewUrl) && isFullLengthStream(track.previewUrl);
        const preferNewArt = (!prev.image || prev.image === defaultCover) && track.image && track.image !== defaultCover;
        merged.set(key, {
          ...prev,
          previewUrl: preferNewStream ? track.previewUrl : prev.previewUrl || track.previewUrl,
          duration: preferNewStream ? track.duration || prev.duration : prev.duration || track.duration,
          image: preferNewArt ? track.image : prev.image,
          album: prev.album || track.album,
          genre: prev.genre || track.genre,
        });
      }
    }
  }

  const scored = [...merged.values()]
    .map((track, idx) => ({
      track,
      score: scoreTrackForQuery(track, term) + (isFullLengthStream(track.previewUrl) ? 220 : 0) - idx * 0.4,
    }))
    .sort((a, b) => b.score - a.score);

  const relevant = scored.filter((entry) => entry.score >= 70);
  // Native-script (Bengali/Hindi) titles score lower on transliterated queries —
  // keep the full ranked pool whenever the strict gate is thin so the RIGHT song survives.
  const finalPool = relevant.length >= 3 ? relevant : scored.slice(0, 24);
  return finalPool.map((entry) => entry.track).slice(0, 48);
}

export async function searchSongs(
  term: string,
  signal?: AbortSignal,
  country = 'US',
  extraTracks: Track[] = [],
  forceOffline = false,
  onProgress?: (partial: Track[]) => void,
): Promise<Track[]> {
  const offlineMatches = searchOfflineCatalog(term, extraTracks);
  if (forceOffline) {
    return offlineMatches;
  }

  const expanded = expandRegionalSearchTerm(term);
  const effectiveTerm = expanded.primary;
  const effectiveCountry = country !== 'US' ? country : expanded.country;

  const memKey = `${strictNormalize(term)}:${effectiveCountry}`;
  const memCached = searchMemoryCache.get(memKey);
  if (memCached && memCached.length > 0 && extraTracks.length === 0) {
    onProgress?.(memCached);
    return memCached;
  }

  const localMatches = offlineMatches.filter((t) => t.source === 'local');
  let fullTracks: Track[] = [];
  let itunesTracks: Track[] = [];
  let octaveTracks: Track[] = [];

  const rankTerm = expanded.secondary ? term : effectiveTerm;

  const emitProgress = () => {
    if (signal?.aborted || !onProgress) return;
    const partial = mergeAndRankTracks(rankTerm, [localMatches, fullTracks, itunesTracks, octaveTracks, offlineMatches]);
    if (partial.length > 0) onProgress(partial);
  };

  const pFull = fetchFullMusicTracks(effectiveTerm, signal)
    .then((res) => {
      fullTracks = res;
      emitProgress();
      return res;
    })
    .catch(() => [] as Track[]);

  const pItunes = fetchItunesTracks(term, signal, effectiveCountry)
    .then((res) => {
      itunesTracks = res;
      emitProgress();
      return res;
    })
    .catch(() => [] as Track[]);

  const pOctave = fetchOctaveCatalogTracks(term, signal)
    .then((res) => {
      octaveTracks = res;
      emitProgress();
      return res;
    })
    .catch(() => [] as Track[]);

  await Promise.all([pFull, pItunes, pOctave]);
  if (signal?.aborted) return [];

  const sorted = mergeAndRankTracks(rankTerm, [localMatches, fullTracks, itunesTracks, octaveTracks, offlineMatches]);
  if (sorted.length > 0) {
    searchMemoryCache.set(memKey, sorted);
    saveToCachedCatalog(sorted);
  }
  return sorted;
}


type SaavnMirrorItem = {
  name?: string;
  title?: string;
  duration?: number;
  artists?: { primary?: { name?: string }[] };
  primaryArtists?: (string | { name?: string })[];
  artist?: string;
  downloadUrl?: { quality?: string; url?: string }[];
  image?: string | { url?: string }[];
};

async function fetchJsonAny(url: string): Promise<unknown> {
  const native = await nativeGetJson<unknown>(url, 8000).catch(() => null);
  if (native) return native;
  try {
    const res = await fetch(url);
    if (res.ok) return await res.json();
  } catch { /* ignore */ }
  return null;
}

/**
 * Device-direct JioSaavn mirror lane: searches the public Saavn mirrors
 * straight from the phone (native HTTP in the APK), so full songs play
 * even before the Netlify backend is redeployed with the new resolver.
 * Only a title/artist match whose duration proves it is the full song
 * (not a 30-second preview) is accepted.
 */
async function resolveViaSaavnMirrors(track: Track, bitrate: '128' | '320') {
  const query = `${track.title} ${track.artist}`.trim();
  const bases = ['https://jiosaavn-api-priv.vercel.app', 'https://saavn.dev'];
  const settled = await Promise.allSettled(bases.map(async (base) => {
    const data = (await fetchJsonAny(`${base}/api/search/songs?query=${encodeURIComponent(query)}&page=1&limit=10`)) as { results?: SaavnMirrorItem[] } | null;
    const items = Array.isArray(data?.results) ? data.results : [];
    const candidates: { url: string; duration: number; image?: string; scoreTrack: Track }[] = [];
    for (const item of items) {
      const title = item?.name || item?.title || '';
      const primary = item?.artists?.primary || [];
      const artist = primary.map((a) => a?.name || '').filter(Boolean).join(', ')
        || (Array.isArray(item?.primaryArtists) ? item.primaryArtists.map((a) => (typeof a === 'string' ? a : a?.name || '')).filter(Boolean).join(', ') : '')
        || item?.artist || '';
      const downloads = Array.isArray(item?.downloadUrl) ? item.downloadUrl : [];
      const wanted = bitrate === '128' ? '128' : '320';
      const pick = downloads.find((d) => String(d?.quality || '').includes(wanted))
        || downloads.find((d) => String(d?.quality || '').includes('320'))
        || downloads[downloads.length - 1];
      const url = pick?.url && !String(pick.url).includes('encrypted') ? String(pick.url) : '';
      const duration = Number(item?.duration || 0) || 0;
      const imageRaw = item?.image;
      const image = Array.isArray(imageRaw) ? imageRaw[imageRaw.length - 1]?.url : imageRaw;
      if (!title || !url) continue;
      candidates.push({ url, duration, image, scoreTrack: { ...track, title, artist, duration } });
    }
    const verified = candidates
      .filter((c) => isLikelySameSong(c.scoreTrack, track) && isVerifiedFullDuration(c.duration, track.duration))
      .sort((a, b) => (sameSongScore(b.scoreTrack, track) - sameSongScore(a.scoreTrack, track)) || (Math.abs((a.duration || 0) - (track.duration || 0)) - Math.abs((b.duration || 0) - (track.duration || 0))));
    return verified[0] || null;
  }));
  for (const entry of settled) {
    if (entry.status === 'fulfilled' && entry.value) {
      const hit = entry.value;
      return {
        url: hit.url,
        duration: hit.duration || track.duration,
        image: track.image && track.image !== defaultCover ? track.image : (hit.image || track.image),
        full: true,
        source: 'jiosaavn-mirror',
      };
    }
  }
  return null;
}


const SAAVN_WEB_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  'X-Forwarded-For': '49.36.128.1',
};

async function nativeGetWithHeaders(url: string, headers: Record<string, string>, timeoutMs = 8000): Promise<unknown> {
  try {
    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.request({
        url, method: 'GET',
        headers: { Accept: 'application/json', ...headers },
        connectTimeout: timeoutMs, readTimeout: timeoutMs,
      });
      if (res && res.status >= 200 && res.status < 300) {
        return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
      }
      return null;
    }
  } catch { /* fall through to fetch */ }
  try {
    const r = await fetch(url, { headers });
    if (r.ok) return await r.json();
  } catch { /* ignore */ }
  return null;
}

type SaavnOfficialItem = {
  id?: string;
  title?: string;
  subtitle?: string;
  image?: string | { url?: string }[];
  more_info?: {
    encrypted_media_url?: string;
    duration?: string | number;
    album?: string;
    artistMap?: { primary_artists?: { name?: string }[] };
  };
};

/**
 * On-device copy of the server lane: JioSaavn's official web API
 * (search + auth token) called straight from the phone with native HTTP,
 * so the 320kbps CDN file arrives even when the Netlify backend has not
 * been redeployed yet. Same acceptance rules as the server: title/artist
 * must match and duration must prove it is not a 30s preview.
 */
async function resolveViaSaavnOfficial(track: Track, bitrate: '128' | '320') {
  const queries = [...new Set([`${track.title} ${track.artist}`.trim(), track.title].filter(Boolean))];
  const settled = await Promise.allSettled(queries.map(async (q) => {
    const searchUrl = `https://www.jiosaavn.com/api.php?p=1&q=${encodeURIComponent(q)}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=24&__call=search.getResults`;
    const data = (await nativeGetWithHeaders(searchUrl, SAAVN_WEB_HEADERS)) as { results?: SaavnOfficialItem[] } | null;
    const items = Array.isArray(data?.results) ? data.results : [];
    const candidates: { item: SaavnOfficialItem; duration: number; scoreTrack: Track }[] = [];
    for (const item of items) {
      const encrypted = item?.more_info?.encrypted_media_url;
      const title = item?.title || '';
      if (!encrypted || !title) continue;
      const primary = item.more_info?.artistMap?.primary_artists || [];
      const artist = primary.map((a) => a?.name || '').filter(Boolean).join(', ')
        || String(item.subtitle || '').split(' - ')[0].trim();
      const duration = Number(item.more_info?.duration || 0) || 0;
      candidates.push({ item, duration, scoreTrack: { ...track, title, artist, duration } });
    }
    return candidates.filter((c) => isLikelySameSong(c.scoreTrack, track) && isVerifiedFullDuration(c.duration, track.duration));
  }));
  const verifiedList: { item: SaavnOfficialItem; duration: number; scoreTrack: Track }[] = [];
  for (const entry of settled) {
    if (entry.status === 'fulfilled') verifiedList.push(...entry.value);
  }
  verifiedList.sort((a, b) => (sameSongScore(b.scoreTrack, track) - sameSongScore(a.scoreTrack, track)) || (Math.abs((a.duration || 0) - (track.duration || 0)) - Math.abs((b.duration || 0) - (track.duration || 0))));
  const seen = new Set<string>();
  for (const cand of verifiedList) {
    const songId = cand.item.id || '';
    if (songId && seen.has(songId)) continue;
    if (songId) seen.add(songId);
    try {
      const encrypted = cand.item.more_info!.encrypted_media_url!;
      const tokenUrl = `https://www.jiosaavn.com/api.php?__call=song.generateAuthToken&url=${encodeURIComponent(encrypted)}&bitrate=${bitrate === '128' ? '128' : '320'}&api_version=4&_format=json&ctx=web6dot0&_marker=0`;
      const tokenData = (await nativeGetWithHeaders(tokenUrl, SAAVN_WEB_HEADERS)) as { auth_url?: string } | null;
      const raw = tokenData?.auth_url;
      if (!raw) continue;
      const url = raw.split('?')[0].replace('web.saavncdn.com', 'aac.saavncdn.com');
      if (!url.startsWith('http')) continue;
      const imageRaw = cand.item.image;
      const image = Array.isArray(imageRaw) ? imageRaw[imageRaw.length - 1]?.url : imageRaw;
      return {
        url,
        duration: cand.duration || track.duration,
        image: track.image && track.image !== defaultCover ? track.image : (image || track.image),
        full: true,
        source: 'jiosaavn-official',
      };
    } catch { /* try next candidate */ }
  }
  return null;
}

export async function resolveFullTrackStream(
  track: Track,
  bitrate: '128' | '320' = '320',
): Promise<{ url?: string; duration?: number; image?: string; full?: boolean; source?: string }> {
  if (track.previewUrl && track.previewUrl.includes('saavncdn.com')) {
    const adjustedUrl = bitrate === '128'
      ? track.previewUrl.replace('_320.mp4', '_160.mp4')
      : track.previewUrl.replace('_160.mp4', '_320.mp4');
    return { url: adjustedUrl, duration: track.duration, image: track.image, full: true, source: 'jiosaavn' };
  }
  if (track.previewUrl && track.previewUrl.includes('/api/fullmusic/stream')) {
    const hasBitrate = track.previewUrl.includes('bitrate=');
    const streamUrl = hasBitrate ? track.previewUrl : `${track.previewUrl}&bitrate=${bitrate}`;
    return { url: absoluteApiUrl(streamUrl), duration: track.duration, image: track.image, full: true, source: 'fullmusic' };
  }
  // Strong server lane FIRST: the multi-source resolver on the deployed
  // backend (JioSaavn + YouTube Innertube + Piped/Invidious mirrors). It
  // only returns streams whose title/artist match AND whose duration
  // proves they are not 30-second previews, so a wrong/preview stream can
  // never win here. Direct function path keeps it working on Netlify Drop
  // deploys where /api/* redirects are ignored.
  try {
    const strongParams = new URLSearchParams({
      title: track.title,
      artist: track.artist,
      bitrate,
      ...(track.duration ? { duration: String(Math.round(track.duration)) } : {}),
    });
    const strongRes = await fetchWithTimeout(`${cloudBaseUrl()}/.netlify/functions/resolve-track?${strongParams}`, undefined, 14000);
    if (strongRes.ok) {
      const strong = (await strongRes.json().catch(() => null)) as { verified?: boolean; url?: string; duration?: number; source?: string; image?: string | null } | null;
      if (strong?.verified && strong.url) {
        return {
          url: strong.url,
          duration: strong.duration || track.duration,
          image: track.image && track.image !== defaultCover ? track.image : (strong.image || track.image),
          full: true,
          source: strong.source,
        };
      }
    }
  } catch {
    // Fall through to the legacy backend/catalog lanes below
  }
  // Device-direct JioSaavn mirror lane (no backend needed).
  try {
    const mirrorHit = await resolveViaSaavnMirrors(track, bitrate);
    if (mirrorHit) return mirrorHit;
  } catch { /* fall through */ }
  // On-device official JioSaavn lane (search + token from the phone itself).
  try {
    const officialHit = await resolveViaSaavnOfficial(track, bitrate);
    if (officialHit) return officialHit;
  } catch { /* fall through */ }
  try {
    const params = new URLSearchParams({ title: track.title, artist: track.artist, bitrate });
    const response = await fetchWithTimeout(`/api/fullmusic/resolve?${params}`);
    if (response.ok) {
      const data = (await response.json()) as { track?: Track | null };
      if (data?.track?.previewUrl && isLikelySameSong(data.track, track)) {
        const resolvedTrack = { ...data.track, previewUrl: absoluteApiUrl(data.track.previewUrl) };
        saveToCachedCatalog([resolvedTrack]);
        return {
          url: resolvedTrack.previewUrl,
          duration: data.track.duration || track.duration,
          image: track.image && track.image !== defaultCover ? track.image : data.track.image,
          full: isFullLengthStream(resolvedTrack.previewUrl) || isVerifiedFullDuration(data.track.duration, track.duration),
        };
      }
    }
  } catch {
    // Fall back to catalog search below
  }
  // Catalog hunt across several phrasings. CRITICAL: only a verified
  // title+artist match may replace the requested song's stream - handing
  // back an unverified result plays somebody else's song under this
  // song's title/artwork.
  const queries = [...new Set(
    [`${track.title} ${track.artist}`, track.title, `${track.artist} ${track.title}`, `${cleanFileTitle(track.title)} ${track.artist}`, `${cleanFileTitle(track.title)} ${cleanFileTitle(track.artist)}`]
      .map((q) => q.trim())
      .filter(Boolean),
  )];
  const durationCompatible = (candidate: Track) => {
    const a = candidate.duration || 0;
    const b = track.duration || 0;
    if (a < 30 || b < 30) return true;
    const diff = Math.abs(a - b);
    return diff <= 20 || diff <= b * 0.12;
  };
  const durationGap = (candidate: Track) => {
    const a = candidate.duration || 0;
    const b = track.duration || 0;
    return a > 0 && b > 0 ? Math.abs(a - b) : 9999;
  };
  for (const query of queries) {
    const results = await fetchFullMusicTracks(query).catch(() => [] as Track[]);
    const verified = results
      .filter((song) => isFullLengthStream(song.previewUrl) && isLikelySameSong(song, track) && durationCompatible(song))
      .sort((x, y) => (sameSongScore(y, track) - sameSongScore(x, track)) || (durationGap(x) - durationGap(y)));
    if (verified[0]?.previewUrl) {
      return {
        url: absoluteApiUrl(verified[0].previewUrl),
        duration: verified[0].duration || track.duration,
        image: track.image && track.image !== defaultCover ? track.image : verified[0].image,
        full: true,
      };
    }
  }
  // No verified full-length stream: keep the requested song's own preview
  // (correct song) instead of gambling on an unverified match.
  return { url: absoluteApiUrl(track.previewUrl), duration: track.duration, image: track.image, full: false };
}

export async function findPreview(track: Track): Promise<string | undefined> {
  const resolved = await resolveFullTrackStream(track);
  return resolved.url;
}

export async function lookupTrackMetadata(title: string, artist?: string, rawFileName?: string): Promise<Partial<Track> | null> {
  const cleanedTitle = cleanFileTitle(title);
  const cleanedArtist = artist && artist !== 'Unknown Artist' ? cleanFileTitle(artist) : '';
  const query = cleanedArtist ? `${cleanedArtist} ${cleanedTitle}` : cleanedTitle || cleanFileTitle(rawFileName || '');
  if (!query.trim()) return null;

  try {
    const results = await searchSongs(query);
    if (!results.length) return null;
    const strictTitle = strictNormalize(cleanedTitle);
    const normTitle = normalize(cleanedTitle);
    const normArtist = normalize(cleanedArtist);
    const exactStrict = results.find((song) => {
      const sStrict = strictNormalize(song.title);
      const sArtist = normalize(song.artist);
      if (strictTitle && normArtist) {
        return (sStrict === strictTitle && sArtist.includes(normArtist))
          || (sStrict === normArtist && sArtist.includes(strictTitle));
      }
      return strictTitle ? sStrict === strictTitle : false;
    });
    const best = exactStrict || results.find((song) => {
      const sTitle = normalize(song.title);
      const sArtist = normalize(song.artist);
      if (normTitle && normArtist) {
        return (sTitle === normTitle && sArtist.includes(normArtist))
          || (sTitle === normArtist && sArtist.includes(normTitle));
      }
      return normTitle ? sTitle === normTitle || sTitle.includes(normTitle) || normTitle.includes(sTitle) : false;
    }) || null;

    if (!best) return null;
    return {
      title: best.title,
      artist: best.artist,
      album: best.album,
      image: best.image,
      duration: best.duration,
      genre: best.genre,
      previewUrl: best.previewUrl,
    };
  } catch {
    return null;
  }
}

export type CountryOption = {
  code: string;
  name: string;
  flagSvg: string;
  queries: string[];
};

function svgUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const COUNTRY_OPTIONS: CountryOption[] = [
  {
    code: 'BD',
    name: 'Bangladesh',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#006a4e"/><circle cx="10.8" cy="8" r="4.6" fill="#f42a41"/></svg>'),
    queries: ['Artcell', 'Warfaze', 'Shironamhin', 'Aurthohin', 'Fossils', 'Nemesis', 'Chirkutt', 'Tahsan'],
  },
  {
    code: 'IN',
    name: 'India',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#fff"/><rect width="24" height="5.33" fill="#ff9933"/><rect y="10.67" width="24" height="5.33" fill="#138808"/><circle cx="12" cy="8" r="2.1" fill="none" stroke="#000080" stroke-width="1"/></svg>'),
    queries: ['Arijit Singh', 'Ajay Atul', 'Pritam', 'Shreya Ghoshal', 'A R Rahman', 'Anirudh Ravichander', 'Diljit Dosanjh', 'Sanju Rathod'],
  },
  {
    code: 'US',
    name: 'United States',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#b22234"/><path d="M0 2.5h24M0 5.5h24M0 8.5h24M0 11.5h24M0 14.5h24" stroke="#fff" stroke-width="1.3"/><rect width="10.5" height="8.5" fill="#3c3b6e"/></svg>'),
    queries: ['Kendrick Lamar', 'Sabrina Carpenter', 'The Weeknd', 'Billie Eilish'],
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#012169"/><path d="M0 0l24 16M24 0L0 16" stroke="#fff" stroke-width="2.6"/><path d="M12 0v16M0 8h24" stroke="#fff" stroke-width="4.2"/><path d="M12 0v16M0 8h24" stroke="#c8102e" stroke-width="2.4"/></svg>'),
    queries: ['Ed Sheeran', 'Dua Lipa', 'Coldplay', 'Adele'],
  },
  {
    code: 'PK',
    name: 'Pakistan',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#01411c"/><rect width="5.5" height="16" fill="#fff"/><circle cx="14.2" cy="8" r="4.1" fill="#fff"/><circle cx="15.3" cy="7.2" r="3.6" fill="#01411c"/></svg>'),
    queries: ['Atif Aslam', 'Ali Sethi', 'Hasan Raheem', 'Kaifi Khalil'],
  },
  {
    code: 'KR',
    name: 'South Korea',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#fff"/><circle cx="12" cy="8" r="3.8" fill="#cd2e3a"/><path d="M8.2 8a3.8 3.8 0 0 0 7.6 0 1.9 1.9 0 0 0-3.8 0 1.9 1.9 0 0 1-3.8 0z" fill="#0047a0"/></svg>'),
    queries: ['Jungkook', 'ROSÉ', 'NewJeans', 'BTS'],
  },
  {
    code: 'CA',
    name: 'Canada',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#fff"/><rect width="6" height="16" fill="#ff0000"/><rect x="18" width="6" height="16" fill="#ff0000"/><path d="M12 3.5l1.6 3.5 2.4-.6-1.4 3.1h-5.2L8 6.4l2.4.6z" fill="#ff0000"/></svg>'),
    queries: ['The Weeknd', 'Drake', 'Justin Bieber', 'Shawn Mendes'],
  },
  {
    code: 'AU',
    name: 'Australia',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#00008b"/><rect width="10" height="8" fill="#012169"/><path d="M0 0l10 8M10 0L0 8" stroke="#fff" stroke-width="1.4"/><path d="M5 0v8M0 4h10" stroke="#fff" stroke-width="2.2"/><path d="M5 0v8M0 4h10" stroke="#c8102e" stroke-width="1.2"/><circle cx="18" cy="5" r="1.1" fill="#fff"/><circle cx="16" cy="11" r="1.2" fill="#fff"/><circle cx="20" cy="9" r="1" fill="#fff"/></svg>'),
    queries: ['Sia', 'Tame Impala', 'The Kid LAROI', 'Troye Sivan'],
  },
  {
    code: 'AE',
    name: 'UAE',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="5.33" fill="#00732f"/><rect y="5.33" width="24" height="5.33" fill="#fff"/><rect y="10.67" width="24" height="5.33" fill="#000"/><rect width="6.5" height="16" fill="#ff0000"/></svg>'),
    queries: ['Amr Diab', 'Nancy Ajram', 'Hussain Al Jassmi', 'Saad Lamjarred'],
  },
  {
    code: 'SA',
    name: 'Saudi Arabia',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#006c35"/><rect x="6" y="10.5" width="12" height="1.5" rx=".7" fill="#fff"/><path d="M7 7.5h10" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>'),
    queries: ['Abdul Majeed Abdullah', 'Mohammed Abdu', 'Rashed Al-Majed', 'Assala'],
  },
  {
    code: 'JP',
    name: 'Japan',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#fff"/><circle cx="12" cy="8" r="4.5" fill="#bc002d"/></svg>'),
    queries: ['YOASOBI', 'Kenshi Yonezu', 'Fujii Kaze', 'Ado'],
  },
  {
    code: 'BR',
    name: 'Brazil',
    flagSvg: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#009c3b"/><polygon points="12,2.2 21.2,8 12,13.8 2.8,8" fill="#ffdf00"/><circle cx="12" cy="8" r="3.2" fill="#002776"/></svg>'),
    queries: ['Anitta', 'Alok', 'Marília Mendonça', 'Gusttavo Lima'],
  },
];

const regionalCache = new Map<string, Track[]>();

export async function fetchRegionalSongs(countryCode: string, signal?: AbortSignal): Promise<Track[]> {
  const cached = regionalCache.get(countryCode);
  if (cached && cached.length > 0) return cached;

  const option = COUNTRY_OPTIONS.find((item) => item.code === countryCode) || COUNTRY_OPTIONS[0];
  const batches = await Promise.allSettled(
    option.queries.map((q) => fetchFullMusicTracks(q, signal)),
  );
  if (signal?.aborted) return [];

  const merged = new Map<string, Track>();
  const lists = batches
    .filter((b): b is PromiseFulfilledResult<Track[]> => b.status === 'fulfilled')
    .map((b) => b.value);

  const maxLen = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < maxLen; i++) {
    for (const list of lists) {
      const track = list[i];
      if (!track) continue;
      const key = `${normalize(track.title)}:${normalize(track.artist)}`;
      if (!merged.has(key)) merged.set(key, track);
    }
  }

  if (merged.size < 8) {
    const fallback = await searchSongs(option.queries[0], signal, option.code).catch(() => []);
    for (const track of fallback) {
      const key = `${normalize(track.title)}:${normalize(track.artist)}`;
      if (!merged.has(key)) merged.set(key, track);
    }
  }

  const results = [...merged.values()].slice(0, 24);
  if (results.length > 0) {
    regionalCache.set(countryCode, results);
    saveToCachedCatalog(results);
  }
  return results;
}

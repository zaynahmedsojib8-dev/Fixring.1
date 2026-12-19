import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

// Hybrid Spotify + YouTube engine for the dev server.
// The handler is loaded lazily at runtime (non-analyzable specifier) so `vite build`
// can NEVER fail because of the functions directory — missing file just disables the route.
type ServerlessHandler = (event: unknown) => Promise<{ statusCode?: number; headers?: Record<string, string>; body?: string }>;
let spotifyServerlessHandler: ServerlessHandler | null = null;
async function loadSpotifyHandler(): Promise<ServerlessHandler | null> {
  if (spotifyServerlessHandler) return spotifyServerlessHandler;
  try {
    const mod = (await import(/* @vite-ignore */ new URL('./netlify/functions/spotify.mjs', import.meta.url).href)) as { handler?: ServerlessHandler };
    spotifyServerlessHandler = mod.handler || null;
  } catch {
    spotifyServerlessHandler = null;
  }
  return spotifyServerlessHandler;
}

type DbTrack = {
  id: string;
  title: string;
  artist: string;
  album: string;
  image: string;
  previewUrl: string;
  duration: number;
  genre?: string;
};

type SaavnRawItem = {
  id?: string;
  title?: string;
  subtitle?: string;
  image?: string;
  language?: string;
  more_info?: {
    album?: string;
    duration?: string | number;
    encrypted_media_url?: string;
    artistMap?: {
      primary_artists?: { name?: string }[];
      artists?: { name?: string }[];
    };
  };
};

type MiddlewareReq = {
  url?: string;
  method?: string;
  on?: (event: string, cb: (chunk?: Uint8Array) => void) => void;
};
type MiddlewareRes = {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string | Uint8Array) => void;
};

const SAAVN_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  'X-Forwarded-For': '49.36.128.1',
  Accept: 'application/json',
};

const DB_FILE = '/home/user/workspace/music-db.json';

function cleanEntities(text = ''): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function norm(value = ''): string {
  return cleanEntities(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function strictNorm(value = ''): string {
  return cleanEntities(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function fullMusicDatabasePlugin(): Plugin {
  const memoryDb = new Map<string, DbTrack>();
  const streamCache = new Map<string, string>();
  const queryCache = new Map<string, DbTrack[]>();
  type PartyRoomState = {
    roomCode: string;
    accessPin: string;
    roomName: string;
    activeTrack: DbTrack | null;
    currentTime: number;
    playing: boolean;
    updatedAt: number;
    trackUpdatedAt: number;
    senderId?: string;
    members: string[];
    queue: DbTrack[];
    messages: { id: string; sender: string; text: string; time: string; kind?: 'chat' | 'system' }[];
  };
  const partyRooms = new Map<string, PartyRoomState>();
  let dbLoaded = false;

  async function ensureDbLoaded() {
    if (dbLoaded) return;
    dbLoaded = true;
    try {
      const fsMod = (await import('node:' + 'fs/promises')) as {
        readFile: (path: string, enc: string) => Promise<string>;
      };
      const raw = await fsMod.readFile(DB_FILE, 'utf8');
      const items = JSON.parse(raw) as DbTrack[];
      if (Array.isArray(items)) {
        for (const item of items) {
          if (item?.id && item?.previewUrl) {
            memoryDb.set(item.id, item);
            memoryDb.set(`${norm(item.title)}:${norm(item.artist)}`, item);
          }
        }
      }
    } catch {
      // File will be created on first save
    }
  }

  async function persistDb() {
    try {
      const fsMod = (await import('node:' + 'fs/promises')) as {
        writeFile: (path: string, data: string, enc: string) => Promise<void>;
      };
      const unique = new Map<string, DbTrack>();
      for (const item of memoryDb.values()) {
        if (item?.id) unique.set(item.id, item);
      }
      await fsMod.writeFile(DB_FILE, JSON.stringify([...unique.values()], null, 2), 'utf8');
    } catch {
      // Ignore write errors
    }
  }

  function cleanLookupTerm(text = ''): string {
    return cleanEntities(text)
      .replace(/\s*\((?:feat\.?|ft\.?|from|official|remastered|live|audio|video|version)[^)]*\)/gi, '')
      .replace(/\s*\[(?:feat\.?|ft\.?|from|official|remastered|live|audio|video|version)[^\]]*\]/gi, '')
      .replace(/\s*-\s*(?:single|remastered|from\s+.*)$/i, '')
      .trim();
  }

  async function resolveEncryptedUrl(encrypted?: string, bitrate = '320'): Promise<string | null> {
    if (!encrypted) return null;
    const validBitrate = bitrate === '128' ? '128' : '320';
    const cacheKey = `${encrypted}:${validBitrate}`;
    const cached = streamCache.get(cacheKey);
    if (cached) return cached;
    try {
      const authUrl = `https://www.jiosaavn.com/api.php?__call=song.generateAuthToken&url=${encodeURIComponent(encrypted)}&bitrate=${validBitrate}&api_version=4&_format=json&ctx=web6dot0&_marker=0`;
      const res = await fetch(authUrl, { headers: SAAVN_HEADERS, signal: AbortSignal.timeout(5000) });
      if (!res.ok) return null;
      const data = (await res.json()) as { auth_url?: string };
      if (!data?.auth_url) return null;
      const direct = data.auth_url.split('?')[0].replace('web.saavncdn.com', 'aac.saavncdn.com');
      streamCache.set(cacheKey, direct);
      return direct;
    } catch {
      return null;
    }
  }

  async function searchSaavnFullTracks(query: string, limit = 28): Promise<DbTrack[]> {
    await ensureDbLoaded();
    const cacheKey = `${strictNorm(query)}:${limit}`;
    const cachedQuery = queryCache.get(cacheKey);
    if (cachedQuery && cachedQuery.length > 0) return cachedQuery;

    const cleanedQ = cleanLookupTerm(query) || query;
    const saavnUrl = `https://www.jiosaavn.com/api.php?p=1&q=${encodeURIComponent(query)}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=36&__call=search.getResults`;
    const saavnCleanUrl = cleanedQ !== query
      ? `https://www.jiosaavn.com/api.php?p=1&q=${encodeURIComponent(cleanedQ)}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=24&__call=search.getResults`
      : null;
    const deezerUrl = `https://api.deezer.com/search?q=${encodeURIComponent(cleanedQ)}&limit=16`;

    const [saavnRes, saavnCleanRes, deezerRes] = await Promise.allSettled([
      fetch(saavnUrl, { headers: SAAVN_HEADERS, signal: AbortSignal.timeout(5000) }),
      saavnCleanUrl ? fetch(saavnCleanUrl, { headers: SAAVN_HEADERS, signal: AbortSignal.timeout(4500) }) : Promise.resolve(null),
      fetch(deezerUrl, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(3500) }),
    ]);

    const rawItems: SaavnRawItem[] = [];
    const seenIds = new Set<string>();
    const pushSaavnItems = (items?: SaavnRawItem[]) => {
      if (!Array.isArray(items)) return;
      for (const item of items) {
        if (item?.id && !seenIds.has(item.id)) {
          seenIds.add(item.id);
          rawItems.push(item);
        }
      }
    };

    if (saavnRes.status === 'fulfilled' && saavnRes.value?.ok) {
      const data = (await saavnRes.value.json().catch(() => ({}))) as { results?: SaavnRawItem[] };
      pushSaavnItems(data?.results);
    }
    if (saavnCleanRes.status === 'fulfilled' && saavnCleanRes.value?.ok) {
      const data = (await saavnCleanRes.value.json().catch(() => ({}))) as { results?: SaavnRawItem[] };
      pushSaavnItems(data?.results);
    }

    type DeezerRawItem = {
      id?: number;
      title?: string;
      duration?: number;
      preview?: string;
      artist?: { name?: string };
      album?: { title?: string; cover_xl?: string; cover_big?: string };
    };
    const deezerItems: DeezerRawItem[] = [];
    if (deezerRes.status === 'fulfilled' && deezerRes.value.ok) {
      const dzData = (await deezerRes.value.json().catch(() => ({}))) as { data?: DeezerRawItem[] };
      if (Array.isArray(dzData?.data)) deezerItems.push(...dzData.data);
    }

    const qStrict = strictNorm(cleanedQ);
    const qNorm = norm(cleanedQ);
    const qTokens = cleanedQ.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    const wantsKaraoke = /karaoke|instrumental|8bit|ringtone/i.test(query);

    const scored = rawItems
      .filter((item) => item?.id && item?.title && item?.more_info?.encrypted_media_url)
      .map((item, rawIdx) => {
        const title = cleanEntities(item.title || '');
        const primaryArtists = (item.more_info?.artistMap?.primary_artists || [])
          .map((a) => cleanEntities(a.name || ''))
          .filter(Boolean);
        const artist = primaryArtists[0] || cleanEntities((item.subtitle || '').split(' - ')[0] || 'Unknown Artist');
        const allArtists = primaryArtists.join(', ') || artist;
        const album = cleanEntities(item.more_info?.album || title);
        const combined = `${title} ${allArtists} ${album}`.toLowerCase();
        const isCoverNoise = /karaoke|originally performed|in the style of|demonstration vocals|ringtone|8-bit|lullaby|tribute to/i.test(combined);
        const tStrict = strictNorm(title);
        const tNorm = norm(title);
        const aNorm = norm(allArtists);
        const tokenHits = qTokens.filter((tok) => combined.includes(tok)).length;

        let rank = 30 + rawIdx * 0.25;
        if (!wantsKaraoke && isCoverNoise) rank += 150;
        if (!wantsKaraoke && !/\b(remix|cover|live|acoustic|version|remaster|nightcore|slowed|8d|lofi|sped|unplugged)\b/i.test(query)) {
          const noiseHits = (title.toLowerCase().match(/\b(remix|cover|live|acoustic|unplugged|nightcore|slowed|reverb|sped ?up|8d|lofi|reprise|remaster(ed)?|bengali|bangla|hindi version)\b/g) || []).length;
          rank += noiseHits * 45;
        }
        if (qStrict === tStrict || qStrict === `${tStrict}${aNorm}` || qStrict === `${aNorm}${tStrict}`) rank = 0;
        else if (qNorm === tNorm && qNorm.length > 2) rank = 1;
        else if (qTokens.length > 1 && tokenHits === qTokens.length) rank = 2;
        else if (aNorm === qNorm) rank = 3;
        else if (tNorm.startsWith(qNorm) || aNorm.startsWith(qNorm)) rank = 4;
        else if (tNorm.includes(qNorm) || aNorm.includes(qNorm)) rank = 8;

        return { item, title, artist, album, rank };
      })
      .sort((a, b) => a.rank - b.rank)
      .slice(0, limit);

    // Resolve all top results in parallel to direct 320kbps full-length stream URLs
    const resolved = await Promise.all(
      scored.slice(0, 16).map(async ({ item, title, artist, album }): Promise<DbTrack | null> => {
        const id = `saavn-${item.id}`;
        const existing = memoryDb.get(id);
        if (existing?.previewUrl && !existing.previewUrl.startsWith('/api/fullmusic/stream')) return existing;
        const enc = item.more_info?.encrypted_media_url;
        if (!enc) return null;
        const stream = streamCache.get(`${enc}:320`) || (await resolveEncryptedUrl(enc, '320'));
        const finalUrl = stream || `/api/fullmusic/stream?enc=${encodeURIComponent(enc)}&id=${encodeURIComponent(id)}`;
        const image = (item.image || '').replace(/150x150|50x50/, '500x500');
        const duration = Number(item.more_info?.duration) || 200;
        const track: DbTrack = {
          id,
          title,
          artist,
          album,
          image,
          previewUrl: finalUrl,
          duration,
          genre: item.language ? item.language[0].toUpperCase() + item.language.slice(1) : undefined,
        };
        if (stream) {
          memoryDb.set(id, track);
          memoryDb.set(`${norm(title)}:${norm(artist)}`, track);
        }
        return track;
      }),
    );

    const mergedMap = new Map<string, DbTrack>();
    for (const track of resolved) {
      if (!track) continue;
      mergedMap.set(`${norm(track.title)}:${norm(track.artist)}`, track);
    }

    // Enrich artwork from Deezer without injecting 30s preview URLs
    for (const dz of deezerItems) {
      if (!dz.id || !dz.title || !dz.artist?.name) continue;
      const title = cleanEntities(dz.title);
      const artist = cleanEntities(dz.artist.name);
      const key = `${norm(title)}:${norm(artist)}`;
      const existing = mergedMap.get(key);
      const dzArt = dz.album?.cover_xl || dz.album?.cover_big || '';
      if (existing && dzArt && (!existing.image || existing.image.includes('default'))) {
        existing.image = dzArt;
      }
    }

    const valid = [...mergedMap.values()].slice(0, limit);
    if (valid.length > 0) {
      queryCache.set(cacheKey, valid);
      void persistDb();
    }
    return valid;
  }

  function handleApiMiddleware(req: unknown, res: unknown, next: () => void) {
    const reqObj = req as MiddlewareReq;
    const resObj = res as MiddlewareRes;
    const rawUrl = reqObj.url || '';
    if (!rawUrl.startsWith('/api/fullmusic/')) {
      next();
      return;
    }

    void (async () => {
      try {
        const parsed = new URL(rawUrl, 'http://localhost');
        resObj.setHeader('Content-Type', 'application/json; charset=utf-8');
        resObj.setHeader('Cache-Control', 'public, max-age=300');

        if (parsed.pathname === '/api/fullmusic/search') {
          const q = (parsed.searchParams.get('q') || '').trim();
          const limit = Math.min(24, Math.max(4, Number(parsed.searchParams.get('limit')) || 16));
          if (!q) {
            await ensureDbLoaded();
            const unique = [...new Map([...memoryDb.values()].map((t) => [t.id, t])).values()];
            resObj.statusCode = 200;
            resObj.end(JSON.stringify({ results: unique.slice(0, limit) }));
            return;
          }
          const results = await searchSaavnFullTracks(q, limit);
          resObj.statusCode = 200;
          resObj.end(JSON.stringify({ results }));
          return;
        }

        if (parsed.pathname === '/api/fullmusic/resolve') {
          await ensureDbLoaded();
          const rawTitle = (parsed.searchParams.get('title') || '').trim();
          const rawArtist = (parsed.searchParams.get('artist') || '').trim();
          const bitrate = (parsed.searchParams.get('bitrate') || '320').trim();
          const cleanTitle = cleanLookupTerm(rawTitle) || rawTitle;
          const cleanArtist = (cleanLookupTerm(rawArtist).split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0] || '').trim() || rawArtist;
          const key = `${norm(cleanTitle)}:${norm(cleanArtist)}`;
          const cached = memoryDb.get(key) || memoryDb.get(`${norm(rawTitle)}:${norm(rawArtist)}`);
          if (cached?.previewUrl && bitrate !== '128' && !cached.previewUrl.startsWith('/api/fullmusic/stream')) {
            resObj.statusCode = 200;
            resObj.end(JSON.stringify({ track: cached }));
            return;
          }
          let results = await searchSaavnFullTracks(`${cleanTitle} ${cleanArtist}`.trim(), 8);
          if (!results.length && cleanTitle) {
            results = await searchSaavnFullTracks(cleanTitle, 8);
          }
          const tNorm = norm(cleanTitle);
          const aNorm = norm(cleanArtist);
          let best = results.find((r) => norm(r.title) === tNorm && norm(r.artist).includes(aNorm))
            || results.find((r) => (norm(r.title).includes(tNorm) || tNorm.includes(norm(r.title))) && (!aNorm || norm(r.artist).includes(aNorm)))
            || results.find((r) => norm(r.title).includes(tNorm) || tNorm.includes(norm(r.title)))
            || results[0]
            || null;
          if (best && best.previewUrl.startsWith('/api/fullmusic/stream')) {
            const inner = new URL(best.previewUrl, 'http://localhost');
            const enc = (inner.searchParams.get('enc') || '').trim();
            const direct = await resolveEncryptedUrl(enc, bitrate);
            if (direct) {
              best = { ...best, previewUrl: direct };
              memoryDb.set(best.id, best);
              memoryDb.set(key, best);
            }
          } else if (best && bitrate === '128' && best.previewUrl.includes('_320.mp4')) {
            best = { ...best, previewUrl: best.previewUrl.replace('_320.mp4', '_160.mp4') };
          }
          resObj.statusCode = 200;
          resObj.end(JSON.stringify({ track: best }));
          return;
        }

        if (parsed.pathname === '/api/fullmusic/db') {
          await ensureDbLoaded();
          const unique = [...new Map([...memoryDb.values()].map((t) => [t.id, t])).values()];
          resObj.statusCode = 200;
          resObj.end(JSON.stringify({ tracks: unique }));
          return;
        }

        if (parsed.pathname === '/api/fullmusic/stream') {
          const enc = (parsed.searchParams.get('enc') || '').trim();
          const bitrate = (parsed.searchParams.get('bitrate') || '320').trim();
          const direct = await resolveEncryptedUrl(enc, bitrate);
          if (!direct) {
            resObj.statusCode = 404;
            resObj.end(JSON.stringify({ error: 'Stream not found' }));
            return;
          }
          resObj.statusCode = 302;
          resObj.setHeader('Location', direct);
          resObj.setHeader('Cache-Control', 'public, max-age=3600');
          resObj.end();
          return;
        }

        if (parsed.pathname === '/api/fullmusic/import-url') {
          const targetUrl = (parsed.searchParams.get('url') || '').trim();
          if (!targetUrl) {
            resObj.statusCode = 400;
            resObj.end(JSON.stringify({ error: 'Missing url' }));
            return;
          }
          let playlistTitle = 'Spotify Imported Playlist';
          let playlistImage = '';
          const trackQueries: string[] = [];

          // 1. Deezer playlist direct API
          const dzMatch = targetUrl.match(/deezer\.com\/(?:[a-z]{2}\/)?playlist\/(\d+)/i);
          if (dzMatch?.[1]) {
            const dzRes = await fetch(`https://api.deezer.com/playlist/${dzMatch[1]}`, { signal: AbortSignal.timeout(6000) }).catch(() => null);
            if (dzRes?.ok) {
              const dzData = (await dzRes.json().catch(() => ({}))) as {
                title?: string;
                picture_xl?: string;
                picture_big?: string;
                tracks?: { data?: { title?: string; artist?: { name?: string } }[] };
              };
              if (dzData.title) playlistTitle = cleanEntities(dzData.title);
              if (dzData.picture_xl || dzData.picture_big) playlistImage = dzData.picture_xl || dzData.picture_big || '';
              for (const item of dzData.tracks?.data || []) {
                if (item.title) {
                  trackQueries.push(`${item.title} ${item.artist?.name || ''}`.trim());
                }
              }
            }
          }

          // 2. Spotify playlist / album / track embed JSON (__NEXT_DATA__) + oEmbed
          const spotifyMatch = targetUrl.match(/spotify\.com\/(?:intl-[a-z]{2}\/)?(?:embed\/)?(playlist|album|track)\/([a-zA-Z0-9]+)/i);
          if (spotifyMatch?.[1] && spotifyMatch?.[2]) {
            const spType = spotifyMatch[1].toLowerCase();
            const spId = spotifyMatch[2];
            const embedUrl = `https://open.spotify.com/embed/${spType}/${spId}`;
            const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${spType}/${spId}`)}`;

            const [embedRes, oemRes] = await Promise.allSettled([
              fetch(embedUrl, {
                headers: {
                  'User-Agent': SAAVN_HEADERS['User-Agent'],
                  Accept: 'text/html,application/xhtml+xml',
                },
                signal: AbortSignal.timeout(7000),
              }),
              fetch(oembedUrl, { signal: AbortSignal.timeout(4500) }),
            ]);

            if (oemRes.status === 'fulfilled' && oemRes.value.ok) {
              const oem = (await oemRes.value.json().catch(() => ({}))) as { title?: string; thumbnail_url?: string };
              if (oem.title) playlistTitle = cleanEntities(oem.title);
              if (oem.thumbnail_url) playlistImage = oem.thumbnail_url;
            }

            if (embedRes.status === 'fulfilled' && embedRes.value.ok) {
              const html = await embedRes.value.text().catch(() => '');
              const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
              if (nextDataMatch?.[1]) {
                try {
                  const nextJson = JSON.parse(nextDataMatch[1]) as {
                    props?: {
                      pageProps?: {
                        state?: {
                          data?: {
                            entity?: {
                              name?: string;
                              title?: string;
                              subtitle?: string;
                              artists?: { name?: string }[];
                              coverArt?: { sources?: { url?: string }[] };
                              visualIdentity?: { image?: { url?: string }[] };
                              trackList?: { title?: string; subtitle?: string }[];
                            };
                          };
                        };
                      };
                    };
                  };
                  const entity = nextJson?.props?.pageProps?.state?.data?.entity;
                  if (entity) {
                    if (entity.name || entity.title) {
                      playlistTitle = cleanEntities(entity.name || entity.title || playlistTitle);
                    }
                    const coverUrl = entity.coverArt?.sources?.[0]?.url || entity.visualIdentity?.image?.[0]?.url;
                    if (coverUrl) playlistImage = coverUrl;
                    if (Array.isArray(entity.trackList) && entity.trackList.length > 0) {
                      for (const t of entity.trackList) {
                        if (t.title) {
                          const artistPart = (t.subtitle || '').replace(/\u00a0/g, ' ').split(',')[0].trim();
                          trackQueries.push(`${cleanEntities(t.title)} ${cleanEntities(artistPart)}`.trim());
                        }
                      }
                    } else if (spType === 'track' && (entity.title || entity.name)) {
                      const artistPart = entity.subtitle || entity.artists?.[0]?.name || '';
                      trackQueries.push(`${cleanEntities(entity.title || entity.name || '')} ${cleanEntities(artistPart)}`.trim());
                    }
                  }
                } catch {
                  // Fallback to regex extraction below
                }
              }

              if (trackQueries.length === 0) {
                const pairs = [...html.matchAll(/"title"\s*:\s*"([^"]{1,90})"\s*,\s*"subtitle"\s*:\s*"([^"]{1,90})"/g)];
                for (const m of pairs.slice(0, 24)) {
                  const t = cleanEntities(m[1]);
                  const a = cleanEntities(m[2].split(',')[0]);
                  if (t && !/spotify/i.test(t)) trackQueries.push(`${t} ${a}`.trim());
                }
              }
            }
          }

          // 3. Generic URL scraping fallback (Apple Music, Tidal, TuneMyMusic, Soundiiz)
          if (trackQueries.length === 0 && /^https?:\/\//i.test(targetUrl)) {
            const pageRes = await fetch(targetUrl, {
              headers: { 'User-Agent': SAAVN_HEADERS['User-Agent'] },
              signal: AbortSignal.timeout(6500),
            }).catch(() => null);
            if (pageRes?.ok) {
              const html = await pageRes.text().catch(() => '');
              const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i) || html.match(/property="og:title"\s+content="([^"]+)"/i);
              if (titleMatch?.[1]) {
                playlistTitle = cleanEntities(titleMatch[1].replace(/\s*[-|·]\s*(?:Spotify|Apple Music|TIDAL|Deezer).*$/i, '').trim()) || playlistTitle;
              }
              const nameMatches = [...html.matchAll(/"(?:name|title)"\s*:\s*"([^"]{2,80})"\s*,\s*"(?:artists|byArtist|subtitle)"/g)];
              for (const m of nameMatches.slice(0, 20)) {
                trackQueries.push(cleanEntities(m[1]));
              }
              if (trackQueries.length === 0) {
                const descMatch = html.match(/property="og:description"\s+content="([^"]+)"/i);
                if (descMatch?.[1]) {
                  const parts = cleanEntities(descMatch[1]).split(/[,·•|\n]/).map((s) => s.trim()).filter((s) => s.length > 3 && !/playlist|songs|items|saves|likes|listen/i.test(s));
                  trackQueries.push(...parts.slice(0, 14));
                }
              }
            }
          }

          // 4. Fallback: use playlist title or URL slug
          if (trackQueries.length === 0) {
            const slug = decodeURIComponent(targetUrl.split('/').pop() || '')
              .replace(/[?#].*$/, '')
              .replace(/[-_]+/g, ' ')
              .trim();
            const q = playlistTitle !== 'Spotify Imported Playlist'
              ? playlistTitle
              : slug && slug.length > 3 && !/^[a-zA-Z0-9]{18,}$/.test(slug)
                ? slug
                : 'Top Hits';
            trackQueries.push(q);
          }

          // Resolve extracted queries directly on the server into full-length 320kbps tracks
          const uniqueQueries = [...new Set(trackQueries)].slice(0, 20);
          const resolvedLists = await Promise.all(
            uniqueQueries.map((q) => searchSaavnFullTracks(q, uniqueQueries.length === 1 ? 12 : 2).catch(() => [] as DbTrack[])),
          );
          const seenIds = new Set<string>();
          const resolvedTracks: DbTrack[] = [];
          for (const list of resolvedLists) {
            const pick = uniqueQueries.length === 1 ? list : list.slice(0, 1);
            for (const tr of pick) {
              if (tr && !seenIds.has(tr.id)) {
                seenIds.add(tr.id);
                resolvedTracks.push(tr);
              }
            }
          }

          resObj.statusCode = 200;
          resObj.end(
            JSON.stringify({
              title: playlistTitle,
              image: playlistImage || resolvedTracks[0]?.image || '',
              tracks: resolvedTracks,
              queries: uniqueQueries,
            }),
          );
          return;
        }

        if (parsed.pathname === '/api/fullmusic/party') {
          const rawRoom = (parsed.searchParams.get('room') || 'MG-8492').trim().toUpperCase();
          const roomCode = /^\d{4,6}$/.test(rawRoom) ? `MG-${rawRoom}` : rawRoom;
          const pinDigits = roomCode.replace(/\D/g, '').slice(-4) || '8492';
          resObj.setHeader('Cache-Control', 'no-store');
          if (reqObj.method === 'POST' && reqObj.on) {
            const chunks: Uint8Array[] = [];
            await new Promise<void>((resolve) => {
              reqObj.on!('data', (chunk) => { if (chunk) chunks.push(chunk); });
              reqObj.on!('end', () => resolve());
            });
            const decoder = new TextDecoder();
            const bodyStr = chunks.map((c) => decoder.decode(c, { stream: true })).join('') + decoder.decode();
            const payload = JSON.parse(bodyStr || '{}') as Partial<PartyRoomState> & {
              chatMessage?: { id: string; sender: string; text: string; time: string; kind?: 'chat' | 'system' };
              addTrack?: DbTrack;
              memberName?: string;
            };
            const existing = partyRooms.get(roomCode) || {
              roomCode,
              accessPin: pinDigits,
              roomName: payload.roomName || 'Midnight Lossless Lounge',
              activeTrack: null,
              currentTime: 0,
              playing: false,
              updatedAt: Date.now(),
              trackUpdatedAt: Date.now(),
              senderId: payload.senderId || '',
              members: ['Host'],
              queue: [],
              messages: [],
            };
            if (payload.roomName) existing.roomName = payload.roomName;
            if (payload.senderId) existing.senderId = payload.senderId;
            if (payload.memberName) {
              const cleanMember = payload.memberName.trim();
              if (cleanMember && !existing.members.includes(cleanMember)) {
                existing.members = [...existing.members, cleanMember].slice(-12);
              }
            }
            if (payload.activeTrack !== undefined) existing.activeTrack = payload.activeTrack;
            if (typeof payload.currentTime === 'number') existing.currentTime = payload.currentTime;
            if (typeof payload.playing === 'boolean') existing.playing = payload.playing;
            if (payload.activeTrack !== undefined || typeof payload.currentTime === 'number' || typeof payload.playing === 'boolean') {
              existing.updatedAt = Date.now();
              existing.trackUpdatedAt = Date.now();
            }
            if (Array.isArray(payload.queue)) existing.queue = payload.queue.slice(0, 40);
            if (payload.addTrack && !existing.queue.some((t) => t.id === payload.addTrack!.id)) {
              existing.queue.push(payload.addTrack);
            }
            if (payload.chatMessage && !existing.messages.some((m) => m.id === payload.chatMessage!.id)) {
              existing.messages = [...existing.messages, payload.chatMessage].slice(-50);
            }
            partyRooms.set(roomCode, existing);
            resObj.statusCode = 200;
            resObj.end(JSON.stringify({ room: existing }));
            return;
          }

          const room = partyRooms.get(roomCode) || null;
          resObj.statusCode = 200;
          resObj.end(JSON.stringify({ room }));
          return;
        }

        if (parsed.pathname === '/api/fullmusic/download') {
          let targetUrl = (parsed.searchParams.get('url') || '').trim();
          if (targetUrl.startsWith('/api/fullmusic/stream')) {
            const inner = new URL(targetUrl, 'http://localhost');
            const enc = (inner.searchParams.get('enc') || '').trim();
            const resolvedDirect = await resolveEncryptedUrl(enc);
            if (resolvedDirect) targetUrl = resolvedDirect;
          }
          if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
            resObj.statusCode = 400;
            resObj.end(JSON.stringify({ error: 'Invalid url' }));
            return;
          }
          const upstream = await fetch(targetUrl, {
            headers: {
              'User-Agent': SAAVN_HEADERS['User-Agent'],
              'X-Forwarded-For': SAAVN_HEADERS['X-Forwarded-For'],
            },
            signal: AbortSignal.timeout(25000),
          });
          if (!upstream.ok) {
            resObj.statusCode = upstream.status;
            resObj.end(JSON.stringify({ error: 'Upstream failed' }));
            return;
          }
          const contentType = upstream.headers.get('content-type') || 'audio/mp4';
          const buffer = new Uint8Array(await upstream.arrayBuffer());
          resObj.setHeader('Content-Type', contentType);
          resObj.setHeader('Cache-Control', 'public, max-age=86400');
          resObj.statusCode = 200;
          resObj.end(buffer);
          return;
        }

        resObj.statusCode = 404;
        resObj.end(JSON.stringify({ error: 'Not found' }));
      } catch {
        resObj.statusCode = 200;
        resObj.end(JSON.stringify({ results: [], track: null }));
      }
    })();
  }

  return {
    name: 'full-music-database',
    configureServer(server) {
      server.middlewares.use(handleApiMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handleApiMiddleware);
    },
  };
}

// Hybrid Spotify + YouTube engine for the dev server.
// Reuses the exact Netlify Function handler so dev and production behave identically.
function spotifyApiPlugin(): Plugin {
  // Load .env for local development (Netlify injects the same variables directly)
  try {
    const envText = readFileSync(new URL('./.env', import.meta.url), 'utf8');
    for (const line of envText.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
      }
    }
  } catch { /* no .env file — API stays unconfigured and the app falls back gracefully */ }

  const handleSpotify = (req: MiddlewareReq, res: MiddlewareRes, next?: () => void) => {
    const rawUrl = req.url || '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl, 'http://localhost');
    } catch {
      next?.();
      return;
    }
    if (!parsed.pathname.startsWith('/api/spotify/')) {
      next?.();
      return;
    }

    void (async () => {
      try {
        const handler = await loadSpotifyHandler();
        if (!handler) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ configured: false, error: 'Catalog service unavailable' }));
          return;
        }
        const queryStringParameters: Record<string, string> = {};
        parsed.searchParams.forEach((value, key) => { queryStringParameters[key] = value; });
        const result = await handler({
          path: parsed.pathname,
          queryStringParameters,
        });
        res.statusCode = result.statusCode || 200;
        for (const [key, value] of Object.entries(result.headers || {})) res.setHeader(key, value);
        res.end(result.body || '{}');
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: (err as Error)?.message || 'Spotify proxy failed' }));
      }
    })();
  };

  return {
    name: 'spotify-hybrid-api',
    configureServer(server) {
      server.middlewares.use(handleSpotify);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handleSpotify);
    },
  };
}

export default defineConfig({
  plugins: [react(), fullMusicDatabasePlugin(), spotifyApiPlugin()],
  build: { outDir: 'site', emptyOutDir: true },
  server: { host: '0.0.0.0', allowedHosts: true },
  preview: { host: '0.0.0.0', allowedHosts: true },
});

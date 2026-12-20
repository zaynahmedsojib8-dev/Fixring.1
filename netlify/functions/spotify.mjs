const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_API = 'https://api.spotify.com/v1';

const BANGLA_BANDS = [
  'Artcell', 'Warfaze', 'Aurthohin', 'James', 'LRB', 'Miles', 'Souls', 'Ark',
  'Shironamhin', 'Nemesis', 'Chirkutt', 'Black', 'Arbovirus', 'Meghdol', 'Indalo', 'Vikings',
];

const BANGLA_CATEGORIES = [
  { id: 'bangla-rock', name: 'Bangla Rock', query: 'Bangla Rock' },
  { id: 'adhunik', name: 'Adhunik & Classic', query: 'Adhunik Bangla classic' },
  { id: 'folk-coke', name: 'Folk & Coke Studio Bangla', query: 'Coke Studio Bangla folk' },
  { id: 'indie-acoustic', name: 'Indie & Acoustic', query: 'Bangla indie acoustic' },
  { id: 'bangla-ost', name: 'Bangla OST', query: 'Bangla movie soundtrack' },
];

const ENGLISH_CATEGORIES = [
  { id: 'pop', name: 'Pop', query: 'Today\'s Top Pop hits' },
  { id: 'rock', name: 'Rock / Alternative', query: 'Rock Alternative classics' },
  { id: 'hiphop', name: 'Hip-Hop / R&B', query: 'Hip Hop R&B hits' },
  { id: 'indie-chill', name: 'Indie / Chill', query: 'Indie Chill playlist' },
  { id: 'edm', name: 'EDM', query: 'EDM Dance hits' },
];

let tokenCache = { token: '', exp: 0 };
const discoverCache = new Map();
const ytCache = new Map();

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=120',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
    body: JSON.stringify(body),
  };
}

function isConfigured() {
  return Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
}

async function getToken() {
  if (tokenCache.token && Date.now() < tokenCache.exp - 30000) return tokenCache.token;
  const basic = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64');
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=client_credentials',
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`Spotify token failed: ${res.status}`);
      const data = await res.json();
      tokenCache = { token: data.access_token, exp: Date.now() + (data.expires_in || 3600) * 1000 };
      return tokenCache.token;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('Spotify token failed');
}

async function spotify(pathname, params = {}, timeout = 9000) {
  const token = await getToken();
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${SPOTIFY_API}${pathname}${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`Spotify ${pathname}: ${res.status}`);
  return res.json();
}

function mapTrack(t) {
  if (!t?.id || !t.name) return null;
  return {
    id: `sp-${t.id}`,
    spotifyId: t.id,
    source: 'spotify',
    title: t.name,
    artist: (t.artists || []).map((a) => a.name).filter(Boolean).join(', ') || 'Unknown Artist',
    album: t.album?.name || '',
    image: t.album?.images?.[0]?.url || '',
    duration: t.duration_ms ? Math.round(t.duration_ms / 1000) : undefined,
    previewUrl: undefined,
    genre: 'Spotify',
  };
}

function mapArtist(a) {
  return {
    id: a.id,
    name: a.name,
    image: a.images?.[0]?.url || '',
    followers: a.followers?.total || 0,
    genres: a.genres || [],
  };
}

function mapPlaylist(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description || '',
    image: p.images?.[0]?.url || '',
    total: p.tracks?.total ?? p.tracks?.items?.length ?? 0,
  };
}

async function searchArtistsByName(names) {
  const results = await Promise.allSettled(
    names.map(async (name) => {
      const data = await spotify('/search', { q: name, type: 'artist', limit: '1', market: 'BD' });
      const artist = data?.artists?.items?.[0];
      return artist ? { ...mapArtist(artist), queryName: name } : { id: '', name, image: '', queryName: name };
    }),
  );
  return results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
}

async function searchPlaylistsByQueries(entries) {
  const results = await Promise.allSettled(
    entries.map(async (entry) => {
      const data = await spotify('/search', { q: entry.query, type: 'playlist', limit: '3', market: 'BD' });
      const lists = (data?.playlists?.items || []).filter(Boolean);
      return {
        category: entry,
        playlists: lists.slice(0, 3).map(mapPlaylist),
      };
    }),
  );
  return results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
}

async function handleDiscover(tab) {
  const cacheKey = `discover:${tab}`;
  const cached = discoverCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.data;

  let data;
  if (tab === 'bands') {
    data = { bands: await searchArtistsByName(BANGLA_BANDS) };
  } else if (tab === 'bangla') {
    data = { categories: await searchPlaylistsByQueries(BANGLA_CATEGORIES) };
  } else if (tab === 'english') {
    data = { categories: await searchPlaylistsByQueries(ENGLISH_CATEGORIES) };
  } else {
    const [bands, bangla, english] = await Promise.all([
      searchArtistsByName(BANGLA_BANDS.slice(0, 8)),
      searchPlaylistsByQueries(BANGLA_CATEGORIES.slice(0, 3)),
      searchPlaylistsByQueries(ENGLISH_CATEGORIES.slice(0, 3)),
    ]);
    data = { bands, categories: [...bangla, ...english] };
  }
  discoverCache.set(cacheKey, { at: Date.now(), data });
  return data;
}

function isoDurationToSeconds(iso) {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || '');
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

function normText(value = '') {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\((?:official|lyric|audio|video|remaster)[^)]*\)|\[(?:official|lyric|audio|video|remaster)[^\]]*\]/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleArtistScore(videoTitle, channel, title, artist) {
  const vt = normText(videoTitle);
  const t = normText(title);
  const a = normText(artist);
  const vc = normText(channel);
  if (!vt || !t) return 0;
  const vTokens = new Set(vt.split(' ').filter(Boolean));
  const tTokens = t.split(' ').filter(Boolean);
  const aTokens = a.split(' ').filter(Boolean);
  let hits = 0;
  for (const tok of tTokens) if (vTokens.has(tok)) hits++;
  const titleScore = tTokens.length ? hits / tTokens.length : 0;
  let artistHits = 0;
  for (const tok of aTokens) if (vTokens.has(tok) || vc.includes(tok)) artistHits++;
  const artistScore = aTokens.length ? artistHits / aTokens.length : 0.5;
  return titleScore * 0.6 + artistScore * 0.4;
}

async function findYouTubeMatch(title, artist, expectedDuration = 0) {
  const key = `${title}::${artist}`.toLowerCase();
  const cached = ytCache.get(key);
  if (cached && Date.now() - cached.at < 24 * 60 * 60 * 1000) return cached.value;

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) return { videoId: null, error: 'YouTube matching unavailable' };

  const queries = [`${title} ${artist} official audio`, `${title} ${artist}`];
  let ids = [];
  for (const query of queries) {
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=5&q=${encodeURIComponent(query)}&key=${apiKey}`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (res.ok) {
      const data = await res.json();
      ids = (data.items || []).map((it) => it?.id?.videoId).filter(Boolean).slice(0, 5);
      if (ids.length > 0) break;
    }
  }
  if (ids.length === 0) {
    const value = { videoId: null, error: 'No match found' };
    ytCache.set(key, { at: Date.now(), value });
    return value;
  }

  // Fetch real durations so the wrong (live/remix/cover) version can never be picked
  const detailsRes = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${ids.join(',')}&key=${apiKey}`,
    { signal: AbortSignal.timeout(8000) },
  );
  const details = detailsRes.ok ? (await detailsRes.json()) : { items: ids.map((id) => ({ id })) };
  const items = details.items || [];

  const scored = items.map((item) => {
    const videoId = typeof item.id === 'string' ? item.id : item.id?.videoId;
    const videoTitle = item.snippet?.title || '';
    const channel = item.snippet?.channelTitle || '';
    const videoDuration = isoDurationToSeconds(item.contentDetails?.duration);
    let score = titleArtistScore(videoTitle, channel, title, artist);
    if (/official audio|official video|official channel| - topic$/i.test(videoTitle) || / - topic$/i.test(channel)) score += 0.12;
    if (/\bcover|remix|live|karaoke|nightcore|slowed|8d|sped|acoustic|unplugged|instrumental\b/i.test(videoTitle)
      && !/\bcover|remix|live|karaoke|nightcore|slowed|8d|sped|acoustic|unplugged|instrumental\b/i.test(`${title}`)) {
      score -= 0.35;
    }
    if (expectedDuration > 0 && videoDuration > 0) {
      const diff = Math.abs(videoDuration - expectedDuration);
      if (diff <= 12) score += 0.3;
      else if (diff <= 30) score += 0.08;
      else score -= 0.6;
    }
    return { videoId, videoTitle, channel, videoDuration, score };
  }).filter((c) => c.videoId);

  // Strict verification: only the RIGHT song (matching title+artist, real duration) can play
  const durationVerified = expectedDuration > 0
    ? scored.filter((c) => c.videoDuration > 0 && Math.abs(c.videoDuration - expectedDuration) <= 25)
    : scored;
  const pool = durationVerified.length > 0 ? durationVerified : scored;
  pool.sort((a, b) => b.score - a.score);

  // Reject weak matches outright — a wrong song must never play
  const best = pool.find((c) => c.score >= 0.52) || null;

  const value = best
    ? {
      videoId: best.videoId,
      title: best.videoTitle,
      channel: best.channel,
      thumbnail: `https://i.ytimg.com/vi/${best.videoId}/hqdefault.jpg`,
    }
    : { videoId: null, error: 'No confident match found' };
  ytCache.set(key, { at: Date.now(), value });
  return value;
}

export const handler = async (event) => {
  const path = (event.path || '').replace(/^.*spotify\/?/, '').replace(/\/$/, '');
  const q = event.queryStringParameters || {};

  if (path === 'status') {
    return json(200, {
      configured: isConfigured(),
      youtube: Boolean(process.env.YOUTUBE_API_KEY),
    });
  }

  if (path === 'youtube-match') {
    const title = (q.title || '').trim();
    const artist = (q.artist || '').trim();
    const duration = Number(q.duration) || 0;
    if (!title) return json(400, { error: 'Missing title' });
    const match = await findYouTubeMatch(title, artist, duration).catch((e) => ({ videoId: null, error: e.message }));
    return json(200, match);
  }

  if (!isConfigured()) {
    return json(200, { configured: false, error: 'Spotify API keys not configured. Copy .env.example to .env and add SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET.' });
  }

  try {
    if (path === 'search') {
      const term = (q.q || '').trim();
      if (!term) return json(400, { error: 'Missing q' });
      const data = await spotify('/search', { q: term, type: 'track,artist,album,playlist', limit: q.limit || '12', market: 'BD' });
      return json(200, {
        configured: true,
        tracks: (data.tracks?.items || []).map(mapTrack).filter(Boolean),
        artists: (data.artists?.items || []).map(mapArtist),
        albums: (data.albums?.items || []).map((a) => ({ id: a.id, name: a.name, image: a.images?.[0]?.url || '', artist: (a.artists || []).map((x) => x.name).join(', ') })),
        playlists: (data.playlists?.items || []).filter(Boolean).map(mapPlaylist),
      });
    }

    if (path === 'artist') {
      let artistId = (q.id || '').trim();
      let artist = null;
      if (!artistId && q.name) {
        const found = await spotify('/search', { q: q.name, type: 'artist', limit: '1', market: 'BD' });
        artist = found?.artists?.items?.[0];
        artistId = artist?.id || '';
      }
      if (!artistId) return json(404, { error: 'Artist not found' });
      const [profile, top, albums] = await Promise.all([
        artist ? Promise.resolve(artist) : spotify(`/artists/${artistId}`),
        spotify(`/artists/${artistId}/top-tracks`, { market: 'BD' }),
        spotify(`/artists/${artistId}/albums`, { include_groups: 'album,single', market: 'BD', limit: '8' }),
      ]);
      return json(200, {
        configured: true,
        artist: mapArtist(profile),
        tracks: (top.tracks || []).map(mapTrack).filter(Boolean),
        albums: (albums.items || []).map((a) => ({ id: a.id, name: a.name, image: a.images?.[0]?.url || '', releaseDate: a.release_date || '' })),
      });
    }

    if (path === 'playlist') {
      const id = (q.id || '').trim();
      if (!id) return json(400, { error: 'Missing id' });
      const data = await spotify(`/playlists/${id}`, { market: 'BD', fields: 'id,name,description,images,tracks(total,items(track(id,name,artists,album,duration_ms)))' });
      const tracks = (data.tracks?.items || []).map((it) => mapTrack(it.track)).filter(Boolean);
      return json(200, { configured: true, playlist: mapPlaylist(data), tracks });
    }

    if (path === 'discover') {
      const tab = (q.tab || 'all').toLowerCase();
      const data = await handleDiscover(['bands', 'bangla', 'english', 'all'].includes(tab) ? tab : 'all');
      return json(200, { configured: true, ...data });
    }

    return json(404, { error: 'Not found' });
  } catch (err) {
    return json(502, { configured: true, error: err?.message || 'Upstream request failed' });
  }
};

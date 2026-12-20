const SAAVN_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  'X-Forwarded-For': '49.36.128.1',
  Accept: 'application/json',
};

function cleanEntities(text = '') {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function norm(value = '') {
  return cleanEntities(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function strictNorm(value = '') {
  return cleanEntities(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function cleanLookupTerm(text = '') {
  return cleanEntities(text)
    .replace(/\s*\((?:feat\.?|ft\.?|from|official|remastered|live|audio|video|version)[^)]*\)/gi, '')
    .replace(/\s*\[(?:feat\.?|ft\.?|from|official|remastered|live|audio|video|version)[^\]]*\]/gi, '')
    .replace(/\s*-\s*(?:single|remastered|from\s+.*)$/i, '')
    .trim();
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
    body: JSON.stringify(body),
  };
}

async function resolveEncryptedUrl(encrypted, bitrate = '320') {
  if (!encrypted) return null;
  const validBitrate = bitrate === '128' ? '128' : '320';
  try {
    const authUrl = `https://www.jiosaavn.com/api.php?__call=song.generateAuthToken&url=${encodeURIComponent(encrypted)}&bitrate=${validBitrate}&api_version=4&_format=json&ctx=web6dot0&_marker=0`;
    const res = await fetch(authUrl, { headers: SAAVN_HEADERS, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.auth_url) return null;
    return data.auth_url.split('?')[0].replace('web.saavncdn.com', 'aac.saavncdn.com');
  } catch {
    return null;
  }
}

async function searchSaavnFullTracks(query, limit = 12, bitrate = '320') {
  const cleanedQ = cleanLookupTerm(query) || query;
  const variants = [...new Set([query, cleanedQ])].filter(Boolean).slice(0, 2);

  const rawItems = [];
  const seenIds = new Set();
  const pushItems = (items) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (item?.id && !seenIds.has(item.id)) {
        seenIds.add(item.id);
        rawItems.push(item);
      }
    }
  };

  const responses = await Promise.allSettled(
    variants.map((q) =>
      fetch(
        `https://www.jiosaavn.com/api.php?p=1&q=${encodeURIComponent(q)}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=24&__call=search.getResults`,
        { headers: SAAVN_HEADERS, signal: AbortSignal.timeout(6000) },
      ),
    ),
  );
  for (const entry of responses) {
    if (entry.status === 'fulfilled' && entry.value.ok) {
      const data = await entry.value.json().catch(() => ({}));
      pushItems(data?.results);
    }
  }

  const qStrict = strictNorm(cleanedQ);
  const qNorm = norm(cleanedQ);
  const qTokens = cleanedQ.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);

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
      if (isCoverNoise) rank += 150;
      if (!/\b(remix|cover|live|acoustic|version|remaster|nightcore|slowed|8d|lofi|sped|unplugged)\b/i.test(query)) {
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

  const resolved = await Promise.all(
    scored.map(async ({ item, title, artist, album }) => {
      const enc = item.more_info?.encrypted_media_url;
      const stream = await resolveEncryptedUrl(enc, bitrate);
      return {
        id: `saavn-${item.id}`,
        title,
        artist,
        album,
        image: (item.image || '').replace(/150x150|50x50/, '500x500'),
        previewUrl: stream || `/api/fullmusic/stream?enc=${encodeURIComponent(enc || '')}&bitrate=${bitrate}`,
        duration: Number(item.more_info?.duration) || 200,
        genre: item.language ? item.language[0].toUpperCase() + item.language.slice(1) : undefined,
      };
    }),
  );
  return resolved.filter((t) => t && (t.previewUrl.startsWith('http') || t.previewUrl.startsWith('/api/')));
}

export const handler = async (event) => {
  const path = (event.path || '').replace(/^.*fullmusic\/?/, '').replace(/\/$/, '');
  const q = event.queryStringParameters || {};

  if (path === 'search') {
    const term = (q.q || q.query || '').trim();
    if (!term) return json(400, { error: 'Missing q' });
    const results = await searchSaavnFullTracks(term, Number(q.limit) || 24, q.bitrate === '128' ? '128' : '320');
    return json(200, { results });
  }

  if (path === 'resolve') {
    const title = (q.title || '').trim();
    const artist = (q.artist || '').trim();
    const bitrate = q.bitrate === '128' ? '128' : '320';
    if (!title) return json(400, { error: 'Missing title' });
    let results = await searchSaavnFullTracks(`${title} ${artist}`.trim(), 8, bitrate);
    if (results.length === 0 && artist) results = await searchSaavnFullTracks(title, 8, bitrate);
    const track = results[0] || null;
    return json(200, { track });
  }

  if (path === 'stream') {
    const enc = q.enc || '';
    const bitrate = q.bitrate === '128' ? '128' : '320';
    const direct = await resolveEncryptedUrl(enc, bitrate);
    if (direct) {
      return {
        statusCode: 302,
        headers: { Location: direct, 'Cache-Control': 'public, max-age=86400', 'Access-Control-Allow-Origin': '*' },
        body: '',
      };
    }
    return json(404, { error: 'Stream unavailable' });
  }

  if (path === 'db') {
    return json(200, { tracks: [] });
  }

  return json(404, { error: 'Not found' });
};

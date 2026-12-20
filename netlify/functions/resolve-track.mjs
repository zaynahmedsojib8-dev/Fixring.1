/**
 * Strong full-song resolver ("strong music server").
 *
 * Given title + artist (+ expected duration when known), tries several
 * independent sources IN ORDER and returns the first VERIFIED full-length
 * stream:
 *   1. JioSaavn official web API (search + auth token -> 320kbps CDN file)
 *   2. JioSaavn unofficial API mirrors (direct downloadUrl)
 *   3. YouTube Innertube (WEB search + ANDROID/WEB player audio formats)
 *   4. Piped / Invidious mirrors (search + direct audio streams)
 *
 * A candidate is only accepted when:
 *   - its title/artist actually match the requested song (score gate, so
 *     somebody else's song is never substituted), AND
 *   - its known duration is NOT a 30-second preview: candidates under 40s
 *     are rejected outright, and when the expected duration is known the
 *     candidate must cover at least 55% of it.
 * If nothing verifies, the function says so honestly ({verified:false})
 * and the app falls back to the song's own preview instead of gambling.
 */

const SAAVN_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  'X-Forwarded-For': '49.36.128.1',
  Accept: 'application/json',
};

const YT_WEB_KEY = 'AIzaSyAO_FJ2Slq4lhVKiovUEw3rVkRyzt4Yc54';
const PIPED_INSTANCES = [
  'https://pipedapi.adminforge.de',
  'https://pipedapi.reallyaweso.me',
  'https://api.piped.private.coffee',
  'https://pipedapi.drg.li',
];
const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://inv.tux.pizza',
  'https://invidious.private.coffee',
];
const SAAVN_MIRRORS = [
  'https://jiosaavn-api-priv.vercel.app',
  'https://saavn.dev',
];

function timeoutSignal(ms) {
  try {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      return AbortSignal.timeout(ms);
    }
  } catch { /* older runtime */ }
  return undefined;
}

async function fetchJson(url, { method = 'GET', body, headers = {}, timeoutMs = 5000 } = {}) {
  const res = await fetch(url, {
    method,
    headers: { Accept: 'application/json', ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: timeoutSignal(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.slice(0, 80)}`);
  return res.json();
}

function cleanEntities(text = '') {
  return String(text)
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

function tokensOf(value = '') {
  return cleanEntities(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
    .split(/[^\p{L}\p{N}]+/gu)
    .filter((t) => t.length > 1);
}

const NOISE_RE = /karaoke|instrumental|ringtone|8d audio|slowed|reverb|nightcore|cover version|in the style of|originally performed|tribute|lullaby/i;

/**
 * Score how well a candidate matches the wanted song. Returns a number;
 * higher is better. Callers gate on ACCEPT_SCORE and reject noise when the
 * wanted title itself does not contain the noise word.
 */
function scoreCandidate(wantTitle, wantArtist, candTitle, candArtist) {
  const wt = norm(wantTitle);
  const ct = norm(candTitle);
  const wa = norm(wantArtist);
  const ca = norm(candArtist);
  if (!wt || !ct) return -Infinity;
  let score = 0;
  if (ct === wt) score += 4;
  else if (ct.includes(wt) || wt.includes(ct)) score += 3;
  else {
    const wTok = tokensOf(wantTitle);
    const cTok = tokensOf(candTitle);
    if (wTok.length && cTok.length) {
      const hits = wTok.filter((t) => candTitle.toLowerCase().includes(t)).length;
      score += (hits / Math.max(wTok.length, cTok.length)) * 3;
    }
  }
  if (wa && ca) {
    if (ca === wa || ca.includes(wa) || wa.includes(ca)) score += 3;
    else {
      const aTok = tokensOf(wantArtist);
      const hits = aTok.filter((t) => candArtist.toLowerCase().includes(t)).length;
      score += aTok.length ? (hits / aTok.length) * 2 : 0;
    }
  } else if (!wa) {
    score += 1; // no artist given — title-only match earns a small credit
  }
  const combined = `${candTitle} ${candArtist}`;
  if (NOISE_RE.test(combined) && !NOISE_RE.test(wantTitle)) score -= 6;
  return score;
}

const ACCEPT_SCORE = 4.5;

/** A candidate duration must not be a 30-second preview. */
function isFullDuration(candDur, expectedDur) {
  const a = Number(candDur || 0);
  const b = Number(expectedDur || 0);
  if (!a) return true; // unknown duration — caller decides by source trust
  if (a < 40) return false; // previews sit at ~30s
  if (b >= 90) return a >= b * 0.55;
  return a >= 45;
}

function durationClose(candDur, expectedDur) {
  const a = Number(candDur || 0);
  const b = Number(expectedDur || 0);
  if (!a || !b) return 0;
  return -Math.abs(a - b) / Math.max(b, 1); // 0 = perfect, negative = off
}

/* ------------------------------------------------------------------ */
/* Source 1+2: JioSaavn                                                */
/* ------------------------------------------------------------------ */

function saavnSearchItems(data) {
  const list = data?.results || data?.data?.results || data?.data || [];
  return Array.isArray(list) ? list : [];
}

function saavnItemMeta(item) {
  const title = cleanEntities(item?.title || item?.name || '');
  const primary = item?.more_info?.artistMap?.primary_artists
    || item?.artists?.primary
    || item?.primaryArtists
    || [];
  const artistNames = (Array.isArray(primary) ? primary : [])
    .map((a) => cleanEntities(a?.name || a || ''))
    .filter(Boolean);
  const artist = artistNames.join(', ')
    || cleanEntities(String(item?.subtitle || item?.artist || '').split(' - ')[0] || '');
  const duration = Number(item?.more_info?.duration || item?.duration || 0) || 0;
  return { title, artist, duration };
}

async function saavnOfficialToken(encrypted, bitrate) {
  const validBitrate = bitrate === '128' ? '128' : '320';
  const authUrl = `https://www.jiosaavn.com/api.php?__call=song.generateAuthToken&url=${encodeURIComponent(encrypted)}&bitrate=${validBitrate}&api_version=4&_format=json&ctx=web6dot0&_marker=0`;
  const data = await fetchJson(authUrl, { headers: SAAVN_HEADERS, timeoutMs: 5000 });
  const raw = data?.auth_url;
  if (!raw) return null;
  return raw.split('?')[0].replace('web.saavncdn.com', 'aac.saavncdn.com');
}

async function resolveSaavnOfficial(wantTitle, wantArtist, expectedDur, bitrate) {
  const query = `${wantTitle} ${wantArtist}`.trim();
  const searchUrl = `https://www.jiosaavn.com/api.php?p=1&q=${encodeURIComponent(query)}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=24&__call=search.getResults`;
  const data = await fetchJson(searchUrl, { headers: SAAVN_HEADERS, timeoutMs: 5000 });
  const items = saavnSearchItems(data)
    .filter((item) => item?.id && item?.more_info?.encrypted_media_url)
    .map((item) => ({ item, ...saavnItemMeta(item) }))
    .map((c) => ({ ...c, score: scoreCandidate(wantTitle, wantArtist, c.title, c.artist) }))
    .filter((c) => c.score >= ACCEPT_SCORE)
    .sort((a, b) => (b.score + durationClose(b.duration, expectedDur)) - (a.score + durationClose(a.duration, expectedDur)));
  for (const cand of items.slice(0, 3)) {
    if (cand.duration && !isFullDuration(cand.duration, expectedDur)) continue;
    try {
      const url = await saavnOfficialToken(cand.item.more_info.encrypted_media_url, bitrate);
      if (url) return { url, source: 'jiosaavn', duration: cand.duration || expectedDur || 0, bitrate: bitrate === '128' ? '128' : '320', score: cand.score };
    } catch { /* try next candidate */ }
  }
  return null;
}

async function resolveSaavnMirror(base, wantTitle, wantArtist, expectedDur, bitrate) {
  const query = `${wantTitle} ${wantArtist}`.trim();
  const data = await fetchJson(`${base}/api/search/songs?query=${encodeURIComponent(query)}&page=1&limit=10`, { timeoutMs: 5000 });
  const items = saavnSearchItems(data)
    .map((item) => {
      const meta = saavnItemMeta(item);
      const downloads = Array.isArray(item?.downloadUrl) ? item.downloadUrl : [];
      const wanted = bitrate === '128' ? '128' : '320';
      const pick = downloads.find((d) => String(d?.quality || '').includes(wanted))
        || downloads.find((d) => String(d?.quality || '').includes('320'))
        || downloads[downloads.length - 1];
      const direct = pick?.url && !String(pick.url).includes('encrypted') ? String(pick.url) : null;
      const imageRaw = item?.image;
      const image = Array.isArray(imageRaw) ? (imageRaw[imageRaw.length - 1]?.url || '') : (imageRaw || '');
      return { ...meta, url: direct, image: String(image || '') };
    })
    .filter((c) => c.url && c.title)
    .map((c) => ({ ...c, score: scoreCandidate(wantTitle, wantArtist, c.title, c.artist) }))
    .filter((c) => c.score >= ACCEPT_SCORE && isFullDuration(c.duration, expectedDur))
    .sort((a, b) => b.score - a.score);
  const best = items[0];
  return best ? { url: best.url, source: 'jiosaavn-mirror', duration: best.duration || expectedDur || 0, bitrate: bitrate === '128' ? '128' : '320', image: best.image || undefined, score: best.score } : null;
}

/* ------------------------------------------------------------------ */
/* Source 3: YouTube Innertube                                         */
/* ------------------------------------------------------------------ */

function parseLengthText(text) {
  const parts = String(text || '').split(':').map((p) => Number(p));
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function collectVideoRenderers(node, out, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 12) return;
  if (node.videoRenderer && node.videoRenderer.videoId) {
    out.push(node.videoRenderer);
    return;
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) for (const entry of value) collectVideoRenderers(entry, out, depth + 1);
    else if (value && typeof value === 'object') collectVideoRenderers(value, out, depth + 1);
  }
}

function runsText(runs) {
  if (Array.isArray(runs)) return runs.map((r) => r?.text || '').join('');
  return '';
}

async function youtubeSearchCandidates(wantTitle, wantArtist, expectedDur) {
  const query = `${wantTitle} ${wantArtist}`.trim();
  const data = await fetchJson(`https://www.youtube.com/youtubei/v1/search?key=${YT_WEB_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      context: { client: { clientName: 'WEB', clientVersion: '2.20240101.00.00', hl: 'en', gl: 'US' } },
      query,
    },
    timeoutMs: 6000,
  });
  const renderers = [];
  collectVideoRenderers(data?.contents, renderers);
  const seen = new Set();
  return renderers
    .filter((v) => {
      if (!v.videoId || seen.has(v.videoId)) return false;
      seen.add(v.videoId);
      return true;
    })
    .map((v) => {
      const title = runsText(v.title?.runs);
      const byline = runsText(v.longBylineText?.runs) || runsText(v.ownerText?.runs);
      const duration = parseLengthText(v.lengthText?.simpleText);
      return { videoId: v.videoId, title, artist: byline, duration };
    })
    .filter((c) => c.title && c.duration >= 40)
    .map((c) => ({ ...c, score: scoreCandidate(wantTitle, wantArtist, c.title, c.artist) }))
    .filter((c) => c.score >= ACCEPT_SCORE - 0.5 && isFullDuration(c.duration, expectedDur))
    .sort((a, b) => (b.score + durationClose(b.duration, expectedDur)) - (a.score + durationClose(a.duration, expectedDur)))
    .slice(0, 3);
}

function pickAudioFormat(formats) {
  const audios = (formats || []).filter((f) => f?.url && String(f.mimeType || '').startsWith('audio/'));
  if (!audios.length) return null;
  audios.sort((a, b) => {
    const aMp4 = String(a.mimeType).includes('mp4') ? 1 : 0;
    const bMp4 = String(b.mimeType).includes('mp4') ? 1 : 0;
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    return Number(b.bitrate || 0) - Number(a.bitrate || 0);
  });
  return audios[0];
}

async function youtubePlayerAudio(videoId, client) {
  const isAndroid = client === 'ANDROID';
  const body = {
    context: {
      client: isAndroid
        ? { clientName: 'ANDROID', clientVersion: '19.09.37', androidSdkVersion: 30, hl: 'en', gl: 'US', deviceMake: 'Samsung', deviceModel: 'SM-G991B', osName: 'Android', osVersion: '11' }
        : { clientName: 'WEB', clientVersion: '2.20240101.00.00', hl: 'en', gl: 'US' },
    },
    videoId,
    playbackContext: { contentPlaybackContext: { vis: 0 } },
  };
  const data = await fetchJson(`https://www.youtube.com/youtubei/v1/player?key=${YT_WEB_KEY}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(isAndroid ? { 'User-Agent': 'com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip', 'X-YouTube-Client-Name': '3', 'X-YouTube-Client-Version': '19.09.37' } : {}),
    },
    body,
    timeoutMs: 6000,
  });
  const format = pickAudioFormat(data?.streamingData?.adaptiveFormats);
  const length = Number(data?.videoDetails?.lengthSeconds || 0) || 0;
  return format ? { url: String(format.url), duration: length, bitrate: Number(format.bitrate || 0) } : null;
}

async function resolveYouTube(wantTitle, wantArtist, expectedDur) {
  const candidates = await youtubeSearchCandidates(wantTitle, wantArtist, expectedDur).catch(() => []);
  for (const cand of candidates) {
    for (const client of ['ANDROID', 'WEB']) {
      try {
        const audio = await youtubePlayerAudio(cand.videoId, client);
        if (audio?.url && isFullDuration(audio.duration || cand.duration, expectedDur)) {
          return {
            url: audio.url,
            source: 'youtube',
            duration: audio.duration || cand.duration,
            bitrate: audio.bitrate ? String(Math.round(audio.bitrate / 1000)) : 'auto',
            videoId: cand.videoId,
            score: cand.score,
          };
        }
      } catch { /* next client/candidate */ }
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Source 4: Piped / Invidious mirrors                                 */
/* ------------------------------------------------------------------ */

function pickMirrorAudioUrl(formats, mimeKeys) {
  const audios = (formats || []).filter((f) => {
    const url = String(f?.url || '');
    if (!url.startsWith('http')) return false;
    const mime = mimeKeys.map((k) => String(f?.[k] || '')).join(' ');
    return !mime || /audio/i.test(mime);
  });
  if (!audios.length) return null;
  audios.sort((a, b) => {
    const mimeOf = (f) => mimeKeys.map((k) => String(f?.[k] || '')).join(' ');
    const aMp4 = /mp4/i.test(mimeOf(a)) ? 1 : 0;
    const bMp4 = /mp4/i.test(mimeOf(b)) ? 1 : 0;
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    return Number(b.bitrate || 0) - Number(a.bitrate || 0);
  });
  return String(audios[0].url);
}

async function resolvePipedInstance(base, wantTitle, wantArtist, expectedDur) {
  const query = `${wantTitle} ${wantArtist}`.trim();
  const search = await fetchJson(`${base}/search?q=${encodeURIComponent(query)}&filter=videos`, { timeoutMs: 5000 });
  const items = (Array.isArray(search?.items) ? search.items : [])
    .map((item) => ({
      videoId: String(item?.url || '').replace('/watch?v=', ''),
      title: cleanEntities(item?.title || ''),
      artist: cleanEntities(item?.uploaderName || ''),
      duration: Number(item?.duration || 0) || 0,
    }))
    .filter((c) => c.videoId && c.title)
    .map((c) => ({ ...c, score: scoreCandidate(wantTitle, wantArtist, c.title, c.artist) }))
    .filter((c) => c.score >= ACCEPT_SCORE - 0.5 && isFullDuration(c.duration, expectedDur))
    .sort((a, b) => b.score - a.score);
  const cand = items[0];
  if (!cand) return null;
  const streams = await fetchJson(`${base}/streams/${cand.videoId}`, { timeoutMs: 5000 });
  const url = pickMirrorAudioUrl(streams?.audioStreams, ['mimeType', 'type']);
  if (!url) return null;
  const duration = Number(streams?.duration || cand.duration || 0) || 0;
  if (!isFullDuration(duration, expectedDur)) return null;
  return { url, source: 'piped', duration, bitrate: 'auto', videoId: cand.videoId, score: cand.score };
}

async function resolveInvidiousInstance(base, wantTitle, wantArtist, expectedDur) {
  const query = `${wantTitle} ${wantArtist}`.trim();
  const search = await fetchJson(`${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`, { timeoutMs: 5000 });
  const list = Array.isArray(search) ? search : (search?.searchResult || []);
  const items = list
    .map((item) => ({
      videoId: String(item?.videoId || ''),
      title: cleanEntities(item?.title || ''),
      artist: cleanEntities(item?.author || ''),
      duration: Number(item?.lengthSeconds || 0) || 0,
    }))
    .filter((c) => c.videoId && c.title)
    .map((c) => ({ ...c, score: scoreCandidate(wantTitle, wantArtist, c.title, c.artist) }))
    .filter((c) => c.score >= ACCEPT_SCORE - 0.5 && isFullDuration(c.duration, expectedDur))
    .sort((a, b) => b.score - a.score);
  const cand = items[0];
  if (!cand) return null;
  const video = await fetchJson(`${base}/api/v1/videos/${cand.videoId}`, { timeoutMs: 5000 });
  const url = pickMirrorAudioUrl(video?.adaptiveFormats, ['type', 'mimeType']);
  if (!url) return null;
  const duration = Number(video?.lengthSeconds || cand.duration || 0) || 0;
  if (!isFullDuration(duration, expectedDur)) return null;
  return { url, source: 'invidious', duration, bitrate: 'auto', videoId: cand.videoId, score: cand.score };
}

async function firstSuccess(attempts) {
  const settled = await Promise.allSettled(attempts);
  for (const entry of settled) {
    if (entry.status === 'fulfilled' && entry.value) return entry.value;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Orchestration                                                       */
/* ------------------------------------------------------------------ */

async function handleResolve(wantTitle, wantArtist, expectedDur, bitrate) {
  // Fast lane: JioSaavn official + mirrors in parallel.
  const saavnHit = await firstSuccess([
    resolveSaavnOfficial(wantTitle, wantArtist, expectedDur, bitrate),
    ...SAAVN_MIRRORS.map((base) => resolveSaavnMirror(base, wantTitle, wantArtist, expectedDur, bitrate)),
  ]);
  if (saavnHit) return saavnHit;

  // Broad lane: YouTube + mirrors in parallel, first verified win.
  const attempts = [
    resolveYouTube(wantTitle, wantArtist, expectedDur),
    ...PIPED_INSTANCES.map((base) => resolvePipedInstance(base, wantTitle, wantArtist, expectedDur)),
    ...INVIDIOUS_INSTANCES.map((base) => resolveInvidiousInstance(base, wantTitle, wantArtist, expectedDur)),
  ];
  return new Promise((resolve) => {
    let pending = attempts.length;
    let done = false;
    const finish = (value) => { if (!done) { done = true; resolve(value); } };
    for (const attempt of attempts) {
      Promise.resolve(attempt).then((v) => {
        if (v) finish(v);
        else if (--pending <= 0) finish(null);
      }).catch(() => { if (--pending <= 0) finish(null); });
    }
    setTimeout(() => finish(null), 12000);
  });
}

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'public, max-age=300',
    },
    body: JSON.stringify(body),
  };
}

export default async function handler(event) {
  if (event.httpMethod === 'OPTIONS') return jsonResponse(204, {});
  const params = event.queryStringParameters || {};
  const title = cleanEntities(params.title || '');
  const artist = cleanEntities(params.artist || '');
  const expectedDur = Number(params.duration || 0) || 0;
  const bitrate = params.bitrate === '128' ? '128' : '320';
  if (!title) return jsonResponse(400, { verified: false, error: 'title is required' });
  try {
    const hit = await handleResolve(title, artist, expectedDur, bitrate);
    if (hit?.url) {
      return jsonResponse(200, { verified: true, url: hit.url, source: hit.source, duration: hit.duration || 0, bitrate: hit.bitrate || bitrate, videoId: hit.videoId || null, image: hit.image || null });
    }
    return jsonResponse(200, { verified: false, url: null, error: 'No verified full-length stream found on any source.' });
  } catch (err) {
    return jsonResponse(200, { verified: false, url: null, error: `Resolver error: ${err?.message || 'unknown'}` });
  }
}

// Exported for the local stubbed-fetch harness (not used by Netlify).
export const __test = { handleResolve, scoreCandidate, isFullDuration, parseLengthText, ACCEPT_SCORE };

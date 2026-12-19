import { cleanFileTitle, lookupTrackMetadata } from './api';
import { apiUrl } from './apiBase';
import { defaultCover, type Playlist, type Track } from './data';

export type LocalTrack = Track & {
  source: 'local';
  fileName: string;
  format: string;
  lossless: boolean;
  bytes: number;
  addedAt: number;
};

/**
 * MIME type to store/play a blob with. CDN audio often arrives labelled
 * `video/mp4` (AAC-in-MP4) or with no type at all; some Android WebViews
 * refuse to play such blobs through an <audio> element even though the
 * bytes are fine. Re-wrapping with a proper audio/* type fixes playback
 * of downloaded songs in the local library without changing the bytes.
 */
export function mimeForAudioFormat(format?: string | null, fallback = ''): string {
  const ext = (format || '').toLowerCase().replace(/^\./, '');
  switch (ext) {
    case 'mp3': return 'audio/mpeg';
    case 'm4a': case 'aac': case 'mp4': return 'audio/mp4';
    case 'flac': return 'audio/flac';
    case 'wav': case 'wave': return 'audio/wav';
    case 'ogg': case 'opus': return 'audio/ogg';
    case 'aif': case 'aiff': return 'audio/aiff';
    default: return fallback;
  }
}

export function withAudioMime(blob: Blob, format?: string | null): Blob {
  const mime = mimeForAudioFormat(format, blob.type);
  if (!mime || mime === blob.type) return blob;
  return new Blob([blob], { type: mime });
}

async function blobLooksLikeAudio(blob: Blob): Promise<boolean> {
  if (!blob || blob.size < 1024) return false;
  const type = (blob.type || '').toLowerCase();
  if (type.startsWith('text/') || type.includes('application/json')) return false;
  try {
    const head = new Uint8Array(await blob.slice(0, 128).arrayBuffer());
    let i = 0;
    while (i < head.length && (head[i] === 0x20 || head[i] === 0x09 || head[i] === 0x0a || head[i] === 0x0d)) i++;
    // HTML error pages / SPA fallbacks served instead of audio.
    if (head[i] === 0x3c /* < */) return false;
  } catch { /* sniffing is best-effort */ }
  return true;
}

async function fetchAudioBlob(streamUrl: string): Promise<Blob | null> {
  const candidates = new Set<string>();
  // Direct CDN fetch first: inside the Android APK there is no same-origin
  // /api proxy, and on the web the proxy is only needed when CORS blocks
  // the direct request.
  if (/^https?:\/\//i.test(streamUrl)) candidates.add(streamUrl);
  candidates.add(apiUrl(`/api/fullmusic/download?url=${encodeURIComponent(streamUrl)}`));
  candidates.add(streamUrl);
  for (const candidate of candidates) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 45000);
      let response: Response;
      try {
        response = await fetch(candidate, { signal: controller.signal });
      } finally {
        window.clearTimeout(timer);
      }
      if (!response.ok) continue;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/html') || contentType.includes('application/json')) continue;
      const blob = await response.blob();
      if (await blobLooksLikeAudio(blob)) return blob;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

const DB_NAME = 'midnight-groups-local-files';
const DB_VERSION = 2;
const AUDIO_FORMATS = new Set(['mp3', 'm4a', 'aac', 'flac', 'wav', 'wave', 'ogg', 'opus', 'aif', 'aiff']);

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('tracks')) database.createObjectStore('tracks', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('audio')) database.createObjectStore('audio');
      if (!database.objectStoreNames.contains('lyrics')) database.createObjectStore('lyrics');
      if (!database.objectStoreNames.contains('playlists')) database.createObjectStore('playlists', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Local storage is unavailable.'));
  });
}

async function getValue<T>(storeName: string, key: string): Promise<T | undefined> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    let value: T | undefined;
    const transaction = database.transaction(storeName, 'readonly');
    const request = transaction.objectStore(storeName).get(key);
    request.onsuccess = () => { value = request.result as T | undefined; };
    transaction.oncomplete = () => { database.close(); resolve(value); };
    transaction.onerror = () => { database.close(); reject(transaction.error); };
    transaction.onabort = () => { database.close(); reject(transaction.error); };
  });
}

export function isAudioFile(file: File) {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return (AUDIO_FORMATS.has(ext) || file.type.startsWith('audio/')) && file.size > 0;
}

export async function isLosslessAudio(file: File) {
  const format = file.name.split('.').pop()?.toLowerCase();
  if (!['flac', 'wav', 'wave', 'aif', 'aiff'].includes(format || '')) return false;
  const header = new DataView(await file.slice(0, 4096).arrayBuffer());
  const signature = (offset: number) => String.fromCharCode(...new Uint8Array(header.buffer, offset, 4));
  if (header.byteLength < 12) return false;
  if (format === 'flac') return signature(0) === 'fLaC';
  if (format === 'aif' || format === 'aiff') return signature(0) === 'FORM' && signature(8) === 'AIFF';
  if (signature(0) !== 'RIFF' || signature(8) !== 'WAVE') return false;
  for (let offset = 12; offset + 16 <= header.byteLength;) {
    const size = header.getUint32(offset + 4, true);
    if (signature(offset) === 'fmt ') {
      const codec = header.getUint16(offset + 8, true);
      if (codec === 1 || codec === 3) return true;
      if (codec === 0xfffe && size >= 40 && offset + 34 <= header.byteLength) {
        const subformat = header.getUint16(offset + 32, true);
        return subformat === 1 || subformat === 3;
      }
      return false;
    }
    offset += 8 + size + (size % 2);
  }
  return false;
}

export async function blobToCoverDataUrl(blob: Blob, maxSize = 600): Promise<string> {
  if (typeof document === 'undefined') return defaultCover;
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      const timer = window.setTimeout(() => reject(new Error('Image decode timeout')), 2500);
      element.onload = () => { window.clearTimeout(timer); resolve(element); };
      element.onerror = () => { window.clearTimeout(timer); reject(new Error('Invalid image')); };
      element.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = maxSize;
    canvas.height = maxSize;
    const ctx = canvas.getContext('2d');
    if (ctx && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const scale = Math.max(maxSize / img.naturalWidth, maxSize / img.naturalHeight);
      const w = img.naturalWidth * scale;
      const h = img.naturalHeight * scale;
      ctx.drawImage(img, (maxSize - w) / 2, (maxSize - h) / 2, w, h);
      return canvas.toDataURL('image/jpeg', 0.84);
    }
  } catch {
    // Fall back to direct FileReader data URL below.
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : defaultCover);
    reader.onerror = () => resolve(defaultCover);
    reader.readAsDataURL(blob);
  });
}

function decodeTextFrame(bytes: Uint8Array): string {
  if (!bytes.length) return '';
  const encoding = bytes[0];
  const body = bytes.subarray(1);
  try {
    if (encoding === 0) return new TextDecoder('iso-8859-1').decode(body).replace(/\0+/g, '').trim();
    if (encoding === 1) return new TextDecoder('utf-16').decode(body).replace(/\0+/g, '').trim();
    if (encoding === 2) return new TextDecoder('utf-16be').decode(body).replace(/\0+/g, '').trim();
    return new TextDecoder('utf-8').decode(body).replace(/\0+/g, '').trim();
  } catch {
    return '';
  }
}

function unsynchsafe(b0: number, b1: number, b2: number, b3: number) {
  return ((b0 & 0x7f) << 21) | ((b1 & 0x7f) << 14) | ((b2 & 0x7f) << 7) | (b3 & 0x7f);
}

async function extractEmbeddedMetadata(file: File): Promise<{
  title?: string;
  artist?: string;
  album?: string;
  image?: string;
  lyrics?: string;
}> {
  try {
    const slice = new Uint8Array(await file.slice(0, Math.min(file.size, 3 * 1024 * 1024)).arrayBuffer());
    if (slice.length < 16) return {};

    // 1. Check ID3v2 (MP3 / WAV / FLAC with ID3)
    if (slice[0] === 0x49 && slice[1] === 0x44 && slice[2] === 0x33) {
      const version = slice[3];
      const tagSize = unsynchsafe(slice[6], slice[7], slice[8], slice[9]);
      const limit = Math.min(slice.length, 10 + tagSize);
      let offset = 10;
      const meta: { title?: string; artist?: string; album?: string; image?: string; lyrics?: string } = {};

      while (offset + 10 <= limit) {
        const id = String.fromCharCode(slice[offset], slice[offset + 1], slice[offset + 2], slice[offset + 3]);
        if (!/^[A-Z0-9]{4}$/.test(id)) break;
        const size = version === 4
          ? unsynchsafe(slice[offset + 4], slice[offset + 5], slice[offset + 6], slice[offset + 7])
          : ((slice[offset + 4] << 24) | (slice[offset + 5] << 16) | (slice[offset + 6] << 8) | slice[offset + 7]) >>> 0;
        if (size <= 0 || offset + 10 + size > limit) break;
        const payload = slice.subarray(offset + 10, offset + 10 + size);
        if (id === 'TIT2') meta.title = decodeTextFrame(payload) || meta.title;
        else if (id === 'TPE1') meta.artist = decodeTextFrame(payload) || meta.artist;
        else if (id === 'TALB') meta.album = decodeTextFrame(payload) || meta.album;
        else if (id === 'USLT' && payload.length > 6) {
          meta.lyrics = decodeTextFrame(payload.subarray(4)) || meta.lyrics;
        } else if (id === 'APIC' && !meta.image && payload.length > 16) {
          const enc = payload[0];
          let pos = 1;
          while (pos < payload.length && payload[pos] !== 0) pos++;
          const mime = new TextDecoder('iso-8859-1').decode(payload.subarray(1, pos)) || 'image/jpeg';
          pos += 2; // skip null + picture type byte
          if (enc === 1 || enc === 2) {
            while (pos + 1 < payload.length && !(payload[pos] === 0 && payload[pos + 1] === 0)) pos += 2;
            pos += 2;
          } else {
            while (pos < payload.length && payload[pos] !== 0) pos++;
            pos += 1;
          }
          if (pos < payload.length) {
            const imgBytes = new Uint8Array(payload.subarray(pos));
            meta.image = await blobToCoverDataUrl(new Blob([imgBytes], { type: mime.includes('/') ? mime : 'image/jpeg' }));
          }
        }
        offset += 10 + size;
      }
      return meta;
    }

    // 2. Check FLAC (fLaC)
    if (slice[0] === 0x66 && slice[1] === 0x4c && slice[2] === 0x61 && slice[3] === 0x43) {
      let offset = 4;
      const meta: { title?: string; artist?: string; album?: string; image?: string; lyrics?: string } = {};
      const view = new DataView(slice.buffer, slice.byteOffset, slice.byteLength);
      while (offset + 4 <= slice.length) {
        const header = slice[offset];
        const isLast = (header & 0x80) !== 0;
        const type = header & 0x7f;
        const length = (slice[offset + 1] << 16) | (slice[offset + 2] << 8) | slice[offset + 3];
        offset += 4;
        if (offset + length > slice.length) break;
        if (type === 4 && length > 8) {
          let p = offset;
          const vendorLen = view.getUint32(p, true);
          p += 4 + vendorLen;
          if (p + 4 <= offset + length) {
            const count = view.getUint32(p, true);
            p += 4;
            for (let i = 0; i < count && p + 4 <= offset + length; i++) {
              const cLen = view.getUint32(p, true);
              p += 4;
              if (p + cLen > offset + length) break;
              const entry = new TextDecoder('utf-8').decode(slice.subarray(p, p + cLen));
              const eq = entry.indexOf('=');
              if (eq > 0) {
                const k = entry.slice(0, eq).toUpperCase();
                const v = entry.slice(eq + 1).trim();
                if (k === 'TITLE') meta.title = v;
                else if (k === 'ARTIST') meta.artist = v;
                else if (k === 'ALBUM') meta.album = v;
                else if (k === 'LYRICS' || k === 'UNSYNCEDLYRICS') meta.lyrics = v;
              }
              p += cLen;
            }
          }
        } else if (type === 6 && !meta.image && length > 32) {
          let p = offset + 4;
          const mimeLen = view.getUint32(p, false);
          p += 4;
          const mime = new TextDecoder('ascii').decode(slice.subarray(p, p + mimeLen)) || 'image/jpeg';
          p += mimeLen;
          const descLen = view.getUint32(p, false);
          p += 4 + descLen + 16;
          if (p + 4 <= offset + length) {
            const dataLen = view.getUint32(p, false);
            p += 4;
            if (p + dataLen <= offset + length) {
              const imgBytes = new Uint8Array(slice.subarray(p, p + dataLen));
              meta.image = await blobToCoverDataUrl(new Blob([imgBytes], { type: mime }));
            }
          }
        }
        offset += length;
        if (isLast) break;
      }
      return meta;
    }
  } catch {
    // Ignore parser errors and fall back to filename + catalog lookup.
  }
  return {};
}

export function probeAudioDuration(file: File): Promise<number | undefined> {
  if (typeof document === 'undefined') return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = document.createElement('audio');
    let settled = false;
    const finish = (value?: number) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      audio.removeAttribute('src');
      resolve(value && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined);
    };
    const timer = window.setTimeout(() => finish(undefined), 2200);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => { window.clearTimeout(timer); finish(audio.duration); };
    audio.onerror = () => { window.clearTimeout(timer); finish(undefined); };
    audio.src = url;
  });
}

export function createLocalTrack(file: File, lossless: boolean): LocalTrack {
  const format = file.name.split('.').pop()?.toLowerCase() || '';
  const rawBase = file.name.replace(/\.[^.]+$/, '');
  const cleaned = cleanFileTitle(rawBase);
  const separator = cleaned.indexOf(' - ');
  const artist = separator < 0 ? 'Unknown Artist' : cleaned.slice(0, separator).trim() || 'Unknown Artist';
  const title = separator < 0 ? (cleaned || rawBase) : cleaned.slice(separator + 3).trim() || cleaned;
  return {
    id: `local-${crypto.randomUUID()}`,
    title,
    artist,
    album: 'Local Files',
    image: defaultCover,
    source: 'local',
    fileName: file.name,
    format,
    lossless,
    bytes: file.size,
    addedAt: Date.now(),
  };
}

export async function buildImportedTrack(file: File): Promise<{ track: LocalTrack; embeddedLyrics?: string }> {
  const [lossless, embedded, probedDuration] = await Promise.all([
    isLosslessAudio(file),
    extractEmbeddedMetadata(file),
    probeAudioDuration(file),
  ]);
  const base = createLocalTrack(file, lossless);
  let title = embedded.title || base.title;
  let artist = embedded.artist || base.artist;
  let album = embedded.album || base.album;
  let image = embedded.image || '';
  let duration = probedDuration;
  let genre = base.genre;

  const catalog = await lookupTrackMetadata(title, artist, file.name);
  if (catalog) {
    if (!image && catalog.image) image = catalog.image;
    if (artist === 'Unknown Artist' && catalog.artist) {
      artist = catalog.artist;
      if (catalog.title) title = catalog.title;
    }
    if ((!album || album === 'Local Files') && catalog.album) album = catalog.album;
    if (!duration && catalog.duration) duration = catalog.duration;
    if (!genre && catalog.genre) genre = catalog.genre;
  }

  return {
    track: {
      ...base,
      title,
      artist,
      album: album || 'Local Files',
      image: image || defaultCover,
      duration,
      genre,
    },
    embeddedLyrics: embedded.lyrics,
  };
}

export function findMatchingLocalTrack(track: Track, localTracks: LocalTrack[]) {
  if (track.source === 'local') return localTracks.find((local) => local.id === track.id);
  const normalize = (value: string) => value.toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
  const title = normalize(track.title);
  const artist = normalize(track.artist);
  if (!title) return undefined;
  const exact = localTracks.filter((local) => normalize(local.title) === title);
  const matchedExact = exact.find((local) => normalize(local.artist).includes(artist) || artist.includes(normalize(local.artist)) || normalize(local.fileName).includes(artist))
    || (exact.length === 1 ? exact[0] : undefined);
  if (matchedExact) return matchedExact;
  return localTracks.find((local) => {
    const lTitle = normalize(local.title);
    const lArtist = normalize(local.artist);
    return (lTitle === artist && lArtist === title)
      || (lTitle.includes(title) && (lArtist.includes(artist) || normalize(local.fileName).includes(artist)));
  });
}

export async function listLocalTracks(): Promise<LocalTrack[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    let tracks: LocalTrack[] = [];
    const transaction = database.transaction('tracks', 'readonly');
    const request = transaction.objectStore('tracks').getAll();
    request.onsuccess = () => { tracks = request.result as LocalTrack[]; };
    transaction.oncomplete = () => { database.close(); resolve(tracks.sort((a, b) => b.addedAt - a.addedAt)); };
    transaction.onerror = () => { database.close(); reject(transaction.error); };
    transaction.onabort = () => { database.close(); reject(transaction.error); };
  });
}

export async function saveLocalTrack(track: LocalTrack, file: Blob): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['tracks', 'audio'], 'readwrite');
    transaction.objectStore('tracks').put(track);
    transaction.objectStore('audio').put(file, track.id);
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(transaction.error); };
    transaction.onabort = () => { database.close(); reject(transaction.error); };
  });
}

export async function cacheTrackForOffline(track: Track, resolvedUrl?: string, existingLocal: LocalTrack[] = []): Promise<LocalTrack | null> {
  const matched = findMatchingLocalTrack(track, existingLocal);
  if (matched) return matched;
  const streamUrl = resolvedUrl || track.previewUrl;
  if (!streamUrl || streamUrl.startsWith('blob:')) return null;

  try {
    const downloaded = await fetchAudioBlob(streamUrl);
    if (!downloaded) return null;
    const lowerUrl = streamUrl.toLowerCase();
    const ext = lowerUrl.includes('.mp3') ? 'mp3'
      : lowerUrl.includes('.flac') ? 'flac'
      : lowerUrl.includes('.ogg') || lowerUrl.includes('.opus') ? 'ogg'
      : lowerUrl.includes('.wav') ? 'wav'
      : lowerUrl.includes('.aac') ? 'aac' : 'm4a';
    const blob = withAudioMime(downloaded, ext);

    let coverData = track.image || defaultCover;
    if (coverData.startsWith('http')) {
      try {
        let imgRes = await fetch(apiUrl(`/api/fullmusic/download?url=${encodeURIComponent(coverData)}`)).catch(() => null);
        if (!imgRes || !imgRes.ok) {
          imgRes = await fetch(coverData);
        }
        if (imgRes.ok) {
          const imgBlob = await imgRes.blob();
          if (imgBlob.size > 0) coverData = await blobToCoverDataUrl(imgBlob, 480);
        }
      } catch {
        // Keep URL if image conversion fails; Service Worker caches the image response.
      }
    }

    const offlineTrack: LocalTrack = {
      id: track.id.startsWith('local-') ? track.id : `local-offline-${track.id}`,
      title: track.title,
      artist: track.artist,
      album: track.album || 'Downloaded',
      image: coverData,
      duration: track.duration,
      genre: track.genre,
      // Keep the source stream URL so a missing/corrupt local file can be
      // re-downloaded instead of dead-ending in the local library.
      previewUrl: streamUrl,
      source: 'local',
      fileName: `${track.artist} - ${track.title}.${ext}`,
      format: ext,
      lossless: true,
      bytes: blob.size,
      addedAt: Date.now(),
    };
    await saveLocalTrack(offlineTrack, blob);
    return offlineTrack;
  } catch {
    return null;
  }
}

export async function updateLocalTrackMeta(track: LocalTrack): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('tracks', 'readwrite');
    transaction.objectStore('tracks').put(track);
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(transaction.error); };
    transaction.onabort = () => { database.close(); reject(transaction.error); };
  });
}

export function getLocalAudio(id: string) {
  return getValue<Blob>('audio', id);
}

export function getStoredLyrics(id: string) {
  return getValue<string>('lyrics', id);
}

export async function saveStoredLyrics(id: string, text: string): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('lyrics', 'readwrite');
    transaction.objectStore('lyrics').put(text, id);
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(transaction.error); };
    transaction.onabort = () => { database.close(); reject(transaction.error); };
  });
}

export async function loadPlaylistsFromDb(): Promise<Playlist[]> {
  try {
    const database = await openDatabase();
    return await new Promise((resolve, reject) => {
      let items: Playlist[] = [];
      const transaction = database.transaction('playlists', 'readonly');
      const request = transaction.objectStore('playlists').getAll();
      request.onsuccess = () => { items = request.result as Playlist[]; };
      transaction.oncomplete = () => { database.close(); resolve(items.sort((a, b) => a.createdAt - b.createdAt)); };
      transaction.onerror = () => { database.close(); reject(transaction.error); };
      transaction.onabort = () => { database.close(); reject(transaction.error); };
    });
  } catch {
    return [];
  }
}

export async function savePlaylistsToDb(playlists: Playlist[]): Promise<void> {
  try {
    const database = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('playlists', 'readwrite');
      const store = transaction.objectStore('playlists');
      store.clear();
      for (const playlist of playlists) store.put(playlist);
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => { database.close(); reject(transaction.error); };
      transaction.onabort = () => { database.close(); reject(transaction.error); };
    });
  } catch {
    // Ignore IndexedDB errors when private browsing blocks writes.
  }
}

export async function deleteLocalTrack(id: string): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['tracks', 'audio', 'lyrics'], 'readwrite');
    transaction.objectStore('tracks').delete(id);
    transaction.objectStore('audio').delete(id);
    transaction.objectStore('lyrics').delete(id);
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(transaction.error); };
    transaction.onabort = () => { database.close(); reject(transaction.error); };
  });
}

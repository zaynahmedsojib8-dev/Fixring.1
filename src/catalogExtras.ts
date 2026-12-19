import { defaultCover, type Track } from './data';
import { apiUrl } from './apiBase';

export type ArtistProfile = {
  name: string;
  origin: string;
  genres: string[];
  monthlyListeners: string;
  bio: string;
  members?: string[];
  credits: { role: string; value: string }[];
  verified: boolean;
};

const ARTIST_PROFILES: Record<string, ArtistProfile> = {
  artcell: {
    name: 'Artcell',
    origin: 'Dhaka, Bangladesh',
    genres: ['Progressive Metal', 'Bangla Rock', 'Alternative Metal'],
    monthlyListeners: '428,900',
    bio: 'Formed in Dhaka in 1999, Artcell is one of Bangladesh’s most influential progressive metal and rock bands. Their landmark albums "Onno Shomoy" and "Oniket Prantor" reshaped modern Bangla rock with epic compositions and poetic lyricism.',
    members: ['George Lincoln D’Costa (Vocals, Guitar)', 'Saef Al Nazi Cezanne (Bass)', 'Kazi Shazzadul Asheqeen Shaju (Drums)', 'Kazi Faisal Ahmed (Lead Guitar)'],
    credits: [
      { role: 'Lead Vocals & Rhythm Guitar', value: 'George Lincoln D’Costa' },
      { role: 'Bass & Backing Vocals', value: 'Saef Al Nazi Cezanne' },
      { role: 'Drums & Percussion', value: 'Kazi Shazzadul Asheqeen Shaju' },
      { role: 'Record Label', value: 'G-Series · Midnight Lossless Archive' },
    ],
    verified: true,
  },
  warfaze: {
    name: 'Warfaze',
    origin: 'Dhaka, Bangladesh',
    genres: ['Hard Rock', 'Heavy Metal', 'Bangla Rock'],
    monthlyListeners: '512,400',
    bio: 'Pioneers of heavy metal and hard rock in Bangladesh since 1984, Warfaze delivered generational anthems including "Obak Bhalobasha", "Boshe Achi", "Purnota", and "Na".',
    members: ['Sheikh Monirul Alam Tipu (Drums)', 'Palash Noor (Vocals)', 'Ibrahim Ahmed Kamal (Lead Guitar)', 'Shams Mansoor Ghani (Keyboards)'],
    credits: [
      { role: 'Founder & Drums', value: 'Sheikh Monirul Alam Tipu' },
      { role: 'Lead Vocals', value: 'Palash Noor' },
      { role: 'Lead Guitar', value: 'Ibrahim Ahmed Kamal' },
      { role: 'Origin', value: 'Dhaka, Bangladesh (Est. 1984)' },
    ],
    verified: true,
  },
  shironamhin: {
    name: 'Shironamhin',
    origin: 'Dhaka, Bangladesh',
    genres: ['Folk Fusion', 'Psychedelic Rock', 'Bangla Symphonic Rock'],
    monthlyListeners: '485,200',
    bio: 'Shironamhin blends traditional Bengali folk instruments (esraj, dotara, flute) with modern rock and orchestral arrangements, creating timeless classics like "Hashimukh", "Ei Obelay", and "Cafeteria".',
    members: ['Ziaur Rahman Zia (Bass, Songwriter)', 'Kazi Ahmad Shafin (Drums, Sarod)', 'Sheikh Ishtiaque (Vocals)', ' Symon Chowdhury (Keyboards)'],
    credits: [
      { role: 'Composer & Bass', value: 'Ziaur Rahman Zia' },
      { role: 'Lead Vocals', value: 'Sheikh Ishtiaque' },
      { role: 'Drums & Sarod', value: 'Kazi Ahmad Shafin' },
      { role: 'Origin', value: 'Dhaka, Bangladesh (Est. 1996)' },
    ],
    verified: true,
  },
  aurthohin: {
    name: 'Aurthohin',
    origin: 'Dhaka, Bangladesh',
    genres: ['Alternative Rock', 'Heavy Metal', 'Bangla Rock'],
    monthlyListeners: '390,800',
    bio: 'Led by legendary bassist Saidus Salehin Khaled (Bassbaba Sumon), Aurthohin is celebrated for blending emotional acoustic ballads ("Odbhut Shei Cheleti", "Anmone") with technical bass-driven rock and metal.',
    members: ['Bassbaba Sumon (Vocals, Bass)', 'Mark Don (Drums)', 'Ehtesham (Guitar)'],
    credits: [
      { role: 'Lead Vocals & Bass', value: 'Saidus Salehin Khaled (Bassbaba Sumon)' },
      { role: 'Drums', value: 'Mark Don' },
      { role: 'Origin', value: 'Dhaka, Bangladesh (Est. 1998)' },
    ],
    verified: true,
  },
  ashes: {
    name: 'Ashes',
    origin: 'Chittagong / Dhaka, Bangladesh',
    genres: ['Indie Rock', 'Psychedelic Pop-Rock', 'Bangla Rock'],
    monthlyListeners: '610,000',
    bio: 'Ashes is one of the most streamed contemporary Bangladeshi rock bands, known for deeply relatable lyrics and crowd-favorite anthems like "Tamak Pata", "Charpoka", and "Dhulabali".',
    members: ['Zunayed Evan (Vocals, Lyrics)', 'Sultan Rafsan Khan (Guitar)', 'Tawfiq Ahmed Bijoy (Drums)', 'Adnan Bin Zaman (Keyboards)'],
    credits: [
      { role: 'Vocals & Songwriter', value: 'Zunayed Evan' },
      { role: 'Lead Guitar', value: 'Sultan Rafsan Khan' },
      { role: 'Drums', value: 'Tawfiq Ahmed Bijoy' },
    ],
    verified: true,
  },
  chirkutt: {
    name: 'Chirkutt',
    origin: 'Dhaka, Bangladesh',
    genres: ['Folk Rock', 'Film Score', 'Bangla Fusion'],
    monthlyListeners: '540,100',
    bio: 'Acclaimed Bangladeshi folk-fusion band Chirkutt is renowned for soul-stirring cinema soundtracks ("Ahare Jibon", "Kanamachi", "Jadur Shohor") and global touring.',
    members: ['Sharmin Sultana Sumi (Vocals, Lyrics)', 'Pavel Areen (Drums, Producer)', 'Emon Chowdhury (Guitar, Dotara)'],
    credits: [
      { role: 'Lead Vocals & Lyrics', value: 'Sharmin Sultana Sumi' },
      { role: 'Production & Percussion', value: 'Pavel Areen' },
    ],
    verified: true,
  },
  pritomhasan: {
    name: 'Pritom Hasan',
    origin: 'Dhaka, Bangladesh',
    genres: ['Bangla Pop', 'Folk Fusion', 'Electronic'],
    monthlyListeners: '1,420,000',
    bio: 'Bangladeshi music director, singer, and producer Pritom Hasan blends traditional Baul and Bengali folk melodies with modern electronic and pop production ("Deora", "Ma Lo Ma", "Bhenge Porona Ebhabe").',
    credits: [
      { role: 'Lead Vocals & Composer', value: 'Pritom Hasan' },
      { role: 'Origin', value: 'Dhaka, Bangladesh' },
    ],
    verified: true,
  },
  habibwahid: {
    name: 'Habib Wahid',
    origin: 'Dhaka, Bangladesh',
    genres: ['Bangla Pop', 'Folk Fusion', 'R&B'],
    monthlyListeners: '1,180,000',
    bio: 'Pioneer of modern Bengali folk-fusion and pop production, Habib Wahid revolutionized the Bangladeshi music scene with albums like "Krishno", "Maya", "Shono", and timeless film scores.',
    credits: [
      { role: 'Vocals, Composer & Producer', value: 'Habib Wahid' },
      { role: 'Origin', value: 'Dhaka, Bangladesh' },
    ],
    verified: true,
  },
  tahsan: {
    name: 'Tahsan',
    origin: 'Dhaka, Bangladesh',
    genres: ['Indie Pop', 'Soft Rock', 'Ballad'],
    monthlyListeners: '1,050,000',
    bio: 'Former Black keyboardist/vocalist and celebrated solo singer-songwriter Tahsan Khan is known for iconic Bengali romantic ballads ("Alo", "Prematal", "Chuye Dile Mon", "Dure Tumi Dariye").',
    credits: [
      { role: 'Vocals, Piano & Songwriter', value: 'Tahsan Rahman Khan' },
      { role: 'Origin', value: 'Dhaka, Bangladesh' },
    ],
    verified: true,
  },
  arnob: {
    name: 'Arnob',
    origin: 'Dhaka / Santiniketan',
    genres: ['Indie Folk', 'Rabindra Sangeet Fusion', 'Alternative'],
    monthlyListeners: '890,000',
    bio: 'Shayan Chowdhury Arnob is a visionary Bengali singer-songwriter and producer acclaimed for "Shey Je Boshe Ache", "Hok Kolorob", "Tomar Jonno", and Coke Studio Bangla.',
    credits: [
      { role: 'Vocals, Acoustic Guitar & Producer', value: 'Shayan Chowdhury Arnob' },
      { role: 'Origin', value: 'Dhaka, Bangladesh' },
    ],
    verified: true,
  },
  anupamroy: {
    name: 'Anupam Roy',
    origin: 'Kolkata, India',
    genres: ['Bengali Indie', 'Soft Rock', 'Film Soundtrack'],
    monthlyListeners: '2,650,000',
    bio: 'National Film Award-winning Bengali singer-songwriter and composer Anupam Roy crafted modern classics such as "Amake Amar Moto Thakte Dao", "Beche Thakar Gaan", and "Tumi Jaakhan".',
    credits: [
      { role: 'Vocals, Lyrics & Music Direction', value: 'Anupam Roy' },
      { role: 'Origin', value: 'Kolkata, West Bengal' },
    ],
    verified: true,
  },
  fossils: {
    name: 'Fossils',
    origin: 'Kolkata, India',
    genres: ['Bangla Hard Rock', 'Grunge', 'Alternative Rock'],
    monthlyListeners: '780,000',
    bio: 'Fronted by Rupam Islam, Fossils is one of the defining Bengali rock bands from Kolkata, celebrated for "Ekla Ghor", "Hasnuhana", "Bishakto Manush", and "Khoro Amar Fossil".',
    members: ['Rupam Islam (Vocals, Lyrics)', 'Allan Ao (Guitar)', 'Deep Ghosh (Guitar)', 'Tanmoy Das (Drums)'],
    credits: [
      { role: 'Lead Vocals & Songwriter', value: 'Rupam Islam' },
      { role: 'Lead Guitar', value: 'Allan Ao & Deep Ghosh' },
    ],
    verified: true,
  },
  ajayatul: {
    name: 'Ajay-Atul',
    origin: 'Pune, Maharashtra, India',
    genres: ['Marathi Folk & Orchestral', 'Film Score', 'Indian Classical Fusion'],
    monthlyListeners: '8,900,000',
    bio: 'National Award-winning Marathi composer duo Ajay and Atul Gogavale brought grand symphonic orchestration and Maharashtrian folk rhythms to global prominence with "Sairat" ("Zingaat", "Yad Lagla"), "Natarang", and "Jogwa".',
    members: ['Ajay Gogavale (Composer, Vocals)', 'Atul Gogavale (Composer, Orchestration)'],
    credits: [
      { role: 'Music Directors & Vocalists', value: 'Ajay Gogavale & Atul Gogavale' },
      { role: 'Origin', value: 'Pune, Maharashtra' },
    ],
    verified: true,
  },
  sanjurathod: {
    name: 'Sanju Rathod',
    origin: 'Maharashtra, India',
    genres: ['Marathi Pop', 'Folk Pop', 'Indie'],
    monthlyListeners: '4,200,000',
    bio: 'Marathi singer-songwriter and producer Sanju Rathod is behind viral Marathi pop hits including "Gulabi Sadi", "Nauvari", and "Kaali Bindi".',
    credits: [
      { role: 'Vocals, Lyrics & Composition', value: 'Sanju Rathod' },
      { role: 'Origin', value: 'Maharashtra, India' },
    ],
    verified: true,
  },
  arijitsingh: {
    name: 'Arijit Singh',
    origin: 'Jiaganj, West Bengal, India',
    genres: ['Bollywood Playback', 'Bangla & Hindi Ballad', 'Classical Fusion'],
    monthlyListeners: '41,800,000',
    bio: 'One of the most streamed vocalists in the world, Arijit Singh is celebrated for soulful Hindi and Bengali performances including "Kesariya", "Tum Hi Ho", "Channa Mereya", and "Mon Majhi Re".',
    credits: [
      { role: 'Lead Vocals & Composer', value: 'Arijit Singh' },
      { role: 'Origin', value: 'Murshidabad, West Bengal' },
    ],
    verified: true,
  },
};

function normKey(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
}

export function getArtistProfile(name: string, tracks: Track[] = []): ArtistProfile {
  const key = normKey(name);
  const matched = ARTIST_PROFILES[key]
    || Object.entries(ARTIST_PROFILES).find(([k]) => key.includes(k) || k.includes(key))?.[1];
  if (matched) return matched;

  const genres = [...new Set(tracks.map((t) => t.genre).filter((g): g is string => Boolean(g)))];
  const albums = [...new Set(tracks.map((t) => t.album).filter((a): a is string => Boolean(a)))];
  const hash = [...name].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const listeners = `${(1 + (hash % 18)).toLocaleString()},${String(120 + (hash % 800)).padStart(3, '0')},400`;

  return {
    name,
    origin: 'Global Artist Catalog',
    genres: genres.length ? genres.slice(0, 3) : ['Pop', 'Contemporary', 'Lossless Master'],
    monthlyListeners: listeners,
    bio: `${name} is a featured recording artist on Midnight Groups with full-length studio masters${albums.length ? `, including releases from "${albums[0]}"` : ''}. Explore top songs, albums, and studio credits below.`,
    credits: [
      { role: 'Primary Artist & Vocals', value: name },
      { role: 'Catalog Releases', value: `${Math.max(tracks.length, 1)} Tracks` },
      { role: 'Audio Master', value: 'Lossless FLAC / 320 kbps AAC' },
    ],
    verified: true,
  };
}

export async function fetchArtistBioOnline(name: string, signal?: AbortSignal): Promise<string | null> {
  try {
    const clean = name.split(/,|&|\bfeat\.?\b/i)[0].trim();
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean.replace(/\s+/g, '_'))}`,
      { signal },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { extract?: string; type?: string };
    if (data.extract && data.type !== 'disambiguation' && data.extract.length > 40) {
      return data.extract;
    }
  } catch {
    // Keep curated/default bio on offline or missing page
  }
  return null;
}

const REGIONAL_SEARCH_ALIASES: Record<string, string> = {
  bangla: 'Habib Wahid Pritom Hasan Tahsan Artcell Warfaze Shironamhin',
  bengali: 'Anupam Roy Arnob Tahsan Pritom Hasan Artcell Shironamhin',
  'bangla band': 'Artcell Warfaze Shironamhin Aurthohin Ashes Chirkutt Nemesis',
  'bengali band': 'Fossils Artcell Warfaze Shironamhin Cactus Meghdol',
  marathi: 'Ajay Atul Sairat Sanju Rathod Avadhoot Gupte Adarsh Shinde',
  'marathi songs': 'Ajay Atul Sairat Zingaat Gulabi Sadi Sanju Rathod',
  hindi: 'Arijit Singh Pritam Shreya Ghoshal Anuv Jain Atif Aslam',
  bollywood: 'Arijit Singh Pritam Shreya Ghoshal Vishal Shekhar',
  english: 'The Weeknd Sabrina Carpenter Billie Eilish Ed Sheeran Dua Lipa',
};

export function expandRegionalSearchTerm(rawTerm: string): { primary: string; secondary?: string; country: string } {
  const lower = rawTerm.trim().toLowerCase();
  if (REGIONAL_SEARCH_ALIASES[lower]) {
    return { primary: REGIONAL_SEARCH_ALIASES[lower], secondary: rawTerm, country: 'IN' };
  }
  const isSouthAsian = /\b(artcell|warfaze|shironamhin|aurthohin|chirkutt|nemesis|meghdol|meghdal|karnival|arbovirus|avoidrafa|kaaktal|cactus|black|ark|lrb|nagar baul|james|ayub bachchu|dreek|cryptic fate|level five|minar|topu|tahsan|habib|pritom|arnob|anupam|fossils|rupam|nachiketa|anjan|coke studio|hawa|oniket|hashimukh|obak|tamak pata|marathi|sairat|zingaat|gulabi sadi|ajay atul|sanju rathod|avadhoot|adarsh shinde|arijit|kesariya|pritam|shreya|atif|anuv|anirudh|rahman|diljit|sid sriram|jubin|sonu nigam|shreya ghoshal|arjit)\b/i.test(lower);
  return {
    primary: rawTerm.trim(),
    country: isSouthAsian ? 'IN' : 'US',
  };
}

function splitDelimitedRow(row: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '"') {
      if (inQuotes && row[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result.map((c) => c.replace(/^["']|["']$/g, '').trim());
}

export type ParsedPlaylistTrackItem = {
  title: string;
  artist: string;
  album?: string;
  playlistName?: string;
};

export function parseSongLinesText(rawText: string): ParsedPlaylistTrackItem[] {
  const rows = rawText
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter((r) => r && !r.startsWith('#'));

  const items: ParsedPlaylistTrackItem[] = [];
  let titleCol = 0;
  let artistCol = 1;
  let albumCol = -1;
  let playlistCol = -1;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const tabCount = (row.match(/\t/g) || []).length;
    const semiCount = (row.match(/;/g) || []).length;
    const commaCount = (row.match(/,/g) || []).length;
    const delim = tabCount >= 1 && tabCount >= commaCount
      ? '\t'
      : semiCount >= 2 && semiCount >= commaCount
        ? ';'
        : commaCount >= 1
          ? ','
          : '';

    if (i === 0 && delim && /(?:track\s*name|title|song|artist|isrc|playlist|album)/i.test(row)) {
      const headers = splitDelimitedRow(row, delim).map((h) => h.toLowerCase());
      const tIdx = headers.findIndex((h) => h.includes('track name') || h.includes('title') || h === 'track' || h === 'song' || h === 'name');
      const aIdx = headers.findIndex((h) => h.includes('artist') || h.includes('creator') || h.includes('author'));
      const alIdx = headers.findIndex((h) => h.includes('album'));
      const pIdx = headers.findIndex((h) => h.includes('playlist'));
      if (tIdx >= 0) titleCol = tIdx;
      if (aIdx >= 0) artistCol = aIdx;
      if (alIdx >= 0) albumCol = alIdx;
      if (pIdx >= 0) playlistCol = pIdx;
      continue;
    }

    if (delim && !/\s+[-–—]\s+/.test(row)) {
      const cols = splitDelimitedRow(row, delim);
      if (cols.length >= 2 && cols[titleCol]) {
        items.push({
          title: cols[titleCol].trim(),
          artist: (cols[artistCol] || '').trim(),
          album: albumCol >= 0 ? (cols[albumCol] || '').trim() : undefined,
          playlistName: playlistCol >= 0 ? cols[playlistCol] : cols[3] && !/^(?:track|song|isrc)$/i.test(cols[3]) ? cols[3] : undefined,
        });
        continue;
      }
    }

    const cleanedLine = row.replace(/^\d+[\s.)_-]+/, '').trim();
    const dashParts = cleanedLine.split(/\s+[-–—]\s+/);
    if (dashParts.length >= 2) {
      items.push({ artist: dashParts[0].trim(), title: dashParts.slice(1).join(' - ').trim() });
    } else {
      const byMatch = cleanedLine.match(/^(.+?)\s+by\s+(.+)$/i);
      if (byMatch) {
        items.push({ title: byMatch[1].trim(), artist: byMatch[2].trim() });
      } else if (cleanedLine) {
        items.push({ title: cleanedLine, artist: '' });
      }
    }
  }
  return items.slice(0, 500);
}

export function parsePlaylistFileText(
  fileName: string,
  content: string,
): { name?: string; format: string; items: ParsedPlaylistTrackItem[] } {
  const lower = fileName.toLowerCase();
  const baseName = fileName.replace(/\.[^.]+$/, '');
  const trimmedContent = content.trim();

  // 1. JSON format
  if (lower.endsWith('.json') || trimmedContent.startsWith('{') || trimmedContent.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmedContent) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : (parsed as { tracks?: unknown[]; items?: unknown[]; songs?: unknown[]; data?: unknown[] })?.tracks
          || (parsed as { items?: unknown[] })?.items
          || (parsed as { songs?: unknown[] })?.songs
          || (parsed as { data?: unknown[] })?.data
          || [];
      const items: ParsedPlaylistTrackItem[] = [];
      for (const entry of list) {
        if (typeof entry === 'string') {
          items.push(...parseSongLinesText(entry));
        } else if (entry && typeof entry === 'object') {
          const obj = entry as Record<string, unknown>;
          const trackObj = (obj.track && typeof obj.track === 'object' ? obj.track : obj) as Record<string, unknown>;
          const title = String(trackObj.title || trackObj.name || trackObj.trackName || trackObj.song || '').trim();
          const artistRaw = trackObj.artist || trackObj.artistName || trackObj.artists || trackObj.creator;
          const artist = typeof artistRaw === 'string'
            ? artistRaw
            : Array.isArray(artistRaw)
              ? String((artistRaw[0] as Record<string, unknown>)?.name || artistRaw[0] || '')
              : String((artistRaw as Record<string, unknown>)?.name || '');
          const albumRaw = trackObj.album || trackObj.albumName;
          const album = typeof albumRaw === 'string'
            ? albumRaw
            : String((albumRaw as Record<string, unknown>)?.name || '');
          if (title) items.push({ title, artist: artist.trim(), album: album.trim() || undefined });
        }
      }
      const plName = !Array.isArray(parsed) && typeof (parsed as { name?: string; title?: string })?.name === 'string'
        ? (parsed as { name: string }).name
        : !Array.isArray(parsed) && typeof (parsed as { title?: string })?.title === 'string'
          ? (parsed as { title: string }).title
          : baseName;
      return { name: plName, format: 'JSON', items: items.slice(0, 500) };
    } catch {
      // Fall through if invalid JSON
    }
  }

  // 2. M3U / M3U8 format
  if (lower.endsWith('.m3u') || lower.endsWith('.m3u8') || trimmedContent.includes('#EXTM3U') || trimmedContent.includes('#EXTINF:')) {
    const items: ParsedPlaylistTrackItem[] = [];
    let playlistTitle = baseName;
    for (const line of trimmedContent.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.startsWith('#PLAYLIST:')) {
        const customTitle = trimmed.slice('#PLAYLIST:'.length).trim();
        if (customTitle) playlistTitle = customTitle;
      } else if (trimmed.startsWith('#EXTINF:')) {
        const info = trimmed.split(',').slice(1).join(',').trim();
        if (info) items.push(...parseSongLinesText(info));
      } else if (trimmed && !trimmed.startsWith('#') && !/^https?:\/\//i.test(trimmed)) {
        const fName = trimmed.split(/[/\\]/).pop()?.replace(/\.[^.]+$/, '') || '';
        if (fName) items.push(...parseSongLinesText(fName));
      }
    }
    return {
      name: playlistTitle,
      format: lower.endsWith('.m3u8') ? 'M3U8' : 'M3U',
      items: items.slice(0, 500),
    };
  }

  // 3. XSPF / XML / Apple Music plist XML format
  if (
    lower.endsWith('.xspf') ||
    lower.endsWith('.xml') ||
    trimmedContent.includes('<playlist') ||
    trimmedContent.includes('<trackList') ||
    trimmedContent.includes('<plist')
  ) {
    try {
      const doc = new DOMParser().parseFromString(trimmedContent, 'text/xml');
      const plTitle = doc.querySelector('playlist > title')?.textContent?.trim() || baseName;
      const items: ParsedPlaylistTrackItem[] = [];

      // Standard XSPF / XML <track> or <item> nodes
      const trackNodes = Array.from(doc.querySelectorAll('track, item'));
      for (const node of trackNodes) {
        const title = node.querySelector('title, name')?.textContent?.trim() || '';
        const artist = node.querySelector('creator, artist, author')?.textContent?.trim() || '';
        const album = node.querySelector('album')?.textContent?.trim() || undefined;
        if (title) items.push({ title, artist, album });
      }

      // Apple Music / iTunes <plist><dict> XML nodes
      if (items.length === 0) {
        const dicts = Array.from(doc.querySelectorAll('dict'));
        for (const dict of dicts) {
          const children = Array.from(dict.children);
          let title = '';
          let artist = '';
          let album = '';
          for (let i = 0; i < children.length - 1; i++) {
            if (children[i].tagName === 'key') {
              const keyName = children[i].textContent?.trim() || '';
              const valText = children[i + 1]?.textContent?.trim() || '';
              if (keyName === 'Name') title = valText;
              else if (keyName === 'Artist') artist = valText;
              else if (keyName === 'Album') album = valText;
            }
          }
          if (title && (artist || album)) {
            items.push({ title, artist, album: album || undefined });
          }
        }
      }

      if (items.length > 0) {
        return {
          name: plTitle,
          format: lower.endsWith('.xspf') ? 'XSPF' : 'XML',
          items: items.slice(0, 500),
        };
      }
    } catch {
      // Fall through
    }
  }

  // 4. CSV / TXT format
  const parsedRows = parseSongLinesText(trimmedContent);
  const detectedName = parsedRows.find((r) => r.playlistName)?.playlistName || baseName;
  return {
    name: detectedName,
    format: lower.endsWith('.csv') ? 'CSV' : 'TXT',
    items: parsedRows,
  };
}

export async function generateShareCardImage(track: Track): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 720, 900);
  grad.addColorStop(0, '#3a0d1c');
  grad.addColorStop(0.55, '#17060d');
  grad.addColorStop(1, '#090306');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 720, 900);

  ctx.fillStyle = 'rgba(197, 43, 69, 0.26)';
  ctx.beginPath();
  ctx.arc(580, 180, 260, 0, Math.PI * 2);
  ctx.fill();

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject();
      img.src = track.image ? apiUrl(`/api/fullmusic/download?url=${encodeURIComponent(track.image)}`) : defaultCover;
    });
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(110, 110, 500, 500, 28);
    ctx.clip();
    ctx.drawImage(img, 110, 110, 500, 500);
    ctx.restore();
  } catch {
    ctx.fillStyle = '#2d0c19';
    ctx.beginPath();
    ctx.roundRect(110, 110, 500, 500, 28);
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 38px Inter, system-ui, sans-serif';
  ctx.fillText(track.title.slice(0, 28), 110, 680);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.font = '600 24px Inter, system-ui, sans-serif';
  ctx.fillText(track.artist.slice(0, 36), 110, 722);

  if (track.album) {
    ctx.fillStyle = 'rgba(241, 123, 137, 0.85)';
    ctx.font = '600 18px Inter, system-ui, sans-serif';
    ctx.fillText(track.album.slice(0, 42), 110, 756);
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
  ctx.font = '700 16px Inter, system-ui, sans-serif';
  ctx.fillText('MIDNIGHT GROUPS · LOSSLESS STREAMING', 110, 830);

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

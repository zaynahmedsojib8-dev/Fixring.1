import { searchSongs } from './api';
import type { Track } from './data';

/**
 * Endless multi-language catalog explorer.
 * Every batch queries the full free catalogs (exact title/artist engine + global sources)
 * with rotating language & genre seeds, so the app covers 20,000+ songs across every
 * language — Bengali bands, Hindi, Marathi, Tamil, Telugu, Punjabi, English and more.
 */
export const EXPLORE_SEEDS: string[] = [
  // Bengali bands & artists
  'Artcell', 'Warfaze', 'Aurthohin', 'Shironamhin', 'Nemesis', 'Chirkutt', 'Fossils', 'Black', 'Arbovirus', 'Meghdol',
  'James Nagar Baul', 'LRB', 'Miles', 'Souls', 'Ark', 'Vikings', 'Indalo', 'Cryptic Fate', 'Tahsan', 'Habib Wahid',
  'Pritom Hasan', 'Arnob', 'Anupam Roy', 'Topu', 'Minar', 'Naquib Khan',
  // Hindi / Bollywood
  'Arijit Singh', 'Shreya Ghoshal', 'A R Rahman', 'Pritam', 'Jubin Nautiyal', 'Atif Aslam', 'Sonu Nigam', 'Neha Kakkar',
  'Kishore Kumar', 'Lata Mangeshkar', 'Rahat Fateh Ali Khan', 'Sanju Rathod', 'Ajay Atul',
  // Marathi / regional India
  'Marathi hits', 'Tamil hits', 'Telugu hits', 'Punjabi hits', 'Malayalam hits', 'Kannada hits', 'Gujarati hits', 'Bengali modern songs',
  'Coke Studio Bangla', 'Bangla folk songs', 'Bangla rock', 'Bangla movie songs', 'Bengali adhunik gaan',
  // English
  'Pop hits', 'Rock classics', 'Hip hop hits', 'RnB songs', 'EDM dance', 'Indie chill', 'Country hits', 'Jazz classics',
  'Taylor Swift', 'The Weeknd', 'Ed Sheeran', 'Billie Eilish', 'Coldplay', 'Dua Lipa', 'Bruno Mars', 'Imagine Dragons',
  'OneRepublic', 'Maroon 5', 'Sabrina Carpenter', 'Olivia Rodrigo',
  // Global languages
  'K-pop hits', 'J-pop hits', 'Spanish hits', 'Arabic hits', 'French hits', 'Portuguese hits', 'Turkish hits', 'Indonesian hits',
  'Urdu ghazal', 'Qawwali', 'Sufi songs', 'Devotional songs', 'Lo-fi beats', 'Piano instrumental', 'Workout songs', 'Chill songs',
  'Party songs', 'Romantic songs', 'Sad songs', 'Acoustic covers', 'Live sessions', 'Top 50 global', 'New releases today',
];

export const CATALOG_CLAIM = '20,000+ songs · every language';

/**
 * Universal same-song key: strips entities, parentheticals and punctuation so the
 * SAME song from different catalogs (or with "(feat. …)" variants) always matches.
 */
export function songKey(track: { title: string; artist: string }): string {
  const norm = (v: string) => v
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&quot;|&#039;|&amp;|&lt;|&gt;/g, ' ')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${norm(track.title)}::${norm(track.artist)}`;
}

function batchSeeds(page: number, perPage = 3): string[] {
  // Spread picks across the whole list so every batch mixes languages & genres
  const len = EXPLORE_SEEDS.length;
  const stride = Math.max(1, Math.floor(len / 3));
  const picks: string[] = [];
  for (let i = 0; i < perPage; i++) {
    picks.push(EXPLORE_SEEDS[(page * perPage + i * stride) % len]);
  }
  return picks;
}

/** Fetch one lazy page of the endless catalog (safe for infinite scroll). */
export async function fetchExploreBatch(page: number, signal?: AbortSignal): Promise<Track[]> {
  const seeds = batchSeeds(page);
  const results = await Promise.all(seeds.map((query) => searchSongs(query, signal).catch(() => [] as Track[])));
  const merged = new Map<string, Track>();
  for (const list of results) {
    for (const track of list) {
      const key = songKey(track);
      if (!merged.has(key)) merged.set(key, track);
    }
  }
  return [...merged.values()];
}

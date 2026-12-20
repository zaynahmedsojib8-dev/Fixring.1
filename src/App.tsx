import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowDown, ArrowUp, ArrowUpRight, AudioLines, Bell, Captions, Check, CheckSquare, ChevronDown, ChevronLeft, ChevronRight,
  ClipboardPaste, Clock3, Copy, Disc3, Download, Eye, EyeOff, FileText, FolderOpen, Gauge, GripVertical, Heart, House, ImagePlus, LayoutGrid, Library, Link2, ListMusic,
  LoaderCircle, Lock, LogIn, LogOut, Mail, Maximize2, Mic, Mic2, MoreHorizontal, Music2, PanelLeftClose, PanelLeftOpen,
  Pause, PictureInPicture2, Pin, Play, Plus, Radio, Repeat2, Repeat1, Search, Share2, ShieldCheck, Shuffle,
  SkipBack, SkipForward, SlidersHorizontal, Sparkles, Square, Timer, Trash2, Users, UserRound, Volume2, VolumeX, Wifi, WifiOff, X,
  type LucideIcon,
} from 'lucide-react';
import {
  COUNTRY_OPTIONS, fetchRegionalSongs, findAnyStreamFallback, findPreview, getSearchSuggestions, isLikelySameSong,
  isFullLengthStream, isVerifiedFullDuration, lookupTrackMetadata, popularSearchQueries, resolveFullTrackStream,
  searchOfflineCatalog, searchSongs, syncDatabaseCatalog,
} from './api';
import {
  fetchArtistBioOnline, generateShareCardImage, getArtistProfile,
} from './catalogExtras';
import { cacheVideoId, findYouTubeMatch, findYouTubeMatchCandidates, getCachedVideoId, registerImageFallback, resolveDirectAudioStream, spotifySearch, takeImageFallback } from './spotifyApi';
import { getYouTubeController } from './youtubePlayer';
import { applyAudioFx, fxOutputIsSilent, isFxRoutableUrl, EQ_BAND_LABELS, EQ_PRESETS, type EqBands } from './audioFx';
import { avatarColorFor, clearProfile, guestName, hasSeenLoginV2, hasSeenLoginV3, hasSeenLoginV4, hashPin, loadProfile, markLoginSeenV2, markLoginSeenV3, markLoginSeenV4, saveProfile, verifyPin, type PartyProfile } from './profile';
import { PinInput } from './PinInput';
import { clearCloudSession, fetchCloudMe, getCloudSession, isCloudConfigured, requestGmailOtp, saveCloudSession, verifyGmailOtp as verifyGmailOtpApi, type CloudSession } from './cloudAuth';

const LazyListeningParty = lazy(() => import('./listeningParty').then((m) => ({ default: m.ListeningPartyView })));
const MemoPoster = memo(Poster);
const MemoMediaCard = memo(MediaCard);
const MemoRail = memo(Rail);
const MemoTrackTable = memo(TrackTable);
const MemoTopHitsRows = memo(TopHitsRows);
const LazyTransferModal = lazy(() => import('./playlistTransfer').then((m) => ({ default: m.PlaylistTransferModal })));
import { LandingView } from './Landing';
import { CATALOG_CLAIM, fetchExploreBatch, songKey } from './catalogExplore';
import LyricsPanel, { AmbientBackdrop, useCoverPalette } from './LyricsPanel';
import { fetchLyrics, fitLyricsToDuration, parseImportedLyrics, type LyricsData } from './lyrics';
import {
  blobToCoverDataUrl, buildImportedTrack, cacheTrackForOffline, deleteLocalTrack, findMatchingLocalTrack, getLocalAudio, getStoredLyrics,
  isAudioFile, listLocalTracks, loadPlaylistsFromDb, saveLocalTrack, savePlaylistsToDb, saveStoredLyrics, updateLocalTrackMeta, withAudioMime,
  type LocalTrack,
} from './localLibrary';
import {
  allFeaturedTracks, defaultCover, genres, likedCover, logoUrl, moodTiles, newMusic,
  topHits, trending, type Playlist, type Track,
} from './data';

type MusicActions = {
  play: (track: Track, list?: Track[]) => void;
  playList: (list: Track[], shuffled?: boolean) => void;
  playNext: (track: Track) => void;
  addToQueue: (track: Track) => void;
  createStation: (track: Track) => void;
  toggleLike: (track: Track) => void;
  isLiked: (track: Track) => boolean;
  saveOffline: (track: Track) => void;
  isSavedOffline: (track: Track) => boolean;
  isDownloading: (track: Track) => boolean;
  addToPlaylist: (id: string, track: Track) => void;
  createPlaylist: (collab?: boolean) => void;
  openImportPlaylist: () => void;
  importFiles: (targetPlaylistId?: string) => void;
  importLyrics: (track: Track) => void;
  openSongOptions: (track: Track, tab?: 'lyrics' | 'details') => void;
  viewLyrics: (track: Track) => void;
  shareImage: (track: Track) => void;
  shareLink: (track: Track) => void;
  copyLink: (track: Track) => void;
  openSleepTimer: () => void;
  openPiP: (track: Track) => void;
  selectMode: boolean;
  selectedTrackIds: string[];
  toggleSelectMode: (initialTrack?: Track) => void;
  toggleSelectTrack: (track: Track) => void;
  clearSelectedTracks: () => void;
  batchQueueSelected: () => void;
  batchDownloadSelected: () => void;
  changePlaylistCover: (playlistId: string) => void;
  removeLocal: (track: Track) => void;
  importing: boolean;
  playlists: Playlist[];
  activeId?: string;
  playing: boolean;
};

type PlaybackSource = { kind: 'local' | 'preview' | 'youtube'; format?: string; fileId?: string; lossless: boolean };

const navItems: { label: string; to: string; icon: LucideIcon }[] = [
  { label: 'Home', to: '/home', icon: House },
  { label: 'Search', to: '/search', icon: Search },
  { label: 'New', to: '/browse', icon: LayoutGrid },
  { label: 'Radio', to: '/radio', icon: Radio },
  { label: 'Podcasts', to: '/podcasts', icon: Mic2 },
  { label: 'Library', to: '/library', icon: Library },
  { label: 'Lyrics', to: '/lyrics', icon: Captions },
  { label: 'Listening Party', to: '/party', icon: Users },
];

function storedArray<T>(key: string): T[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value as T[] : [];
  } catch {
    return [];
  }
}

function safeSaveStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors; IndexedDB backs up playlists and local tracks.
  }
}

function handleImgError(event: React.SyntheticEvent<HTMLImageElement>) {
  const img = event.currentTarget;
  const rawSrc = img.getAttribute('src') || '';
  const fallback = takeImageFallback(rawSrc);
  if (fallback && img.dataset.fallbackTried !== '1') {
    img.dataset.fallbackTried = '1';
    img.src = fallback;
    return;
  }
  if (img.src && !img.src.endsWith(defaultCover)) {
    img.src = defaultCover;
  }
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return '0:00';
  const total = Math.floor(Math.max(0, seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function EmptyState({ icon: Icon = Music2, title, detail, action }: {
  icon?: LucideIcon; title: string; detail?: string; action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon size={27} strokeWidth={1.7} /></span>
      <h3>{title}</h3>
      {detail && <p>{detail}</p>}
      {action}
    </div>
  );
}

function TrackMenu({ track, actions, onRemove, className = '' }: {
  track: Track; actions: MusicActions; onRemove?: () => void; className?: string;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const removable = onRemove !== undefined;

  useLayoutEffect(() => {
    if (!open || !menuRef.current || !popupRef.current) return;
    const trigger = menuRef.current.getBoundingClientRect();
    const popup = popupRef.current.getBoundingClientRect();
    const below = trigger.bottom + popup.height + 6 <= window.innerHeight - 8;
    setPosition({
      top: below ? trigger.bottom + 6 : Math.max(8, trigger.top - popup.height - 6),
      left: Math.max(8, Math.min(trigger.right - popup.width, window.innerWidth - popup.width - 8)),
    });
  }, [open, playlistOpen, actions.playlists.length, removable]);

  useEffect(() => {
    if (!open) {
      setPlaylistOpen(false);
      return;
    }
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node) && !popupRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleScroll = (event: Event) => {
      if (popupRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    const dismiss = () => setOpen(false);
    document.addEventListener('mousedown', close);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);

  const run = (action: () => void) => {
    action();
    setOpen(false);
  };

  return (
    <div className={`track-menu-anchor ${open ? 'menu-open' : ''} ${className}`} ref={menuRef}>
      <button className="icon-button more-button" type="button" aria-label={`Options for ${track.title}`}
        aria-expanded={open} onClick={(event) => { event.stopPropagation(); setOpen(!open); }}>
        <MoreHorizontal size={19} />
      </button>
      {open && createPortal(
        <div className="track-menu track-menu-portal" role="menu" ref={popupRef} style={position} onClick={(event) => event.stopPropagation()}>
          <div className="menu-track-title">{track.title}<span>{track.artist}</span></div>
          <button type="button" role="menuitem" onClick={() => run(() => actions.playNext(track))}>
            <ListMusic size={15} /> Play next
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => actions.addToQueue(track))}>
            <Plus size={15} /> Add to queue
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => actions.createStation(track))}>
            <Radio size={15} /> Create Station
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => run(() => {
              actions.play(track);
              navigate('/party');
            })}
          >
            <Users size={15} /> Listening Party
          </button>
          <button type="button" role="menuitem" onClick={() => setPlaylistOpen((prev) => !prev)}>
            <Music2 size={15} /> Add to playlist
          </button>
          {playlistOpen && (
            <div className="menu-sublist">
              {actions.playlists.map((playlist) => (
                <button type="button" role="menuitem" key={playlist.id}
                  onClick={() => run(() => actions.addToPlaylist(playlist.id, track))}>
                  <Music2 size={14} /> <span className="truncate">{playlist.name}</span>
                </button>
              ))}
              <button type="button" role="menuitem" onClick={() => run(() => actions.createPlaylist(false))}>
                <Plus size={14} /> New playlist
              </button>
            </div>
          )}
          <button type="button" role="menuitem" onClick={() => run(() => actions.saveOffline(track))} disabled={actions.isDownloading(track)}>
            {actions.isDownloading(track) ? <LoaderCircle className="spin" size={15} /> : actions.isSavedOffline(track) ? <Check size={15} /> : <Download size={15} />}
            {actions.isDownloading(track) ? 'Downloading...' : actions.isSavedOffline(track) ? 'Downloaded' : 'Download'}
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => actions.toggleSelectMode(track))}>
            <CheckSquare size={15} /> Select songs
          </button>
          <div className="menu-divider" />
          <button type="button" role="menuitem" onClick={() => run(() => actions.shareImage(track))}>
            <ImagePlus size={15} /> Share image
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => actions.shareLink(track))}>
            <Share2 size={15} /> Share link
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => actions.copyLink(track))}>
            <Copy size={15} /> Copy link
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => actions.openSleepTimer())}>
            <Timer size={15} /> Sleep timer
          </button>
          <div className="menu-divider" />
          <button
            type="button"
            role="menuitem"
            onClick={() => run(() => navigate(`/album/${encodeURIComponent(track.album || track.title)}?artist=${encodeURIComponent(track.artist)}`))}
          >
            <Disc3 size={15} /> Go to album
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => run(() => navigate(`/artist/${encodeURIComponent(track.artist)}`))}
          >
            <Mic2 size={15} /> Go to artist
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => actions.viewLyrics(track))}>
            <Captions size={15} /> View lyrics
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => actions.openPiP(track))}>
            <PictureInPicture2 size={15} /> Picture-in-Picture
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => actions.openSongOptions(track, 'details'))}>
            <SlidersHorizontal size={15} /> Edit song details
          </button>
          {track.source === 'local' && <button type="button" role="menuitem" onClick={() => run(() => actions.removeLocal(track))}>
            <Trash2 size={15} /> Delete
          </button>}
          {onRemove && <button type="button" role="menuitem" onClick={() => run(onRemove)}>
            <Trash2 size={15} /> Remove
          </button>}
        </div>, document.body
      )}
    </div>
  );
}

function Poster({ eyebrow, title, subtitle, image, kind, onClick }: {
  eyebrow: string; title: string; subtitle: string; image?: string;
  kind?: 'liked' | 'podcast' | 'wrapped'; onClick: () => void;
}) {
  return (
    <button className={`poster-card poster-${kind || 'art'}`} type="button" onClick={onClick}>
      {image ? (
        <>
          <div className="poster-blur" style={{ backgroundImage: `url("${image}")` }} />
          <img src={image} alt="" className="poster-image" loading="lazy" decoding="async" />
        </>
      ) : kind === 'podcast' ? (
        <Mic2 className="poster-symbol" size={80} strokeWidth={1.7} />
      ) : (
        <span className="poster-year">'26</span>
      )}
      <span className="poster-shade" />
      <span className="poster-copy">
        <span className="poster-eyebrow">{eyebrow}</span>
        <span className="poster-title">{title}</span>
        <span className="poster-subtitle">{subtitle}</span>
      </span>
      <span className="poster-hover"><ArrowUpRight size={20} /></span>
    </button>
  );
}

function MediaCard({ track, list, actions }: { track: Track; list: Track[]; actions: MusicActions }) {
  const navigate = useNavigate();
  return (
    <article className="media-card">
      <div className="media-cover-wrap">
        <button className="media-cover" type="button" onClick={() => actions.play(track, list)}
          aria-label={`Play ${track.title} by ${track.artist}`}>
          <img src={track.image || defaultCover} alt="" loading="lazy" decoding="async" onError={handleImgError} />
          <span className="media-play"><Play size={21} fill="currentColor" strokeWidth={1.7} /></span>
        </button>
        <TrackMenu track={track} actions={actions} className="media-menu" />
      </div>
      <div className="media-info">
        <button className="media-name" type="button" onClick={() => actions.play(track, list)}>{track.title}</button>
        <button className="media-artist" type="button" onClick={() => navigate(`/artist/${encodeURIComponent(track.artist)}`)}>{track.artist}</button>
      </div>
    </article>
  );
}

function Rail({ title, subtitle, items, to, actions }: {
  title: string; subtitle?: string; items: Track[]; to?: string; actions: MusicActions;
}) {
  const rail = useRef<HTMLDivElement>(null);
  return (
    <section className="shelf">
      <div className="shelf-heading">
        <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        <div className="shelf-actions">
          {to && <Link to={to} className="see-all">See all <ChevronRight size={14} /></Link>}
          <div className="rail-arrows">
            <button type="button" aria-label={`Scroll ${title} left`} onClick={() => rail.current?.scrollBy({ left: -560, behavior: 'smooth' })}><ChevronLeft size={18} /></button>
            <button type="button" aria-label={`Scroll ${title} right`} onClick={() => rail.current?.scrollBy({ left: 560, behavior: 'smooth' })}><ChevronRight size={18} /></button>
          </div>
        </div>
      </div>
      <div className="media-rail no-scrollbar" ref={rail}>
        {items.map((track) => <MemoMediaCard track={track} list={items} actions={actions} key={track.id} />)}
      </div>
    </section>
  );
}

function TrackTable({ tracks, actions, onRemove }: {
  tracks: Track[]; actions: MusicActions; onRemove?: (track: Track) => void;
}) {
  const navigate = useNavigate();
  return (
    <div className="song-table">
      {actions.selectMode && (
        <div className="select-songs-bar">
          <span>{actions.selectedTrackIds.length} selected</span>
          <div className="select-songs-actions">
            <button type="button" className="pill-button outline-button small-pill" onClick={actions.batchQueueSelected}>
              <Plus size={14} /> Add to queue
            </button>
            <button type="button" className="pill-button outline-button small-pill" onClick={actions.batchDownloadSelected}>
              <Download size={14} /> Download
            </button>
            <button type="button" className="pill-button accent-button small-pill" onClick={() => actions.toggleSelectMode()}>
              Done
            </button>
          </div>
        </div>
      )}
      <div className="song-table-head"><span>#</span><span>Name</span><span>Album</span><Clock3 size={15} /><span /></div>
      {tracks.map((track, index) => {
        const saved = actions.isSavedOffline(track);
        const downloading = actions.isDownloading(track);
        const selected = actions.selectedTrackIds.includes(track.id);
        return (
          <div className={`song-row ${actions.activeId === track.id ? 'song-row-active' : ''} ${selected ? 'song-row-selected' : ''}`} key={`${track.id}-${index}`}>
            {actions.selectMode ? (
              <button
                type="button"
                className="icon-button song-select-check"
                aria-label="Select song"
                onClick={() => actions.toggleSelectTrack(track)}
              >
                {selected ? <CheckSquare size={16} /> : <Square size={16} />}
              </button>
            ) : (
              <span className="song-number">{actions.activeId === track.id && actions.playing ? <Volume2 size={15} /> : index + 1}</span>
            )}
            <button
              className="song-primary"
              type="button"
              onClick={() => (actions.selectMode ? actions.toggleSelectTrack(track) : actions.play(track, tracks))}
            >
              <span className="song-thumb"><img src={track.image || defaultCover} alt="" loading="lazy" decoding="async" onError={handleImgError} />
                <span><Play size={16} fill="currentColor" /></span></span>
              <span className="song-identity">
                <strong>{track.title}</strong>
                <small>{track.artist}</small>
              </span>
            </button>
            {track.source === 'local' ? <span className="song-album">{track.album || 'Downloaded'}</span> :
              <button className="song-album" type="button" onClick={() => navigate(`/album/${encodeURIComponent(track.album || track.title)}?artist=${encodeURIComponent(track.artist)}`)}>{track.album || track.artist}</button>}
            <span className="song-duration">{track.duration ? formatTime(track.duration) : '--:--'}</span>
            <div className="song-row-actions">
              <button
                type="button"
                className={`icon-button song-download-btn ${saved ? 'is-downloaded' : ''}`}
                title={downloading ? 'Downloading...' : saved ? 'Downloaded' : 'Download'}
                aria-label={downloading ? 'Downloading' : saved ? 'Downloaded' : 'Download'}
                disabled={downloading}
                onClick={(event) => {
                  event.stopPropagation();
                  actions.saveOffline(track);
                }}
              >
                {downloading ? <LoaderCircle className="spin" size={16} /> : saved ? <Check size={16} /> : <Download size={16} />}
              </button>
              <TrackMenu track={track} actions={actions} onRemove={onRemove ? () => onRemove(track) : undefined} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Octave-style numbered chart rows ("Today's Top Hits"): big rank numeral,
 * cover, title/artist, duration. Row tap plays within the Top Hits queue;
 * rank swaps to an equalizer icon while the track is playing.
 */
function TopHitsRows({ items, to, actions }: {
  items: Track[]; to?: string; actions: MusicActions;
}) {
  const navigate = useNavigate();
  const rows = items.slice(0, 8);
  if (!rows.length) return null;
  return (
    <section className="shelf top-hits-shelf">
      <div className="shelf-heading">
        <div><h2>Today&apos;s Top Hits</h2><p>The songs everyone&apos;s playing</p></div>
        {to && (
          <div className="shelf-actions">
            <Link to={to} className="see-all">See all <ChevronRight size={14} /></Link>
          </div>
        )}
      </div>
      <div className="top-hits-list">
        {rows.map((track, index) => {
          const isActive = actions.activeId === track.id;
          return (
            <div className={`top-hit-row ${isActive ? 'is-active' : ''}`} key={track.id}>
              <span className="top-hit-rank">{isActive && actions.playing ? <Volume2 size={18} /> : index + 1}</span>
              <button
                type="button"
                className="top-hit-main"
                onClick={() => actions.play(track, items)}
                aria-label={`Play ${track.title} by ${track.artist}`}
              >
                <span className="top-hit-thumb">
                  <img src={track.image || defaultCover} alt="" loading="lazy" decoding="async" onError={handleImgError} />
                  <span><Play size={16} fill="currentColor" /></span>
                </span>
                <span className="top-hit-identity">
                  <strong>{track.title}</strong>
                  <small>{track.artist}</small>
                </span>
              </button>
              <button
                type="button"
                className="top-hit-artist"
                onClick={() => navigate(`/artist/${encodeURIComponent(track.artist)}`)}
              >
                {track.artist}
              </button>
              <span className="top-hit-duration">{track.duration ? formatTime(track.duration) : '--:--'}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Octave-style "New Releases": album-card grid grouped from the new-music
 * tracks. Card tap opens the standard album page for that album/artist.
 */
function NewReleasesGrid({ items, to }: { items: Track[]; to?: string }) {
  const navigate = useNavigate();
  const seen = new Map<string, { name: string; artist: string; image?: string; count: number }>();
  const albums: { name: string; artist: string; image?: string; count: number }[] = [];
  for (const track of items) {
    const name = track.album || track.title;
    const key = `${name.toLowerCase()}::${track.artist.toLowerCase()}`;
    const existing = seen.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      const entry = { name, artist: track.artist, image: track.image, count: 1 };
      seen.set(key, entry);
      albums.push(entry);
    }
  }
  const shown = albums.slice(0, 10);
  if (!shown.length) return null;
  return (
    <section className="shelf new-releases-shelf">
      <div className="shelf-heading">
        <div><h2>New Releases</h2><p>Fresh drops</p></div>
        {to && (
          <div className="shelf-actions">
            <Link to={to} className="see-all">See all <ChevronRight size={14} /></Link>
          </div>
        )}
      </div>
      <div className="album-grid">
        {shown.map((album) => (
          <button
            type="button"
            className="album-card"
            key={`${album.name}::${album.artist}`}
            onClick={() => navigate(`/album/${encodeURIComponent(album.name)}?artist=${encodeURIComponent(album.artist)}`)}
          >
            <img src={album.image || defaultCover} alt="" loading="lazy" decoding="async" onError={handleImgError} />
            <span className="album-card-eyebrow">ALBUM</span>
            <span className="album-card-name">{album.name}</span>
            <span className="album-card-artist">{album.artist}{album.count > 1 ? ` · ${album.count} songs` : ''}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function SearchView({ actions, extraTracks, offlineMode, onToast }: {
  actions: MusicActions; extraTracks: Track[]; offlineMode: boolean; onToast: (msg: string) => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState(new URLSearchParams(location.search).get('q') || '');
  const [filter, setFilter] = useState<'All' | 'Songs' | 'Artists' | 'Albums' | 'Playlists' | 'Lyrics'>('All');
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const voiceRecRef = useRef<{ stop: () => void } | null>(null);
  const extraTracksRef = useRef(extraTracks);
  extraTracksRef.current = extraTracks;

  useEffect(() => () => {
    try { voiceRecRef.current?.stop(); } catch { /* ignore */ }
  }, []);

  // Clean voice search: tap mic → speak → matching songs show in normal results (no extra overlays)
  const handleVoiceSearchToggle = () => {
    if (voiceListening) {
      try { voiceRecRef.current?.stop(); } catch { /* ignore */ }
      voiceRecRef.current = null;
      setVoiceListening(false);
      return;
    }
    const SpeechRec = (window as unknown as {
      SpeechRecognition?: new () => {
        lang: string; interimResults: boolean; continuous: boolean;
        onresult: ((e: { results: { 0: { transcript: string }; isFinal?: boolean; length: number }[]; resultIndex: number }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void; stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string; interimResults: boolean; continuous: boolean;
        onresult: ((e: { results: { 0: { transcript: string }; isFinal?: boolean; length: number }[]; resultIndex: number }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void; stop: () => void;
      };
    }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: new () => {
      lang: string; interimResults: boolean; continuous: boolean;
      onresult: ((e: { results: { 0: { transcript: string }; isFinal?: boolean; length: number }[]; resultIndex: number }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void; stop: () => void;
    } }).webkitSpeechRecognition;

    if (!SpeechRec) {
      onToast('Voice input unavailable here — type to search');
      document.querySelector<HTMLInputElement>('.search-field input')?.focus();
      return;
    }

    try {
      const rec = new SpeechRec();
      const navLang = (typeof navigator !== 'undefined' ? navigator.language || 'en-US' : 'en-US').toLowerCase();
      rec.lang = navLang.startsWith('bn') ? 'bn-BD' : navLang.startsWith('hi') ? 'hi-IN' : 'en-US';
      rec.interimResults = true;
      rec.continuous = false;
      setVoiceListening(true);
      let finalText = '';
      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i]?.[0]?.transcript || '';
          if (event.results[i]?.isFinal) finalText += `${chunk} `;
          else interim += chunk;
        }
        const live = (finalText + interim).trim();
        if (live) setQuery(live);
      };
      rec.onerror = () => {
        setVoiceListening(false);
        voiceRecRef.current = null;
        onToast("Couldn't hear you — tap the mic to try again");
      };
      rec.onend = () => {
        setVoiceListening(false);
        voiceRecRef.current = null;
        const text = finalText.trim();
        if (text) setQuery(text);
      };
      rec.start();
      voiceRecRef.current = rec;
    } catch {
      setVoiceListening(false);
      onToast('Voice input could not start — type to search');
    }
  };

  useEffect(() => {
    setQuery(new URLSearchParams(location.search).get('q') || '');
  }, [location.search]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }
    const currentExtras = extraTracksRef.current;
    const instantMatches = searchOfflineCatalog(trimmed, currentExtras);
    if (instantMatches.length > 0) setResults(instantMatches);
    if (offlineMode) {
      setResults(instantMatches);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      const localSearch = searchSongs(trimmed, controller.signal, 'US', extraTracksRef.current, offlineMode, (partial) => {
        if (!controller.signal.aborted && partial.length > 0) {
          setResults(partial);
        }
      }).catch(() => [] as Track[]);
      const spotifySpotify = spotifySearch(trimmed, controller.signal).catch(() => null);
      Promise.all([localSearch, spotifySpotify])
        .then(([songs, spotify]) => {
          if (controller.signal.aborted) return;
          // Hybrid engine: Spotify-catalog matches lead (they resolve to full-length YouTube playback)
          const merged = new Map<string, Track>();
          for (const t of [...(spotify?.tracks || []), ...songs]) {
            const key = songKey(t);
            if (!merged.has(key)) merged.set(key, t);
          }
          const combined = [...merged.values()];
          setResults(combined.length ? combined : instantMatches);
        })
        .catch(() => {
          if (!controller.signal.aborted) setResults(instantMatches);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, offlineMode]);

  const suggestions = useMemo(() => getSearchSuggestions(query, extraTracks), [query, extraTracks]);
  const artists = useMemo(
    () => results.filter((track, index) => results.findIndex((item) => item.artist.toLowerCase() === track.artist.toLowerCase()) === index).slice(0, 8),
    [results],
  );
  const albums = useMemo(
    () => results.filter((track, index) => track.album && results.findIndex((item) => item.album?.toLowerCase() === track.album?.toLowerCase()) === index).slice(0, 8),
    [results],
  );
  const matchingPlaylists = useMemo(() => {
    const q = query.trim().toLowerCase();
    const builtIn = [
      { id: 'top-hits', name: 'Top Hits', image: topHits[0]?.image, count: topHits.length, to: '/collection/top-hits' },
      { id: 'trending', name: 'Trending', image: trending[0]?.image, count: trending.length, to: '/collection/trending' },
      { id: 'new-music', name: 'New Music', image: newMusic[0]?.image, count: newMusic.length, to: '/collection/new-music' },
    ];
    const userLists = actions.playlists.map((pl) => ({
      id: pl.id,
      name: pl.name,
      image: pl.image || pl.tracks[0]?.image,
      count: pl.tracks.length,
      to: `/playlist/${pl.id}`,
    }));
    const allLists = [...userLists, ...builtIn];
    if (!q) return allLists;
    const filtered = allLists.filter((item) => item.name.toLowerCase().includes(q));
    return filtered.length ? filtered : allLists.slice(0, 4);
  }, [query, actions.playlists]);

  const readySongs = useMemo(
    () => (extraTracks.length > 0 ? [...extraTracks, ...topHits].slice(0, 8) : [...topHits.slice(0, 4), ...trending.slice(0, 4)]),
    [extraTracks],
  );

  return (
    <div className="page search-page">
      <div className="search-header-row">
        <h1 className="page-title">Search</h1>
        <div className="discovery-controls">
          <span className={`connection-pill ${offlineMode ? 'is-offline' : 'is-online'}`}>
            {offlineMode ? <WifiOff size={13} /> : <Wifi size={13} />}
            {offlineMode ? 'Offline' : 'Online'}
          </span>
        </div>
      </div>
      <div className="search-field">
        <Search size={20} />
        <input
          autoFocus
          aria-label="Search songs, artists, albums, playlists, and lyrics"
          placeholder={voiceListening ? 'Listening... speak song or artist name' : 'Search songs, artists, albums, playlists, or lyrics'}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {loading && <LoaderCircle size={17} className="spin search-inline-spinner" />}
        {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}><X size={18} /></button>}
        <button
          type="button"
          className={`voice-search-btn ${voiceListening ? 'is-listening' : ''}`}
          aria-label="Voice Search"
          title="Voice Search — tap and speak"
          onClick={handleVoiceSearchToggle}
        >
          {voiceListening ? <LoaderCircle size={17} className="spin" /> : <Mic size={17} />}
        </button>
      </div>
      <div className="search-suggestions no-scrollbar" aria-label="Suggestions">
        {(query.trim() ? suggestions : popularSearchQueries).map((item) => (
          <button
            type="button"
            key={item}
            className={`suggestion-chip ${query.toLowerCase() === item.toLowerCase() ? 'active' : ''}`}
            onClick={() => setQuery(item)}
          >
            <Search size={12} /> {item}
          </button>
        ))}
      </div>
      {query.trim() ? (
        <div className="search-content">
          {results.length > 0 && (
            <div className="library-filters search-filter-tabs no-scrollbar">
              {(['All', 'Songs', 'Artists', 'Albums', 'Playlists', 'Lyrics'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={filter === tab ? 'active' : ''}
                  onClick={() => setFilter(tab)}
                >
                  {tab}
                </button>
              ))}
            </div>
          )}
          {loading && results.length === 0 && <div className="loading-note"><LoaderCircle size={18} className="spin" /> Searching...</div>}
          {!loading && results.length === 0 && <EmptyState icon={Search} title="No results" />}
          {results.length > 0 && <>
            {filter === 'All' && (
              <div className="search-results-top">
                <section>
                  <h2>Top result</h2>
                  <div className="top-result" role="button" tabIndex={0} onClick={() => actions.play(results[0], results)} onKeyDown={(e) => { if (e.key === 'Enter') actions.play(results[0], results); }}>
                    <img src={results[0].image || defaultCover} alt="" onError={handleImgError} />
                    <span className="top-result-title">{results[0].title}</span>
                    <span className="top-result-sub">
                      Song <span className="small-bullet" /> {results[0].artist}
                      {results[0].duration ? ` · ${formatTime(results[0].duration)}` : ''}
                    </span>
                    <button
                      type="button"
                      className={`icon-button top-result-download ${actions.isSavedOffline(results[0]) ? 'is-downloaded' : ''}`}
                      title={actions.isSavedOffline(results[0]) ? 'Downloaded' : 'Download'}
                      onClick={(event) => {
                        event.stopPropagation();
                        actions.saveOffline(results[0]);
                      }}
                    >
                      {actions.isDownloading(results[0]) ? <LoaderCircle className="spin" size={16} /> : actions.isSavedOffline(results[0]) ? <Check size={16} /> : <Download size={16} />}
                    </button>
                    <span className="top-result-play"><Play size={20} fill="currentColor" /></span>
                  </div>
                </section>
                <section className="search-songs">
                  <h2>Songs</h2>
                  <MemoTrackTable tracks={results.slice(0, 5)} actions={actions} />
                </section>
              </div>
            )}
            {(filter === 'All' || filter === 'Artists') && artists.length > 0 && (
              <section className="shelf search-artists">
                <div className="shelf-heading"><div><h2>Artists</h2></div></div>
                <div className="artist-rail">
                  {artists.map((track) => (
                    <Link to={`/artist/${encodeURIComponent(track.artist)}`} className="artist-card" key={track.artist}>
                      <img src={track.image || defaultCover} alt="" onError={handleImgError} />
                      <strong>{track.artist}</strong>
                      <span>Artist</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
            {(filter === 'All' || filter === 'Albums') && albums.length > 0 && (
              <section className="shelf search-artists">
                <div className="shelf-heading"><div><h2>Albums</h2></div></div>
                <div className="artist-rail">
                  {albums.map((track) => (
                    <button
                      type="button"
                      className="artist-card album-card"
                      key={`${track.album}-${track.id}`}
                      onClick={() => navigate(`/album/${encodeURIComponent(track.album || track.title)}?artist=${encodeURIComponent(track.artist)}`)}
                    >
                      <img src={track.image || defaultCover} alt="" onError={handleImgError} />
                      <strong>{track.album}</strong>
                      <span>{track.artist}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {(filter === 'All' || filter === 'Playlists') && matchingPlaylists.length > 0 && (
              <section className="shelf">
                <div className="shelf-heading"><div><h2>Playlists</h2></div></div>
                <div className="library-grid">
                  {matchingPlaylists.map((pl) => (
                    <button key={pl.id} type="button" className="library-tile" onClick={() => navigate(pl.to)}>
                      {pl.image ? <img src={pl.image} alt="" onError={handleImgError} /> : <span className="playlist-placeholder"><Music2 size={32} /></span>}
                      <strong>{pl.name}</strong>
                      <span>{pl.count} songs</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {(filter === 'All' || filter === 'Lyrics') && (
              <section className="shelf">
                <div className="shelf-heading"><div><h2>Synced Lyrics Matches</h2></div></div>
                <div className="lyrics-search-grid">
                  {results.slice(0, filter === 'Lyrics' ? 12 : 4).map((track) => (
                    <button
                      key={`lyric-match-${track.id}`}
                      type="button"
                      className="lyric-search-card"
                      onClick={() => actions.viewLyrics(track)}
                    >
                      <img src={track.image || defaultCover} alt="" onError={handleImgError} />
                      <div className="lyric-search-meta">
                        <strong>{track.title}</strong>
                        <span>{track.artist}</span>
                        <small><Captions size={12} /> Word-by-word synced lyrics</small>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {(filter === 'All' || filter === 'Songs') && (
              <section className="shelf">
                <div className="shelf-heading"><div><h2>{filter === 'Songs' ? 'Songs' : 'All songs'}</h2></div></div>
                <MemoTrackTable tracks={results} actions={actions} />
              </section>
            )}
          </>}
        </div>
      ) : (
        <>
          <section className="shelf">
            <div className="shelf-heading"><div><h2>Popular</h2></div></div>
            <MemoTrackTable tracks={readySongs} actions={actions} />
          </section>
        </>
      )}
    </div>
  );
}

function CountrySection({ actions }: { actions: MusicActions }) {
  const [mode, setMode] = useState<'global' | 'local'>(() => {
    try {
      const saved = localStorage.getItem('midnight-home-region-mode');
      return saved === 'global' ? 'global' : 'local';
    } catch {
      return 'local';
    }
  });
  const [country, setCountry] = useState(() => {
    try { return localStorage.getItem('midnight-home-country') || 'BD'; } catch { return 'BD'; }
  });
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [countryMenuOpen, setCountryMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const countryBtnRef = useRef<HTMLButtonElement>(null);
  const countryMenuRef = useRef<HTMLDivElement>(null);
  const selected = COUNTRY_OPTIONS.find((item) => item.code === country) || COUNTRY_OPTIONS[0];

  useLayoutEffect(() => {
    if (!countryMenuOpen || !countryBtnRef.current) return;
    const rect = countryBtnRef.current.getBoundingClientRect();
    const menuWidth = 220;
    const left = Math.max(10, Math.min(rect.left, window.innerWidth - menuWidth - 10));
    setMenuPos({ top: rect.bottom + 8, left });
  }, [countryMenuOpen]);

  useEffect(() => {
    if (!countryMenuOpen) return;
    const close = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (!countryBtnRef.current?.contains(target) && !countryMenuRef.current?.contains(target)) {
        setCountryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close, { passive: true });
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
    };
  }, [countryMenuOpen]);

  useEffect(() => {
    try {
      localStorage.setItem('midnight-home-region-mode', mode);
      localStorage.setItem('midnight-home-country', country);
    } catch { /* ignore */ }
    const controller = new AbortController();
    setLoading(true);
    void (async () => {
      let list: Track[] = [];
      try {
        if (mode === 'global') {
          // Global mode: worldwide hits across every language
          list = await fetchRegionalSongs('US', controller.signal).catch(() => []);
          if (!list.length) list = [...trending, ...topHits].slice(0, 18);
        } else {
          // Local mode: the selected country's own songs
          list = await fetchRegionalSongs(country, controller.signal).catch(() => []);
          if (!list.length && country === 'BD') {
            list = [...topHits, ...trending].filter((t) => /artcell|warfaze|shironamhin|aurthohin|chirkutt|nemesis|meghdol|black|arbovirus|indalo|vikings|miles|souls|ark|lrb/i.test(`${t.artist} ${t.title}`)).slice(0, 18);
          }
        }
      } catch {
        list = [];
      }
      if (!controller.signal.aborted) {
        setTracks(list);
        setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [country, mode]);

  return (
    <section className="shelf">
      <div className="shelf-heading">
        <div>
          <h2>{mode === 'global' ? 'Global Top Songs' : `Top in ${selected.name}`}</h2>
          <p className="discover-sub">{mode === 'global' ? 'Worldwide hits across every language' : 'Tap any country below — its local songs load instantly'}</p>
        </div>
        <div className="segmented" role="tablist" aria-label="Region mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'global'}
            className={mode === 'global' ? 'selected' : ''}
            onClick={() => setMode('global')}
          >
            Global
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'local'}
            className={mode === 'local' ? 'selected' : ''}
            onClick={() => setMode('local')}
          >
            Local
          </button>
        </div>
      </div>

      <div className="country-chip-row">
        <div className="country-picker">
          <button
            ref={countryBtnRef}
            type="button"
            className="country-select"
            aria-expanded={countryMenuOpen}
            onClick={() => setCountryMenuOpen((v) => !v)}
          >
            <span className="country-flag-stack" aria-hidden="true">
              {COUNTRY_OPTIONS.slice(0, 4).map((opt, idx) => (
                <img key={opt.code} src={opt.flagSvg} alt="" className="country-flag" style={{ zIndex: 4 - idx }} />
              ))}
            </span>
            {selected.name}
            <span className={`country-select-arrow ${countryMenuOpen ? 'is-open' : ''}`}>▾</span>
          </button>
          {countryMenuOpen && createPortal(
            <div ref={countryMenuRef} className="country-menu" style={{ top: menuPos.top, left: menuPos.left }}>
              {COUNTRY_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  className="country-menu-item"
                  onClick={() => {
                    // Selecting any country automatically switches to its Local songs
                    setCountry(opt.code);
                    setMode('local');
                    setCountryMenuOpen(false);
                  }}
                >
                  <img src={opt.flagSvg} alt="" className="country-flag" />
                  <span>{opt.name}</span>
                  {mode === 'local' && opt.code === country && <Check size={14} />}
                </button>
              ))}
            </div>,
            document.body,
          )}
        </div>
      </div>

      {loading ? (
        <div className="loading-note"><LoaderCircle size={16} className="spin" /> Loading {mode === 'global' ? 'global hits' : `${selected.name} songs`}...</div>
      ) : tracks.length > 0 ? (
        <div className="media-rail no-scrollbar">
          {tracks.map((track) => (
            <MemoMediaCard key={track.id} track={track} list={tracks} actions={actions} />
          ))}
        </div>
      ) : (
        <EmptyState icon={Music2} title={`No songs found ${mode === 'global' ? '' : `for ${selected.name}`} right now`} />
      )}
    </section>
  );
}

function AllSongsSection({ actions }: { actions: MusicActions }) {
  const [songs, setSongs] = useState<Track[]>([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(Math.floor(Math.random() * 40));
  const loadingRef = useRef(false);
  const seenKeysRef = useRef(new Set<string>(
    [...topHits, ...newMusic, ...trending].map((t) => songKey(t)),
  ));

  const loadMore = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      // Keep pulling fresh batches until enough NEW songs arrive —
      // the app never repeats a song and never stalls on duplicates.
      const collected: Track[] = [];
      let attempts = 0;
      while (collected.length < 12 && attempts < 4) {
        const batch = await fetchExploreBatch(pageRef.current);
        pageRef.current += 1;
        attempts++;
        for (const track of batch) {
          const key = songKey(track);
          const idKey = `id:${track.id}`;
          if (seenKeysRef.current.has(key) || seenKeysRef.current.has(idKey)) continue;
          seenKeysRef.current.add(key);
          seenKeysRef.current.add(idKey);
          collected.push(track);
        }
      }
      if (collected.length > 0) {
        setSongs((curr) => [...curr, ...collected]);
      }
      setPage(pageRef.current);
    } catch {
      // Keep the existing list; the sentinel can retry
    } finally {
      loadingRef.current = false;
      setLoading(false);
      setLoadedOnce(true);
    }
  }, []);

  useEffect(() => {
    void loadMore();
  }, [loadMore]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void loadMore();
    }, { rootMargin: '700px' });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  return (
    <section className="shelf all-songs-section">
      <div className="shelf-heading">
        <div>
          <h2>All Songs</h2>
          <p className="discover-sub">{CATALOG_CLAIM} — Bangla bands, Hindi, English &amp; every language. Keep scrolling — more songs load endlessly.</p>
        </div>
        <span className="connection-pill"><Music2 size={12} /> {songs.length} loaded</span>
      </div>
      {songs.length > 0 ? (
        <div className="all-songs-grid">
          {songs.map((track, idx) => (
            <MemoMediaCard key={`${track.id}-${idx}`} track={track} list={songs} actions={actions} />
          ))}
        </div>
      ) : loadedOnce ? (
        <EmptyState icon={Music2} title="No songs loaded right now" />
      ) : null}
      <div ref={sentinelRef} className="all-songs-sentinel">
        {loading && <div className="loading-note"><LoaderCircle size={16} className="spin" /> Loading more songs...</div>}
      </div>
    </section>
  );
}

function HomeFeedView({ actions }: { actions: MusicActions }) {
  const navigate = useNavigate();
  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="page browse-page">
      <div className="home-hero glass-home">
        <div className="home-hero-copy">
          <span className="overline accent-text">{greeting.toUpperCase()} · MIDNIGHT GROUPS</span>
          <h1>Your music,<br />in perfect sync.</h1>
          <p>Full-length songs, lyrics that follow every word, and a room where friends hear the same second.</p>
        </div>
        <button className="pill-button accent-button" type="button" onClick={() => actions.playList(topHits, true)}>
          <Play size={16} fill="currentColor" /> Play something
        </button>
      </div>
      {topHits[0] && (
        <button type="button" className="today-hero-card" onClick={() => actions.play(topHits[0], topHits)}>
          <img src={topHits[0].image || defaultCover} alt="" loading="lazy" decoding="async" onError={handleImgError} />
          <span className="today-hero-shade" />
          <span className="today-hero-copy">
            <span className="overline accent-text">#1 TODAY</span>
            <strong>{topHits[0].title}</strong>
            <small>{topHits[0].artist}</small>
          </span>
          <span className="today-hero-play"><Play size={22} fill="currentColor" /></span>
        </button>
      )}
      <CountrySection actions={actions} />

      <AllSongsSection actions={actions} />

      <div className="home-party-banner">
        <div className="home-party-info">
          <span className="overline accent-text">LIVE · LISTENING PARTY</span>
          <strong>Listen together — same song, same second</strong>
          <small>Create a room, share the 4-digit code, and friends join instantly with live chat and a shared queue.</small>
        </div>
        <button className="pill-button accent-button" type="button" onClick={() => navigate('/party')}>
          <Users size={15} /> Open Listening Party
        </button>
      </div>

      <MemoTopHitsRows items={topHits} to="/collection/top-hits" actions={actions} />
      <NewReleasesGrid items={newMusic} to="/collection/new-music" />
      <MemoRail title="Trending" subtitle="Burning up right now" items={trending} to="/collection/trending" actions={actions} />
    </div>
  );
}

function BrowseView({ actions }: { actions: MusicActions }) {
  return <div className="page browse-page">
    <div className="browse-hero"><img src={newMusic[1].image} alt="" /><div className="browse-hero-shade" />
      <div className="browse-hero-copy"><span className="overline">NEW RELEASES</span><h1>New Music</h1>
        <button className="pill-button light-button" type="button" onClick={() => actions.playList(newMusic)}><Play size={17} fill="currentColor" /> Play</button>
      </div></div>
    <MemoRail title="New Music" items={newMusic} to="/collection/new-music" actions={actions} />
    <MemoRail title="Trending" items={trending} to="/collection/trending" actions={actions} />
  </div>;
}

function RadioView({ actions }: { actions: MusicActions }) {
  const stations = [
    { name: "Today's Hits", caption: 'Top hits', image: trending[1].image, tracks: [...trending, ...topHits] },
    { name: 'Fresh Finds', caption: 'New releases', image: newMusic[0].image, tracks: newMusic },
    { name: 'Holiday Radio', caption: 'Classics', image: topHits[0].image, tracks: topHits },
    { name: 'Indie Replay', caption: 'Indie mix', image: trending[8].image, tracks: [...trending].reverse() },
  ];
  return <div className="page radio-page"><div className="page-intro"><h1>Radio</h1></div>
    <div className="station-grid">{stations.map((station) => <button type="button" className="station-card" key={station.name}
      onClick={() => actions.playList(station.tracks, true)}>
      <img src={station.image} alt="" /><span className="station-gradient" />
      <span className="station-live">MIX</span><span className="station-copy"><strong>{station.name}</strong><small>{station.caption}</small></span>
      <span className="station-play"><Play size={23} fill="currentColor" /></span>
    </button>)}</div>
    <MemoRail title="Trending" items={trending} to="/collection/trending" actions={actions} />
  </div>;
}

type Podcast = { collectionId: number; collectionName: string; artistName: string; artworkUrl600?: string; collectionViewUrl?: string };

function PodcastsView() {
  const [query, setQuery] = useState('music');
  const [shows, setShows] = useState<Podcast[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ term: query || 'music', entity: 'podcast', limit: '24' });
        const response = await fetch(`https://itunes.apple.com/search?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Podcast search failed');
        const data = await response.json() as { results?: Podcast[] };
        setShows(data.results || []);
      } catch { if (!controller.signal.aborted) setShows([]); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query]);

  return <div className="page podcasts-page"><div className="page-intro"><h1>Podcasts</h1></div>
    <div className="search-field podcast-search"><Search size={20} /><input aria-label="Search podcasts" placeholder="Search podcasts" value={query}
      onChange={(event) => setQuery(event.target.value)} /></div>
    <section className="shelf"><div className="shelf-heading"><div><h2>Shows</h2></div></div>
      {loading ? <div className="loading-note"><LoaderCircle size={18} className="spin" /> Loading...</div> : shows.length ?
        <div className="podcast-grid">{shows.map((show) => <a className="podcast-card" key={show.collectionId}
          href={show.collectionViewUrl || `https://podcasts.apple.com/us/search?term=${encodeURIComponent(show.collectionName)}`}
          target="_blank" rel="noopener noreferrer">
          {show.artworkUrl600 ? <img src={show.artworkUrl600} alt="" loading="lazy" /> : <span className="podcast-placeholder"><Mic2 size={36} /></span>}
          <strong>{show.collectionName}</strong><small>{show.artistName}</small><ArrowUpRight size={17} className="podcast-external" />
        </a>)}</div> : <EmptyState icon={Mic2} title="No shows found" />}
    </section>
  </div>;
}

type LibrarySectionId =
  | 'Liked Songs'
  | 'Playlists'
  | 'Artists'
  | 'Albums'
  | 'Podcasts'
  | 'Songs'
  | 'Downloaded'
  | 'Local Files'
  | 'Recently Played';

type LibrarySectionConfig = { id: LibrarySectionId; visible: boolean };

const DEFAULT_LIBRARY_SECTIONS: LibrarySectionConfig[] = [
  { id: 'Playlists', visible: true },
  { id: 'Liked Songs', visible: true },
  { id: 'Songs', visible: true },
  { id: 'Downloaded', visible: true },
  { id: 'Local Files', visible: true },
  { id: 'Artists', visible: true },
  { id: 'Albums', visible: true },
  { id: 'Podcasts', visible: true },
  { id: 'Recently Played', visible: true },
];

function LibraryView({ liked, recent, localTracks, actions }: {
  liked: Track[]; recent: Track[]; localTracks: LocalTrack[]; actions: MusicActions;
}) {
  const [filter, setFilter] = useState<'All' | LibrarySectionId>('All');
  const [editMode, setEditMode] = useState(false);
  const [quickLink, setQuickLink] = useState('');
  const [sections, setSections] = useState<LibrarySectionConfig[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('midnight-library-layout-v1') || 'null') as LibrarySectionConfig[] | null;
      if (Array.isArray(saved) && saved.length > 0) {
        const map = new Map(saved.map((s) => [s.id, s]));
        for (const def of DEFAULT_LIBRARY_SECTIONS) {
          if (!map.has(def.id)) map.set(def.id, def);
        }
        return [...map.values()];
      }
    } catch { /* ignore */ }
    return DEFAULT_LIBRARY_SECTIONS;
  });
  const navigate = useNavigate();

  useEffect(() => {
    safeSaveStorage('midnight-library-layout-v1', sections);
  }, [sections]);

  const toggleSectionVisibility = (id: LibrarySectionId) => {
    setSections((curr) => curr.map((item) => (item.id === id ? { ...item, visible: !item.visible } : item)));
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    setSections((curr) => {
      const nextIdx = index + delta;
      if (nextIdx < 0 || nextIdx >= curr.length) return curr;
      const copy = [...curr];
      [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
      return copy;
    });
  };

  const visibleSections = sections.filter((s) => s.visible);
  const filterTabs: ('All' | LibrarySectionId)[] = ['All', ...visibleSections.map((s) => s.id)];

  const allSongsPool = useMemo(() => {
    // Dedupe by song identity (not raw id): the same song can exist as a
    // liked/streaming entry AND a downloaded local copy. Local copy wins
    // so the combined Songs list never shows the same song twice.
    const map = new Map<string, Track>();
    for (const t of [...localTracks, ...liked, ...recent]) {
      const key = songKey(t);
      if (!map.has(key)) map.set(key, t);
    }
    return [...map.values()];
  }, [liked, localTracks, recent]);

  const downloadedTracks = useMemo(
    () => localTracks.filter((t) => t.id.startsWith('local-offline-') || t.album === 'Downloaded'),
    [localTracks],
  );

  const artists = useMemo(
    () => allSongsPool.filter((track, index, list) => list.findIndex((entry) => entry.artist === track.artist) === index),
    [allSongsPool],
  );
  const albums = useMemo(
    () => allSongsPool.filter((track, index, list) => list.findIndex((entry) => entry.album && entry.album === track.album) === index && track.album),
    [allSongsPool],
  );

  const renderSection = (sectionId: LibrarySectionId) => {
    if (sectionId === 'Playlists') {
      return (
        <section className="shelf" key="sec-playlists">
          <div className="shelf-heading"><div><h2>Playlists</h2></div></div>
          <div className="library-grid">
            <button className="library-tile" type="button" onClick={() => navigate('/playlist/liked')}>
              <img src={likedCover} alt="" />
              <strong>Liked Songs</strong><span>{liked.length} songs</span>
            </button>
            <button className="library-tile" type="button" onClick={() => navigate('/library/local')}>
              <span className="playlist-placeholder"><Download size={30} strokeWidth={1.6} /></span>
              <strong>Downloaded</strong><span>{downloadedTracks.length} songs</span>
            </button>
            {actions.playlists.map((playlist) => {
              const cover = playlist.image || playlist.tracks[0]?.image;
              const isCollab = playlist.description?.includes('[Collab]');
              return (
                <button className="library-tile" type="button" key={playlist.id} onClick={() => navigate(`/playlist/${playlist.id}`)}>
                  {cover ? <img src={cover} alt="" onError={handleImgError} /> : <span className="playlist-placeholder"><Music2 size={32} strokeWidth={1.6} /></span>}
                  <strong>{playlist.name}</strong>
                  <span>{isCollab ? 'Collab · ' : ''}{playlist.tracks.length} songs</span>
                </button>
              );
            })}
            <button className="library-tile library-create" type="button" onClick={() => actions.createPlaylist(false)}>
              <span className="create-tile-icon"><Plus size={26} /></span><strong>New playlist</strong>
            </button>
            <button className="library-tile library-create" type="button" onClick={actions.openImportPlaylist}>
              <span className="create-tile-icon"><Link2 size={26} /></span><strong>Playlist Transfer</strong>
            </button>
          </div>
        </section>
      );
    }

    if (sectionId === 'Liked Songs') {
      return (
        <section className="shelf" key="sec-liked">
          <div className="shelf-heading">
            <div><h2>Liked Songs</h2></div>
            {liked.length > 0 && <Link to="/playlist/liked" className="see-all">Open <ChevronRight size={14} /></Link>}
          </div>
          {liked.length ? (
            <MemoTrackTable tracks={liked.slice(0, filter === 'Liked Songs' ? undefined : 5)} actions={actions} />
          ) : (
            <EmptyState icon={Heart} title="No liked songs" action={<Link className="pill-button accent-button" to="/search">Search</Link>} />
          )}
        </section>
      );
    }

    if (sectionId === 'Songs') {
      if (filter === 'All' && allSongsPool.length === 0) return null;
      return (
        <section className="shelf" key="sec-songs">
          <div className="shelf-heading">
            <div><h2>Songs</h2></div>
            {allSongsPool.length > 0 && (
              <button className="pill-button light-button small-pill" type="button" onClick={() => actions.playList(allSongsPool)}>
                <Play size={14} fill="currentColor" /> Play
              </button>
            )}
          </div>
          {allSongsPool.length ? (
            <MemoTrackTable tracks={allSongsPool.slice(0, filter === 'Songs' ? undefined : 6)} actions={actions} />
          ) : (
            <EmptyState icon={Music2} title="No saved songs" action={<Link className="pill-button accent-button" to="/search">Search</Link>} />
          )}
        </section>
      );
    }

    if (sectionId === 'Downloaded') {
      const list = downloadedTracks.length ? downloadedTracks : localTracks;
      if (filter === 'All' && list.length === 0) return null;
      return (
        <section className="shelf" key="sec-downloaded">
          <div className="shelf-heading">
            <div><h2>Downloaded</h2></div>
            {list.length > 0 && (
              <button className="pill-button light-button small-pill" type="button" onClick={() => actions.playList(list)}>
                <Play size={14} fill="currentColor" /> Play
              </button>
            )}
          </div>
          {list.length ? (
            <MemoTrackTable tracks={list.slice(0, filter === 'Downloaded' ? undefined : 5)} actions={actions} />
          ) : (
            <EmptyState icon={Download} title="No downloaded songs" action={<Link className="pill-button accent-button" to="/search">Search</Link>} />
          )}
        </section>
      );
    }

    if (sectionId === 'Local Files') {
      if (filter === 'All' && localTracks.length === 0) return null;
      return (
        <section className="shelf" key="sec-local">
          <div className="shelf-heading">
            <div><h2>Local Files</h2></div>
            <Link to="/library/local" className="see-all">See all <ChevronRight size={14} /></Link>
          </div>
          {localTracks.length ? (
            <MemoTrackTable tracks={localTracks.slice(0, filter === 'Local Files' ? undefined : 5)} actions={actions} />
          ) : (
            <EmptyState
              icon={FolderOpen}
              title="No local files"
              action={<button className="pill-button accent-button" type="button" onClick={() => actions.importFiles()}><FolderOpen size={16} /> Add</button>}
            />
          )}
        </section>
      );
    }

    if (sectionId === 'Artists') {
      if (filter === 'All' && artists.length === 0) return null;
      return (
        <section className="shelf" key="sec-artists">
          <div className="shelf-heading"><div><h2>Artists</h2></div></div>
          {artists.length ? (
            <div className="artist-rail library-artists">
              {artists.slice(0, filter === 'Artists' ? undefined : 6).map((track) => (
                <Link to={`/artist/${encodeURIComponent(track.artist)}`} className="artist-card" key={track.artist}>
                  <img src={track.image || defaultCover} alt="" onError={handleImgError} />
                  <strong>{track.artist}</strong><span>Artist</span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState icon={Mic2} title="No artists" />
          )}
        </section>
      );
    }

    if (sectionId === 'Albums') {
      if (filter === 'All' && albums.length === 0) return null;
      return (
        <section className="shelf" key="sec-albums">
          <div className="shelf-heading"><div><h2>Albums</h2></div></div>
          {albums.length ? (
            <div className="artist-rail library-artists">
              {albums.slice(0, filter === 'Albums' ? undefined : 6).map((track) => (
                <button
                  className="artist-card album-card"
                  key={track.album}
                  type="button"
                  onClick={() => navigate(`/album/${encodeURIComponent(track.album || track.title)}?artist=${encodeURIComponent(track.artist)}`)}
                >
                  <img src={track.image || defaultCover} alt="" onError={handleImgError} />
                  <strong>{track.album}</strong><span>{track.artist}</span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState icon={Disc3} title="No albums" />
          )}
        </section>
      );
    }

    if (sectionId === 'Podcasts') {
      if (filter === 'All') return null;
      return (
        <section className="shelf" key="sec-podcasts">
          <div className="shelf-heading">
            <div><h2>Podcasts</h2></div>
            <Link to="/podcasts" className="see-all">Browse <ChevronRight size={14} /></Link>
          </div>
          <EmptyState icon={Mic2} title="Explore Podcasts" action={<Link className="pill-button accent-button" to="/podcasts">Open Podcasts</Link>} />
        </section>
      );
    }

    if (sectionId === 'Recently Played') {
      if (filter === 'All' && recent.length === 0) return null;
      return (
        <section className="shelf" key="sec-recent">
          <div className="shelf-heading"><div><h2>Recently Played</h2></div></div>
          {recent.length ? (
            <MemoTrackTable tracks={recent.slice(0, filter === 'Recently Played' ? undefined : 6)} actions={actions} />
          ) : (
            <EmptyState icon={Clock3} title="No recent tracks" action={<Link className="pill-button accent-button" to="/">Home</Link>} />
          )}
        </section>
      );
    }

    return null;
  };

  return (
    <div className="page library-page">
      <header className="library-heading">
        <div><h1>Library</h1></div>
        <div className="library-heading-actions">
          <button className="pill-button outline-button" type="button" onClick={() => setEditMode((v) => !v)}>
            <SlidersHorizontal size={16} /> {editMode ? 'Done' : 'Edit'}
          </button>
          <button className="pill-button outline-button" type="button" onClick={actions.openImportPlaylist}>
            <Link2 size={16} /> Playlist Transfer
          </button>
          <button className="pill-button outline-button" type="button" onClick={() => actions.importFiles()} disabled={actions.importing}>
            {actions.importing ? <LoaderCircle className="spin" size={16} /> : <FolderOpen size={16} />} {actions.importing ? 'Adding...' : 'Add Audio Files'}
          </button>
          <button className="pill-button accent-button" type="button" onClick={() => actions.createPlaylist(false)}>
            <Plus size={16} /> New playlist
          </button>
        </div>
      </header>

      <div className="transfer-launch-banner">
        <div className="transfer-launch-info">
          <span className="overline accent-text">FREE LOCAL PLAYLIST TRANSFER SYSTEM</span>
          <strong>Bring your playlists in — every track plays in full</strong>
          <small>Import M3U, M3U8, CSV, TXT, JSON, XSPF, XML files or paste any song list. Matched, reviewed and saved to your library.</small>
        </div>
        <button type="button" className="pill-button accent-button" onClick={actions.openImportPlaylist}>
          <Link2 size={15} /> Open Playlist Transfer Studio
        </button>
      </div>

      {editMode && (
        <section className="shelf library-edit-panel">
          <div className="shelf-heading">
            <div><h2>Manage &amp; Edit Library</h2></div>
            <div className="select-songs-actions">
              <button
                type="button"
                className={`pill-button small-pill ${actions.selectMode ? 'accent-button' : 'outline-button'}`}
                onClick={() => actions.toggleSelectMode()}
              >
                <CheckSquare size={14} /> {actions.selectMode ? 'Done Selecting Songs' : 'Select Songs'}
              </button>
              <button type="button" className="pill-button outline-button small-pill" onClick={() => setSections(DEFAULT_LIBRARY_SECTIONS)}>
                Reset Order
              </button>
            </div>
          </div>
          <div className="library-edit-list">
            {sections.map((sec, idx) => (
              <div key={sec.id} className={`library-edit-row ${sec.visible ? 'is-visible' : 'is-hidden'}`}>
                <button
                  type="button"
                  className="library-edit-toggle"
                  onClick={() => toggleSectionVisibility(sec.id)}
                >
                  {sec.visible ? <Eye size={16} /> : <EyeOff size={16} />}
                  <strong>{sec.id}</strong>
                </button>
                <div className="library-edit-arrows">
                  <button type="button" className="icon-button" disabled={idx === 0} aria-label="Move up" onClick={() => moveSection(idx, -1)}>
                    <ArrowUp size={15} />
                  </button>
                  <button type="button" className="icon-button" disabled={idx === sections.length - 1} aria-label="Move down" onClick={() => moveSection(idx, 1)}>
                    <ArrowDown size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="library-filters no-scrollbar">
        {filterTabs.map((item) => (
          <button
            key={item}
            type="button"
            className={filter === item ? 'active' : ''}
            onClick={() => setFilter(item)}
          >
            {item}
          </button>
        ))}
      </div>

      {filter === 'All'
        ? visibleSections.map((sec) => renderSection(sec.id))
        : renderSection(filter)}
    </div>
  );
}

function LocalFilesView({ tracks, actions }: { tracks: LocalTrack[]; actions: MusicActions }) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? tracks.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(q)) : tracks;
  }, [tracks, query]);
  return <div className="page library-page local-page">
    <header className="library-heading"><div><h1>Local Files</h1></div>
      <button className="pill-button outline-button" type="button" onClick={() => actions.importFiles()} disabled={actions.importing}>
        {actions.importing ? <LoaderCircle className="spin" size={17} /> : <FolderOpen size={17} />} {actions.importing ? 'Adding...' : 'Add'}
      </button></header>
    {tracks.length > 6 && (
      <div className="library-local-search">
        <input type="search" placeholder="Search local files…" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search local files" />
      </div>
    )}
    {tracks.length ? <section className="shelf"><div className="shelf-heading"><div><h2>{filtered.length} songs</h2></div>
      {filtered.length > 0 && <div className="local-play-actions">
        <button className="pill-button light-button small-pill" type="button" onClick={() => actions.playList(filtered)}><Play size={14} fill="currentColor" /> Play</button>
        <button className="pill-button outline-button small-pill" type="button" onClick={() => actions.playList(filtered, true)}><Shuffle size={14} /> Shuffle</button>
      </div>}</div>
      {filtered.length ? <MemoTrackTable tracks={filtered} actions={actions} /> :
        <EmptyState icon={FolderOpen} title="No matches" action={<button className="pill-button outline-button" type="button" onClick={() => setQuery('')}>Clear search</button>} />}
    </section> :
      <EmptyState icon={FolderOpen} title="No local files"
        action={<button className="pill-button accent-button" type="button" onClick={() => actions.importFiles()}><FolderOpen size={16} /> Add</button>} />}
  </div>;
}

function PlaylistView({ id, liked, actions, onRemove, onDelete }: {
  id: string; liked: Track[]; actions: MusicActions; onRemove: (id: string, track: Track) => void;
  onDelete: (id: string) => void;
}) {
  const playlist = actions.playlists.find((item) => item.id === id);
  const isLiked = id === 'liked';
  if (!isLiked && !playlist) return <div className="page"><EmptyState title="Playlist not found"
    action={<Link className="pill-button accent-button" to="/library">Library</Link>} /></div>;
  const tracks = isLiked ? liked : playlist!.tracks;
  const heroArt = isLiked ? likedCover : playlist?.image || playlist?.tracks[0]?.image;
  return <div className="page detail-page">
    <div className="detail-hero">
      <div className="detail-art">
        {heroArt ? <img src={heroArt} alt="" onError={handleImgError} /> : <Music2 size={74} strokeWidth={1.5} />}
      </div>
      <div className="detail-copy"><span className="overline">PLAYLIST</span><h1>{isLiked ? 'Liked Songs' : playlist!.name}</h1>
        {!isLiked && playlist!.description && <p>{playlist!.description}</p>}
        <span className="detail-count">{tracks.length} {tracks.length === 1 ? 'song' : 'songs'}</span>
      </div></div>
    <div className="detail-actions">
      <button type="button" className="round-play" aria-label="Play" onClick={() => actions.playList(tracks)}><Play size={24} fill="currentColor" /></button>
      <button type="button" className="detail-action" aria-label="Shuffle" title="Shuffle" onClick={() => actions.playList(tracks, true)}><Shuffle size={22} /></button>
      <button type="button" className="pill-button outline-button small-pill" onClick={() => actions.importFiles(id)} disabled={actions.importing}>
        {actions.importing ? <LoaderCircle className="spin" size={15} /> : <FolderOpen size={15} />} Add
      </button>
      {!isLiked && (
        <button type="button" className="pill-button outline-button small-pill" onClick={() => actions.changePlaylistCover(id)}>
          <ImagePlus size={15} /> Cover
        </button>
      )}
      <Link to="/search" className="detail-search-link"><Plus size={16} /> Search</Link>
      {!isLiked && <button type="button" className="detail-action delete-action" aria-label="Delete" title="Delete" onClick={() => onDelete(id)}><Trash2 size={19} /></button>}
    </div>
    {tracks.length ? <MemoTrackTable tracks={tracks} actions={actions} onRemove={isLiked ? undefined : (track) => onRemove(id, track)} /> :
      <EmptyState title="No songs"
        action={<div className="empty-action-group">
          <button className="pill-button accent-button" type="button" onClick={() => actions.importFiles(id)}><FolderOpen size={16} /> Add</button>
          <Link className="pill-button light-button" to="/search">Search</Link>
        </div>} />}
  </div>;
}

function CollectionView({ slug, recent, actions }: { slug: string; recent: Track[]; actions: MusicActions }) {
  const collections: Record<string, { title: string; tracks: Track[] }> = {
    trending: { title: 'Trending', tracks: trending },
    'new-music': { title: 'New Music', tracks: newMusic },
    'top-hits': { title: 'Top Hits', tracks: topHits },
    'recently-played': { title: 'Recent', tracks: recent },
  };
  const collection = collections[slug] || collections.trending;
  return <div className="page detail-page">
    <div className="detail-hero"><div className="detail-art"><img src={collection.tracks[0]?.image || likedCover} alt="" /></div>
      <div className="detail-copy"><span className="overline">COLLECTION</span><h1>{collection.title}</h1>
        <span className="detail-count">{collection.tracks.length} songs <span className="small-bullet" /> Lossless</span></div></div>
    <div className="detail-actions"><button className="round-play" type="button" aria-label="Play" onClick={() => actions.playList(collection.tracks)}><Play size={24} fill="currentColor" /></button>
      <button className="detail-action" type="button" aria-label="Shuffle" onClick={() => actions.playList(collection.tracks, true)}><Shuffle size={22} /></button></div>
    {collection.tracks.length ? <MemoTrackTable tracks={collection.tracks} actions={actions} /> :
      <EmptyState title="No songs"
        action={<Link className="pill-button accent-button" to="/">Home</Link>} />}
  </div>;
}

function ArtistView({ name, actions }: { name: string; actions: MusicActions }) {
  const navigate = useNavigate();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [onlineBio, setOnlineBio] = useState<string | null>(null);
  const seenKeysRef = useRef(new Set<string>());
  const queryIdxRef = useRef(0);
  const loadLockRef = useRef(false);
  const artistSentinelRef = useRef<HTMLDivElement>(null);

  // Rotating deep queries that reach the artist's COMPLETE catalog (all songs)
  const artistQueries = useMemo(() => [
    name,
    `${name} songs`,
    `${name} best songs`,
    `${name} full album`,
    `${name} hits`,
    `${name} live`,
    `${name} singles`,
    `best of ${name}`,
    `${name} acoustic`,
    `${name} album`,
    `${name} collection`,
    `${name} latest songs`,
    `${name} classic hits`,
    `${name} top tracks`,
    `${name} rarities`,
  ], [name]);

  const loadArtistBatch = useCallback(async () => {
    if (loadLockRef.current) return;
    loadLockRef.current = true;
    setLoadingMore(true);
    try {
      const collected: Track[] = [];
      let attempts = 0;
      while (collected.length < 10 && attempts < 3 && queryIdxRef.current < artistQueries.length) {
        const query = artistQueries[queryIdxRef.current];
        queryIdxRef.current += 1;
        attempts++;
        const found = await searchSongs(query).catch(() => [] as Track[]);
        for (const song of found) {
          // Strict artist filter: never mix another artist's songs into the list
          const artistNorm = song.artist.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          const nameNorm = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          if (!artistNorm.includes(nameNorm)) continue;
          const key = songKey(song);
          if (seenKeysRef.current.has(key)) continue;
          seenKeysRef.current.add(key);
          collected.push(song);
        }
      }
      if (collected.length > 0) {
        setTracks((curr) => [...curr, ...collected]);
      }
    } finally {
      loadLockRef.current = false;
      setLoadingMore(false);
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, artistQueries]);

  useEffect(() => {
    seenKeysRef.current = new Set<string>();
    queryIdxRef.current = 0;
    setTracks([]);
    setOnlineBio(null);
    void loadArtistBatch();

    const controller = new AbortController();
    fetchArtistBioOnline(name, controller.signal).then((bio) => {
      if (!controller.signal.aborted && bio) setOnlineBio(bio);
    }).catch(() => {});

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  // Endless scroll: keep loading the artist's full song list as you scroll
  useEffect(() => {
    const el = artistSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void loadArtistBatch();
    }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [loadArtistBatch]);

  const profile = useMemo(() => getArtistProfile(name, tracks), [name, tracks]);
  const albums = useMemo(
    () => tracks.filter((track, idx) => track.album && tracks.findIndex((t) => t.album?.toLowerCase() === track.album?.toLowerCase()) === idx),
    [tracks],
  );
  const image = tracks[0]?.image || allFeaturedTracks.find((track) => track.artist.toLowerCase() === name.toLowerCase())?.image;

  return (
    <div className="page artist-page">
      <div className="artist-hero">
        {image && <img src={image} alt="" className="artist-hero-image" />}
        <div className="artist-hero-shade" />
        <div className="artist-hero-text">
          <span className="verified-dot"><Check size={13} strokeWidth={3} /></span>
          <span>Verified Artist · {profile.monthlyListeners} monthly listeners</span>
          <h1>{profile.name}</h1>
          <div className="artist-genre-pills">
            <span className="artist-genre-pill">{profile.origin}</span>
            {profile.genres.map((g) => (
              <span key={g} className="artist-genre-pill">{g}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="detail-actions">
        <button className="round-play" type="button" aria-label={`Play ${name}`} onClick={() => actions.playList(tracks)}>
          <Play size={24} fill="currentColor" />
        </button>
        <button className="detail-action" type="button" aria-label={`Shuffle ${name}`} onClick={() => actions.playList(tracks, true)}>
          <Shuffle size={22} />
        </button>
        {tracks[0] && (
          <button className="pill-button outline-button small-pill" type="button" onClick={() => actions.createStation(tracks[0])}>
            <Radio size={15} /> Radio Station
          </button>
        )}
      </div>

      <section className="shelf">
        <div className="shelf-heading">
          <div>
            <h2>All Songs</h2>
            <p className="discover-sub">{tracks.length} songs loaded — scroll for the complete {profile.name} catalog</p>
          </div>
          {tracks.length > 0 && (
            <button className="pill-button light-button small-pill" type="button" onClick={() => actions.playList(tracks)}>
              <Play size={14} fill="currentColor" /> Play all
            </button>
          )}
        </div>
        {loading ? (
          <div className="loading-note"><LoaderCircle size={18} className="spin" /> Loading all {name} songs...</div>
        ) : tracks.length ? (
          <>
            <MemoTrackTable tracks={tracks} actions={actions} />
            <div ref={artistSentinelRef} className="all-songs-sentinel">
              {loadingMore && (
                <div className="loading-note"><LoaderCircle size={16} className="spin" /> Loading more {name} songs...</div>
              )}
            </div>
          </>
        ) : (
          <EmptyState title="No songs" />
        )}
      </section>

      {albums.length > 0 && (
        <section className="shelf">
          <div className="shelf-heading"><div><h2>Albums &amp; Releases</h2></div></div>
          <div className="artist-rail">
            {albums.slice(0, 8).map((track) => (
              <button
                key={`${track.album}-${track.id}`}
                type="button"
                className="artist-card album-card"
                onClick={() => navigate(`/album/${encodeURIComponent(track.album || track.title)}?artist=${encodeURIComponent(track.artist)}`)}
              >
                <img src={track.image || defaultCover} alt="" onError={handleImgError} />
                <strong>{track.album}</strong>
                <span>{track.artist}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="artist-info-grid">
        <section className="shelf artist-bio-card">
          <div className="shelf-heading"><div><h2>About {profile.name}</h2></div></div>
          <p className="artist-bio-copy">{onlineBio || profile.bio}</p>
          {profile.members && profile.members.length > 0 && (
            <div className="artist-members-block">
              <span className="overline accent-text">BAND LINEUP</span>
              <div className="artist-member-tags">
                {profile.members.map((m) => (
                  <span key={m} className="artist-genre-pill">{m}</span>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="shelf artist-credits-card">
          <div className="shelf-heading"><div><h2>Credits &amp; Info</h2></div></div>
          <div className="credits-list">
            {profile.credits.map((c) => (
              <div key={c.role} className="credit-row">
                <span>{c.role}</span>
                <strong>{c.value}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function AlbumView({ name, actions }: { name: string; actions: MusicActions }) {
  const location = useLocation();
  const artistParam = new URLSearchParams(location.search).get('artist') || '';
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const q = `${name} ${artistParam}`.trim();
    searchSongs(q, controller.signal)
      .then((songs) => {
        const nAlbum = name.toLowerCase();
        const matching = songs.filter((s) => (s.album || '').toLowerCase().includes(nAlbum) || s.title.toLowerCase().includes(nAlbum));
        if (!controller.signal.aborted) setTracks(matching.length ? matching : songs.slice(0, 12));
      })
      .catch(() => { if (!controller.signal.aborted) setTracks([]); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [name, artistParam]);

  const cover = tracks[0]?.image || defaultCover;
  const artistName = artistParam || tracks[0]?.artist || 'Artist';

  return (
    <div className="page detail-page">
      <div className="detail-hero">
        <div className="detail-art"><img src={cover} alt="" onError={handleImgError} /></div>
        <div className="detail-copy">
          <span className="overline">ALBUM</span>
          <h1>{name}</h1>
          <span className="detail-count">
            <Link to={`/artist/${encodeURIComponent(artistName)}`}>{artistName}</Link>
            <span className="small-bullet" /> {tracks.length} songs
          </span>
        </div>
      </div>
      <div className="detail-actions">
        <button className="round-play" type="button" aria-label="Play" onClick={() => actions.playList(tracks)}><Play size={24} fill="currentColor" /></button>
        <button className="detail-action" type="button" aria-label="Shuffle" onClick={() => actions.playList(tracks, true)}><Shuffle size={22} /></button>
      </div>
      {loading ? (
        <div className="loading-note"><LoaderCircle size={18} className="spin" /> Loading...</div>
      ) : tracks.length ? (
        <MemoTrackTable tracks={tracks} actions={actions} />
      ) : (
        <EmptyState title="No songs" />
      )}
    </div>
  );
}

function WrappedView({ recent, actions }: { recent: Track[]; actions: MusicActions }) {
  const favorites = recent.slice(0, 5);
  return <div className="page wrapped-page"><div className="wrapped-hero"><span className="overline">REPLAY</span>
    <span className="wrapped-year">'26</span><h1>Replay '26</h1></div>
    <section className="shelf"><div className="shelf-heading"><div><h2>Recent</h2></div></div>
      {favorites.length ? <MemoTrackTable tracks={favorites} actions={actions} /> : <EmptyState icon={Music2} title="No recent tracks"
        action={<Link className="pill-button accent-button" to="/">Home</Link>} />}
    </section></div>;
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const requestRef = useRef(0);
  const localUrlRef = useRef<string | null>(null);
  const audioImportRef = useRef<HTMLInputElement>(null);
  const lyricsImportRef = useRef<HTMLInputElement>(null);
  const songCoverInputRef = useRef<HTMLInputElement>(null);
  const playlistCoverInputRef = useRef<HTMLInputElement>(null);
  const createPlaylistAudioRef = useRef<HTMLInputElement>(null);
  const importTargetPlaylistRef = useRef<string | undefined>(undefined);
  const playlistCoverTargetRef = useRef<string | undefined>(undefined);
  const lyricsTargetRef = useRef<Track | null>(null);
  const selectedTrackRef = useRef<string | null>(null);
  // Keep the existing keys so a rebrand does not erase the saved library.
  const [liked, setLiked] = useState<Track[]>(() => storedArray<Track>('octave-demo-liked'));
  const [playlists, setPlaylists] = useState<Playlist[]>(() => storedArray<Playlist>('octave-demo-playlists'));
  const [recent, setRecent] = useState<Track[]>(() => storedArray<Track>('octave-demo-recent'));
  const [localTracks, setLocalTracks] = useState<LocalTrack[]>([]);
  const [importing, setImporting] = useState(false);
  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [audioSrc, setAudioSrc] = useState('');
  const [sourceInfo, setSourceInfo] = useState<PlaybackSource | null>(null);
  const [engineMode, setEngineMode] = useState<'html5' | 'youtube'>('html5');
  const engineModeRef = useRef<'html5' | 'youtube'>('html5');
  const nextTrackRef = useRef<(fromEnd?: boolean) => void>(() => {});
  const [audioQuality, setAudioQuality] = useState<'low' | 'high' | 'lossless'>(() => {
    try {
      const saved = localStorage.getItem('midnight-audio-quality');
      return saved === 'low' || saved === 'high' || saved === 'lossless' ? saved : 'lossless';
    } catch {
      return 'lossless';
    }
  });
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [speedOpen, setSpeedOpen] = useState(false);
  // Equalizer + Dolby Atmos-style spatial enhancement (WebAudio). Persisted
  // under zynx-* keys; the fx graph is only routed for local/CORS-safe
  // streams, everything else keeps direct playback (see audioFx.ts).
  const [eqBands, setEqBands] = useState<EqBands>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('zynx-eq-bands-v1') || 'null') as unknown;
      if (Array.isArray(saved) && saved.length === 5 && saved.every((v) => typeof v === 'number' && Number.isFinite(v))) {
        return saved.map((v) => Math.max(-12, Math.min(12, v))) as EqBands;
      }
    } catch { /* defaults below */ }
    return [0, 0, 0, 0, 0];
  });
  // Dolby Atmos-style widening is no longer exposed in the UI (replaced by
  // the quality selector inside the EQ panel). Kept as a constant false so
  // the FX engine signature stays unchanged.
  const [atmosOn] = useState<boolean>(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [eqPreset, setEqPreset] = useState('Custom');
  const [audioRoute, setAudioRoute] = useState<'direct' | 'fx'>('direct');
  const prevAudioSrcRef = useRef('');
  const fxUnavailableRef = useRef(false);
  const fxCheckTimersRef = useRef<number[]>([]);
  const fxEnabled = atmosOn || eqBands.some((v) => Math.abs(v) > 0.01);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number | 'end' | null>(null);
  const [sleepTimerOpen, setSleepTimerOpen] = useState(false);
  const [pipTrack, setPipTrack] = useState<Track | null>(null);
  const [createCollab, setCreateCollab] = useState(false);
  const [importPlaylistOpen, setImportPlaylistOpen] = useState(false);
  const [pipPos, setPipPos] = useState({ x: 0, y: 0 });
  const [miniPlayerPos, setMiniPlayerPos] = useState({ x: 0, y: 0 });
  const [nowSwipeY, setNowSwipeY] = useState(0);
  const pipDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const miniDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const nowSwipeStartRef = useRef<number | null>(null);
  const nowSwipePendingRef = useRef(0);
  const nowSwipeRafRef = useRef<number | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(30);
  const [volume, setVolume] = useState(0.75);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<'off' | 'all' | 'one'>('off');
  const [queueOpen, setQueueOpen] = useState(false);
  const [nowOpen, setNowOpen] = useState(false);
  const [nowClosing, setNowClosing] = useState(false);
  const nowCloseTimerRef = useRef<number | null>(null);
  const closeNowPlaying = () => {
    setNowClosing(true);
    if (nowCloseTimerRef.current) window.clearTimeout(nowCloseTimerRef.current);
    nowCloseTimerRef.current = window.setTimeout(() => {
      setNowOpen(false);
      setNowClosing(false);
      nowCloseTimerRef.current = null;
    }, 220);
  };
  useEffect(() => {
    if (nowOpen) {
      setNowClosing(false);
      if (nowCloseTimerRef.current) {
        window.clearTimeout(nowCloseTimerRef.current);
        nowCloseTimerRef.current = null;
      }
    }
  }, [nowOpen]);
  useEffect(() => () => {
    if (nowCloseTimerRef.current) window.clearTimeout(nowCloseTimerRef.current);
  }, []);
  const [createOpen, setCreateOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  // App-level login / sign-up (first launch of this build + header profile
  // icon). Identity is on-device: display name + optional 4-digit PIN,
  // shared with Listening Party so members always show the picked name.
  const [partyProfile, setPartyProfile] = useState<PartyProfile | null>(() => loadProfile());
  const [loginOpen, setLoginOpen] = useState<boolean>(() => !loadProfile() && !hasSeenLoginV4());
  const [loginName, setLoginName] = useState(() => loadProfile()?.name || '');
  const [loginPin, setLoginPin] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginMode, setLoginMode] = useState<'signup' | 'login'>(() => (loadProfile()?.hasPin ? 'login' : 'signup'));
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginShake, setLoginShake] = useState(false);
  const loginNameValid = loginName.trim().length >= 2;
  // No entry without a choice: until the user logs in / signs up / logs in
  // with Gmail / continues as guest (all of which save a profile), the
  // login sheet cannot be dismissed — no cross button, no backdrop tap-out.
  const canDismissLogin = !!partyProfile;
  const failLogin = (message: string) => { setLoginError(message); setLoginShake(true); window.setTimeout(() => setLoginShake(false), 480); };
  // Gmail OTP cloud login (separate backend database — see src/cloudAuth.ts)
  const [gmailStep, setGmailStep] = useState<'email' | 'code'>('email');
  const [gmailEmail, setGmailEmail] = useState(() => loadProfile()?.email || '');
  const [gmailName, setGmailName] = useState(() => loadProfile()?.name || '');
  const [gmailOtp, setGmailOtp] = useState('');
  const [gmailError, setGmailError] = useState('');
  const [gmailNotice, setGmailNotice] = useState('');
  const [gmailBusy, setGmailBusy] = useState(false);
  const [cloudSession, setCloudSession] = useState<CloudSession | null>(() => getCloudSession());
  const gmailConfigured = isCloudConfigured();
  const failGmail = (message: string) => { setGmailError(message); setLoginShake(true); window.setTimeout(() => setLoginShake(false), 480); };
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [toast, setToast] = useState('');
  // Keep the header profile pill in sync after Party sign-up/guest flows.
  useEffect(() => { setPartyProfile(loadProfile()); }, [location.pathname]);
  // Refresh the Gmail cloud profile (name/email) once on app start.
  useEffect(() => {
    const session = getCloudSession();
    if (!session?.token) return;
    void fetchCloudMe(session.token).then((res) => {
      if (res?.user) {
        const fresh: CloudSession = { token: session.token, email: res.user.email, name: res.user.name, userId: res.user.id };
        saveCloudSession(fresh);
        setCloudSession(fresh);
      }
    }).catch(() => { /* offline or server down — keep the local session quietly */ });
  }, []);
  // Visible proof this exact build is installed: a one-time what's-new
  // toast (and laundry-list changes below). If this never appears, the
  // phone is still running an older APK.
  useEffect(() => {
    const key = 'zynx-whatsnew-2026-12i';
    try {
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, '1');
        setToast('New update: Octave-style Top Hits + New Releases on Home');
      }
    } catch { /* ignore */ }
  }, []);
  const closeLoginSheet = () => { if (!partyProfile) return; markLoginSeenV2(); markLoginSeenV3(); markLoginSeenV4(); setLoginOpen(false); setLoginError(''); setGmailStep('email'); setGmailOtp(''); setGmailError(''); setGmailNotice(''); };
  const openLoginSheet = (mode?: 'signup' | 'login') => {
    const saved = loadProfile();
    setPartyProfile(saved);
    setLoginName(saved?.name || '');
    setLoginPin('');
    setLoginError('');
    setLoginMode(mode || (saved?.hasPin ? 'login' : 'signup'));
    setGmailStep('email'); setGmailOtp(''); setGmailError(''); setGmailNotice('');
    setGmailEmail(saved?.email || ''); setGmailName(saved?.name || '');
    setLoginOpen(true);
    setAccountOpen(false);
  };
  const finishLoginSave = (next: PartyProfile, message: string) => {
    saveProfile(next);
    setPartyProfile(next);
    markLoginSeenV2(); markLoginSeenV3(); markLoginSeenV4();
    setLoginOpen(false);
    setGmailStep('email'); setGmailOtp(''); setGmailError(''); setGmailNotice('');
    setLoginPin('');
    setLoginError('');
    setAccountOpen(false);
    setToast(message);
  };
  const completeSignUp = async () => {
    const name = loginName.trim().slice(0, 24);
    if (name.length < 2) { failLogin('Please enter your name (at least 2 letters).'); return; }
    const pin = loginPin.trim();
    if (pin && pin.length !== 4) { failLogin('PIN must be exactly 4 digits — or leave it empty.'); return; }
    setLoginBusy(true);
    try {
      const existing = loadProfile();
      const pinHash = pin ? await hashPin(pin) : existing?.pinHash;
      const hasPin = pin ? true : !!existing?.hasPin;
      finishLoginSave(
        { name, guest: false, hasPin, pinHash: hasPin ? pinHash : undefined, createdAt: existing?.createdAt || Date.now() },
        `Welcome, ${name}! Your name will show in Listening Party.`,
      );
    } finally { setLoginBusy(false); }
  };
  const completeLoginWithPin = async () => {
    const saved = loadProfile();
    if (!saved?.hasPin) { setLoginMode('signup'); return; }
    if (loginPin.length !== 4) { failLogin('Enter all 4 PIN digits to log in.'); return; }
    setLoginBusy(true);
    try {
      const ok = await verifyPin(saved, loginPin);
      if (!ok) { failLogin('Wrong PIN. Try again, or continue as guest below.'); return; }
    setPartyProfile(saved);
    markLoginSeenV2(); markLoginSeenV3(); markLoginSeenV4();
    setLoginOpen(false);
    setLoginPin('');
    setLoginError('');
    setAccountOpen(false);
    setToast(`Welcome back, ${saved.name}!`);
    } finally { setLoginBusy(false); }
  };
  const completeGuestFromLogin = () => {
    const existing = loadProfile();
    const typed = loginName.trim().slice(0, 24);
    const name = typed || guestName();
    finishLoginSave(
      { name, guest: true, hasPin: false, pinHash: undefined, createdAt: existing?.createdAt || Date.now() },
      `Continuing as ${name}. You can sign up anytime from the profile icon.`,
    );
  };
  const sendGmailOtp = async () => {
    const email = gmailEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { failGmail('Enter a valid Gmail / email address.'); return; }
    if (!gmailConfigured) { failGmail('Gmail login server is not connected yet. Owner setup pending (backend URL) — name/PIN login below still works.'); return; }
    setGmailBusy(true); setGmailError(''); setGmailNotice('');
    try {
      const res = await requestGmailOtp(email);
      setGmailEmail(email);
      setGmailStep('code');
      setGmailOtp('');
      setGmailNotice(res?.devOtp ? `Test mode — your code is ${res.devOtp}` : '');
    } catch (err) {
      failGmail(err instanceof Error ? err.message : 'Could not send the code. Try again.');
    } finally { setGmailBusy(false); }
  };
  const submitGmailOtp = async () => {
    const email = gmailEmail.trim().toLowerCase();
    if (gmailOtp.length !== 6) { failGmail('Enter the full 6-digit code from your Gmail.'); return; }
    setGmailBusy(true); setGmailError('');
    try {
      const res = await verifyGmailOtpApi(email, gmailOtp, gmailName);
      const existing = loadProfile();
      const session: CloudSession = { token: res.token, email: res.user.email, name: res.user.name, userId: res.user.id };
      saveCloudSession(session);
      setCloudSession(session);
      finishLoginSave(
        { name: res.user.name, guest: false, hasPin: existing?.hasPin ?? false, pinHash: existing?.pinHash, email: res.user.email, cloudUserId: res.user.id, createdAt: existing?.createdAt || res.user.createdAt || Date.now() },
        res.isNewUser ? `Gmail account created. Welcome to Zynx, ${res.user.name}!` : `Welcome back, ${res.user.name}! Gmail verified.`,
      );
    } catch (err) {
      failGmail(err instanceof Error ? err.message : 'Wrong or expired code. Try again.');
    } finally { setGmailBusy(false); }
  };
  const disconnectGmail = () => {
    clearCloudSession();
    setCloudSession(null);
    const current = loadProfile();
    if (current?.email || current?.cloudUserId) {
      saveProfile({ ...current, email: undefined, cloudUserId: undefined });
      setPartyProfile(loadProfile());
    }
    setAccountOpen(false);
    setToast('Gmail disconnected from this device.');
  };
  const logoutProfile = () => {
    clearProfile();
    clearCloudSession();
    setCloudSession(null);
    setPartyProfile(null);
    setLoginName('');
    setLoginPin('');
    setLoginError('');
    setLoginMode('signup');
    setAccountOpen(false);
    setLoginOpen(true);
    setToast('Logged out. Sign up again or continue as guest.');
  };
  const [playlistName, setPlaylistName] = useState('');
  const [playlistDescription, setPlaylistDescription] = useState('');
  const [newPlaylistCover, setNewPlaylistCover] = useState('');
  const [newPlaylistFiles, setNewPlaylistFiles] = useState<File[]>([]);
  const [lyrics, setLyrics] = useState<LyricsData | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  // Lyrics PREVIEW mode: viewing another song's lyrics never interrupts
  // the song that is currently playing (user taps Play in the preview to
  // actually switch songs).
  const [lyricsPreviewTrack, setLyricsPreviewTrack] = useState<Track | null>(null);
  const [lyricsPreview, setLyricsPreview] = useState<LyricsData | null>(null);
  const [lyricsPreviewLoading, setLyricsPreviewLoading] = useState(false);
  const lyricsPreviewReqRef = useRef(0);
  const lyricsFitRef = useRef<number>(0);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [lyricsStudioOpen, setLyricsStudioOpen] = useState(false);
  const [qualityOpen, setQualityOpen] = useState(false);
  const coverPalette = useCoverPalette(activeTrack?.image, activeTrack?.title);
  const [songOptionTrack, setSongOptionTrack] = useState<Track | null>(null);
  const [songOptionTab, setSongOptionTab] = useState<'lyrics' | 'details'>('lyrics');
  const [pastedLyrics, setPastedLyrics] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editCover, setEditCover] = useState('');
  const [fetchingModalLyrics, setFetchingModalLyrics] = useState(false);
  const [matchingCover, setMatchingCover] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [forceOffline, setForceOffline] = useState(false);
  const [networkPopoverOpen, setNetworkPopoverOpen] = useState(false);
  const [cachingOffline, setCachingOffline] = useState(false);
  const [downloadingIds, setDownloadingIds] = useState<string[]>([]);
  const pendingSeekRef = useRef<number | null>(null);
  const lastMediaPosRef = useRef(-10);
  const fallbackRetriedRef = useRef<string | null>(null);
  const localRedownloadTriedRef = useRef<Set<string>>(new Set());
  const seekDragRef = useRef(false);
  const autoplayTriedRef = useRef<Set<string>>(new Set());
  const [seekPreview, setSeekPreview] = useState<number | null>(null);
  const offlineActive = !isOnline || forceOffline;

  useEffect(() => {
    const onOnline = () => { setIsOnline(true); setToast('Online'); };
    const onOffline = () => { setIsOnline(false); setToast('Offline'); };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Tap outside closes header/player popovers (account, network, quality,
  // speed). Toggles all live inside .popover-parent, so they are unaffected;
  // clicks inside the popovers themselves are also ignored here.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;
      if (target.closest('.popover-parent, .quality-popover, .eq-popover, .header-popover')) return;
      setAccountOpen(false);
      setNotificationsOpen(false);
      setNetworkPopoverOpen(false);
      setQualityOpen(false);
      setSpeedOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, []);
  useEffect(() => { safeSaveStorage('octave-demo-liked', liked); }, [liked]);
  useEffect(() => {
    safeSaveStorage('octave-demo-playlists', playlists);
    void savePlaylistsToDb(playlists);
  }, [playlists]);
  useEffect(() => { safeSaveStorage('octave-demo-recent', recent); }, [recent]);
  useEffect(() => {
    try { localStorage.setItem('midnight-audio-quality', audioQuality); } catch { /* ignore */ }
  }, [audioQuality]);
  useEffect(() => {
    try { localStorage.setItem('zynx-eq-bands-v1', JSON.stringify(eqBands)); } catch { /* ignore */ }
  }, [eqBands]);
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, audioSrc]);
  useEffect(() => {
    if (typeof sleepTimerMinutes !== 'number' || sleepTimerMinutes <= 0) return;
    const timer = window.setTimeout(() => {
      audioRef.current?.pause();
      setPlaying(false);
      setSleepTimerMinutes(null);
      setToast('Sleep timer ended · Playback paused');
    }, sleepTimerMinutes * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [sleepTimerMinutes]);

  useEffect(() => {
    let cancelled = false;
    void syncDatabaseCatalog();
    loadPlaylistsFromDb().then((dbPlaylists) => {
      if (cancelled || !dbPlaylists.length) return;
      setPlaylists((current) => {
        const merged = new Map<string, Playlist>();
        for (const item of [...dbPlaylists, ...current]) {
          const prev = merged.get(item.id);
          if (!prev || item.tracks.length >= prev.tracks.length) {
            merged.set(item.id, { ...prev, ...item, image: item.image || prev?.image });
          }
        }
        return [...merged.values()].sort((a, b) => a.createdAt - b.createdAt);
      });
    }).catch(() => {});

    listLocalTracks().then(async (saved) => {
      if (cancelled) return;
      let cleaned = saved;
      try {
        if (!localStorage.getItem('midnight-manual-download-only-v1')) {
          localStorage.setItem('midnight-manual-download-only-v1', '1');
          const autoDownloaded = saved.filter((item) => item.id.startsWith('local-offline-') && item.album === 'Saved Offline');
          for (const item of autoDownloaded) {
            await deleteLocalTrack(item.id).catch(() => {});
          }
          cleaned = saved.filter((item) => !(item.id.startsWith('local-offline-') && item.album === 'Saved Offline'));
        }
      } catch { /* ignore */ }
      if (cancelled) return;
      setLocalTracks((current) => {
        const merged = new Map([...cleaned, ...current].map((track) => [track.id, track]));
        return [...merged.values()].sort((a, b) => b.addedAt - a.addedAt);
      });
      // Auto-upgrade any previously imported local track that still had the old logo or missing cover art.
      for (const item of cleaned) {
        if (cancelled) break;
        const needsArt = !item.image || item.image === '/brand/midnight-mark.svg' || item.image === defaultCover;
        if (needsArt || item.artist === 'Unknown Artist') {
          const catalog = await lookupTrackMetadata(item.title, item.artist, item.fileName);
          if (cancelled || !catalog) continue;
          const upgraded: LocalTrack = {
            ...item,
            title: item.artist === 'Unknown Artist' && catalog.title ? catalog.title : item.title,
            artist: item.artist === 'Unknown Artist' && catalog.artist ? catalog.artist : item.artist,
            album: (!item.album || item.album === 'Local Files') && catalog.album ? catalog.album : item.album,
            image: needsArt && catalog.image ? catalog.image : item.image || defaultCover,
            duration: item.duration || catalog.duration,
          };
          await updateLocalTrackMeta(upgraded).catch(() => {});
          if (cancelled) break;
          setLocalTracks((curr) => curr.map((t) => (t.id === upgraded.id ? upgraded : t)));
          setPlaylists((curr) => curr.map((pl) => ({
            ...pl,
            tracks: pl.tracks.map((t) => (t.id === upgraded.id ? { ...t, ...upgraded } : t)),
          })));
          setLiked((curr) => curr.map((t) => (t.id === upgraded.id ? { ...t, ...upgraded } : t)));
          setRecent((curr) => curr.map((t) => (t.id === upgraded.id ? { ...t, ...upgraded } : t)));
        }
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  useEffect(() => () => {
    if (localUrlRef.current) URL.revokeObjectURL(localUrlRef.current);
  }, []);
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    setAccountOpen(false);
    setNotificationsOpen(false);
    setNetworkPopoverOpen(false);
    setQueueOpen(false);
    setQualityOpen(false);
    setSpeedOpen(false);
    closeNowPlaying();
    setLyricsStudioOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    const pathname = location.pathname;
    const qs = new URLSearchParams(location.search);
    const isInvite = qs.has('room') && (qs.has('code') || qs.has('name') || qs.has('song'));
    const isPartyRoute = pathname === '/party' || pathname.startsWith('/party/') || isInvite;
    if (isPartyRoute) return;
    const url = new URL(window.location.href);
    let dirty = false;
    for (const key of ['room', 'host', 'code', 'name', 'song', 'pos', 'ts']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        dirty = true;
      }
    }
    if (dirty) window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  }, [location.pathname, location.search]);
  useEffect(() => {
    const labels: Record<string, string> = { search: 'Search', browse: 'New', radio: 'Radio', podcasts: 'Podcasts', library: 'Library', lyrics: 'Lyrics', party: 'Listening Party', playlist: 'Playlist', collection: 'Collection', genre: 'Genre', artist: 'Artist', album: 'Album', wrapped: 'Replay' };
    document.title = `${location.pathname === '/library/local' ? 'Local Files' : labels[location.pathname.split('/')[1]] || 'Home'} · Zynx Player`;
  }, [location.pathname]);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !activeTrack) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: activeTrack.title,
        artist: activeTrack.artist,
        album: activeTrack.album || 'Zynx Player',
        artwork: [
          { src: activeTrack.image || defaultCover, sizes: '512x512', type: 'image/jpeg' },
        ],
      });
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => setPlaying(true));
      navigator.mediaSession.setActionHandler('pause', () => setPlaying(false));
      // Notification "Off / Stop" must fully stop playback instead of leaving audio running
      navigator.mediaSession.setActionHandler('stop', () => {
        if (engineModeRef.current === 'youtube') getYouTubeController().pause();
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.currentTime = 0;
        }
        setPlaying(false);
        try { navigator.mediaSession.playbackState = 'paused'; } catch { /* ignore */ }
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => previousTrack());
      navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack());
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') seek(details.seekTime);
      });
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const skip = typeof details.seekOffset === 'number' ? details.seekOffset : 10;
        if (audioRef.current) seek(Math.max(0, audioRef.current.currentTime - skip));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const skip = typeof details.seekOffset === 'number' ? details.seekOffset : 10;
        if (audioRef.current) seek(Math.min(Math.max(1, duration), audioRef.current.currentTime + skip));
      });
    } catch { /* ignore unsupported mediaSession features */ }
  }, [activeTrack?.id, activeTrack?.title, activeTrack?.artist, activeTrack?.image, playing]);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !activeTrack) return;
    try {
      if (Number.isFinite(duration) && duration > 0 && Number.isFinite(currentTime)) {
        // Throttle: setPositionState every ~0.26s tick is wasted IPC work.
        if (Math.abs(currentTime - lastMediaPosRef.current) < 2) return;
        lastMediaPosRef.current = currentTime;
        navigator.mediaSession.setPositionState({
          duration: Math.max(duration, currentTime),
          playbackRate: playbackRate || 1,
          position: Math.max(0, Math.min(currentTime, duration)),
        });
      }
    } catch { /* ignore */ }
  }, [currentTime, duration, playbackRate, activeTrack?.id]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (audioRef.current) { audioRef.current.volume = volume; audioRef.current.muted = muted; }
    if (engineModeRef.current === 'youtube') getYouTubeController().setVolume(muted ? 0 : volume * 100);
  }, [volume, muted]);
  // YouTube playback engine: state events + position polling driven by the Midnight player bar
  useEffect(() => {
    const yt = getYouTubeController();
    yt.setEvents({
      onEnded: () => nextTrackRef.current(true),
      onStateChange: (isPlaying) => setPlaying(isPlaying),
      onDuration: (dur) => { if (dur > 0) setDuration(dur); },
    });
  }, []);
  useEffect(() => {
    if (engineMode !== 'youtube') return;
    const timer = window.setInterval(() => {
      const yt = getYouTubeController();
      const time = yt.getCurrentTime();
      if (Number.isFinite(time) && !seekDragRef.current) {
        setCurrentTime((prev) => (Math.abs(prev - time) < 0.4 ? prev : time));
      }
      const dur = yt.getDuration();
      if (dur > 0) setDuration((prev) => (Math.abs(prev - dur) < 0.5 ? prev : dur));
    }, 700);
    return () => window.clearInterval(timer);
  }, [engineMode]);
  nextTrackRef.current = nextTrack;
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    // Route through the WebAudio EQ/Atmos graph only when enabled AND the
    // current source is safe to route. Switching route remounts the
    // element (key change below) because a MediaElementSource can never be
    // un-routed — a fresh element restores guaranteed direct playback.
    const desiredRoute: 'direct' | 'fx' = !fxUnavailableRef.current && fxEnabled && audioSrc && isFxRoutableUrl(audioSrc) ? 'fx' : 'direct';
    const srcChanged = prevAudioSrcRef.current !== audioSrc;
    prevAudioSrcRef.current = audioSrc;
    if (desiredRoute !== audioRoute) {
      // Route switch from a settings toggle (same track): keep position.
      // On a track change, never carry the old position into the new song.
      if (!srcChanged && audio.currentTime > 0.5) pendingSeekRef.current = audio.currentTime;
      setAudioRoute(desiredRoute);
      return;
    }
    fxCheckTimersRef.current.forEach((t) => window.clearTimeout(t));
    fxCheckTimersRef.current = [];
    if (desiredRoute === 'fx' && !applyAudioFx(audio, eqBands, atmosOn)) {
      // WebAudio routing unavailable here: stay on direct playback for good
      // (also prevents a remount loop between the two routes).
      fxUnavailableRef.current = true;
      setAudioRoute('direct');
      return;
    }
    if (desiredRoute === 'fx') {
      // CORS-tainted streams route to digital silence (graph running,
      // element advancing, all-zero samples). Detect that via the analyser
      // and fall back to direct playback - keeping the position - instead
      // of leaving the user with no sound after enabling EQ.
      [1500, 3500].forEach((ms) => {
        const timer = window.setTimeout(() => {
          const el = audioRef.current;
          if (el !== audio || el.paused || el.readyState < 3 || fxUnavailableRef.current) return;
          if (fxOutputIsSilent(audio)) {
            fxUnavailableRef.current = true;
            if (audio.currentTime > 0.5) pendingSeekRef.current = audio.currentTime;
            setAudioRoute('direct');
            setToast('EQ not supported on this stream — playing direct');
          }
        }, ms);
        fxCheckTimersRef.current.push(timer);
      });
    }
    if (!audioSrc) { audio.pause(); return; }
    if (audio.src !== audioSrc) {
      audio.src = audioSrc;
      audio.load();
      setCurrentTime(0);
    }
    if (playing) audio.play().catch((error: DOMException) => {
      if (error.name === 'NotAllowedError') {
        setPlaying(false);
        return;
      }
      if (error.name === 'AbortError') {
        // play() interrupted by load()/src change (common with freshly
        // created blob URLs for downloaded songs). Retry once shortly —
        // otherwise the track looks "loaded" but never actually plays.
        window.setTimeout(() => {
          if (audioRef.current === audio && audio.src === audioSrc && audio.paused) {
            audio.play().catch(() => {});
          }
        }, 300);
        return;
      }
      if (audio.currentSrc === audioSrc) {
        setPlaying(false);
      }
    });
    else audio.pause();
  }, [audioSrc, playing, audioRoute, fxEnabled, eqBands, atmosOn]);
  useEffect(() => {
    if (!activeTrack) { setLyrics(null); setLyricsLoading(false); return; }
    const track = activeTrack;
    const controller = new AbortController();
    let cancelled = false;
    setLyricsLoading(true);
    void (async () => {
      try {
        const audioDur = audioRef.current?.duration && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 35
          ? audioRef.current.duration
          : undefined;
        const durationHint = audioDur || (track.duration && track.duration > 35 ? track.duration : duration > 35 ? duration : 180);
        let saved = await getStoredLyrics(track.id).catch(() => undefined);
        if (!saved && sourceInfo?.fileId && sourceInfo.fileId !== track.id) {
          saved = await getStoredLyrics(sourceInfo.fileId).catch(() => undefined);
        }
        if (!saved) {
          try {
            saved = localStorage.getItem(`midnight-lyrics-${track.id}`) || undefined;
          } catch { /* ignore */ }
        }
        let result = saved ? parseImportedLyrics(saved, 'Custom', durationHint) : null;
        if (!result) result = await fetchLyrics({ ...track, duration: durationHint }, controller.signal);
        if (!cancelled) {
          setLyrics(result);
          lyricsFitRef.current = durationHint;
        }
      } catch {
        if (!cancelled) setLyrics(null);
      } finally {
        if (!cancelled) setLyricsLoading(false);
      }
    })();
    return () => { cancelled = true; controller.abort(); };
  }, [activeTrack?.id, activeTrack?.duration, sourceInfo?.fileId]);

  // Re-fit lyric timing to the REAL audio duration once metadata loads (fixes song/lyric drift)
  useEffect(() => {
    if (!lyrics || !activeTrack || !duration || duration <= 35) return;
    const fitted = lyricsFitRef.current;
    if (fitted > 0 && Math.abs(fitted - duration) <= Math.max(1.5, duration * 0.025)) return;
    const isCustom = /custom|tap|import/i.test(lyrics.source || '');

    // Big drift: the picked lyric version may not match this recording — re-fetch against the REAL duration
    if (!isCustom && fitted > 0 && Math.abs(fitted - duration) > Math.max(4, duration * 0.03)) {
      const track = activeTrack;
      const controller = new AbortController();
      void (async () => {
        const fresh = await fetchLyrics({ ...track, duration }, controller.signal).catch(() => null);
        if (controller.signal.aborted) return;
        if (fresh && fresh.lines.length > 0) {
          lyricsFitRef.current = duration;
          setLyrics(fresh);
          return;
        }
        const refitted = fitLyricsToDuration(lyrics, duration);
        if (refitted !== lyrics) {
          lyricsFitRef.current = duration;
          setLyrics(refitted);
        }
      })();
      return () => controller.abort();
    }

    const refitted = fitLyricsToDuration(lyrics, duration);
    if (refitted !== lyrics) {
      lyricsFitRef.current = duration;
      setLyrics(refitted);
    }
  }, [duration, lyrics, activeTrack]);

  const remember = (track: Track) => setRecent((current) => [track, ...current.filter((item) => item.id !== track.id)].slice(0, 30));

  async function saveTrackOffline(track: Track, silent = false, streamUrl?: string) {
    const existing = findMatchingLocalTrack(track, localTracks);
    if (existing) {
      // A library entry whose audio blob is missing/corrupt must not block
      // re-downloading forever ("already downloaded" but nothing plays).
      const existingBlob = await getLocalAudio(existing.id).catch(() => undefined);
      if (existingBlob && existingBlob.size > 1024) {
        if (!silent) setToast('Already downloaded');
        return existing;
      }
      await deleteLocalTrack(existing.id).catch(() => {});
      setLocalTracks((curr) => curr.filter((item) => item.id !== existing.id));
      if (!streamUrl && !track.previewUrl && existing.previewUrl) streamUrl = existing.previewUrl;
    }
    if (downloadingIds.includes(track.id)) return null;
    setDownloadingIds((curr) => [...curr, track.id]);
    if (!silent) setToast('Downloading...');
    try {
      let url = streamUrl || track.previewUrl;
      let resolvedDuration = track.duration;
      let resolvedImage = track.image;
      if (!isFullLengthStream(url)) {
        const resolved = await resolveFullTrackStream(track).catch(() => null);
        if (resolved?.url) {
          url = resolved.url;
          resolvedDuration = resolved.duration || resolvedDuration;
          resolvedImage = resolved.image || resolvedImage;
        }
      }
      if (!url) {
        url = await findPreview(track);
      }
      if (!url) {
        if (!silent) setToast('Download unavailable');
        return null;
      }
      const enrichedTrack: Track = {
        ...track,
        previewUrl: url,
        duration: resolvedDuration,
        image: resolvedImage,
      };
      const saved = await cacheTrackForOffline(enrichedTrack, url, localTracks);
      if (saved) {
        setLocalTracks((curr) => {
          const merged = new Map([[saved.id, saved], ...curr.map((item) => [item.id, item] as const)]);
          return [...merged.values()].sort((a, b) => b.addedAt - a.addedAt);
        });
        // Cache lyrics in IndexedDB as well so lyrics work offline
        void (async () => {
          try {
            const existingLyrics = await getStoredLyrics(track.id).catch(() => undefined);
            if (existingLyrics) {
              await saveStoredLyrics(saved.id, existingLyrics);
              return;
            }
            const fetched = await fetchLyrics(enrichedTrack, new AbortController().signal);
            if (fetched?.lines?.length) {
              const lrcText = fetched.lines
                .map((l) => `[${Math.floor(l.time / 60).toString().padStart(2, '0')}:${(l.time % 60).toFixed(2).padStart(5, '0')}] ${l.text}`)
                .join('\n');
              await saveStoredLyrics(saved.id, lrcText);
              await saveStoredLyrics(track.id, lrcText);
            }
          } catch { /* ignore background lyric cache error */ }
        })();
        if (!silent) setToast('Downloaded for offline');
        return saved;
      }
    } catch {
      // Ignore background cache errors
    } finally {
      setDownloadingIds((curr) => curr.filter((id) => id !== track.id));
    }
    if (!silent) setToast('Download failed');
    return null;
  }

  async function cacheFeaturedHitsOffline() {
    if (cachingOffline) return;
    setCachingOffline(true);
    let count = 0;
    for (const song of topHits.slice(0, 5)) {
      if (findMatchingLocalTrack(song, localTracks)) { count++; continue; }
      const saved = await saveTrackOffline(song, true, song.previewUrl);
      if (saved) count++;
    }
    setCachingOffline(false);
    setToast(count ? `Saved ${count} songs` : 'Up to date');
  }

  async function startTrack(track: Track) {
    const request = ++requestRef.current;
    selectedTrackRef.current = track.id;
    const local = track.source === 'local' ? (localTracks.find((item) => item.id === track.id) || track as LocalTrack) : findMatchingLocalTrack(track, localTracks);
    const displayTrack = local && (!track.image || track.image === '/brand/midnight-mark.svg' || track.image === defaultCover) && local.image
      ? { ...track, image: local.image, duration: local.duration || track.duration }
      : track;
    setActiveTrack(displayTrack);
    setCurrentTime(0);
    setDuration(local?.duration || displayTrack.duration || 30);
    setQualityOpen(false);
    if (local) {
      setPlaying(false);
      setResolving(true);
      try {
        const storedBlob = await getLocalAudio(local.id);
        if (request !== requestRef.current) return;
        if (!storedBlob || storedBlob.size < 1024) throw new Error('Local file is missing.');
        // Re-wrap with the proper audio/* MIME: blobs fetched from CDNs are
        // often typed video/mp4 (or untyped), which some Android WebViews
        // refuse to play through an <audio> element.
        const blob = withAudioMime(storedBlob, local.format);
        const url = URL.createObjectURL(blob);
        if (localUrlRef.current) URL.revokeObjectURL(localUrlRef.current);
        localUrlRef.current = url;
        setSourceInfo({ kind: 'local', format: local.format, fileId: local.id, lossless: true });
        setAudioSrc(url);
        setResolving(false);
        setPlaying(true);
        remember(displayTrack);
      } catch {
        if (request === requestRef.current) {
          // Downloaded track whose blob went missing/corrupt: re-download
          // it once from its stored source URL, then play the fresh copy.
          if (local.previewUrl && !localRedownloadTriedRef.current.has(local.id)) {
            localRedownloadTriedRef.current.add(local.id);
            try {
              const fresh = await cacheTrackForOffline(local, local.previewUrl, []);
              if (request !== requestRef.current) return;
              if (fresh) {
                setLocalTracks((curr) => {
                  const merged = new Map(curr.map((item) => [item.id, item] as const));
                  merged.set(fresh.id, fresh);
                  return [...merged.values()];
                });
                void startTrack(fresh);
                return;
              }
            } catch { /* fall through to the stream fallback below */ }
          }
          if (track.source !== 'local') {
            try {
              const previewUrl = await findPreview(track);
              if (request !== requestRef.current) return;
              if (previewUrl) {
                setAudioSrc(previewUrl);
                setSourceInfo({ kind: 'preview', lossless: true });
                setResolving(false);
                setPlaying(true);
                remember({ ...displayTrack, previewUrl });
                setToast('Playing stream');
                return;
              }
            } catch { /* Report the missing local file below. */ }
          }
          setResolving(false);
          setToast('File unavailable');
        }
      }
      return;
    }
    const targetBitrate = audioQuality === 'low' ? '128' : '320';

    // Hybrid engine: Spotify-catalog tracks play full-length via cached YouTube matches
    if (track.source === 'youtube' || track.source === 'spotify') {
      setPlaying(false);
      setAudioSrc('');
      setResolving(true);
      // The built-in engine resolves by exact title+artist — the most accurate source for
      // Bangla / Hindi / English songs. Try it first for Spotify-catalog tracks so the
      // RIGHT song always plays; strict YouTube matching is only the fallback.
      if (track.source === 'spotify' && !track.youtubeId) {
        const exactStream = await resolveFullTrackStream(displayTrack, targetBitrate).catch(() => null);
        if (request !== requestRef.current) return;
        if (exactStream?.url && (exactStream.full || isFullLengthStream(exactStream.url) || isVerifiedFullDuration(exactStream.duration, displayTrack.duration))) {
          const playable: Track = {
            ...displayTrack,
            previewUrl: exactStream.url,
            duration: exactStream.duration || displayTrack.duration,
            image: (exactStream.image && exactStream.image !== defaultCover ? exactStream.image : displayTrack.image),
          };
          setActiveTrack(playable);
          setEngineMode('html5');
          engineModeRef.current = 'html5';
          setSourceInfo({ kind: 'preview', lossless: true });
          if (localUrlRef.current) { URL.revokeObjectURL(localUrlRef.current); localUrlRef.current = null; }
          setAudioSrc(exactStream.url);
          setResolving(false);
          setPlaying(true);
          remember(playable);
          return;
        }
      }
      // Try candidates in rank order (own id, cached id, then fresh ranked
      // search). Embed-blocked videos fail fast in yt.load(), so the next
      // candidate gets its chance instead of dead-ending the playback.
      const candidateIds: string[] = [];
      const pushCandidate = (id?: string | null) => { if (id && !candidateIds.includes(id)) candidateIds.push(id); };
      pushCandidate(track.youtubeId);
      pushCandidate(getCachedVideoId(track.spotifyId || `${track.title}::${track.artist}`));
      if (!track.youtubeId) {
        const candidates = await findYouTubeMatchCandidates(track).catch(() => []);
        if (request !== requestRef.current) return;
        for (const cand of candidates) pushCandidate(cand.videoId);
      }
      const ytSeekTarget = pendingSeekRef.current && pendingSeekRef.current > 0.5 ? pendingSeekRef.current : 0;
      pendingSeekRef.current = null;
      let directSpot: Awaited<ReturnType<typeof resolveDirectAudioStream>> = null;
      for (const [candIdx, candId] of candidateIds.slice(0, 3).entries()) {
        if (request !== requestRef.current) return;
        const attempt = await resolveDirectAudioStream([candId]).catch(() => null);
        if (!attempt?.url) continue;
        const durOk = attempt.duration ? isVerifiedFullDuration(attempt.duration, displayTrack.duration) : candIdx === 0;
        if (durOk) { directSpot = attempt; break; }
      }
      if (request !== requestRef.current) return;
      if (directSpot?.url) {
        cacheVideoId(track.spotifyId || `${track.title}::${track.artist}`, directSpot.videoId);
        const playable: Track = {
          ...displayTrack,
          image: (displayTrack.image && displayTrack.image !== defaultCover ? displayTrack.image : `https://i.ytimg.com/vi/${directSpot.videoId}/hqdefault.jpg`),
          previewUrl: directSpot.url,
          source: 'youtube',
          youtubeId: directSpot.videoId,
          spotifyId: track.spotifyId || track.id.replace(/^sp-/, ''),
        };
        setActiveTrack(playable);
        setEngineMode('html5');
        engineModeRef.current = 'html5';
        setSourceInfo({ kind: 'preview', lossless: false });
        if (localUrlRef.current) { URL.revokeObjectURL(localUrlRef.current); localUrlRef.current = null; }
        if (ytSeekTarget > 0) pendingSeekRef.current = ytSeekTarget;
        setAudioSrc(directSpot.url);
        setResolving(false);
        setPlaying(true);
        remember(playable);
        return;
      }
      for (const videoId of candidateIds.slice(0, 4)) {
        const ytThumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        const playable: Track = {
          ...displayTrack,
          image: (displayTrack.image && displayTrack.image !== defaultCover ? displayTrack.image : ytThumb),
          source: 'youtube',
          youtubeId: videoId,
          spotifyId: track.spotifyId || track.id.replace(/^sp-/, ''),
        };
        if (playable.image && playable.image !== ytThumb) registerImageFallback(playable.image, ytThumb);
        setActiveTrack(playable);
        setEngineMode('youtube');
        engineModeRef.current = 'youtube';
        setSourceInfo({ kind: 'youtube', lossless: false });
        if (localUrlRef.current) { URL.revokeObjectURL(localUrlRef.current); localUrlRef.current = null; }
        const yt = getYouTubeController();
        const loaded = await yt.load(videoId, ytSeekTarget).catch(() => false);
        if (request !== requestRef.current) return;
        if (loaded) {
          cacheVideoId(track.spotifyId || `${track.title}::${track.artist}`, videoId);
          setDuration(playable.duration || yt.getDuration() || 0);
          if (ytSeekTarget > 0) setCurrentTime(ytSeekTarget);
          setResolving(false);
          setPlaying(true);
          remember(playable);
          return;
        }
      }
      // No YouTube match available — continue into the built-in full-length engine below
    }
    getYouTubeController().pause();
    setEngineMode('html5');
    engineModeRef.current = 'html5';
    if (localUrlRef.current) { URL.revokeObjectURL(localUrlRef.current); localUrlRef.current = null; }
    setSourceInfo({ kind: 'preview', lossless: true });
    if (isFullLengthStream(displayTrack.previewUrl)) {
      const streamUrl = targetBitrate === '128'
        ? displayTrack.previewUrl!.replace('_320.mp4', '_160.mp4')
        : displayTrack.previewUrl!.replace('_160.mp4', '_320.mp4');
      if (audioRef.current && audioRef.current.currentSrc === streamUrl) {
        audioRef.current.currentTime = 0;
      }
      setAudioSrc(streamUrl);
      setResolving(false);
      setPlaying(true);
      remember(displayTrack);
      return;
    }
    setPlaying(false);
    setAudioSrc('');
    setResolving(true);
    try {
      const resolved = await resolveFullTrackStream(displayTrack, targetBitrate);
      if (request !== requestRef.current) return;
      let streamUrl = resolved.url || displayTrack.previewUrl;
      let streamIsFull = !!(resolved.full || isFullLengthStream(streamUrl) || isVerifiedFullDuration(resolved.duration, displayTrack.duration));
      if (!streamUrl || !streamIsFull) {
        // Hunt for a full-length stream across the free catalog — verified matches only
        const results = await searchSongs(`${displayTrack.title} ${displayTrack.artist}`.trim()).catch(() => []);
        if (request !== requestRef.current) return;
        const verified = results.filter((s) => isLikelySameSong(s, displayTrack));
        const match = verified.find((s) => isFullLengthStream(s.previewUrl)) || verified.find((s) => s.previewUrl);
        if (match?.previewUrl && isFullLengthStream(match.previewUrl)) {
          streamUrl = match.previewUrl;
          streamIsFull = true;
          setToast('Found full-length stream');
        } else if (match?.previewUrl && !streamUrl) {
          streamUrl = match.previewUrl;
        }
      }
      if (!streamUrl || !(streamIsFull || isFullLengthStream(streamUrl))) {
        // Universal safety net: full-length YouTube match (keyless search),
        // so every song can play in full even without a backend/Saavn hit.
        const ytCandidates = await findYouTubeMatchCandidates(displayTrack).catch(() => []);
        if (request !== requestRef.current) return;
        const ytIds: string[] = [];
        const pushYtId = (id?: string | null) => { if (id && !ytIds.includes(id)) ytIds.push(id); };
        pushYtId(getCachedVideoId(displayTrack.spotifyId || `${displayTrack.title}::${displayTrack.artist}`));
        for (const cand of ytCandidates) pushYtId(cand.videoId);
        const ytSeekTarget = pendingSeekRef.current && pendingSeekRef.current > 0.5 ? pendingSeekRef.current : 0;
        pendingSeekRef.current = null;
        let directUni: Awaited<ReturnType<typeof resolveDirectAudioStream>> = null;
        for (const [candIdx, candId] of ytIds.slice(0, 3).entries()) {
          if (request !== requestRef.current) return;
          const attempt = await resolveDirectAudioStream([candId]).catch(() => null);
          if (!attempt?.url) continue;
          const durOk = attempt.duration ? isVerifiedFullDuration(attempt.duration, displayTrack.duration) : candIdx === 0;
          if (durOk) { directUni = attempt; break; }
        }
        if (request !== requestRef.current) return;
        if (directUni?.url) {
          cacheVideoId(displayTrack.spotifyId || `${displayTrack.title}::${displayTrack.artist}`, directUni.videoId);
          const playable: Track = {
            ...displayTrack,
            image: (displayTrack.image && displayTrack.image !== defaultCover ? displayTrack.image : `https://i.ytimg.com/vi/${directUni.videoId}/hqdefault.jpg`),
            previewUrl: directUni.url,
            source: 'youtube',
            youtubeId: directUni.videoId,
            spotifyId: displayTrack.spotifyId || displayTrack.id.replace(/^sp-/, ''),
          };
          setActiveTrack(playable);
          setEngineMode('html5');
          engineModeRef.current = 'html5';
          setSourceInfo({ kind: 'preview', lossless: false });
          if (localUrlRef.current) { URL.revokeObjectURL(localUrlRef.current); localUrlRef.current = null; }
          if (ytSeekTarget > 0) pendingSeekRef.current = ytSeekTarget;
          setAudioSrc(directUni.url);
          setResolving(false);
          setPlaying(true);
          remember(playable);
          return;
        }
        for (const ytVideoId of ytIds.slice(0, 4)) {
          const ytThumb = `https://i.ytimg.com/vi/${ytVideoId}/hqdefault.jpg`;
          const playable: Track = {
            ...displayTrack,
            image: (displayTrack.image && displayTrack.image !== defaultCover ? displayTrack.image : ytThumb),
            source: 'youtube',
            youtubeId: ytVideoId,
            spotifyId: displayTrack.spotifyId || displayTrack.id.replace(/^sp-/, ''),
          };
          setActiveTrack(playable);
          setEngineMode('youtube');
          engineModeRef.current = 'youtube';
          setSourceInfo({ kind: 'youtube', lossless: false });
          if (localUrlRef.current) { URL.revokeObjectURL(localUrlRef.current); localUrlRef.current = null; }
          const yt = getYouTubeController();
          const loaded = await yt.load(ytVideoId, ytSeekTarget).catch(() => false);
          if (request !== requestRef.current) return;
          if (loaded) {
            cacheVideoId(displayTrack.spotifyId || `${displayTrack.title}::${displayTrack.artist}`, ytVideoId);
            setDuration(playable.duration || yt.getDuration() || 0);
            if (ytSeekTarget > 0) setCurrentTime(ytSeekTarget);
            setResolving(false);
            setPlaying(true);
            remember(playable);
            return;
          }
        }
        // Absolute last resort: labelled 30s preview so the song never dead-ends
        const previewUrl = await findAnyStreamFallback(displayTrack);
        if (request !== requestRef.current) return;
        if (previewUrl) {
          streamUrl = previewUrl;
          setToast('Only a 30s preview is available for this song');
        }
      }
      if (!streamUrl) {
        setResolving(false);
        setToast(typeof navigator !== 'undefined' && navigator.onLine === false
          ? 'Offline — only downloaded songs can play'
          : 'No stream found for this song — try again in a moment');
        return;
      }
      const playable: Track = {
        ...displayTrack,
        previewUrl: streamUrl,
        duration: resolved.duration || displayTrack.duration,
        image: resolved.image || displayTrack.image,
      };
      setActiveTrack(playable);
      if (playable.duration) setDuration(playable.duration);
      setAudioSrc(streamUrl);
      setResolving(false);
      setPlaying(true);
      remember(playable);
    } catch {
      if (request === requestRef.current) {
        setResolving(false);
        setToast(typeof navigator !== 'undefined' && navigator.onLine === false
          ? 'Offline — only downloaded songs can play'
          : 'Could not load the stream — tap play to retry');
      }
    }
  }

  function playTrack(track: Track, list?: Track[], options?: { keepView?: boolean; initialSeek?: number }) {
    setQueueOpen(false);
    const inPartyView = path === '/party' || path.startsWith('/party/') || new URLSearchParams(location.search).has('room');
    if (!options?.keepView && !inPartyView) {
      setNowOpen(true);
    }
    if (typeof options?.initialSeek === 'number' && options.initialSeek > 0.5) {
      pendingSeekRef.current = options.initialSeek;
    } else {
      pendingSeekRef.current = null;
    }
    if (list?.length) {
      setQueue(list);
      setQueueIndex(Math.max(0, list.findIndex((item) => item.id === track.id)));
    } else if (!queue.length) { setQueue([track]); setQueueIndex(0); }
    if (activeTrack?.id === track.id && (audioSrc || engineMode === 'youtube')) {
      // Prefer a downloaded/local copy over whatever stream is loaded, and
      // fully restart local playback if the element errored or is paused
      // on a non-local source.
      if (findMatchingLocalTrack(track, localTracks)
        && (sourceInfo?.kind !== 'local' || audioRef.current?.error)) { void startTrack(track); return; }
      if (engineMode === 'youtube') {
        const yt = getYouTubeController();
        if (typeof options?.initialSeek === 'number' && options.initialSeek > 0.5) {
          yt.seekTo(options.initialSeek);
          setCurrentTime(options.initialSeek);
          pendingSeekRef.current = null;
        }
        if (!playing) {
          yt.play();
          setPlaying(true);
        }
        return;
      }
      if (typeof options?.initialSeek === 'number' && options.initialSeek > 0.5 && audioRef.current) {
        audioRef.current.currentTime = options.initialSeek;
        setCurrentTime(options.initialSeek);
        pendingSeekRef.current = null;
      }
      if (!playing) setPlaying(true);
      if (audioRef.current && audioRef.current.paused) {
        void audioRef.current.play().catch(() => {});
      }
      return;
    }
    void startTrack(track);
  }

  function playList(list: Track[], shuffled = false) {
    if (!list.length) { setToast('No songs'); return; }
    setQueueOpen(false);
    setNowOpen(true);
    const ordered = [...list];
    if (shuffled) {
      for (let index = ordered.length - 1; index > 0; index--) {
        const random = Math.floor(Math.random() * (index + 1));
        [ordered[index], ordered[random]] = [ordered[random], ordered[index]];
      }
    }
    setQueue(ordered);
    setQueueIndex(0);
    void startTrack(ordered[0]);
  }

  function nextTrack(fromEnd = false) {
    if (fromEnd && sleepTimerMinutes === 'end') {
      setPlaying(false);
      setSleepTimerMinutes(null);
      setToast('Sleep timer ended · Playback paused');
      return;
    }
    if (!queue.length) return;
    if (fromEnd && repeat === 'one') { if (audioRef.current) { audioRef.current.currentTime = 0; void audioRef.current.play().catch(() => setPlaying(false)); } return; }
    const currentIdxById = activeTrack ? queue.findIndex((item) => item.id === activeTrack.id) : -1;
    const baseIdx = currentIdxById >= 0 ? currentIdxById : queueIndex;
    let next = shuffle && queue.length > 1 ? Math.floor(Math.random() * (queue.length - 1)) : baseIdx + 1;
    if (shuffle && next >= baseIdx) next += 1;
    if (next >= queue.length) {
      if (fromEnd && repeat === 'off') {
        // Keep the music going: auto-queue similar full-length songs instead of dead-stopping
        const seed = queue[queueIndex] || activeTrack;
        if (seed && !autoplayTriedRef.current.has(seed.id)) {
          autoplayTriedRef.current.add(seed.id);
          void (async () => {
            const related = await searchSongs(`${seed.title} ${seed.artist}`.trim()).catch(() => []);
            const fresh = related.filter((t) => t.id !== seed.id && !queue.some((q) => q.id === t.id)).slice(0, 6);
            if (!fresh.length) { setPlaying(false); return; }
            setQueue((current) => [...current, ...fresh]);
            setQueueIndex(queue.length);
            setToast(`Autoplaying "${fresh[0].title}"`);
            void startTrack(fresh[0]);
          })();
          return;
        }
        setPlaying(false);
        return;
      }
      next = 0;
    }
    setQueueIndex(next);
    void startTrack(queue[next]);
  }

  function previousTrack() {
    if (audioRef.current && audioRef.current.currentTime > 3) { audioRef.current.currentTime = 0; return; }
    if (!queue.length) return;
    const currentIdxById = activeTrack ? queue.findIndex((item) => item.id === activeTrack.id) : -1;
    const baseIdx = currentIdxById >= 0 ? currentIdxById : queueIndex;
    const previous = baseIdx <= 0 ? queue.length - 1 : baseIdx - 1;
    setQueueIndex(previous);
    void startTrack(queue[previous]);
  }

  function toggleLike(track: Track) {
    const wasLiked = liked.some((item) => item.id === track.id);
    setLiked((current) => wasLiked ? current.filter((item) => item.id !== track.id) : [track, ...current]);
    setToast(wasLiked ? 'Removed' : 'Liked');
  }

  function addToPlaylist(id: string, track: Track) {
    const playlist = playlists.find((item) => item.id === id);
    if (!playlist) return;
    if (playlist.tracks.some((item) => item.id === track.id)) { setToast('Already added'); return; }
    setPlaylists((current) => current.map((item) => item.id === id ? {
      ...item,
      image: item.image || track.image,
      tracks: [...item.tracks, track],
    } : item));
    setToast(`Added to ${playlist.name}`);
  }

  function removeFromPlaylist(id: string, track: Track) {
    setPlaylists((current) => current.map((item) => item.id === id ? { ...item, tracks: item.tracks.filter((song) => song.id !== track.id) } : item));
    setToast('Removed');
  }

  function deletePlaylist(id: string) {
    const playlist = playlists.find((item) => item.id === id);
    if (!playlist || !window.confirm(`Delete "${playlist.name}"?`)) return;
    setPlaylists((current) => current.filter((item) => item.id !== id));
    navigate('/library');
    setToast('Deleted');
  }

  async function importAudioFileList(files: File[], targetPlaylistId?: string): Promise<LocalTrack[]> {
    if (!files.length) return [];
    setImporting(true);
    const stored = await listLocalTracks().catch(() => localTracks);
    const byIdentity = new Map([...stored, ...localTracks].map((track) => [`${track.fileName}:${track.bytes}`, track]));
    const added: LocalTrack[] = [];
    const forTarget: Track[] = [];
    for (const file of files) {
      const identity = `${file.name}:${file.size}`;
      if (!isAudioFile(file)) { continue; }
      const existing = byIdentity.get(identity);
      if (existing) {
        forTarget.push(existing);
        continue;
      }
      try {
        const { track, embeddedLyrics } = await buildImportedTrack(file);
        await saveLocalTrack(track, file);
        if (embeddedLyrics) await saveStoredLyrics(track.id, embeddedLyrics).catch(() => {});
        added.push(track);
        forTarget.push(track);
        byIdentity.set(identity, track);
      } catch { /* skip invalid file */ }
    }
    if (added.length) {
      setLocalTracks((current) => {
        const merged = new Map([...added, ...current].map((t) => [t.id, t]));
        return [...merged.values()].sort((a, b) => b.addedAt - a.addedAt);
      });
    }
    if (targetPlaylistId && forTarget.length) {
      if (targetPlaylistId === 'liked') {
        setLiked((current) => {
          const existingIds = new Set(current.map((t) => t.id));
          const fresh = forTarget.filter((t) => !existingIds.has(t.id));
          return [...fresh, ...current];
        });
      } else {
        setPlaylists((current) => current.map((pl) => {
          if (pl.id !== targetPlaylistId) return pl;
          const existingIds = new Set(pl.tracks.map((t) => t.id));
          const fresh = forTarget.filter((t) => !existingIds.has(t.id));
          return {
            ...pl,
            image: pl.image || fresh[0]?.image || pl.tracks[0]?.image,
            tracks: [...pl.tracks, ...fresh],
          };
        }));
      }
    }
    setImporting(false);
    if (forTarget.length) {
      setToast(`Added ${forTarget.length} ${forTarget.length === 1 ? 'song' : 'songs'}`);
    } else {
      setToast('No audio files');
    }
    return added;
  }

  async function handleAudioImport(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = '';
    const targetPlaylistId = importTargetPlaylistRef.current;
    importTargetPlaylistRef.current = undefined;
    await importAudioFileList(files, targetPlaylistId);
  }

  function requestLyrics(track: Track) {
    lyricsTargetRef.current = track;
    lyricsImportRef.current?.click();
  }

  async function applyCustomLyricsToTrack(track: Track, rawText: string) {
    const text = rawText.trim();
    if (!text) {
      setToast('Empty lyrics');
      return false;
    }
    const durationHint = (activeTrack?.id === track.id && audioRef.current?.duration && Number.isFinite(audioRef.current.duration))
      ? audioRef.current.duration
      : track.duration || duration || 30;
    const parsed = parseImportedLyrics(text, 'Custom', durationHint);
    if (!parsed) {
      setToast('Invalid lyrics');
      return false;
    }
    await saveStoredLyrics(track.id, text).catch(() => {});
    const matchedLocal = findMatchingLocalTrack(track, localTracks);
    if (matchedLocal && matchedLocal.id !== track.id) {
      await saveStoredLyrics(matchedLocal.id, text).catch(() => {});
    }
    safeSaveStorage(`midnight-lyrics-${track.id}`, text);
    if (activeTrack?.id === track.id || sourceInfo?.fileId === track.id || (matchedLocal && activeTrack?.id === matchedLocal.id)) {
      setLyrics(parsed);
      setLyricsLoading(false);
      setLyricsOpen(true);
    }
    setToast('Lyrics saved');
    return true;
  }

  async function handleLyricsImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    const track = lyricsTargetRef.current || songOptionTrack || activeTrack;
    if (!file || !track) return;
    if (file.size > 1_000_000) { setToast('File too large'); return; }
    try {
      const text = await file.text();
      if (songOptionTrack && songOptionTrack.id === track.id) {
        setPastedLyrics(text);
      }
      await applyCustomLyricsToTrack(track, text);
    } catch { setToast('Save failed'); }
  }

  async function openSongOptionsModal(track: Track, tab: 'lyrics' | 'details' = 'lyrics') {
    setSongOptionTrack(track);
    setSongOptionTab(tab);
    setEditTitle(track.title);
    setEditArtist(track.artist);
    setEditAlbum(track.album || '');
    setEditCover(track.image || defaultCover);
    setPastedLyrics('');
    try {
      let saved = await getStoredLyrics(track.id).catch(() => undefined);
      if (!saved) {
        const matched = findMatchingLocalTrack(track, localTracks);
        if (matched) saved = await getStoredLyrics(matched.id).catch(() => undefined);
      }
      if (!saved) {
        try {
          const raw = localStorage.getItem(`midnight-lyrics-${track.id}`);
          if (raw) saved = JSON.parse(raw) as string;
        } catch { /* ignore */ }
      }
      if (saved) {
        setPastedLyrics(saved);
      } else if (activeTrack?.id === track.id && lyrics) {
        setPastedLyrics(lyrics.lines.map((l) => `[${Math.floor(l.time / 60).toString().padStart(2, '0')}:${(l.time % 60).toFixed(2).padStart(5, '0')}] ${l.text}`).join('\n'));
      }
    } catch { /* ignore */ }
  }

  async function handlePasteFromClipboard() {
    try {
      if (navigator.clipboard?.readText) {
        const clip = await navigator.clipboard.readText();
        if (clip.trim()) {
          setPastedLyrics(clip);
          setToast('Pasted');
          return;
        }
      }
      setToast('Paste in box');
    } catch {
      setToast('Paste in box');
    }
  }

  async function fetchLyricsIntoModal() {
    if (!songOptionTrack) return;
    setFetchingModalLyrics(true);
    try {
      const result = await fetchLyrics(
        { ...songOptionTrack, title: editTitle || songOptionTrack.title, artist: editArtist || songOptionTrack.artist },
        new AbortController().signal,
      );
      if (result && result.lines.length) {
        const formatted = result.lines
          .map((l) => `[${Math.floor(l.time / 60).toString().padStart(2, '0')}:${(l.time % 60).toFixed(2).padStart(5, '0')}] ${l.text}`)
          .join('\n');
        setPastedLyrics(formatted);
        setToast('Lyrics loaded');
      } else {
        setToast('No lyrics found');
      }
    } catch {
      setToast('Fetch failed');
    } finally {
      setFetchingModalLyrics(false);
    }
  }

  async function handleSongCoverUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    const dataUrl = await blobToCoverDataUrl(file, 600);
    setEditCover(dataUrl);
    setToast('Cover ready');
  }

  async function handleMatchOfficialCover() {
    if (!songOptionTrack) return;
    setMatchingCover(true);
    try {
      const meta = await lookupTrackMetadata(editTitle || songOptionTrack.title, editArtist || songOptionTrack.artist);
      if (meta) {
        if (meta.image) setEditCover(meta.image);
        if (meta.title) setEditTitle(meta.title);
        if (meta.artist) setEditArtist(meta.artist);
        if (meta.album) setEditAlbum(meta.album);
        setToast('Matched');
      } else {
        setToast('No match');
      }
    } finally {
      setMatchingCover(false);
    }
  }

  async function saveSongOptions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!songOptionTrack) return;
    const updatedTrack: Track = {
      ...songOptionTrack,
      title: editTitle.trim() || songOptionTrack.title,
      artist: editArtist.trim() || songOptionTrack.artist,
      album: editAlbum.trim() || songOptionTrack.album,
      image: editCover || songOptionTrack.image || defaultCover,
    };
    const localMatch = localTracks.find((item) => item.id === songOptionTrack.id);
    if (localMatch) {
      const updatedLocal: LocalTrack = { ...localMatch, ...updatedTrack, source: 'local' };
      await updateLocalTrackMeta(updatedLocal).catch(() => {});
      setLocalTracks((curr) => curr.map((t) => (t.id === updatedLocal.id ? updatedLocal : t)));
    }
    setPlaylists((curr) => curr.map((pl) => ({
      ...pl,
      tracks: pl.tracks.map((t) => (t.id === updatedTrack.id ? { ...t, ...updatedTrack } : t)),
    })));
    setLiked((curr) => curr.map((t) => (t.id === updatedTrack.id ? { ...t, ...updatedTrack } : t)));
    setRecent((curr) => curr.map((t) => (t.id === updatedTrack.id ? { ...t, ...updatedTrack } : t)));
    setQueue((curr) => curr.map((t) => (t.id === updatedTrack.id ? { ...t, ...updatedTrack } : t)));
    if (activeTrack?.id === updatedTrack.id) {
      setActiveTrack((curr) => (curr ? { ...curr, ...updatedTrack } : curr));
    }
    if (pastedLyrics.trim()) {
      await applyCustomLyricsToTrack(updatedTrack, pastedLyrics);
    } else {
      setToast('Saved');
    }
    setSongOptionTrack(null);
  }

  async function handlePlaylistCoverChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    const dataUrl = await blobToCoverDataUrl(file, 600);
    const targetId = playlistCoverTargetRef.current;
    playlistCoverTargetRef.current = undefined;
    if (targetId === '__new__') {
      setNewPlaylistCover(dataUrl);
      return;
    }
    if (targetId) {
      setPlaylists((curr) => curr.map((pl) => (pl.id === targetId ? { ...pl, image: dataUrl } : pl)));
      setToast('Cover saved');
    }
  }

  async function findLocalLyricsOnline() {
    if (!activeTrack) return;
    const track = activeTrack;
    setLyricsLoading(true);
    try {
      const result = await fetchLyrics(track, new AbortController().signal);
      if (selectedTrackRef.current !== track.id) return;
      setLyrics(result);
      if (!result) setToast('No lyrics found');
    } catch {
      if (selectedTrackRef.current === track.id) setToast('Load failed');
    } finally {
      if (selectedTrackRef.current === track.id) setLyricsLoading(false);
    }
  }

  async function removeLocalFile(track: Track) {
    if (!window.confirm(`Remove "${track.title}"?`)) return;
    try {
      await deleteLocalTrack(track.id);
      setLocalTracks((current) => current.filter((item) => item.id !== track.id));
      setLiked((current) => current.filter((item) => item.id !== track.id));
      setRecent((current) => current.filter((item) => item.id !== track.id));
      setPlaylists((current) => current.map((item) => ({ ...item, tracks: item.tracks.filter((song) => song.id !== track.id) })));
      setQueue((current) => current.filter((item) => item.id !== track.id));
      const removedBefore = queue.slice(0, queueIndex).filter((item) => item.id === track.id).length;
      if (removedBefore) setQueueIndex((index) => Math.max(0, index - removedBefore));
      if (sourceInfo?.fileId === track.id || activeTrack?.id === track.id) {
        requestRef.current++;
        selectedTrackRef.current = null;
        audioRef.current?.pause();
        setAudioSrc('');
        setPlaying(false);
        setActiveTrack(null);
        setSourceInfo(null);
        closeNowPlaying();
        setCurrentTime(0);
        if (localUrlRef.current) { URL.revokeObjectURL(localUrlRef.current); localUrlRef.current = null; }
        setQueueIndex(0);
      }
      setToast('Removed');
    } catch { setToast('Remove failed'); }
  }

  function addNext(track: Track) {
    if (!activeTrack) { playTrack(track); return; }
    setQueue((current) => [...current.slice(0, queueIndex + 1), track, ...current.slice(queueIndex + 1)]);
    setToast('Playing next');
  }

  function addToQueueEnd(track: Track) {
    if (!activeTrack) { playTrack(track); return; }
    setQueue((current) => [...current, track]);
    setToast('Added to queue');
  }

  async function startTrackStation(seed: Track) {
    setToast(`Starting ${seed.artist} station...`);
    try {
      const results = await searchSongs(`${seed.artist}`);
      const stationTracks = [seed, ...results.filter((t) => t.id !== seed.id)].slice(0, 20);
      playList(stationTracks, false);
      setToast(`${seed.artist} Station active`);
    } catch {
      playList([seed, ...topHits.filter((t) => t.id !== seed.id)], true);
    }
  }

  function buildShareLink(track: Track) {
    const base = typeof window !== 'undefined' ? window.location.origin : '';
    return `${base}/search?q=${encodeURIComponent(`${track.title} ${track.artist}`)}`;
  }

  async function handleShareImage(track: Track) {
    setToast('Generating song card...');
    const blob = await generateShareCardImage(track);
    if (!blob) {
      setToast('Could not generate image');
      return;
    }
    const file = new File([blob], `${track.title} - ${track.artist}.png`, { type: 'image/png' });
    if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ title: track.title, text: `${track.title} · ${track.artist}`, files: [file] });
        return;
      } catch { /* fall back to download */ }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${track.title} - ${track.artist}.png`;
    a.click();
    URL.revokeObjectURL(url);
    setToast('Share card downloaded');
  }

  async function handleShareLink(track: Track) {
    const url = buildShareLink(track);
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: `${track.title} · ${track.artist}`, text: `Listen to ${track.title} by ${track.artist} on Zynx Player`, url });
        return;
      } catch { /* fall back to copy */ }
    }
    try {
      await navigator.clipboard?.writeText(url);
      setToast('Link copied');
    } catch {
      setToast('Link ready');
    }
  }

  async function handleCopyLink(track: Track) {
    const url = buildShareLink(track);
    try {
      await navigator.clipboard?.writeText(url);
      setToast('Link copied');
    } catch {
      setToast('Link copied');
    }
  }

  function handleViewLyrics(track: Track) {
    if (activeTrack && activeTrack.id === track.id) {
      setLyricsPreviewTrack(null);
      closeNowPlaying();
      setLyricsStudioOpen(false);
      navigate('/lyrics');
      return;
    }
    // Clicking "View lyrics" must NOT change the playing song. Open a
    // preview of this track's lyrics instead; pressing Play there is the
    // only way playback switches.
    const requestId = ++lyricsPreviewReqRef.current;
    setLyricsPreviewTrack(track);
    setLyricsPreview(null);
    setLyricsPreviewLoading(true);
    const controller = new AbortController();
    void fetchLyrics(track, controller.signal)
      .then((result) => { if (lyricsPreviewReqRef.current === requestId) setLyricsPreview(result); })
      .catch(() => { if (lyricsPreviewReqRef.current === requestId) setLyricsPreview(null); })
      .finally(() => { if (lyricsPreviewReqRef.current === requestId) setLyricsPreviewLoading(false); });
    closeNowPlaying();
    setLyricsStudioOpen(false);
    navigate('/lyrics');
  }

  function toggleSelectModeHandler(initialTrack?: Track) {
    setSelectMode((prev) => {
      const next = !prev;
      if (next && initialTrack) {
        setSelectedTrackIds([initialTrack.id]);
      } else if (!next) {
        setSelectedTrackIds([]);
      }
      return next;
    });
  }

  function toggleSelectTrackHandler(track: Track) {
    setSelectedTrackIds((curr) =>
      curr.includes(track.id) ? curr.filter((id) => id !== track.id) : [...curr, track.id],
    );
  }

  function findTrackById(id: string): Track | undefined {
    return [...localTracks, ...liked, ...recent, ...queue, ...topHits, ...trending, ...newMusic].find((t) => t.id === id);
  }

  function handleBatchQueueSelected() {
    const tracksToQueue = selectedTrackIds.map(findTrackById).filter((t): t is Track => Boolean(t));
    if (!tracksToQueue.length) return;
    setQueue((curr) => [...curr, ...tracksToQueue]);
    setToast(`Added ${tracksToQueue.length} songs to queue`);
    setSelectMode(false);
    setSelectedTrackIds([]);
  }

  function handleBatchDownloadSelected() {
    const tracksToDownload = selectedTrackIds.map(findTrackById).filter((t): t is Track => Boolean(t));
    if (!tracksToDownload.length) return;
    for (const t of tracksToDownload) {
      void saveTrackOffline(t, true);
    }
    setToast(`Downloading ${tracksToDownload.length} songs...`);
    setSelectMode(false);
    setSelectedTrackIds([]);
  }

  async function submitPlaylist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = playlistName.trim();
    if (!name) return;
    const id = `playlist-${Date.now().toString(36)}`;
    let uploadedTracks: LocalTrack[] = [];
    if (newPlaylistFiles.length > 0) {
      uploadedTracks = await importAudioFileList(newPlaylistFiles);
    }
    const cover = newPlaylistCover || uploadedTracks[0]?.image;
    const collabPrefix = createCollab ? '[Collab] ' : '';
    const created: Playlist = {
      id,
      name,
      description: `${collabPrefix}${playlistDescription.trim()}`.trim(),
      image: cover || undefined,
      tracks: uploadedTracks,
      createdAt: Date.now(),
    };
    setPlaylists((current) => [...current, created]);
    setPlaylistName('');
    setPlaylistDescription('');
    setNewPlaylistCover('');
    setNewPlaylistFiles([]);
    setCreateCollab(false);
    setCreateOpen(false);
    setToast(createCollab ? 'Collab playlist created' : 'Playlist saved');
    navigate(`/playlist/${id}`);
  }


  const liveActions: MusicActions = {
    play: playTrack,
    playList,
    playNext: addNext,
    addToQueue: addToQueueEnd,
    createStation: (track) => { void startTrackStation(track); },
    toggleLike,
    isLiked: (track) => liked.some((item) => item.id === track.id),
    saveOffline: (track) => { void saveTrackOffline(track, false); },
    isSavedOffline: (track) => track.source === 'local' || Boolean(findMatchingLocalTrack(track, localTracks)),
    isDownloading: (track) => downloadingIds.includes(track.id),
    addToPlaylist,
    createPlaylist: (collab = false) => {
      setCreateCollab(Boolean(collab));
      setCreateOpen(true);
    },
    openImportPlaylist: () => setImportPlaylistOpen(true),
    importFiles: (targetPlaylistId?: string) => {
      importTargetPlaylistRef.current = targetPlaylistId;
      audioImportRef.current?.click();
    },
    importLyrics: requestLyrics,
    openSongOptions: (track, tab = 'lyrics') => { void openSongOptionsModal(track, tab); },
    viewLyrics: handleViewLyrics,
    shareImage: (track) => { void handleShareImage(track); },
    shareLink: (track) => { void handleShareLink(track); },
    copyLink: (track) => { void handleCopyLink(track); },
    openSleepTimer: () => setSleepTimerOpen(true),
    openPiP: (track) => {
      if (!activeTrack || activeTrack.id !== track.id) playTrack(track);
      setPipTrack(track);
    },
    selectMode,
    selectedTrackIds,
    toggleSelectMode: toggleSelectModeHandler,
    toggleSelectTrack: toggleSelectTrackHandler,
    clearSelectedTracks: () => setSelectedTrackIds([]),
    batchQueueSelected: handleBatchQueueSelected,
    batchDownloadSelected: handleBatchDownloadSelected,
    changePlaylistCover: (playlistId: string) => {
      playlistCoverTargetRef.current = playlistId;
      playlistCoverInputRef.current?.click();
    },
    removeLocal: removeLocalFile,
    importing,
    playlists,
    activeId: activeTrack?.id,
    playing,
  };
  const liveActionsRef = useRef(liveActions);
  liveActionsRef.current = liveActions;
  // Stable identity, always-latest closures: heavy view subtrees can memoize safely.
  const actions = useMemo(() => new Proxy({} as MusicActions, {
    get: (_target, key: string) => (liveActionsRef.current as unknown as Record<string, unknown>)[key],
  }), []);

  const searchableExtraTracks = useMemo(
    () => [...localTracks, ...liked, ...recent],
    [localTracks, liked, recent],
  );

  const path = location.pathname;
  const progress = duration ? Math.min(100, (currentTime / duration) * 100) : 0;
  const qualityLabel = audioQuality === 'low'
    ? 'Low · 128 kbps'
    : audioQuality === 'high'
      ? 'High · 320 kbps'
      : 'Max · FLAC / 320';
  const equalizerPopover = (
    <div className="quality-popover eq-popover">
      <strong>Equalizer & Quality</strong>
      <div className="eq-section-label">Audio quality</div>
      <div className="eq-presets">
        <button
          type="button"
          className={audioQuality === 'lossless' ? 'active' : ''}
          onClick={() => { setAudioQuality('lossless'); setToast('Lossless (FLAC - up to 1411 kbps)'); }}
        >Lossless</button>
        <button
          type="button"
          className={audioQuality === 'high' ? 'active' : ''}
          onClick={() => { setAudioQuality('high'); setToast('High (MP3 - 320 kbps)'); }}
        >High · 320</button>
        <button
          type="button"
          className={audioQuality === 'low' ? 'active' : ''}
          onClick={() => { setAudioQuality('low'); setToast('Low (MP3 - 128 kbps)'); }}
        >Low · 128</button>
      </div>
      <div className="eq-section-label">Equalizer</div>
      <div className="eq-presets">
        {Object.entries(EQ_PRESETS).map(([name, values]) => (
          <button
            key={name}
            type="button"
            className={eqPreset === name ? 'active' : ''}
            onClick={() => { setEqBands([...values] as EqBands); setEqPreset(name); }}
          >{name}</button>
        ))}
      </div>
      {EQ_BAND_LABELS.map((label, index) => (
        <label className="eq-row" key={label}>
          <span>{label}</span>
          <input
            type="range" min={-12} max={12} step={0.5} value={eqBands[index]}
            aria-label={`${label} Hz band`}
            onChange={(event) => {
              const next = [...eqBands] as EqBands;
              next[index] = Number(event.currentTarget.value);
              setEqBands(next);
              setEqPreset('Custom');
            }}
          />
          <b>{eqBands[index] > 0 ? '+' : ''}{eqBands[index]} dB</b>
        </label>
      ))}
      <button
        type="button"
        className="eq-reset-btn"
        onClick={() => { setEqBands([...EQ_PRESETS.Flat] as EqBands); setEqPreset('Flat'); }}
      >Reset flat</button>
      <p>Quality applies when a song starts. EQ applies to downloaded songs and supported streams; YouTube songs play direct. Settings save automatically.</p>
    </div>
  );
  const sidebarIndex = path === '/search' || path.startsWith('/genre/') ? 1 : path === '/browse' ? 2 :
    path === '/radio' ? 3 : path === '/podcasts' ? 4 : path.startsWith('/library') || path.startsWith('/playlist/') || path.startsWith('/artist/') || path.startsWith('/album/') ? 5 :
    path === '/lyrics' ? 6 : path === '/party' ? 7 : 0;
  const mobileIndex = path === '/browse' ? 1 : path === '/radio' ? 2 :
    path === '/party' || path.startsWith('/party/') ? 4 :
    path.startsWith('/library') || path.startsWith('/playlist/') || path.startsWith('/artist/') || path.startsWith('/album/') ? 3 : 0;
  const mobileSearchActive = path === '/search' || path.startsWith('/genre/');

  const mobileNavItems = useMemo(
    () => [navItems[0], navItems[2], navItems[3], { label: 'Library', to: '/library', icon: Library }, { label: 'Party', to: '/party', icon: Users }],
    [],
  );
  const [mobileDragIndex, setMobileDragIndex] = useState<number | null>(null);
  const [sidebarDragIndex, setSidebarDragIndex] = useState<number | null>(null);
  const mobileNavRef = useRef<HTMLDivElement>(null);
  const sidebarNavRef = useRef<HTMLElement>(null);
  const mobileDraggingRef = useRef(false);
  const sidebarDraggingRef = useRef(false);

  const updateMobileSlide = (clientX: number) => {
    const el = mobileNavRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const raw = ((clientX - rect.left) / Math.max(1, rect.width)) * mobileNavItems.length - 0.5;
    const clamped = Math.max(0, Math.min(mobileNavItems.length - 1, raw));
    setMobileDragIndex(clamped);
    const target = mobileNavItems[Math.round(clamped)];
    if (target && target.to !== location.pathname) {
      navigate(target.to);
    }
  };

  const handleMobilePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    mobileDraggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateMobileSlide(event.clientX);
  };

  const handleMobilePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!mobileDraggingRef.current) return;
    updateMobileSlide(event.clientX);
  };

  const handleMobilePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!mobileDraggingRef.current) return;
    mobileDraggingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setMobileDragIndex(null);
  };

  const updateSidebarSlide = (clientY: number) => {
    const el = sidebarNavRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const raw = ((clientY - rect.top) / Math.max(1, rect.height)) * navItems.length - 0.5;
    const clamped = Math.max(0, Math.min(navItems.length - 1, raw));
    setSidebarDragIndex(clamped);
    const target = navItems[Math.round(clamped)];
    if (target && target.to !== location.pathname) {
      navigate(target.to);
    }
  };

  const handleSidebarPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    sidebarDraggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateSidebarSlide(event.clientY);
  };

  const handleSidebarPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (!sidebarDraggingRef.current) return;
    updateSidebarSlide(event.clientY);
  };

  const handleSidebarPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    if (!sidebarDraggingRef.current) return;
    sidebarDraggingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setSidebarDragIndex(null);
  };

  const togglePlayback = () => {
    if (!activeTrack) { playList(topHits); return; }
    if (engineMode === 'youtube') {
      const yt = getYouTubeController();
      if (playing) yt.pause(); else yt.play();
      setPlaying((value) => !value);
      return;
    }
    if (!audioSrc || audioRef.current?.error) { void startTrack(activeTrack); return; }
    setPlaying((value) => !value);
  };
  const seek = (value: number) => {
    if (engineMode === 'youtube') {
      const yt = getYouTubeController();
      const ytDuration = yt.getDuration();
      const time = ytDuration > 0 ? Math.min(value, ytDuration) : value;
      yt.seekTo(time);
      setCurrentTime(time);
      return;
    }
    const limit = audioRef.current?.duration;
    const time = Number.isFinite(limit) ? Math.min(value, limit!) : value;
    if (audioRef.current) audioRef.current.currentTime = time;
    setCurrentTime(time);
  };
  const seekSliderProps = {
    onPointerDown: (event: ReactPointerEvent<HTMLInputElement>) => {
      seekDragRef.current = true;
      setSeekPreview(Number(event.currentTarget.value));
    },
    onInput: (event: ChangeEvent<HTMLInputElement>) => {
      if (seekDragRef.current) setSeekPreview(Number(event.target.value));
    },
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      if (!seekDragRef.current) seek(Number(event.target.value));
    },
    onPointerUp: (event: ReactPointerEvent<HTMLInputElement>) => {
      const value = Number(event.currentTarget.value);
      seekDragRef.current = false;
      setSeekPreview(null);
      seek(value);
    },
    onKeyUp: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (seekDragRef.current || ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
        const value = Number(event.currentTarget.value);
        seekDragRef.current = false;
        setSeekPreview(null);
        seek(value);
      }
    },
  };
  const openFullScreenLyrics = () => {
    if (!activeTrack) { setToast('Play a song first, then open its lyrics'); return; }
    setLyricsPreviewTrack(null);
    closeNowPlaying();
    setLyricsStudioOpen(false);
    navigate('/lyrics');
  };

  const basePageContent = useMemo<ReactNode>(() => {
    if (path === '/') return <LandingView actions={actions} />;
    if (path === '/home') return <HomeFeedView actions={actions} />;
    if (path === '/search') return <SearchView actions={actions} extraTracks={searchableExtraTracks} offlineMode={offlineActive} onToast={setToast} />;
    if (path === '/browse') return <BrowseView actions={actions} />;
    if (path === '/radio') return <RadioView actions={actions} />;
    if (path === '/podcasts') return <PodcastsView />;
    if (path === '/library') return <LibraryView liked={liked} recent={recent} localTracks={localTracks} actions={actions} />;
    if (path === '/library/local') return <LocalFilesView tracks={localTracks} actions={actions} />;
    if (path.startsWith('/playlist/')) return <PlaylistView id={decodeURIComponent(path.slice('/playlist/'.length))} liked={liked} actions={actions} onRemove={removeFromPlaylist} onDelete={deletePlaylist} />;
    if (path.startsWith('/collection/')) return <CollectionView slug={path.slice('/collection/'.length)} recent={recent} actions={actions} />;
    if (path.startsWith('/artist/')) return <ArtistView name={decodeURIComponent(path.slice('/artist/'.length))} actions={actions} />;
    if (path.startsWith('/album/')) return <AlbumView name={decodeURIComponent(path.slice('/album/'.length))} actions={actions} />;
    if (path === '/wrapped') return <WrappedView recent={recent} actions={actions} />;
    return <div className="page"><EmptyState title="Not found" action={<Link className="pill-button accent-button" to="/">Home</Link>} /></div>;
  }, [path, liked, recent, localTracks, playlists, importing, activeTrack?.id, playing, downloadingIds, offlineActive, searchableExtraTracks, selectMode, selectedTrackIds]);

  const PLAYBACK_SPEEDS = [0.8, 1, 1.25, 1.5, 1.75, 2];
  const cyclePlaybackSpeed = () => {
    const idx = PLAYBACK_SPEEDS.indexOf(playbackRate);
    const nextRate = PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length];
    setPlaybackRate(nextRate);
    setToast(`Speed ${nextRate}x`);
  };
  const cycleAudioQuality = () => {
    const nextQuality = audioQuality === 'lossless' ? 'high' : audioQuality === 'high' ? 'low' : 'lossless';
    setAudioQuality(nextQuality);
    setToast(
      nextQuality === 'low'
        ? 'Low quality · 128 kbps (saves data)'
        : nextQuality === 'high'
          ? 'High quality · 320 kbps streams'
          : 'Max quality · local FLAC files / 320 kbps streams',
    );
  };

  const partyQs = new URLSearchParams(location.search);
  // Only a real invite link (carries code/name/song) auto-opens the party at "/" —
  // stale ?room=...&host=... URLs from previous sessions must never hijack the app.
  const hasPartyRoomParam = partyQs.has('room') && (partyQs.has('code') || partyQs.has('name') || partyQs.has('song'));
  let content: ReactNode;
  if (path === '/party' || path.startsWith('/party/') || (path === '/' && hasPartyRoomParam)) {
    content = (
      <Suspense fallback={<div className="party-loading"><LoaderCircle className="spin" size={30} /><p>Loading Listening Party...</p></div>}>
        <LazyListeningParty
          activeTrack={activeTrack}
          playing={playing}
          currentTime={currentTime}
          duration={duration}
          onPlayTrack={playTrack}
          onTogglePlay={togglePlayback}
          onSeek={seek}
          onToast={setToast}
        />
      </Suspense>
    );
  } else if (path === '/lyrics') {
    const shownTrack = (lyricsPreviewTrack && lyricsPreviewTrack.id !== activeTrack?.id) ? lyricsPreviewTrack : activeTrack;
    const isLyricsPreview = !!shownTrack && shownTrack !== activeTrack;
    const remaining = Math.max(0, duration - currentTime);
    content = (
      <div
        className={`np-ref-page${isLyricsPreview ? ' is-preview' : ''}`}
        style={{
          '--lyric-c1': coverPalette.c1,
          '--lyric-c2': coverPalette.c2,
          '--lyric-c3': coverPalette.c3,
          '--lyric-glow': coverPalette.glow,
        } as CSSProperties}
      >
        <AmbientBackdrop
          cover={shownTrack?.image || defaultCover}
          palette={coverPalette}
          paused={!playing}
        />

        <div className="np-ref-shell">
          {shownTrack ? (
            <div className="np-ref-grid">
              <div className="np-ref-left">
                <div className="np-compact-top">
                  <button className="np-circle-btn np-back-btn" type="button" aria-label="Back" onClick={() => navigate(-1)}>
                    <ChevronDown size={20} />
                  </button>
                  <div className="np-ref-art-card">
                    <img src={shownTrack.image || defaultCover} alt={shownTrack.title} onError={handleImgError} />
                  </div>
                  <div className="np-ref-title-text">
                    <h1>{shownTrack.title}</h1>
                    <p>
                      <Link to={`/artist/${encodeURIComponent(shownTrack.artist)}`}>{shownTrack.artist}</Link>
                      {shownTrack.album && shownTrack.album.toLowerCase() !== shownTrack.title.toLowerCase() ? (
                        <>
                          <span className="np-dot">•</span>
                          <span>{shownTrack.album}</span>
                        </>
                      ) : null}
                    </p>
                    {isLyricsPreview && <p className="lyrics-preview-note">Lyrics preview — your playing song is unchanged. Tap Play to switch to this song.</p>}
                  </div>
                  <div className="np-ref-transport">
                    <button type="button" className={shuffle ? 'control-active' : ''} aria-label="Shuffle" onClick={() => setShuffle(!shuffle)}>
                      <Shuffle size={17} />
                    </button>
                    <button type="button" aria-label="Previous" onClick={previousTrack}>
                      <SkipBack size={20} fill="currentColor" />
                    </button>
                    <button type="button" className="np-ref-play" aria-label={isLyricsPreview ? 'Play this song' : playing ? 'Pause' : 'Play'} onClick={isLyricsPreview ? () => { setLyricsPreviewTrack(null); playTrack(shownTrack); } : togglePlayback}>
                      {isLyricsPreview ? <Play size={20} fill="currentColor" /> : resolving ? <LoaderCircle className="spin" size={20} /> : playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                    </button>
                    <button type="button" aria-label="Next" onClick={() => nextTrack()}>
                      <SkipForward size={20} fill="currentColor" />
                    </button>
                    <button
                      type="button"
                      className={repeat !== 'off' ? 'control-active' : ''}
                      aria-label="Repeat"
                      onClick={() => setRepeat(repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off')}
                    >
                      {repeat === 'one' ? <Repeat1 size={17} /> : <Repeat2 size={17} />}
                    </button>
                  </div>
                  <div className="np-ref-bottom-bar">
                    <button
                      type="button"
                      className={`np-circle-btn ${actions.isLiked(shownTrack) ? 'is-liked' : ''}`}
                      aria-label="Like"
                      title="Like"
                      onClick={() => toggleLike(shownTrack)}
                    >
                      <Heart size={17} fill={actions.isLiked(shownTrack) ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      className={`np-circle-btn ${actions.isSavedOffline(shownTrack) ? 'control-active' : ''}`}
                      title={actions.isDownloading(shownTrack) ? 'Downloading...' : actions.isSavedOffline(shownTrack) ? 'Downloaded' : 'Download'}
                      aria-label={actions.isDownloading(shownTrack) ? 'Downloading' : actions.isSavedOffline(shownTrack) ? 'Downloaded' : 'Download'}
                      disabled={actions.isDownloading(shownTrack)}
                      onClick={() => actions.saveOffline(shownTrack)}
                    >
                      {actions.isDownloading(shownTrack) ? <LoaderCircle className="spin" size={16} /> : actions.isSavedOffline(shownTrack) ? <Check size={16} /> : <Download size={16} />}
                    </button>
                    <button type="button" className="np-circle-btn" title="Lyrics" aria-label="Lyrics" onClick={() => actions.openSongOptions(shownTrack, 'lyrics')}>
                      <ClipboardPaste size={16} />
                    </button>
                    <button type="button" className={`np-circle-btn ${queueOpen ? 'control-active' : ''}`} title="Queue" aria-label="Queue" onClick={() => setQueueOpen(!queueOpen)}>
                      <ListMusic size={16} />
                    </button>
                  </div>
                </div>

                <div className="np-ref-seek">
                  <span>{formatTime(currentTime)}</span>
                  <input
                    aria-label="Seek"
                    type="range"
                    min="0"
                    max={Math.max(1, duration)}
                    step="0.1"
                    value={seekPreview ?? Math.min(currentTime, duration)}
                    {...seekSliderProps}
                    style={{ '--progress': `${progress}%` } as CSSProperties}
                  />
                  <span>-{formatTime(remaining)}</span>
                  <button
                    type="button"
                    className="np-lossless-pill"
                    onClick={cyclePlaybackSpeed}
                    title="Playback Speed"
                  >
                    <Gauge size={12} /> {playbackRate}x
                  </button>
                  <button
                    type="button"
                    className="np-lossless-pill"
                    onClick={cycleAudioQuality}
                  >
                    <AudioLines size={12} /> {qualityLabel}
                  </button>
                </div>
              </div>

              <div className="np-ref-right">
                <LyricsPanel
                  key={`page-${shownTrack.id}`}
                  audioRef={audioRef}
                  lyrics={isLyricsPreview ? lyricsPreview : lyrics}
                  loading={isLyricsPreview ? lyricsPreviewLoading : lyricsLoading}
                  preview={!isLyricsPreview && sourceInfo?.kind === 'preview' && !isFullLengthStream(audioSrc)}
                  losslessLabel={qualityLabel}
                  onSeek={isLyricsPreview ? () => { /* preview: seeking would move the other song */ } : seek}
                  onImport={() => requestLyrics(shownTrack)}
                  onOpenPaste={() => actions.openSongOptions(shownTrack, 'lyrics')}
                  onFind={findLocalLyricsOnline}
                  onSaveLyrics={(lrc) => { void applyCustomLyricsToTrack(shownTrack, lrc); }}
                />
              </div>
            </div>
          ) : (
            <EmptyState
              icon={Captions}
              title="Lyrics"
              action={<button className="pill-button accent-button" type="button" onClick={() => playList(topHits)}><Play size={16} fill="currentColor" /> Play</button>}
            />
          )}
        </div>
      </div>
    );
  } else {
    content = basePageContent;
  }

  return <>
    <div
      className={`app-shell ${path === '/' ? 'landing-mode' : ''}`}
      style={{
        '--lyric-c1': coverPalette.c1,
        '--lyric-c2': coverPalette.c2,
        '--lyric-c3': coverPalette.c3,
        '--lyric-glow': coverPalette.glow,
      } as CSSProperties}
    >
    <aside className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <div className="sidebar-brand"><Link to="/" className="brand" title="Zynx Player"><img src={logoUrl} alt="" /><span>Zynx Player</span></Link>
        <button className="icon-button collapse-button" type="button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button></div>
      <nav
        ref={sidebarNavRef}
        className={`sidebar-nav ${sidebarDragIndex !== null ? 'is-dragging' : ''}`}
        aria-label="Main navigation"
        style={{ '--nav-index': sidebarDragIndex ?? sidebarIndex } as CSSProperties}
        onPointerDown={handleSidebarPointerDown}
        onPointerMove={handleSidebarPointerMove}
        onPointerUp={handleSidebarPointerUp}
        onPointerCancel={handleSidebarPointerUp}
      >
        <span className="sidebar-indicator" aria-hidden="true" />
        {navItems.map(({ label, to, icon: Icon }, index) => <NavLink key={to} to={to} end={to === '/'}
        title={label} draggable={false} className={({ isActive }) => `nav-link ${isActive || Math.round(sidebarDragIndex ?? sidebarIndex) === index ? 'nav-active' : ''}`}>
        <Icon size={18} strokeWidth={2} /><span>{label}</span></NavLink>)}</nav>
      <div className="sidebar-divider" />
      <div className="sidebar-pinned"><span><Pin size={13} /> Library</span>
        <div className="sidebar-pinned-actions">
          <button className="icon-button" type="button" aria-label="Import playlist" title="Import playlist" onClick={() => setImportPlaylistOpen(true)}><Link2 size={16} /></button>
          <button className="icon-button" type="button" aria-label="Add files" title="Add" onClick={() => actions.importFiles()} disabled={importing}><FolderOpen size={17} /></button>
          <button className="icon-button" type="button" aria-label="New playlist" title="New playlist" onClick={() => actions.createPlaylist(false)}><Plus size={18} /></button>
        </div></div>
      <div className="sidebar-library">
        <Link to="/playlist/liked" className="pinned-link" title="Liked Songs"><img src={likedCover} alt="" /><span><strong>Liked Songs</strong><small>{liked.length} songs</small></span></Link>
        <Link to="/library/local" className="pinned-link" title="Local Files"><span className="pinned-art"><FolderOpen size={19} /></span>
          <span><strong>Local Files</strong><small>{localTracks.length} songs</small></span></Link>
        {playlists.map((playlist) => {
          const cover = playlist.image || playlist.tracks[0]?.image;
          return (
            <Link to={`/playlist/${playlist.id}`} className="pinned-link" title={playlist.name} key={playlist.id}>
              {cover ? <img src={cover} alt="" onError={handleImgError} /> : <span className="pinned-art"><Music2 size={19} /></span>}
              <span><strong>{playlist.name}</strong><small>{playlist.tracks.length} songs</small></span>
            </Link>
          );
        })}
      </div>
      <div className="sidebar-bottom"><span className="sidebar-divider" /><span className="sidebar-credit">Zynx Player <span className="build-badge">v2026.12i</span></span></div>
    </aside>

    <main className="main-scroll" ref={mainRef} onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 12)}>
      <div className={`topbar ${scrolled ? 'topbar-scrolled' : ''}`}>
        <div className="topbar-left"><div className="history-buttons">
          <button type="button" className="history-button" aria-label="Back" onClick={() => navigate(-1)}><ChevronLeft size={20} /></button>
          <button type="button" className="history-button" aria-label="Forward" onClick={() => navigate(1)}><ChevronRight size={20} /></button></div>
          <Link className="mobile-brand brand" to="/"><img src={logoUrl} alt="" /><span>Zynx Player</span></Link></div>
        <div className="topbar-right">
          <div className="popover-parent">
            <button
              type="button"
              className={`connection-pill ${offlineActive ? 'is-offline' : 'is-online'}`}
              aria-label="Status"
              aria-expanded={networkPopoverOpen}
              onClick={() => {
                setNetworkPopoverOpen(!networkPopoverOpen);
                setNotificationsOpen(false);
                setAccountOpen(false);
              }}
            >
              {offlineActive ? <WifiOff size={14} /> : <Wifi size={14} />}
              <span>{offlineActive ? 'Offline' : 'Online'}</span>
            </button>
            {networkPopoverOpen && (
              <div className="header-popover network-popover">
                <strong>{offlineActive ? 'Offline' : 'Online'}</strong>
                <p>{localTracks.length} songs · {playlists.length} playlists</p>
                <button type="button" onClick={() => { void cacheFeaturedHitsOffline(); }} disabled={cachingOffline}>
                  {cachingOffline ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}
                  {cachingOffline ? 'Saving...' : 'Cache top hits'}
                </button>
                <button type="button" onClick={() => { setForceOffline(!forceOffline); setNetworkPopoverOpen(false); }}>
                  {forceOffline ? <Wifi size={16} /> : <WifiOff size={16} />}
                  {forceOffline ? 'Go Online' : 'Offline mode'}
                </button>
              </div>
            )}
          </div>
          <button
            className="topbar-icon icon-button"
            type="button"
            title="Playlist Transfer Studio"
            aria-label="Playlist Transfer Studio"
            onClick={() => {
              setImportPlaylistOpen(true);
              setAccountOpen(false);
              setNetworkPopoverOpen(false);
            }}
          >
            <Link2 size={18} />
          </button>
          <div className="popover-parent"><button className="avatar-button header-profile-pill" type="button" aria-label="Account and login" title={partyProfile ? partyProfile.name : 'Log in / Sign up'} onClick={() => { setAccountOpen(!accountOpen); setNotificationsOpen(false); setNetworkPopoverOpen(false); }}>{partyProfile ? <span className="header-profile-avatar" style={{ background: avatarColorFor(partyProfile.name) }}>{(partyProfile.name || 'U')[0].toUpperCase()}</span> : <UserRound size={18} />}{partyProfile && <span className="header-profile-name">{partyProfile.name}</span>}</button>
            {accountOpen && <div className="header-popover account-popover">
              {partyProfile ? (<>
                <strong className="account-popover-title"><span className="header-profile-avatar" style={{ background: avatarColorFor(partyProfile.name) }}>{partyProfile.name[0].toUpperCase()}</span>{partyProfile.name}{partyProfile.guest ? ' · Guest' : ''}</strong>
                <p className="account-popover-sub">{partyProfile.hasPin ? 'PIN lock on. This name shows in Listening Party members and chat.' : 'This name shows in Listening Party members and chat.'}</p>
                {partyProfile.email && <p className="account-popover-sub gmail-popover-note"><Mail size={13} /> Gmail: {partyProfile.email}</p>}
                {cloudSession && <button type="button" onClick={disconnectGmail}><ShieldCheck size={16} /> Disconnect Gmail</button>}
                <button type="button" onClick={() => openLoginSheet('signup')}><UserRound size={16} /> Edit profile / name</button>
                <button type="button" onClick={() => { navigate('/party'); setAccountOpen(false); }}><Users size={16} /> Listening Party</button>
                <button type="button" onClick={logoutProfile}><LogOut size={16} /> Log out</button>
              </>) : (<>
                <strong>Welcome to Zynx Player</strong>
                <p className="account-popover-sub">Log in / sign up so your name shows in Listening Party. Or continue as guest.</p>
                <button type="button" onClick={() => openLoginSheet('signup')}><LogIn size={16} /> Log in / Sign up</button>
                <button type="button" onClick={() => { navigate('/party'); setAccountOpen(false); }}><Users size={16} /> Listening Party</button>
              </>)}
              <button type="button" onClick={() => { navigate('/library'); setAccountOpen(false); }}><Library size={16} /> Library</button></div>}</div>
        </div>
      </div>
      <div key={path} className="page-transition-stage">{content}</div>
    </main>

    <audio key={audioRoute} ref={audioRef} preload="metadata" onTimeUpdate={(event) => {
      if (seekDragRef.current) return;
      // Backgrounded (app minimised/screen off): skip the ~4x/s whole-app
      // re-render — position resyncs within a tick when visible again.
      if (typeof document !== 'undefined' && document.hidden) return;
      const time = event.currentTarget.currentTime;
      setCurrentTime((previous) => Math.abs(previous - time) < 0.26 ? previous : time);
    }}
      onLoadedMetadata={(event) => {
        event.currentTarget.playbackRate = playbackRate;
        const dur = Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0;
        setDuration(dur);
        if (pendingSeekRef.current !== null && pendingSeekRef.current > 0.5) {
          const targetSeek = dur > 1 ? Math.min(dur - 0.5, pendingSeekRef.current) : pendingSeekRef.current;
          event.currentTarget.currentTime = Math.max(0, targetSeek);
          setCurrentTime(Math.max(0, targetSeek));
          pendingSeekRef.current = null;
        }
      }}
      onEnded={() => nextTrack(true)}
      onError={(event) => {
        if (audioSrc && event.currentTarget.currentSrc === audioSrc) {
          // Local/downloaded tracks must never be silently swapped for an
          // online stream (or dead-ended) by the stream fallback below.
          if (sourceInfo?.kind === 'local' || audioSrc.startsWith('blob:')) {
            setPlaying(false);
            setToast('Local file could not play — tap download again to fetch a fresh copy');
            return;
          }
          if (activeTrack && fallbackRetriedRef.current !== activeTrack.id) {
            fallbackRetriedRef.current = activeTrack.id;
            void resolveFullTrackStream({ ...activeTrack, previewUrl: undefined }).then((resolved) => {
              if (resolved?.url) {
                setAudioSrc(resolved.url);
                setPlaying(true);
              } else {
                setPlaying(false);
              }
            }).catch(() => setPlaying(false));
            return;
          }
          setPlaying(false);
        }
      }} />
    <input className="visually-hidden" ref={audioImportRef} type="file" multiple
      accept="audio/*,.mp3,.m4a,.aac,.flac,.wav,.wave,.ogg,.opus,.aif,.aiff" onChange={(event) => { void handleAudioImport(event); }} />
    <input className="visually-hidden" ref={lyricsImportRef} type="file" accept=".lrc,.yaml,.yml,.txt"
      onChange={(event) => { void handleLyricsImport(event); }} />
    <input className="visually-hidden" ref={songCoverInputRef} type="file" accept="image/*"
      onChange={(event) => { void handleSongCoverUpload(event); }} />
    <input className="visually-hidden" ref={playlistCoverInputRef} type="file" accept="image/*"
      onChange={(event) => { void handlePlaylistCoverChange(event); }} />
    <input className="visually-hidden" ref={createPlaylistAudioRef} type="file" multiple
      accept="audio/*,.mp3,.m4a,.aac,.flac,.wav,.wave,.ogg,.opus,.aif,.aiff"
      onChange={(event) => { setNewPlaylistFiles(Array.from(event.currentTarget.files || [])); }} />

    <div
      className={`player-bar floating-mini-player ${activeTrack ? 'has-track' : ''} ${path === '/lyrics' || lyricsStudioOpen ? 'bar-hidden' : ''}`}
      style={
        path === '/lyrics' || lyricsStudioOpen
          ? ({ transform: 'translate3d(0, 130vh, 0)', opacity: 0, pointerEvents: 'none', '--player-glow': coverPalette.glow } as CSSProperties)
          : miniPlayerPos.x || miniPlayerPos.y
            ? ({ transform: `translate3d(${miniPlayerPos.x}px, ${miniPlayerPos.y}px, 0)`, '--player-glow': coverPalette.glow } as CSSProperties)
            : ({ '--player-glow': coverPalette.glow } as CSSProperties)
      }
    >
      <div className="player-track">
        <button
          type="button"
          className="icon-button mini-drag-handle"
          title="Drag mini-player"
          aria-label="Drag mini-player"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            miniDragRef.current = { startX: e.clientX, startY: e.clientY, origX: miniPlayerPos.x, origY: miniPlayerPos.y };
          }}
          onPointerMove={(e) => {
            if (!miniDragRef.current) return;
            const vw = window.innerWidth || 400;
            const vh = window.innerHeight || 700;
            const nx = miniDragRef.current.origX + (e.clientX - miniDragRef.current.startX);
            const ny = miniDragRef.current.origY + (e.clientY - miniDragRef.current.startY);
            setMiniPlayerPos({
              x: Math.max(-(vw - 140), Math.min(24, nx)),
              y: Math.max(-(vh - 140), Math.min(24, ny)),
            });
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
            miniDragRef.current = null;
          }}
          onDoubleClick={() => setMiniPlayerPos({ x: 0, y: 0 })}
        >
          <GripVertical size={15} />
        </button>
        {activeTrack ? <><button type="button" className="player-art" aria-label="Expand player" onClick={() => setNowOpen(true)}><img src={activeTrack.image || defaultCover} alt="" onError={handleImgError} /></button>
          <div className="player-track-text"><button type="button" onClick={() => setNowOpen(true)}>{activeTrack.title}</button>
            {activeTrack.source === 'local' ? <button className="player-artist" type="button" onClick={() => navigate('/library/local')}>{activeTrack.artist}</button> :
              <Link to={`/artist/${encodeURIComponent(activeTrack.artist)}`}>{activeTrack.artist}</Link>}</div>
          <button className={`icon-button player-heart ${actions.isLiked(activeTrack) ? 'is-liked' : ''}`} type="button" aria-label={actions.isLiked(activeTrack) ? 'Unlike' : 'Like'} onClick={() => toggleLike(activeTrack)}>
            <Heart size={17} fill={actions.isLiked(activeTrack) ? 'currentColor' : 'none'} /></button>
          <button
            className={`icon-button player-download ${actions.isSavedOffline(activeTrack) ? 'control-active' : ''}`}
            type="button"
            title={actions.isDownloading(activeTrack) ? 'Downloading...' : actions.isSavedOffline(activeTrack) ? 'Downloaded' : 'Download'}
            aria-label={actions.isDownloading(activeTrack) ? 'Downloading' : actions.isSavedOffline(activeTrack) ? 'Downloaded' : 'Download'}
            disabled={actions.isDownloading(activeTrack)}
            onClick={() => actions.saveOffline(activeTrack)}
          >
            {actions.isDownloading(activeTrack) ? <LoaderCircle className="spin" size={16} /> : actions.isSavedOffline(activeTrack) ? <Check size={16} /> : <Download size={16} />}
          </button>
          <button
            type="button"
            className={`player-lyrics-btn ${path === '/lyrics' || lyricsStudioOpen ? 'active' : ''}`}
            aria-label="Lyrics"
            title="Lyrics"
            onClick={openFullScreenLyrics}
          >
            <Captions size={15} />
            <span>Lyrics</span>
          </button></> :
          <><span className="player-empty-art"><Music2 size={21} /></span><div className="player-track-text"><strong>Player</strong></div>
            <button
              type="button"
              className="player-lyrics-btn"
              aria-label="Lyrics"
              onClick={openFullScreenLyrics}
            >
              <Captions size={15} />
              <span>Lyrics</span>
            </button></>}
      </div>
      <div className="player-center"><div className="playback-controls">
        <button type="button" className={`icon-button ${shuffle ? 'control-active' : ''}`} title="Shuffle" aria-label="Shuffle" aria-pressed={shuffle} onClick={() => setShuffle(!shuffle)}><Shuffle size={17} /></button>
        <button type="button" className="icon-button" title="Previous" aria-label="Previous" onClick={previousTrack}><SkipBack size={19} fill="currentColor" /></button>
        <button type="button" className="main-play" title={playing ? 'Pause' : 'Play'} aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlayback}>
          {resolving ? <LoaderCircle className="spin" size={20} /> : playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>
        <button type="button" className="icon-button" title="Next" aria-label="Next" onClick={() => nextTrack()}><SkipForward size={19} fill="currentColor" /></button>
        <button type="button" className={`icon-button ${repeat !== 'off' ? 'control-active' : ''}`} title="Repeat" aria-label="Repeat"
          onClick={() => setRepeat(repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off')}>
          {repeat === 'one' ? <Repeat1 size={17} /> : <Repeat2 size={17} />}</button>
      </div><div className="progress-controls"><span>{formatTime(currentTime)}</span><input aria-label="Seek" type="range" min="0" max={Math.max(1, duration)} step="0.1"
        value={seekPreview ?? Math.min(currentTime, duration)} {...seekSliderProps}
        style={{ '--progress': `${progress}%` } as CSSProperties} /><span>{formatTime(duration)}</span></div></div>
      <div className="player-right">
        <div className="popover-parent speed-parent">
          <button
            className="quality-chip"
            type="button"
            aria-label="Playback speed"
            title="Playback speed"
            aria-expanded={speedOpen}
            onClick={() => { setSpeedOpen(!speedOpen); setQualityOpen(false); }}
          >
            <Gauge size={13} /><span>{playbackRate}x</span>
          </button>
          {speedOpen && (
            <div className="quality-popover speed-popover">
              <strong>Playback Speed</strong>
              <div className="speed-grid">
                {PLAYBACK_SPEEDS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    className={`speed-option-btn ${playbackRate === spd ? 'active' : ''}`}
                    onClick={() => { setPlaybackRate(spd); setSpeedOpen(false); setToast(`Speed ${spd}x`); }}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="popover-parent quality-parent">
          <button className="quality-chip quality-lossless" type="button" aria-label="Audio quality"
            aria-expanded={qualityOpen} onClick={() => { setQualityOpen(!qualityOpen); setSpeedOpen(false); }}><AudioLines size={15} /><span>{qualityLabel}</span></button>
          {qualityOpen && <div className="quality-popover"><strong>Audio Quality</strong>
            <button type="button" className={`quality-option-btn ${audioQuality === 'lossless' ? 'active' : ''}`} onClick={() => { setAudioQuality('lossless'); setQualityOpen(false); setToast('Lossless (FLAC - up to 1411 kbps)'); }}>
              <span>Lossless {audioQuality === 'lossless' && <Check size={15} />}</span>
              <small>FLAC - up to 1411 kbps</small>
            </button>
            <button type="button" className={`quality-option-btn ${audioQuality === 'high' ? 'active' : ''}`} onClick={() => { setAudioQuality('high'); setQualityOpen(false); setToast('High (MP3 - 320 kbps)'); }}>
              <span>High {audioQuality === 'high' && <Check size={15} />}</span>
              <small>MP3 - 320 kbps</small>
            </button>
            <button type="button" className={`quality-option-btn ${audioQuality === 'low' ? 'active' : ''}`} onClick={() => { setAudioQuality('low'); setQualityOpen(false); setToast('Low (MP3 - 128 kbps)'); }}>
              <span>Low {audioQuality === 'low' && <Check size={15} />}</span>
              <small>MP3 - 128 kbps</small>
            </button></div>}
        </div>
        <div className="popover-parent eq-parent">
          <button className={`icon-button ${fxEnabled ? 'control-active' : ''}`} type="button"
            aria-label="Equalizer and quality" aria-expanded={eqOpen}
            title="Equalizer & Quality"
            onClick={() => { setEqOpen(!eqOpen); setQualityOpen(false); }}>
            <SlidersHorizontal size={18} />
          </button>
          {eqOpen && equalizerPopover}
        </div>
        <button
          className={`icon-button ${path === '/lyrics' || lyricsStudioOpen ? 'control-active' : ''}`}
          type="button"
          title="Lyrics"
          aria-label="Lyrics"
          onClick={openFullScreenLyrics}
        >
          <Captions size={19} />
        </button>
        {activeTrack && (
          <button className="icon-button" type="button" title="Edit lyrics" aria-label="Edit lyrics" onClick={() => actions.openSongOptions(activeTrack, 'lyrics')}>
            <ClipboardPaste size={18} />
          </button>
        )}
        <button className={`icon-button ${queueOpen ? 'control-active' : ''}`} type="button" title="Queue" aria-label="Queue" onClick={() => setQueueOpen(!queueOpen)}><ListMusic size={19} /></button>
        <button className="icon-button" type="button" title={muted ? 'Unmute' : 'Mute'} aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => setMuted(!muted)}>{muted || volume === 0 ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>
        <input className="volume-range" aria-label="Volume" type="range" min="0" max="1" step="0.01" value={volume}
          onChange={(event) => { setVolume(Number(event.target.value)); setMuted(false); }} style={{ '--progress': `${volume * 100}%` } as CSSProperties} />
        <button className="icon-button expand-button" type="button" title="Expand Now Playing" aria-label="Expand Now Playing" onClick={() => setNowOpen(true)}><Maximize2 size={18} /></button>
      </div>
      <div className="mobile-player-actions">
        <button
          className="icon-button"
          type="button"
          aria-label="Lyrics"
          title="Lyrics"
          onClick={openFullScreenLyrics}
        >
          <Captions size={19} />
        </button>
        <button className="icon-button" type="button" aria-label="Next" onClick={() => nextTrack()}><SkipForward size={19} fill="currentColor" /></button>
        <button className="icon-button" type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlayback}>{playing ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}</button>
      </div>
      <span className="mobile-progress" style={{ width: `${progress}%` }} />
    </div>

    <nav className="mobile-nav" aria-label="Mobile navigation">
      <div
        ref={mobileNavRef}
        className={`mobile-nav-pill ${mobileSearchActive && mobileDragIndex === null ? 'search-selected' : ''} ${mobileDragIndex !== null ? 'is-dragging' : ''}`}
        style={{ '--mobile-index': mobileDragIndex ?? mobileIndex } as CSSProperties}
        onPointerDown={handleMobilePointerDown}
        onPointerMove={handleMobilePointerMove}
        onPointerUp={handleMobilePointerUp}
        onPointerCancel={handleMobilePointerUp}
      >
        <span className="mobile-nav-indicator" aria-hidden="true" />
        {mobileNavItems.map(({ label, to, icon: Icon }, index) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            draggable={false}
            className={({ isActive }) => `mobile-nav-link ${isActive || (!mobileSearchActive && Math.round(mobileDragIndex ?? mobileIndex) === index) ? 'active' : ''}`}
          >
            <Icon size={19} />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
      <NavLink to="/search" className={({ isActive }) => `mobile-search-link ${isActive ? 'active' : ''}`} aria-label="Search"><Search size={20} /></NavLink>
    </nav>

    {queueOpen && <div className="queue-panel"><div className="queue-header"><div><h3>Queue</h3></div>
      <button className="icon-button" type="button" aria-label="Close" onClick={() => setQueueOpen(false)}><X size={20} /></button></div>
      {queue.length ? <div className="queue-list">{queue.map((track, index) => <button type="button" className={`queue-item ${queueIndex === index ? 'current' : ''}`} key={`${track.id}-${index}`}
        onClick={() => { setQueueIndex(index); setQueueOpen(false); setNowOpen(true); void startTrack(track); }}><img src={track.image || defaultCover} alt="" onError={handleImgError} /><span><strong>{track.title}</strong><small>{track.artist}</small></span>{queueIndex === index && <Volume2 size={16} />}</button>)}</div> :
        <EmptyState title="Queue empty" />}</div>}

    {nowOpen && <div
      className="now-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Player"
      onMouseDown={(e) => { if (e.target === e.currentTarget) closeNowPlaying(); }}
      style={{
        '--lyric-c1': coverPalette.c1,
        '--lyric-c2': coverPalette.c2,
        '--lyric-c3': coverPalette.c3,
        '--lyric-glow': coverPalette.glow,
      } as CSSProperties}
    >
      <AmbientBackdrop
        cover={activeTrack?.image || defaultCover}
        palette={coverPalette}
        paused={!playing}
      />
      <div
        className={`now-content ${lyricsOpen ? 'now-lyrics-mode' : ''}`}
        style={
          nowClosing
            ? ({ transform: 'translateY(28px) scale(.985)', opacity: 0, transition: 'transform .22s ease, opacity .22s ease' } as CSSProperties)
            : nowSwipeY > 0
              ? ({ transform: `translate3d(0, ${nowSwipeY}px, 0)`, opacity: Math.max(0.35, 1 - nowSwipeY / 320), transition: 'none' } as CSSProperties)
              : undefined
        }
      >
        <div
          className="now-swipe-zone"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            nowSwipeStartRef.current = e.clientY;
          }}
          onPointerMove={(e) => {
            if (nowSwipeStartRef.current === null) return;
            nowSwipePendingRef.current = Math.max(0, e.clientY - nowSwipeStartRef.current);
            if (nowSwipeRafRef.current === null) {
              nowSwipeRafRef.current = window.requestAnimationFrame(() => {
                nowSwipeRafRef.current = null;
                setNowSwipeY(nowSwipePendingRef.current);
              });
            }
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
            if (nowSwipeRafRef.current !== null) {
              window.cancelAnimationFrame(nowSwipeRafRef.current);
              nowSwipeRafRef.current = null;
            }
            if (nowSwipePendingRef.current > 95) {
              closeNowPlaying();
            }
            setNowSwipeY(0);
            nowSwipePendingRef.current = 0;
            nowSwipeStartRef.current = null;
          }}
        >
          <span className="now-swipe-pill" />
        </div>
        <div className="now-header">
          <button className="np-circle-btn" type="button" title="Minimize to mini-player" aria-label="Minimize to mini-player" onClick={() => { closeNowPlaying(); setEqOpen(false); }}>
            <ChevronDown size={22} />
          </button>
          <span className="brand"><img src={logoUrl} alt="" /><span>Zynx Player</span></span>
          {activeTrack ? <TrackMenu track={activeTrack} actions={actions} /> : <button className="icon-button" type="button" aria-label="Close" onClick={() => closeNowPlaying()}><X size={22} /></button>}
        </div>
        {activeTrack ? <><div className="now-mode-switch" role="tablist" aria-label="View">
          <button type="button" role="tab" aria-selected={!lyricsOpen} className={!lyricsOpen ? 'selected' : ''} onClick={() => setLyricsOpen(false)}>Player</button>
          <button type="button" role="tab" aria-selected={lyricsOpen} className={lyricsOpen ? 'selected' : ''} onClick={() => setLyricsOpen(true)}>
            <Captions size={16} /> Lyrics</button>
          <button type="button" onClick={openFullScreenLyrics}>
            <Maximize2 size={14} /> Full Screen
          </button>
        </div>
          {lyricsOpen ? (
            <>
              <div className="now-mini-player">
                <img src={activeTrack.image || defaultCover} alt="" className="now-mini-art" onError={handleImgError} />
                <div className="now-mini-meta">
                  <h2>{activeTrack.title}</h2>
                  <p>{activeTrack.artist}</p>
                </div>
                <div className="now-mini-controls">
                  <button type="button" aria-label="Previous" onClick={previousTrack}><SkipBack size={18} fill="currentColor" /></button>
                  <button type="button" className="now-mini-play" aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlayback}>
                    {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
                  </button>
                  <button type="button" aria-label="Next" onClick={() => nextTrack()}><SkipForward size={18} fill="currentColor" /></button>
                  <button
                    className={`icon-button ${actions.isSavedOffline(activeTrack) ? 'control-active' : ''}`}
                    type="button"
                    title={actions.isDownloading(activeTrack) ? 'Downloading...' : actions.isSavedOffline(activeTrack) ? 'Downloaded' : 'Download'}
                    disabled={actions.isDownloading(activeTrack)}
                    onClick={() => actions.saveOffline(activeTrack)}
                  >
                    {actions.isDownloading(activeTrack) ? <LoaderCircle className="spin" size={16} /> : actions.isSavedOffline(activeTrack) ? <Check size={16} /> : <Download size={16} />}
                  </button>
                  <button className={`icon-button ${actions.isLiked(activeTrack) ? 'is-liked' : ''}`} type="button" aria-label="Like" onClick={() => toggleLike(activeTrack)}>
                    <Heart size={18} fill={actions.isLiked(activeTrack) ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>
              <div className="now-progress now-mini-progress">
                <input aria-label="Seek" type="range" min="0" max={Math.max(1, duration)} step="0.1" value={seekPreview ?? Math.min(currentTime, duration)}
                  {...seekSliderProps} style={{ '--progress': `${progress}%` } as CSSProperties} />
                <div><span>{formatTime(currentTime)}</span><span>{formatTime(duration)}</span></div>
              </div>
              <LyricsPanel key={activeTrack.id} audioRef={audioRef} lyrics={lyrics} loading={lyricsLoading}
                preview={sourceInfo?.kind === 'preview' && !isFullLengthStream(audioSrc)} losslessLabel={qualityLabel} onSeek={seek}
                onImport={() => requestLyrics(activeTrack)} onOpenPaste={() => actions.openSongOptions(activeTrack, 'lyrics')}
                onOpenFullScreen={openFullScreenLyrics}
                onFind={findLocalLyricsOnline}
                onSaveLyrics={(lrc) => { void applyCustomLyricsToTrack(activeTrack, lrc); }} />
            </>
          ) : (
            <>
              <img className="now-art" src={activeTrack.image || defaultCover} alt="" onError={handleImgError} />
              <div className="now-song-title"><div><h2>{activeTrack.title}</h2><p>{activeTrack.artist}</p></div>
              <div className="now-title-buttons">
                <button
                  className={`icon-button ${actions.isSavedOffline(activeTrack) ? 'control-active' : ''}`}
                  type="button"
                  title={actions.isDownloading(activeTrack) ? 'Downloading...' : actions.isSavedOffline(activeTrack) ? 'Downloaded' : 'Download'}
                  aria-label={actions.isDownloading(activeTrack) ? 'Downloading' : actions.isSavedOffline(activeTrack) ? 'Downloaded' : 'Download'}
                  disabled={actions.isDownloading(activeTrack)}
                  onClick={() => actions.saveOffline(activeTrack)}
                >
                  {actions.isDownloading(activeTrack) ? <LoaderCircle className="spin" size={20} /> : actions.isSavedOffline(activeTrack) ? <Check size={20} /> : <Download size={20} />}
                </button>
                <button className="icon-button" type="button" title="Lyrics" aria-label="Lyrics" onClick={openFullScreenLyrics}>
                  <Captions size={21} />
                </button>
                <button className="icon-button" type="button" title="Paste" aria-label="Paste" onClick={() => actions.openSongOptions(activeTrack, 'lyrics')}>
                  <ClipboardPaste size={21} />
                </button>
                <button className={`icon-button ${actions.isLiked(activeTrack) ? 'is-liked' : ''}`} type="button" aria-label="Like" onClick={() => toggleLike(activeTrack)}>
                  <Heart size={24} fill={actions.isLiked(activeTrack) ? 'currentColor' : 'none'} /></button>
              </div></div>
              <div className="now-progress"><input aria-label="Seek" type="range" min="0" max={Math.max(1, duration)} step="0.1" value={seekPreview ?? Math.min(currentTime, duration)}
                {...seekSliderProps} style={{ '--progress': `${progress}%` } as CSSProperties} />
                <div><span>{formatTime(currentTime)}</span><span>{formatTime(duration)}</span></div></div>
              <div className="now-controls"><button type="button" className={shuffle ? 'control-active' : ''} aria-label="Shuffle" onClick={() => setShuffle(!shuffle)}><Shuffle size={22} /></button>
                <button type="button" aria-label="Previous" onClick={previousTrack}><SkipBack size={25} fill="currentColor" /></button>
                <button type="button" className="now-main-play" aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlayback}>{playing ? <Pause size={27} fill="currentColor" /> : <Play size={27} fill="currentColor" />}</button>
                <button type="button" aria-label="Next" onClick={() => nextTrack()}><SkipForward size={25} fill="currentColor" /></button>
                <button type="button" className={repeat !== 'off' ? 'control-active' : ''} aria-label="Repeat" onClick={() => setRepeat(repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off')}>
                  {repeat === 'one' ? <Repeat1 size={22} /> : <Repeat2 size={22} />}</button></div>
              <div className="now-source-actions">
                <div className="now-lyric-buttons">
                  <button type="button" className="now-quality-badge quality-lossless" onClick={cycleAudioQuality}>
                    <AudioLines size={15} /> {qualityLabel}
                  </button>
                  <div className="popover-parent eq-parent">
                    <button type="button" className={`now-quality-badge ${fxEnabled ? 'control-active' : ''}`} aria-label="Equalizer and quality"
                      aria-expanded={eqOpen} onClick={() => { setEqOpen(!eqOpen); setQualityOpen(false); }}>
                      <SlidersHorizontal size={14} /> EQ
                    </button>
                    {eqOpen && equalizerPopover}
                  </div>
                  <button type="button" className="now-quality-badge" onClick={cyclePlaybackSpeed} title="Playback Speed">
                    <Gauge size={14} /> {playbackRate}x
                  </button>
                  {sleepTimerMinutes && (
                    <button type="button" className="now-quality-badge" onClick={() => setSleepTimerOpen(true)}>
                      <Timer size={14} /> {sleepTimerMinutes === 'end' ? 'End of track' : `${sleepTimerMinutes}m`}
                    </button>
                  )}
                </div>
                <div className="now-lyric-buttons">
                  <button type="button" onClick={() => actions.saveOffline(activeTrack)} disabled={actions.isDownloading(activeTrack)}>
                    {actions.isDownloading(activeTrack) ? <LoaderCircle className="spin" size={15} /> : actions.isSavedOffline(activeTrack) ? <Check size={15} /> : <Download size={15} />}
                    {actions.isDownloading(activeTrack) ? 'Downloading...' : actions.isSavedOffline(activeTrack) ? 'Downloaded' : 'Download'}
                  </button>
                  <button type="button" onClick={() => actions.openSongOptions(activeTrack, 'lyrics')}><ClipboardPaste size={15} /> Lyrics</button>
                  <button type="button" onClick={() => requestLyrics(activeTrack)}><FileText size={15} /> Import</button>
                </div>
              </div>
            </>
          )}</> : <EmptyState title="Nothing playing" />}
      </div></div>}

    {lyricsStudioOpen && (
      <div
        className="lyrics-studio-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Lyrics"
        style={{
          '--lyric-c1': coverPalette.c1,
          '--lyric-c2': coverPalette.c2,
          '--lyric-c3': coverPalette.c3,
          '--lyric-glow': coverPalette.glow,
        } as CSSProperties}
      >
        <div
          className="lyrics-studio-backdrop"
          style={activeTrack ? { backgroundImage: `url("${activeTrack.image || defaultCover}")` } : undefined}
        />
        <div
          className="lyrics-studio-backdrop lyrics-studio-backdrop-secondary"
          style={activeTrack ? { backgroundImage: `url("${activeTrack.image || defaultCover}")` } : undefined}
        />
        <div className="lyrics-studio-color-wash" />

        <div className="lyrics-studio-shell">
          <header className="lyrics-studio-header">
            <span className="brand"><img src={logoUrl} alt="" /><span>Lyrics</span></span>
            <div className="lyrics-studio-header-actions">
              <span className="now-quality-badge quality-lossless"><AudioLines size={14} /> {qualityLabel}</span>
              <button className="icon-button" type="button" aria-label="Close" onClick={() => setLyricsStudioOpen(false)}>
                <X size={23} />
              </button>
            </div>
          </header>

          {activeTrack ? (
            <div className="lyrics-studio-grid">
              <aside className="lyrics-studio-track-card">
                <div className="lyrics-studio-art-wrap">
                  <img className="lyrics-studio-art" src={activeTrack.image || defaultCover} alt="" onError={handleImgError} />
                </div>
                <div className="lyrics-studio-meta">
                  <h2>{activeTrack.title}</h2>
                  <p>{activeTrack.artist}</p>
                  {activeTrack.album && <small>{activeTrack.album}</small>}
                </div>
                <div className="now-progress lyrics-studio-progress">
                  <input
                    aria-label="Seek"
                    type="range"
                    min="0"
                    max={Math.max(1, duration)}
                    step="0.1"
                    value={seekPreview ?? Math.min(currentTime, duration)}
                    {...seekSliderProps}
                    style={{ '--progress': `${progress}%` } as CSSProperties}
                  />
                  <div><span>{formatTime(currentTime)}</span><span>{formatTime(duration)}</span></div>
                </div>
                <div className="now-controls lyrics-studio-controls">
                  <button type="button" className={shuffle ? 'control-active' : ''} aria-label="Shuffle" onClick={() => setShuffle(!shuffle)}><Shuffle size={20} /></button>
                  <button type="button" aria-label="Previous" onClick={previousTrack}><SkipBack size={23} fill="currentColor" /></button>
                  <button type="button" className="now-main-play" aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlayback}>
                    {playing ? <Pause size={25} fill="currentColor" /> : <Play size={25} fill="currentColor" />}
                  </button>
                  <button type="button" aria-label="Next" onClick={() => nextTrack()}><SkipForward size={23} fill="currentColor" /></button>
                  <button type="button" className={repeat !== 'off' ? 'control-active' : ''} aria-label="Repeat" onClick={() => setRepeat(repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off')}>
                    {repeat === 'one' ? <Repeat1 size={20} /> : <Repeat2 size={20} />}
                  </button>
                </div>
                <div className="lyrics-studio-quick-actions">
                  <button type="button" className="pill-button outline-button small-pill" onClick={() => actions.openSongOptions(activeTrack, 'lyrics')}>
                    <ClipboardPaste size={14} /> Lyrics
                  </button>
                  <button type="button" className="pill-button outline-button small-pill" onClick={() => requestLyrics(activeTrack)}>
                    <FileText size={14} /> Import
                  </button>
                </div>
              </aside>

              <div className="lyrics-studio-stage">
                <LyricsPanel
                  key={`studio-${activeTrack.id}`}
                  audioRef={audioRef}
                  lyrics={lyrics}
                  loading={lyricsLoading}
                  preview={sourceInfo?.kind === 'preview' && !isFullLengthStream(audioSrc)}
                  losslessLabel={qualityLabel}
                  onSeek={seek}
                  onImport={() => requestLyrics(activeTrack)}
                  onOpenPaste={() => actions.openSongOptions(activeTrack, 'lyrics')}
                  onFind={findLocalLyricsOnline}
                  onSaveLyrics={(lrc) => { void applyCustomLyricsToTrack(activeTrack, lrc); }}
                />
              </div>
            </div>
          ) : (
            <EmptyState title="Nothing playing" />
          )}
        </div>
      </div>
    )}

    {songOptionTrack && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSongOptionTrack(null); }}>
      <form className="create-modal song-options-modal" role="dialog" aria-modal="true" aria-label="Song options" onSubmit={(event) => { void saveSongOptions(event); }}>
        <div className="modal-top">
          <div>
            <h2>{songOptionTrack.title}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => setSongOptionTrack(null)}><X size={20} /></button>
        </div>

        <div className="now-mode-switch modal-tabs" role="tablist" aria-label="Options">
          <button type="button" role="tab" aria-selected={songOptionTab === 'lyrics'} className={songOptionTab === 'lyrics' ? 'selected' : ''} onClick={() => setSongOptionTab('lyrics')}>
            <ClipboardPaste size={14} /> Lyrics
          </button>
          <button type="button" role="tab" aria-selected={songOptionTab === 'details'} className={songOptionTab === 'details' ? 'selected' : ''} onClick={() => setSongOptionTab('details')}>
            <ImagePlus size={14} /> Details
          </button>
        </div>

        {songOptionTab === 'lyrics' ? (
          <div className="lyrics-paste-section">
            <div className="lyrics-paste-toolbar">
              <button type="button" className="pill-button outline-button small-pill" onClick={() => { void handlePasteFromClipboard(); }}>
                <ClipboardPaste size={14} /> Paste
              </button>
              <button type="button" className="pill-button outline-button small-pill" onClick={() => { void fetchLyricsIntoModal(); }} disabled={fetchingModalLyrics}>
                {fetchingModalLyrics ? <LoaderCircle className="spin" size={14} /> : <Search size={14} />} Fetch
              </button>
              <button type="button" className="pill-button outline-button small-pill" onClick={() => requestLyrics(songOptionTrack)}>
                <FileText size={14} /> Import
              </button>
            </div>
            <label>
              Lyrics
              <textarea
                rows={8}
                placeholder="Paste lyrics or [mm:ss.xx] LRC"
                value={pastedLyrics}
                onChange={(event) => setPastedLyrics(event.target.value)}
              />
            </label>
          </div>
        ) : (
          <div className="song-details-section">
            <div className="song-cover-editor">
              <img src={editCover || defaultCover} alt="" className="song-cover-preview" onError={handleImgError} />
              <div className="song-cover-actions">
                <button type="button" className="pill-button outline-button small-pill" onClick={() => songCoverInputRef.current?.click()}>
                  <ImagePlus size={14} /> Cover
                </button>
                <button type="button" className="pill-button outline-button small-pill" onClick={() => { void handleMatchOfficialCover(); }} disabled={matchingCover}>
                  {matchingCover ? <LoaderCircle className="spin" size={14} /> : <Sparkles size={14} />} Match
                </button>
              </div>
            </div>
            <label>Title<input maxLength={120} required value={editTitle} onChange={(event) => setEditTitle(event.target.value)} /></label>
            <label>Artist<input maxLength={120} required value={editArtist} onChange={(event) => setEditArtist(event.target.value)} /></label>
            <label>Album<input maxLength={120} value={editAlbum} onChange={(event) => setEditAlbum(event.target.value)} /></label>
          </div>
        )}

        <div className="empty-action-group">
          <button className="pill-button outline-button modal-submit" type="button" onClick={() => setSongOptionTrack(null)}>
            Cancel
          </button>
          <button className="pill-button accent-button modal-submit" type="submit">
            <Check size={16} /> Save
          </button>
        </div>
      </form></div>}

    {loginOpen && (
      <div className="modal-backdrop login-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && canDismissLogin) closeLoginSheet(); }}>
        <form
          className={`create-modal login-modal pro-login${loginShake ? ' shake' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label="Log in or sign up to Zynx Player"
          onSubmit={(event) => { event.preventDefault(); if (gmailStep === 'code') { void submitGmailOtp(); } else { void (loginMode === 'login' && partyProfile?.hasPin ? completeLoginWithPin() : completeSignUp()); } }}
        >

          <div className="login-simple-head">
            <img className="login-logo" src={logoUrl} alt="Zynx Player" />
            <h2>Welcome to Zynx</h2>
            <p>Login, sign up, or continue as guest to enter</p>
          </div>

          <section className="gmail-card" aria-label="Login with Gmail">
            <div className="gmail-card-head">
              <span className="gmail-icon"><Mail size={18} /></span>
              <strong className="gmail-title">Continue with Gmail</strong>
              <span className={`gmail-status${gmailConfigured ? ' is-on' : ''}`}>{gmailConfigured ? 'Ready' : 'Not connected'}</span>
            </div>
            {gmailStep === 'email' ? (
              <>
                <input type="email" className="login-simple-input" inputMode="email" autoComplete="email" spellCheck={false} placeholder="you@gmail.com" value={gmailEmail} onChange={(event) => { setGmailEmail(event.target.value); setGmailError(''); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void sendGmailOtp(); } }} aria-label="Gmail address" />
                <button type="button" className="pill-button accent-button login-submit login-cta gmail-cta" onClick={() => void sendGmailOtp()} disabled={gmailBusy || !gmailEmail.trim()}>
                  {gmailBusy ? <><LoaderCircle size={17} className="spin" /> Sending…</> : 'Send OTP code'}
                </button>
              </>
            ) : (
              <>
                <p className="gmail-sent-note">Code sent to <strong>{gmailEmail}</strong> <button type="button" className="login-linklike" onClick={() => { setGmailStep('email'); setGmailOtp(''); setGmailError(''); setGmailNotice(''); }}>Change</button></p>
                {gmailNotice && <p className="gmail-dev-note">{gmailNotice}</p>}
                <PinInput length={6} value={gmailOtp} onChange={(v) => { setGmailOtp(v); setGmailError(''); }} autoFocus ariaLabel="6 digit Gmail OTP code" />
                <input className="login-simple-input gmail-name-input" autoComplete="name" autoCapitalize="words" spellCheck={false} maxLength={24} placeholder="Your name (optional)" value={gmailName} onChange={(event) => { setGmailName(event.target.value); setGmailError(''); }} aria-label="Your name (optional)" />
                <button type="button" className="pill-button accent-button login-submit login-cta gmail-cta" onClick={() => void submitGmailOtp()} disabled={gmailBusy || gmailOtp.length !== 6}>
                  {gmailBusy ? <><LoaderCircle size={17} className="spin" /> Checking…</> : 'Login'}
                </button>
                <p className="gmail-resend">No code? <button type="button" className="login-linklike" onClick={() => void sendGmailOtp()} disabled={gmailBusy}>Resend</button></p>
              </>
            )}
            {gmailError && <p className="login-error" role="alert"><span className="login-error-badge">!</span>{gmailError}</p>}
          </section>

          <div className="login-divider"><span>or</span></div>

          <div className="login-tabs" role="tablist" aria-label="Log in or sign up">
            <span className={`login-tab-thumb${loginMode === 'signup' ? ' is-signup' : ''}`} aria-hidden="true" />
            <button type="button" role="tab" aria-selected={loginMode === 'login'} className={loginMode === 'login' ? 'active' : ''} onClick={() => { setLoginMode('login'); setLoginError(''); setLoginPin(''); }}>Log In</button>
            <button type="button" role="tab" aria-selected={loginMode === 'signup'} className={loginMode === 'signup' ? 'active' : ''} onClick={() => { setLoginMode('signup'); setLoginError(''); setLoginPin(''); }}>Sign Up</button>
          </div>

          {loginMode === 'login' && partyProfile?.hasPin ? (
            <>
              <p className="login-pin-head">{partyProfile.name} — enter PIN</p>
              <PinInput value={loginPin} onChange={(v) => { setLoginPin(v); setLoginError(''); }} autoFocus ariaLabel="Your PIN" />
              {loginError && <p className="login-error" role="alert"><span className="login-error-badge">!</span>{loginError}</p>}
              <button type="submit" className="pill-button accent-button login-submit login-cta" disabled={loginBusy || loginPin.length !== 4}>
                {loginBusy ? <><LoaderCircle size={17} className="spin" /> Checking…</> : 'Log In'}
              </button>
            </>
          ) : (
            <>
              <label className="login-field">
                <span className="login-field-label">Your name</span>
                <span className={`login-input-wrap${loginNameValid ? ' is-valid' : ''}`}>
                  <input autoFocus autoComplete="name" autoCapitalize="words" spellCheck={false} enterKeyHint="next" maxLength={24} placeholder="Your name" value={loginName} onChange={(event) => { setLoginName(event.target.value); setLoginError(''); }} />
                </span>
              </label>
              <div className="login-field">
                <span className="login-field-label">PIN <em>Optional</em></span>
                <PinInput value={loginPin} onChange={(v) => { setLoginPin(v); setLoginError(''); }} ariaLabel="Optional 4 digit PIN" />
              </div>
              {loginError && <p className="login-error" role="alert"><span className="login-error-badge">!</span>{loginError}</p>}
              <button type="submit" className="pill-button accent-button login-submit login-cta" disabled={loginBusy || !loginNameValid || (!!loginPin && loginPin.length !== 4)}>
                {loginBusy ? <><LoaderCircle size={17} className="spin" /> Please wait…</> : 'Sign Up / Log In'}
              </button>
            </>
          )}

          <button type="button" className="pill-button outline-button login-submit login-cta login-guest-simple" onClick={completeGuestFromLogin} disabled={loginBusy}>
            Continue as Guest
          </button>
          <p className="login-note">Saved on this device only. · v2026.12i</p>
        </form>
      </div>
    )}

    {createOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateOpen(false); }}>
      <form className="create-modal" role="dialog" aria-modal="true" aria-label={createCollab ? 'New collab playlist' : 'New playlist'} onSubmit={(event) => { void submitPlaylist(event); }}>
        <div className="modal-top"><div><h2>{createCollab ? 'New collab playlist' : 'New playlist'}</h2></div>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => setCreateOpen(false)}><X size={20} /></button></div>
        <button type="button" className="modal-art modal-art-btn" title="Cover" onClick={() => {
          playlistCoverTargetRef.current = '__new__';
          playlistCoverInputRef.current?.click();
        }}>
          {newPlaylistCover ? <img src={newPlaylistCover} alt="" /> : <><Music2 size={40} strokeWidth={1.5} /><span>Cover</span></>}
        </button>
        <label>Name<input autoFocus maxLength={80} required placeholder={createCollab ? 'Collab playlist name' : 'Playlist name'} value={playlistName} onChange={(event) => setPlaylistName(event.target.value)} /></label>
        <label>Description<textarea rows={2} maxLength={240} placeholder="Description" value={playlistDescription} onChange={(event) => setPlaylistDescription(event.target.value)} /></label>
        <div className="playlist-upload-row">
          <button type="button" className="pill-button outline-button small-pill" onClick={() => createPlaylistAudioRef.current?.click()}>
            <FolderOpen size={14} /> {newPlaylistFiles.length ? `${newPlaylistFiles.length} selected` : 'Add'}
          </button>
        </div>
        <div className="empty-action-group">
          <button className="pill-button outline-button modal-submit" type="button" onClick={() => setCreateOpen(false)}>
            Cancel
          </button>
          <button className="pill-button accent-button modal-submit" type="submit" disabled={importing}>
            {importing ? <LoaderCircle className="spin" size={16} /> : null} {importing ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form></div>}

    <Suspense fallback={null}>
    <LazyTransferModal
      open={importPlaylistOpen}
      onClose={() => setImportPlaylistOpen(false)}
      localTracks={localTracks}
      playlists={playlists}
      liked={liked}
      recent={recent}
      onSaveNewPlaylist={(created) => {
        setPlaylists((curr) => [...curr, created]);
      }}
      onAddTracksToPlaylist={(playlistId, addedTracks) => {
        setPlaylists((curr) =>
          curr.map((pl) => {
            if (pl.id !== playlistId) return pl;
            const existingIds = new Set(pl.tracks.map((t) => t.id));
            const uniqueNew = addedTracks.filter((t) => !existingIds.has(t.id));
            return {
              ...pl,
              image: pl.image || uniqueNew[0]?.image,
              tracks: [...pl.tracks, ...uniqueNew],
            };
          }),
        );
      }}
      onOpenPlaylist={(playlistId) => navigate(`/playlist/${playlistId}`)}
      onPlayPlaylist={(tracks) => playList(tracks)}
      onToast={setToast}
    />
    </Suspense>

    {sleepTimerOpen && (
      <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSleepTimerOpen(false); }}>
        <div className="create-modal" role="dialog" aria-modal="true" aria-label="Sleep timer">
          <div className="modal-top">
            <div><h2>Sleep timer</h2></div>
            <button type="button" className="icon-button" aria-label="Close" onClick={() => setSleepTimerOpen(false)}><X size={20} /></button>
          </div>
          <div className="sleep-timer-grid">
            {([
              { label: 'Off', value: null },
              { label: '5 minutes', value: 5 },
              { label: '15 minutes', value: 15 },
              { label: '30 minutes', value: 30 },
              { label: '45 minutes', value: 45 },
              { label: '60 minutes', value: 60 },
              { label: 'End of track', value: 'end' as const },
            ]).map((opt) => (
              <button
                key={String(opt.label)}
                type="button"
                className={`quality-option-btn ${sleepTimerMinutes === opt.value ? 'active' : ''}`}
                onClick={() => {
                  setSleepTimerMinutes(opt.value);
                  setSleepTimerOpen(false);
                  setToast(opt.value === null ? 'Sleep timer off' : opt.value === 'end' ? 'Sleep timer: End of track' : `Sleep timer: ${opt.value} min`);
                }}
              >
                <span>{opt.label} {sleepTimerMinutes === opt.value && <Check size={15} />}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    )}

    {pipTrack && (
      <div
        className="pip-floating-window"
        role="region"
        aria-label="Picture-in-Picture Player"
        style={
          pipPos.x || pipPos.y
            ? ({ transform: `translate3d(${pipPos.x}px, ${pipPos.y}px, 0)` } as CSSProperties)
            : undefined
        }
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pipDragRef.current = { startX: e.clientX, startY: e.clientY, origX: pipPos.x, origY: pipPos.y };
        }}
        onPointerMove={(e) => {
          if (!pipDragRef.current) return;
          setPipPos({
            x: pipDragRef.current.origX + (e.clientX - pipDragRef.current.startX),
            y: pipDragRef.current.origY + (e.clientY - pipDragRef.current.startY),
          });
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
          pipDragRef.current = null;
        }}
      >
        <GripVertical size={14} className="pip-drag-icon" />
        <img src={(activeTrack || pipTrack).image || defaultCover} alt="" onError={handleImgError} />
        <div className="pip-meta">
          <strong>{(activeTrack || pipTrack).title}</strong>
          <span>{(activeTrack || pipTrack).artist}</span>
        </div>
        <div className="pip-controls">
          <button type="button" className="icon-button" aria-label="Play or pause" onClick={togglePlayback}>
            {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
          </button>
          <button type="button" className="icon-button" aria-label="Next" onClick={() => nextTrack()}>
            <SkipForward size={16} fill="currentColor" />
          </button>
          <button type="button" className="icon-button" aria-label="Close Picture-in-Picture" onClick={() => setPipTrack(null)}>
            <X size={16} />
          </button>
        </div>
        <span className="pip-progress" aria-hidden="true"><span style={{ width: `${progress}%` }} /></span>
      </div>
    )}

    <div id="yt-playback-host" className="yt-playback-host" aria-hidden="true" />
    {toast && <div className="toast" role="status"><Check size={17} /> {toast}</div>}
  </div>
  </>;
}

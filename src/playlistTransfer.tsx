import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle, Check, CheckSquare, ClipboardPaste,
  FileText, FolderOpen, LoaderCircle,
  Music2, Play, Plus, RefreshCw, Sparkles, Square, X,
} from 'lucide-react';
import { defaultCover, topHits, trending, type Playlist, type Track } from './data';
import { searchSongs } from './api';
import {
  parsePlaylistFileText,
  parseSongLinesText,
  type ParsedPlaylistTrackItem,
} from './catalogExtras';
import type { LocalTrack } from './localLibrary';

export type PreviewCandidateStatus = 'matched' | 'unmatched' | 'duplicate';

export type PreviewCandidate = {
  id: string;
  sourceTitle: string;
  sourceArtist: string;
  sourceAlbum?: string;
  status: PreviewCandidateStatus;
  matchOrigin?: 'local' | 'playlist' | 'catalog' | 'metadata';
  similarity: number;
  selected: boolean;
  resolvedTrack: Track;
  duplicateReason?: string;
};

export type TransferSummaryResult = {
  playlistId: string;
  playlistName: string;
  mode: 'new' | 'existing';
  totalDetected: number;
  importedCount: number;
  matchedLocalCount: number;
  matchedCatalogCount: number;
  unmatchedImportedCount: number;
  duplicatesSkipped: number;
};

function normText(value = ''): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\((?:official|lyric|audio|video|remaster|feat|ft)[^)]*\)/gi, '')
    .replace(/\[(?:official|lyric|audio|video|remaster|feat|ft)[^\]]*\]/gi, '')
    .replace(/\b(?:feat|ft)\.?\s+.+$/i, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function similarityScore(a: string, b: string): number {
  const na = normText(a);
  const nb = normText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    return Math.max(0.78, ratio);
  }
  const tokensA = new Set(na.split(' ').filter(Boolean));
  const tokensB = new Set(nb.split(' ').filter(Boolean));
  if (!tokensA.size || !tokensB.size) return 0;
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  return (2 * overlap) / (tokensA.size + tokensB.size);
}

function computeTrackMatchScore(
  item: { title: string; artist: string },
  candidate: Track,
): number {
  const titleSim = similarityScore(item.title, candidate.title);
  if (!item.artist.trim()) return titleSim;
  const artistSim = similarityScore(item.artist, candidate.artist);
  // Also handle swapped Artist - Title
  const swappedTitleSim = similarityScore(item.artist, candidate.title);
  const swappedArtistSim = similarityScore(item.title, candidate.artist);
  const direct = titleSim * 0.7 + artistSim * 0.3;
  const swapped = swappedTitleSim * 0.7 + swappedArtistSim * 0.3;
  return Math.max(direct, swapped);
}

const SAMPLE_CSV_CONTENT = `Track Name,Artist Name,Album,Playlist name
Oniket Prantor,Artcell,Onno Shomoy,Midnight Rock Classics
Hashimukh,Shironamhin,Jahajee,Midnight Rock Classics
Espresso,Sabrina Carpenter,Short n' Sweet,Midnight Rock Classics
Obosh Onubhutir Deyal,Artcell,Oniket Prantor,Midnight Rock Classics
Purnota,Warfaze,Purnota,Midnight Rock Classics`;

const SAMPLE_PASTE_TEXT = `Artcell - Oniket Prantor
Shironamhin - Hashimukh
Warfaze - Purnota
Sabrina Carpenter - Espresso
Aurthohin - Aushomapto`;

export function PlaylistTransferModal({
  open,
  onClose,
  localTracks,
  playlists,
  liked,
  recent,
  onSaveNewPlaylist,
  onAddTracksToPlaylist,
  onOpenPlaylist,
  onPlayPlaylist,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  localTracks: LocalTrack[];
  playlists: Playlist[];
  liked: Track[];
  recent: Track[];
  onSaveNewPlaylist: (playlist: Playlist) => void;
  onAddTracksToPlaylist: (playlistId: string, tracks: Track[]) => void;
  onOpenPlaylist: (playlistId: string) => void;
  onPlayPlaylist: (tracks: Track[]) => void;
  onToast: (msg: string) => void;
}) {
  const [activeSection, setActiveSection] = useState<'B' | 'C' | 'D' | 'E'>('B');

  // Inputs
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [detectedFormat, setDetectedFormat] = useState<string>('');
  const [pasteInput, setPasteInput] = useState('');
  const [dragActive, setDragActive] = useState(false);

  // Destination settings
  const [destinationMode, setDestinationMode] = useState<'new' | 'existing'>('new');
  const [targetPlaylistId, setTargetPlaylistId] = useState<string>(() => playlists[0]?.id || '');
  const [newPlaylistName, setNewPlaylistName] = useState('Imported Local Playlist');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('Transferred via Midnight Groups Local Import Engine');

  // Matching & Preview state
  const [analyzing, setAnalyzing] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [candidates, setCandidates] = useState<PreviewCandidate[]>([]);
  const [previewFilter, setPreviewFilter] = useState<'all' | 'matched' | 'unmatched' | 'duplicate'>('all');
  const [summaryResult, setSummaryResult] = useState<TransferSummaryResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);


  // Combined pool of local audio files + existing user library tracks for instant zero-network local matching
  const existingLibraryPool = useMemo(() => {
    const map = new Map<string, { track: Track; origin: 'local' | 'playlist' }>();
    for (const lt of localTracks) {
      map.set(lt.id, { track: lt, origin: 'local' });
    }
    for (const pl of playlists) {
      for (const t of pl.tracks) {
        if (!map.has(t.id)) map.set(t.id, { track: t, origin: 'playlist' });
      }
    }
    for (const t of [...liked, ...recent, ...topHits, ...trending]) {
      if (!map.has(t.id)) map.set(t.id, { track: t, origin: 'playlist' });
    }
    return [...map.values()];
  }, [localTracks, playlists, liked, recent]);

  if (!open) return null;

  const existingTargetTrackKeys = new Set<string>();
  if (destinationMode === 'existing' && targetPlaylistId) {
    const targetPl = playlists.find((p) => p.id === targetPlaylistId);
    if (targetPl) {
      for (const t of targetPl.tracks) {
        existingTargetTrackKeys.add(`${normText(t.title)}::${normText(t.artist)}`);
        existingTargetTrackKeys.add(t.id);
      }
    }
  }

  const runMatchingPipeline = async (
    rawItems: ParsedPlaylistTrackItem[],
    suggestedName?: string,
    sourceNotice?: string,
  ) => {
    if (!rawItems.length) {
      setErrorMessage('No valid song titles were found in the input. Please check the format and try again.');
      return;
    }

    setErrorMessage('');
    setNoticeMessage(sourceNotice || '');
    if (suggestedName && (!newPlaylistName.trim() || newPlaylistName === 'Imported Local Playlist')) {
      setNewPlaylistName(suggestedName);
    }

    setAnalyzing(true);
    setProgressPct(5);
    setProgressText(`Analyzing ${rawItems.length} tracks against Local Music Library...`);

    const results: PreviewCandidate[] = [];
    const seenKeys = new Set<string>();
    const total = rawItems.length;
    const BATCH_SIZE = 5;

    for (let start = 0; start < total; start += BATCH_SIZE) {
      const batch = rawItems.slice(start, start + BATCH_SIZE);
      const batchPromises = batch.map(async (item, idxInBatch) => {
        const idx = start + idxInBatch;
        const cleanTitle = item.title.trim();
        const cleanArtist = item.artist.trim();
        const dedupeKey = `${normText(cleanTitle)}::${normText(cleanArtist)}`;

        const isDuplicateInSource = Boolean(normText(cleanTitle)) && seenKeys.has(dedupeKey);
        if (normText(cleanTitle)) {
          seenKeys.add(dedupeKey);
        }
        const isDuplicateInTarget = existingTargetTrackKeys.has(dedupeKey);

        // Step 1: Match against Local Files & existing Local Library first
        let bestLocal: { track: Track; origin: 'local' | 'playlist'; score: number } | null = null;
        for (const entry of existingLibraryPool) {
          const score = computeTrackMatchScore({ title: cleanTitle, artist: cleanArtist }, entry.track);
          if (score >= 0.68 && (!bestLocal || score > bestLocal.score)) {
            bestLocal = { track: entry.track, origin: entry.origin, score };
          }
        }

        if (bestLocal && bestLocal.score >= 0.72) {
          const isDup = isDuplicateInSource || isDuplicateInTarget || existingTargetTrackKeys.has(bestLocal.track.id);
          return {
            id: `cand-${idx}-${Date.now()}`,
            sourceTitle: cleanTitle,
            sourceArtist: cleanArtist,
            sourceAlbum: item.album,
            status: isDup ? ('duplicate' as const) : ('matched' as const),
            matchOrigin: bestLocal.origin,
            similarity: Math.round(bestLocal.score * 100),
            selected: !isDup,
            resolvedTrack: bestLocal.track,
            duplicateReason: isDuplicateInTarget
              ? 'Already in target playlist'
              : isDuplicateInSource
                ? 'Duplicate entry in import list'
                : undefined,
          };
        }

        // Step 2: Search playable catalog if not already in local files
        let bestCatalogTrack: Track | null = null;
        let bestCatalogScore = 0;
        try {
          const query = `${cleanTitle} ${cleanArtist}`.trim();
          const searchRes = await searchSongs(query);
          for (const candidate of searchRes.slice(0, 5)) {
            const score = computeTrackMatchScore({ title: cleanTitle, artist: cleanArtist }, candidate);
            if (score > bestCatalogScore) {
              bestCatalogScore = score;
              bestCatalogTrack = candidate;
            }
          }
        } catch {
          // Ignore network error and fall back to metadata entry
        }

        if (bestCatalogTrack && bestCatalogScore >= 0.52) {
          const isDup = isDuplicateInSource || isDuplicateInTarget || existingTargetTrackKeys.has(bestCatalogTrack.id);
          return {
            id: `cand-${idx}-${Date.now()}`,
            sourceTitle: cleanTitle,
            sourceArtist: cleanArtist,
            sourceAlbum: item.album,
            status: isDup ? ('duplicate' as const) : ('matched' as const),
            matchOrigin: 'catalog' as const,
            similarity: Math.round(Math.min(1, bestCatalogScore) * 100),
            selected: !isDup,
            resolvedTrack: bestCatalogTrack,
            duplicateReason: isDuplicateInTarget
              ? 'Already in target playlist'
              : isDuplicateInSource
                ? 'Duplicate entry in import list'
                : undefined,
          };
        }

        // Step 3: Unmatched track (preserved as clean metadata entry so user can still choose to import it)
        const fallbackMetadataTrack: Track = {
          id: `meta-${ normText(cleanTitle).replace(/\s+/g, '-') || idx }-${ normText(cleanArtist).replace(/\s+/g, '-') || 'track' }`,
          title: cleanTitle,
          artist: cleanArtist || 'Unknown Artist',
          album: item.album || 'Imported Metadata',
          image: defaultCover,
          duration: 180,
        };
        return {
          id: `cand-${idx}-${Date.now()}`,
          sourceTitle: cleanTitle,
          sourceArtist: cleanArtist,
          sourceAlbum: item.album,
          status: isDuplicateInSource ? ('duplicate' as const) : ('unmatched' as const),
          matchOrigin: 'metadata' as const,
          similarity: 0,
          selected: false,
          resolvedTrack: fallbackMetadataTrack,
          duplicateReason: isDuplicateInSource ? 'Duplicate entry in import list' : undefined,
        };
      });

      const resolvedBatch = await Promise.all(batchPromises);
      results.push(...resolvedBatch);
      const done = Math.min(total, start + BATCH_SIZE);
      setProgressPct(Math.round((done / total) * 100));
      setProgressText(`Matched ${done} of ${total} tracks...`);
      await new Promise((r) => window.setTimeout(r, 10));
    }

    setCandidates(results);
    setAnalyzing(false);
    setProgressPct(100);
    setProgressText('');
    setActiveSection('D');
  };

  const handleProcessFile = async (file: File) => {
    setUploadedFile(file);
    setErrorMessage('');
    setNoticeMessage('');
    try {
      const text = await file.text();
      if (!text.trim()) {
        setErrorMessage(`The file "${file.name}" is empty.`);
        return;
      }
      const parsed = parsePlaylistFileText(file.name, text);
      setDetectedFormat(parsed.format);
      if (!parsed.items.length) {
        setErrorMessage(`Could not find any valid songs in "${file.name}". Supported formats: M3U, M3U8, CSV, TXT, JSON, XSPF, XML.`);
        return;
      }
      await runMatchingPipeline(
        parsed.items,
        parsed.name || file.name.replace(/\.[^.]+$/, ''),
        `Parsed ${parsed.items.length} tracks from ${parsed.format} file "${file.name}".`,
      );
    } catch {
      setErrorMessage(`Could not read "${file.name}". Ensure it is a valid text-based playlist export file.`);
    }
  };

  const handleAnalyzePaste = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteInput.trim()) {
      setErrorMessage('Please paste at least one song ("Artist - Title" or CSV lines) first.');
      return;
    }
    const parsed = parseSongLinesText(pasteInput);
    if (!parsed.length) {
      setErrorMessage('No song lines could be detected from the pasted text.');
      return;
    }
    const detectedName = parsed.find((r) => r.playlistName)?.playlistName || 'Imported Playlist';
    await runMatchingPipeline(parsed, detectedName, `Extracted ${parsed.length} tracks from pasted song list.`);
  };

  const handleLoadSampleCsv = async () => {
    const sampleFile = new File([SAMPLE_CSV_CONTENT], 'Midnight-Rock-Classics.csv', { type: 'text/csv' });
    await handleProcessFile(sampleFile);
  };

  const toggleCandidateSelection = (id: string) => {
    setCandidates((curr) =>
      curr.map((c) => (c.id === id ? { ...c, selected: !c.selected } : c)),
    );
  };

  const matchedCount = candidates.filter((c) => c.status === 'matched').length;
  const unmatchedCount = candidates.filter((c) => c.status === 'unmatched').length;
  const duplicateCount = candidates.filter((c) => c.status === 'duplicate').length;
  const selectedCandidates = candidates.filter((c) => c.selected);

  const filteredCandidates = previewFilter === 'all'
    ? candidates
    : candidates.filter((c) => c.status === previewFilter);

  const handleCommitImport = () => {
    if (!selectedCandidates.length) {
      setErrorMessage('Please select at least one song to import.');
      return;
    }

    // Deduplicate final tracks by ID and normalized title+artist
    const finalTracks: Track[] = [];
    const seen = new Set<string>();
    let matchedLocalCount = 0;
    let matchedCatalogCount = 0;
    let unmatchedImportedCount = 0;

    for (const c of selectedCandidates) {
      const key = `${normText(c.resolvedTrack.title)}::${normText(c.resolvedTrack.artist)}`;
      if (seen.has(c.resolvedTrack.id) || seen.has(key)) continue;
      seen.add(c.resolvedTrack.id);
      seen.add(key);
      finalTracks.push(c.resolvedTrack);
      if (c.matchOrigin === 'local' || c.matchOrigin === 'playlist') matchedLocalCount++;
      else if (c.matchOrigin === 'catalog') matchedCatalogCount++;
      else unmatchedImportedCount++;
    }

    if (destinationMode === 'existing' && targetPlaylistId) {
      const targetPl = playlists.find((p) => p.id === targetPlaylistId);
      if (!targetPl) {
        setErrorMessage('Please choose a valid existing playlist.');
        return;
      }
      onAddTracksToPlaylist(targetPl.id, finalTracks);
      setSummaryResult({
        playlistId: targetPl.id,
        playlistName: targetPl.name,
        mode: 'existing',
        totalDetected: candidates.length,
        importedCount: finalTracks.length,
        matchedLocalCount,
        matchedCatalogCount,
        unmatchedImportedCount,
        duplicatesSkipped: duplicateCount,
      });
      setActiveSection('E');
      onToast(`Added ${finalTracks.length} songs to "${targetPl.name}"`);
      return;
    }

    const name = newPlaylistName.trim() || 'Imported Playlist';
    const id = `playlist-${Date.now().toString(36)}`;
    const created: Playlist = {
      id,
      name,
      description: newPlaylistDesc.trim() || `Imported playlist · ${finalTracks.length} songs`,
      image: finalTracks.find((t) => t.image && t.image !== defaultCover)?.image || finalTracks[0]?.image,
      tracks: finalTracks,
      createdAt: Date.now(),
    };
    onSaveNewPlaylist(created);
    setSummaryResult({
      playlistId: id,
      playlistName: name,
      mode: 'new',
      totalDetected: candidates.length,
      importedCount: finalTracks.length,
      matchedLocalCount,
      matchedCatalogCount,
      unmatchedImportedCount,
      duplicatesSkipped: duplicateCount,
    });
    setActiveSection('E');
    onToast(`Created local playlist "${name}" (${finalTracks.length} songs)`);
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="create-modal transfer-studio-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Free Playlist Transfer System"
      >
        <div className="modal-top">
          <div>
            <span className="overline accent-text">100% FREE · LOCAL PLAYLIST LIBRARY DESTINATION</span>
            <h2>Playlist Transfer Studio</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {/* 5-Section Navigation Bar (A, B, C, D, E) */}
        <div className="transfer-steps-nav" role="tablist" aria-label="Playlist Transfer Sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'B'}
            className={`transfer-step-tab ${activeSection === 'B' ? 'active' : ''}`}
            onClick={() => setActiveSection('B')}
          >
            <FolderOpen size={14} /> Import Playlist File
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'C'}
            className={`transfer-step-tab ${activeSection === 'C' ? 'active' : ''}`}
            onClick={() => setActiveSection('C')}
          >
            <ClipboardPaste size={14} /> Paste Song List
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'D'}
            className={`transfer-step-tab ${activeSection === 'D' ? 'active' : ''}`}
            onClick={() => setActiveSection('D')}
          >
            <CheckSquare size={14} /> Import Preview {candidates.length > 0 ? `(${candidates.length})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'E'}
            className={`transfer-step-tab ${activeSection === 'E' ? 'active' : ''}`}
            onClick={() => setActiveSection('E')}
          >
            <Sparkles size={14} /> Import Results
          </button>
        </div>

        {analyzing && (
          <div className="transfer-progress-box" role="status">
            <div className="transfer-progress-head">
              <span><LoaderCircle size={15} className="spin" /> {progressText || 'Matching tracks...'}</span>
              <strong>{progressPct}%</strong>
            </div>
            <div className="transfer-progress-bar">
              <div className="transfer-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="transfer-alert transfer-alert-error" role="alert">
            <AlertCircle size={17} />
            <div>
              <strong>Transfer Notice</strong>
              <p>{errorMessage}</p>
            </div>
            <button type="button" className="icon-button" aria-label="Dismiss error" onClick={() => setErrorMessage('')}>
              <X size={15} />
            </button>
          </div>
        )}

        {noticeMessage && !errorMessage && (
          <div className="transfer-alert transfer-alert-info" role="status">
            <Sparkles size={16} />
            <div><p>{noticeMessage}</p></div>
          </div>
        )}

        {/* SECTION B: IMPORT PLAYLIST FILE */}
        {activeSection === 'B' && (
          <div
            className="transfer-section-body"
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer?.files?.[0];
              if (file) void handleProcessFile(file);
            }}
          >
            <div className={`import-dropzone transfer-file-dropzone ${dragActive ? 'is-dragging' : ''}`} onClick={() => fileInputRef.current?.click()}>
              <FolderOpen size={30} />
              <strong>{uploadedFile ? `${uploadedFile.name} (${detectedFormat || 'File'})` : 'Drag & Drop Playlist Export File or Click to Browse'}</strong>
              <span>Supported formats: M3U, M3U8, CSV, TXT, JSON, XSPF, XML (up to 500 tracks)</span>
              <input
                ref={fileInputRef}
                type="file"
                className="visually-hidden"
                accept=".m3u,.m3u8,.csv,.txt,.json,.xspf,.xml"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  if (file) void handleProcessFile(file);
                }}
              />
            </div>

            <div className="transfer-format-chips">
              {['M3U', 'M3U8', 'CSV', 'TXT', 'JSON', 'XSPF', 'XML'].map((fmt) => (
                <span key={fmt} className="connection-pill">{fmt}</span>
              ))}
              <button type="button" className="pill-button outline-button small-pill" onClick={() => { void handleLoadSampleCsv(); }}>
                <FileText size={14} /> Test with Sample CSV Playlist
              </button>
            </div>
          </div>
        )}

        {/* SECTION C: PASTE SONG LIST */}
        {activeSection === 'C' && (
          <form className="transfer-section-body" onSubmit={(e) => { void handleAnalyzePaste(e); }}>
            <div className="transfer-paste-header">
              <div>
                <h3>Paste Copied Song List or CSV Rows</h3>
                <p>Supports <code>Artist - Song Title</code>, <code>Song Title by Artist</code>, tab-separated spreadsheet rows, or CSV lines.</p>
              </div>
              <button
                type="button"
                className="pill-button outline-button small-pill"
                onClick={() => setPasteInput(SAMPLE_PASTE_TEXT)}
              >
                <ClipboardPaste size={14} /> Insert Sample Song List
              </button>
            </div>
            <textarea
              className="transfer-paste-textarea"
              rows={8}
              placeholder={'Artcell - Oniket Prantor\nShironamhin - Hashimukh\nWarfaze - Purnota\nSabrina Carpenter - Espresso'}
              value={pasteInput}
              onChange={(e) => setPasteInput(e.target.value)}
            />
            <div className="empty-action-group">
              <button type="submit" className="pill-button accent-button" disabled={analyzing}>
                {analyzing ? <LoaderCircle size={15} className="spin" /> : <CheckSquare size={15} />}
                Analyze &amp; Preview Songs
              </button>
            </div>
          </form>
        )}

        {/* SECTION D: IMPORT PREVIEW */}
        {activeSection === 'D' && (
          <div className="transfer-section-body">
            {candidates.length === 0 ? (
              <div className="transfer-empty-preview">
                <Music2 size={32} />
                <h3>No Songs in Preview Yet</h3>
                <p>Select a platform in Section A, upload a playlist file in Section B, or paste a song list in Section C to preview and match tracks.</p>
                <div className="empty-action-group">
                  <button type="button" className="pill-button outline-button small-pill" onClick={() => setActiveSection('B')}>
                    <FolderOpen size={14} /> Import File
                  </button>
                  <button type="button" className="pill-button accent-button small-pill" onClick={() => setActiveSection('C')}>
                    <ClipboardPaste size={14} /> Paste Song List
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="transfer-preview-stats">
                  <button
                    type="button"
                    className={`import-platform-chip ${previewFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setPreviewFilter('all')}
                  >
                    All Detected ({candidates.length})
                  </button>
                  <button
                    type="button"
                    className={`import-platform-chip ${previewFilter === 'matched' ? 'active' : ''}`}
                    onClick={() => setPreviewFilter('matched')}
                  >
                    Matched ({matchedCount})
                  </button>
                  <button
                    type="button"
                    className={`import-platform-chip ${previewFilter === 'unmatched' ? 'active' : ''}`}
                    onClick={() => setPreviewFilter('unmatched')}
                  >
                    Unmatched ({unmatchedCount})
                  </button>
                  <button
                    type="button"
                    className={`import-platform-chip ${previewFilter === 'duplicate' ? 'active' : ''}`}
                    onClick={() => setPreviewFilter('duplicate')}
                  >
                    Duplicates ({duplicateCount})
                  </button>

                  <div className="transfer-bulk-btns">
                    <button
                      type="button"
                      className="pill-button outline-button small-pill"
                      onClick={() =>
                        setCandidates((curr) =>
                          curr.map((c) => ({ ...c, selected: c.status === 'matched' })),
                        )
                      }
                    >
                      Select Matched Only
                    </button>
                    <button
                      type="button"
                      className="pill-button outline-button small-pill"
                      onClick={() =>
                        setCandidates((curr) =>
                          curr.map((c) => ({ ...c, selected: c.status !== 'duplicate' })),
                        )
                      }
                    >
                      Select All Non-Duplicates
                    </button>
                  </div>
                </div>

                {/* Destination Selector: Create New Local Playlist OR Add to Existing */}
                <div className="transfer-destination-card">
                  <div className="transfer-dest-mode-row">
                    <button
                      type="button"
                      className={`pill-button small-pill ${destinationMode === 'new' ? 'accent-button' : 'outline-button'}`}
                      onClick={() => setDestinationMode('new')}
                    >
                      <Plus size={14} /> Create New Local Playlist
                    </button>
                    {playlists.length > 0 && (
                      <button
                        type="button"
                        className={`pill-button small-pill ${destinationMode === 'existing' ? 'accent-button' : 'outline-button'}`}
                        onClick={() => {
                          setDestinationMode('existing');
                          if (!targetPlaylistId && playlists[0]) setTargetPlaylistId(playlists[0].id);
                        }}
                      >
                        <Music2 size={14} /> Add to Existing Local Playlist
                      </button>
                    )}
                  </div>

                  {destinationMode === 'new' ? (
                    <div className="transfer-dest-fields">
                      <label>
                        <span>New Local Playlist Name</span>
                        <input
                          maxLength={80}
                          value={newPlaylistName}
                          onChange={(e) => setNewPlaylistName(e.target.value)}
                          placeholder="Enter playlist name"
                        />
                      </label>
                      <label>
                        <span>Description</span>
                        <input
                          maxLength={160}
                          value={newPlaylistDesc}
                          onChange={(e) => setNewPlaylistDesc(e.target.value)}
                          placeholder="Optional description"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="transfer-dest-fields">
                      <label>
                        <span>Select Existing Local Playlist</span>
                        <select
                          className="transfer-playlist-select"
                          value={targetPlaylistId}
                          onChange={(e) => setTargetPlaylistId(e.target.value)}
                        >
                          {playlists.map((pl) => (
                            <option key={pl.id} value={pl.id}>
                              {pl.name} ({pl.tracks.length} songs)
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </div>

                <div className="transfer-candidate-list">
                  {filteredCandidates.map((cand) => (
                    <div
                      key={cand.id}
                      className={`transfer-candidate-row status-${cand.status} ${cand.selected ? 'is-selected' : ''}`}
                      onClick={() => toggleCandidateSelection(cand.id)}
                    >
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={cand.selected ? 'Deselect song' : 'Select song'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCandidateSelection(cand.id);
                        }}
                      >
                        {cand.selected ? <CheckSquare size={16} /> : <Square size={16} />}
                      </button>
                      <img
                        src={cand.resolvedTrack.image || defaultCover}
                        alt=""
                        onError={(e) => {
                          e.currentTarget.src = defaultCover;
                        }}
                      />
                      <div className="transfer-cand-info">
                        <strong>{cand.resolvedTrack.title}</strong>
                        <small>
                          {cand.resolvedTrack.artist}
                          {cand.sourceTitle.toLowerCase() !== cand.resolvedTrack.title.toLowerCase()
                            ? ` · Source: "${cand.sourceTitle}"`
                            : ''}
                        </small>
                      </div>
                      <div className="transfer-cand-badges">
                        {cand.status === 'matched' && (
                          <span className="transfer-badge badge-matched">
                            {cand.matchOrigin === 'local'
                              ? `Local File (${cand.similarity}%)`
                              : cand.matchOrigin === 'playlist'
                                ? `Library (${cand.similarity}%)`
                                : `Matched (${cand.similarity}%)`}
                          </span>
                        )}
                        {cand.status === 'unmatched' && (
                          <span className="transfer-badge badge-unmatched">Unmatched (Metadata Only)</span>
                        )}
                        {cand.status === 'duplicate' && (
                          <span className="transfer-badge badge-duplicate" title={cand.duplicateReason}>
                            Duplicate
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="empty-action-group">
                  <button
                    type="button"
                    className="pill-button accent-button"
                    disabled={selectedCandidates.length === 0}
                    onClick={handleCommitImport}
                  >
                    <Check size={16} /> Import {selectedCandidates.length} Selected Song{selectedCandidates.length === 1 ? '' : 's'} to Local Library
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* SECTION E: IMPORT RESULTS */}
        {activeSection === 'E' && (
          <div className="transfer-section-body">
            {summaryResult ? (
              <div className="transfer-results-card">
                <div className="transfer-results-head">
                  <span className="transfer-success-icon"><Check size={24} /></span>
                  <div>
                    <span className="overline accent-text">LOCAL PLAYLIST SAVED TO INDEXEDDB</span>
                    <h3>{summaryResult.playlistName}</h3>
                    <p>
                      {summaryResult.mode === 'new'
                        ? 'Created a new playlist in your Local Library.'
                        : 'Added selected tracks to your existing Local Library playlist.'}
                    </p>
                  </div>
                </div>

                <div className="transfer-results-grid">
                  <div className="transfer-stat-box">
                    <strong>{summaryResult.totalDetected}</strong>
                    <span>Detected Tracks</span>
                  </div>
                  <div className="transfer-stat-box">
                    <strong>{summaryResult.importedCount}</strong>
                    <span>Imported to Playlist</span>
                  </div>
                  <div className="transfer-stat-box">
                    <strong>{summaryResult.matchedLocalCount + summaryResult.matchedCatalogCount}</strong>
                    <span>Matched Songs</span>
                  </div>
                  <div className="transfer-stat-box">
                    <strong>{summaryResult.duplicatesSkipped}</strong>
                    <span>Duplicates Prevented</span>
                  </div>
                </div>

                <div className="empty-action-group">
                  <button
                    type="button"
                    className="pill-button accent-button"
                    onClick={() => {
                      onOpenPlaylist(summaryResult.playlistId);
                      onClose();
                    }}
                  >
                    <Music2 size={15} /> Open Playlist in Library
                  </button>
                  <button
                    type="button"
                    className="pill-button outline-button"
                    onClick={() => {
                      const tracksToPlay = selectedCandidates.map((c) => c.resolvedTrack);
                      if (tracksToPlay.length) onPlayPlaylist(tracksToPlay);
                      onClose();
                    }}
                  >
                    <Play size={15} fill="currentColor" /> Play Imported Songs
                  </button>
                  <button
                    type="button"
                    className="pill-button outline-button"
                    onClick={() => {
                      setCandidates([]);
                      setSummaryResult(null);
                      setActiveSection('B');
                    }}
                  >
                    <RefreshCw size={15} /> Transfer Another Playlist
                  </button>
                </div>
              </div>
            ) : (
              <div className="transfer-empty-preview">
                <Sparkles size={32} />
                <h3>No Completed Transfer Yet</h3>
                <p>Complete a playlist import in Section D to view your transfer summary here.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

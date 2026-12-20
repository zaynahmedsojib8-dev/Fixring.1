import { useEffect, useRef, useState } from 'react';
import {
  Check, Copy, Crown, Headphones, KeyRound, Link2, LoaderCircle, Lock, LogIn,
  MessageCircle, Mic, MicOff, Music2, Pause, PhoneOff, Play, Plus, Radio, RefreshCw, Search, Send,
  Sparkles, Unlock, Users, Volume2, Wifi, WifiOff, X,
} from 'lucide-react';
import { defaultCover, topHits, trending, type Track } from './data';
import { searchSongs } from './api';
import { LocalPartyRelay, PartyRestRelay, PartySyncBus, type PartyEvent, type PartyStatus } from './partySync';
import { PartyVoiceManager, type VoicePeerInfo } from './partyVoice';
import { avatarColorFor, clearProfile, guestName, hashPin, loadProfile, markLoginSeenV2, saveProfile, verifyPin, type PartyProfile } from './profile';
import { PinInput } from './PinInput';

type ChatMessage = {
  id: string;
  sender: string;
  text: string;
  time: string;
  kind?: 'chat' | 'system';
};

type MemberInfo = { senderId: string; name: string; role: 'host' | 'listener'; lastSeen: number };

type RemoteState = {
  seq: number;
  track: Track | null;
  pos: number;
  playing: boolean;
  queue: Track[];
  hostName: string;
  receivedAt: number;
};

function nowClock(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function normalizeRoomCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('room=')) {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `http://localhost/${trimmed.replace(/^\//, '')}`);
      const code = url.searchParams.get('room');
      if (code) {
        const clean = code.trim().toUpperCase();
        return /^\d{4,6}$/.test(clean) ? `MG-${clean}` : clean;
      }
    }
  } catch { /* ignore */ }
  const match = trimmed.match(/room=([A-Za-z0-9-_]+)/i);
  if (match?.[1]) {
    const clean = match[1].toUpperCase();
    return /^\d{4,6}$/.test(clean) ? `MG-${clean}` : clean;
  }
  const stripped = trimmed.replace(/^.*\/party\/?/i, '').replace(/[^A-Za-z0-9-]/g, '').toUpperCase();
  if (!stripped) return '';
  return /^\d{4,6}$/.test(stripped) ? `MG-${stripped}` : stripped;
}

function getPinFromRoom(roomCode: string): string {
  const digits = roomCode.replace(/\D/g, '');
  if (digits.length >= 4) return digits.slice(-4);
  let hash = 0;
  for (let i = 0; i < roomCode.length; i++) {
    hash = (hash * 31 + roomCode.charCodeAt(i)) % 9000;
  }
  return String(1000 + Math.abs(hash));
}

function decodeSharedTrackFromUrl(params: URLSearchParams): { track: Track | null; time: number } {
  try {
    const raw = params.get('song');
    const time = Number(params.get('pos') || '0');
    const ts = Number(params.get('ts') || '0');
    if (!raw) return { track: null, time: 0 };
    const parsed = JSON.parse(atob(raw)) as Track;
    if (!parsed?.id || !parsed?.title) return { track: null, time: 0 };
    const elapsed = ts > 0 ? Math.max(0, (Date.now() - ts) / 1000) : 0;
    return { track: parsed, time: Math.max(0, time + elapsed) };
  } catch {
    return { track: null, time: 0 };
  }
}

export function ListeningPartyView({
  activeTrack,
  playing,
  currentTime,
  duration,
  onPlayTrack,
  onTogglePlay,
  onSeek,
  onToast,
}: {
  activeTrack: Track | null;
  playing: boolean;
  currentTime: number;
  duration: number;
  onPlayTrack: (track: Track, list?: Track[], options?: { keepView?: boolean; initialSeek?: number }) => void;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToast: (msg: string) => void;
}) {
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const urlRoomRaw = params.get('room') || '';
  const hasUrlRoom = Boolean(urlRoomRaw.trim());
  const sharedUrlSnapshot = useRef(decodeSharedTrackFromUrl(params));

  const rememberedRoom = (() => {
    try { return sessionStorage.getItem('mg-last-room') || ''; } catch { return ''; }
  })();
  const initialRoom = normalizeRoomCode(urlRoomRaw) || normalizeRoomCode(rememberedRoom) || 'MG-8492';
  const accessPin = getPinFromRoom(initialRoom);

  const storedHostToken = (() => {
    try { return sessionStorage.getItem(`mg-host-token-${initialRoom}`) || ''; } catch { return ''; }
  })();
  const urlHostToken = params.get('host') || '';
  const startsAsHost = Boolean(urlHostToken) && urlHostToken === storedHostToken;

  const [roomCode, setRoomCode] = useState(initialRoom);
  const roomPin = getPinFromRoom(roomCode);
  const [roomName, setRoomName] = useState(() => {
    const raw = params.get('name');
    return raw ? decodeURIComponent(raw) : 'Midnight Lossless Lounge';
  });
  const [nickname, setNickname] = useState(() => {
    try {
      const savedProfile = loadProfile();
      if (savedProfile?.name) return savedProfile.name;
      return localStorage.getItem('midnight-party-nick') || (hasUrlRoom ? 'Friend' : 'Host');
    } catch { return hasUrlRoom ? 'Friend' : 'Host'; }
  });
  const [role, setRole] = useState<'host' | 'listener'>(startsAsHost ? 'host' : 'listener');

  const [showGate, setShowGate] = useState(() => {
    try {
      if (startsAsHost) return false;
      const saved = loadProfile();
      // Login first: with no on-device profile, or a PIN-locked profile that
      // has not been unlocked yet, the gate ALWAYS shows — even if this
      // session joined a room before. (The old mg-joined shortcut hid the
      // login completely, so returning users never saw sign-up/guest again.)
      if (!saved?.name) return true;
      if (saved.hasPin) return true;
      return sessionStorage.getItem(`mg-joined-${initialRoom}`) !== '1';
    } catch {
      return true;
    }
  });
  const [gateCode, setGateCode] = useState('');
  const [gateName, setGateName] = useState(() => {
    try {
      const savedProfile = loadProfile();
      if (savedProfile?.name) return savedProfile.name;
      return localStorage.getItem('midnight-party-nick') || 'Friend';
    } catch { return 'Friend'; }
  });
  const [gateError, setGateError] = useState('');
  const [profile, setProfile] = useState<PartyProfile | null>(() => loadProfile());
  const [gatePin, setGatePin] = useState('');
  const [unlocked, setUnlocked] = useState(() => { const saved = loadProfile(); return !saved?.hasPin; });
  const [voicePeers, setVoicePeers] = useState<VoicePeerInfo[]>([]);
  const [voiceJoined, setVoiceJoined] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voicePresence, setVoicePresence] = useState<Record<string, { inVoice: boolean; muted: boolean }>>({});
  const [gateMode, setGateMode] = useState<'code' | 'welcome'>(hasUrlRoom ? 'code' : 'welcome');
  const [joining, setJoining] = useState(false);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [autoSync, setAutoSync] = useState(true);
  const [connStatus, setConnStatus] = useState<PartyStatus>('connecting');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`mg-chat-${initialRoom}`) || '[]') as ChatMessage[];
      if (Array.isArray(saved) && saved.length > 0) return saved.slice(-200);
    } catch { /* ignore */ }
    return [
      {
        id: 'sys-1',
        sender: 'System',
        text: `Room ${initialRoom} is live. Share the invite link — friends enter Room Code ${accessPin} to join and listen together in real time.`,
        time: nowClock(),
        kind: 'system',
      },
    ];
  });
  const [members, setMembers] = useState<MemberInfo[]>([]);
  const [partyQueue, setPartyQueue] = useState<Track[]>(() => {
    const shared = sharedUrlSnapshot.current.track;
    const base = [...topHits.slice(0, 5), ...trending.slice(0, 3)];
    if (shared && !base.some((t) => t.id === shared.id)) return [shared, ...base];
    return base;
  });
  const [roomTrack, setRoomTrack] = useState<Track | null>(() => sharedUrlSnapshot.current.track);
  const [hostPlaying, setHostPlaying] = useState<boolean | null>(null);
  const [songQuery, setSongQuery] = useState('');
  const [songResults, setSongResults] = useState<Track[]>([]);
  const [searchingSongs, setSearchingSongs] = useState(false);
  const [scrubPreview, setScrubPreview] = useState<number | null>(null);
  const scrubbingRef = useRef(false);

  const clientIdRef = useRef<string>(`c-${Math.random().toString(36).slice(2, 10)}`);
  const announcedRef = useRef<Set<string>>(new Set());
  const voiceManagerRef = useRef<PartyVoiceManager | null>(null);
  const busRef = useRef<PartySyncBus | null>(null);
  const relayRef = useRef<LocalPartyRelay | null>(null);
  const restRef = useRef<PartyRestRelay | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const activeTrackRef = useRef<Track | null>(activeTrack);
  const currentTimeRef = useRef<number>(currentTime);
  const playingRef = useRef<boolean>(playing);
  const partyQueueRef = useRef<Track[]>(partyQueue);
  const roleRef = useRef<'host' | 'listener'>(role);
  const autoSyncRef = useRef<boolean>(autoSync);
  const nicknameRef = useRef<string>(nickname);
  const roomCodeRef = useRef<string>(roomCode);
  const verifiedRef = useRef<boolean>(!showGate);
  const remoteSeqRef = useRef<number>(0);

  useEffect(() => { activeTrackRef.current = activeTrack; }, [activeTrack]);
  useEffect(() => { currentTimeRef.current = currentTime; }, [currentTime]);
  useEffect(() => { playingRef.current = playing; }, [playing]);
  useEffect(() => { partyQueueRef.current = partyQueue; }, [partyQueue]);
  useEffect(() => { roleRef.current = role; }, [role]);
  useEffect(() => { autoSyncRef.current = autoSync; }, [autoSync]);
  useEffect(() => { nicknameRef.current = nickname; }, [nickname]);
  useEffect(() => { roomCodeRef.current = roomCode; }, [roomCode]);
  useEffect(() => { verifiedRef.current = !showGate; }, [showGate]);

  useEffect(() => {
    try { localStorage.setItem('midnight-party-nick', nickname); } catch { /* ignore */ }
    setProfile((curr) => {
      if (!curr || curr.name === nickname) return curr;
      const next = { ...curr, name: nickname };
      saveProfile(next);
      return next;
    });
  }, [nickname]);

  const persistProfile = async (name: string, guest: boolean, pin: string): Promise<PartyProfile> => {
    const clean = name.trim().slice(0, 24) || (guest ? guestName() : 'Friend');
    const existing = loadProfile();
    let pinHash = existing?.pinHash;
    let hasPin = !!existing?.hasPin;
    if (guest) {
      pinHash = undefined;
      hasPin = false;
    } else if (pin.trim()) {
      pinHash = await hashPin(pin);
      hasPin = true;
    }
    const next: PartyProfile = { name: clean, guest, hasPin, pinHash, createdAt: existing?.createdAt || Date.now() };
    saveProfile(next);
    markLoginSeenV2();
    setProfile(next);
    return next;
  };

  const continueAsGuest = () => {
    const name = guestName();
    setGateName(name);
    void persistProfile(name, true, '').then(() => {
      setNickname(name);
      nicknameRef.current = name;
      setUnlocked(true);
      setGateError('');
      // Remember this session joined, or the login gate reappears on every
      // Party visit (the glitch returning users kept seeing).
      try { sessionStorage.setItem(`mg-joined-${roomCode}`, '1'); sessionStorage.setItem('mg-last-room', roomCode); } catch { /* ignore */ }
      setShowGate(false);
    });
  };

  useEffect(() => () => { voiceManagerRef.current?.leave(); }, []);

  useEffect(() => {
    // Scroll ONLY the chat box. scrollIntoView also scrolls the whole page,
    // which yanked the party screen down on open and on every new message.
    const box = chatEndRef.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages.length]);

  // Always land at the top of the party page when entering — no scroll-hunting
  useEffect(() => {
    const scroller = document.querySelector('.main-scroll');
    scroller?.scrollTo({ top: 0, behavior: 'auto' });
  }, [roomCode]);

  const sysMsg = (text: string) => {
    setMessages((curr) => [...curr.slice(-200), { id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, sender: 'System', text, time: nowClock(), kind: 'system' }]);
  };

  const broadcast = (event: PartyEvent) => {
    busRef.current?.publish(event);
    relayRef.current?.publish(event);
    restRef.current?.publish(event);
  };

  // Persist chat per room so no message is ever lost on refresh or room switch
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`mg-chat-${roomCode}`) || '[]') as ChatMessage[];
      if (Array.isArray(saved) && saved.length > 0) setMessages(saved.slice(-200));
    } catch { /* ignore */ }
  }, [roomCode]);

  useEffect(() => {
    try { localStorage.setItem(`mg-chat-${roomCode}`, JSON.stringify(messages.slice(-200))); } catch { /* ignore */ }
  }, [messages, roomCode]);

  const touchMember = (senderId: string, name: string, memberRole: 'host' | 'listener') => {
    setMembers((curr) => {
      const rest = curr.filter((m) => m.senderId !== senderId);
      return [...rest, { senderId, name, role: memberRole, lastSeen: Date.now() }];
    });
  };

  const applyRemoteState = (state: RemoteState) => {
    if (state.seq && state.seq < remoteSeqRef.current) return;
    remoteSeqRef.current = state.seq || Date.now();

    if (Array.isArray(state.queue) && state.queue.length > 0) {
      setPartyQueue((curr) => {
        const merged = new Map([...curr, ...state.queue].map((t) => [t.id, t]));
        return [...merged.values()];
      });
    }
    if (state.hostName) {
      setMembers((curr) => curr.map((m) => (m.role === 'host' ? { ...m, name: state.hostName } : m)));
    }
    setRoomTrack(state.track);
    setHostPlaying(state.playing);

    if (!autoSyncRef.current || !verifiedRef.current || roleRef.current === 'host' || !state.track) return;

    const elapsed = state.playing ? Math.max(0, (Date.now() - state.receivedAt) / 1000) : 0;
    const livePos = Math.max(0, state.pos + elapsed);
    const localTrack = activeTrackRef.current;

    if (!localTrack || localTrack.id !== state.track.id) {
      if (state.playing) {
        const nextQueue = partyQueueRef.current.some((t) => t.id === state.track!.id)
          ? partyQueueRef.current
          : [state.track, ...partyQueueRef.current];
        onPlayTrack(state.track, nextQueue, { keepView: true, initialSeek: livePos });
      } else {
        setRoomTrack(state.track);
      }
      return;
    }
    // Same track: strict host control — align position (even while paused/stopped) and mirror play state
    const maxPos = Math.max(0, (state.track.duration || duration || 300) - 1);
    const drift = Math.abs(livePos - currentTimeRef.current);
    if (state.playing) {
      if (drift > 6) onSeek(Math.min(livePos, maxPos));
    } else if (drift > 3) {
      // Host paused or stopped at a position — listeners pause at exactly the same spot
      onSeek(Math.min(livePos, maxPos));
    }
    if (state.playing !== playingRef.current) {
      onTogglePlay();
    }
  };

  const handleEnvelope = (event: PartyEvent, senderId: string) => {
    switch (event.t) {
      case 'hello': {
        touchMember(senderId, event.name, event.role);
        if (event.role === 'host' && roleRef.current === 'host' && senderId !== clientIdRef.current) {
          setRole('listener');
        }
        if (!announcedRef.current.has(senderId)) {
          announcedRef.current.add(senderId);
          sysMsg(`${event.name} ${event.role === 'host' ? 'is hosting' : 'joined'} the room.`);
        }
        break;
      }
      case 'bye': {
        setMembers((curr) => curr.filter((m) => m.senderId !== senderId));
        if (announcedRef.current.delete(senderId)) {
          sysMsg(`${event.name} left the room.`);
        }
        break;
      }
      case 'host-claim': {
        touchMember(senderId, event.name, 'host');
        if (senderId !== clientIdRef.current && roleRef.current === 'host') setRole('listener');
        sysMsg(`${event.name} took host control of the room.`);
        break;
      }
      case 'state': {
        applyRemoteState({ ...event, receivedAt: Date.now() });
        break;
      }
      case 'chat': {
        setMessages((curr) => (curr.some((m) => m.id === event.id)
          ? curr
          : [...curr.slice(-200), {
            id: event.id,
            sender: event.name === 'System' ? 'System' : event.name,
            text: event.text,
            time: event.time,
            kind: event.name === 'System' ? 'system' : 'chat',
          }]));
        break;
      }
      case 'queue-add': {
        setPartyQueue((curr) => (curr.some((t) => t.id === event.track.id) ? curr : [...curr, event.track]));
        sysMsg(`${event.name} requested "${event.track.title}"`);
        break;
      }
      case 'reaction': {
        setMessages((curr) => [...curr.slice(-200), {
          id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sender: event.name,
          text: `${event.emoji} reacted to the room`,
          time: nowClock(),
          kind: 'chat',
        }]);
        break;
      }
      case 'voice-join': {
        setVoicePresence((curr) => ({ ...curr, [senderId]: { inVoice: true, muted: false } }));
        voiceManagerRef.current?.handleSignal(event, senderId);
        break;
      }
      case 'voice-leave': {
        setVoicePresence((curr) => ({ ...curr, [senderId]: { inVoice: false, muted: false } }));
        voiceManagerRef.current?.handleSignal(event, senderId);
        break;
      }
      case 'voice-offer':
      case 'voice-answer':
      case 'voice-ice': {
        voiceManagerRef.current?.handleSignal(event, senderId);
        break;
      }
      case 'voice-state': {
        setVoicePresence((curr) => ({ ...curr, [senderId]: { inVoice: true, muted: event.muted } }));
        voiceManagerRef.current?.handleSignal(event, senderId);
        break;
      }
      case 'request-sync': {
        if (roleRef.current === 'host') {
          publishHostState();
        }
        break;
      }
    }
  };

  const publishHostState = () => {
    const track = activeTrackRef.current || roomTrack || partyQueueRef.current[0] || topHits[0];
    broadcast({
      t: 'state',
      seq: Date.now(),
      track,
      pos: activeTrackRef.current ? currentTimeRef.current : 0,
      playing: activeTrackRef.current ? playingRef.current : false,
      queue: partyQueueRef.current,
      hostName: nicknameRef.current || 'Host',
    });
  };

  // Connect the realtime sync bus for this room
  useEffect(() => {
    const bus = new PartySyncBus(roomCode, clientIdRef.current);
    const relay = new LocalPartyRelay(roomCode, clientIdRef.current);
    const rest = new PartyRestRelay(roomCode, clientIdRef.current);
    bus.onStatus = (status) => setConnStatus(status);
    bus.onEvent = handleEnvelope;
    bus.onConnected = () => {
      // Re-announce presence and re-sync after every (re)connect so dropped links recover seamlessly
      broadcast({ t: 'hello', name: nicknameRef.current || 'Listener', role: roleRef.current });
      if (roleRef.current === 'host') {
        publishHostState();
      } else if (verifiedRef.current) {
        broadcast({ t: 'request-sync', name: nicknameRef.current || 'Listener' });
      }
    };
    relay.onEvent = handleEnvelope;
    rest.onEvent = handleEnvelope;
    busRef.current = bus;
    relayRef.current = relay;
    restRef.current = rest;
    bus.start();
    rest.start(1200);

    const joinTimer = window.setTimeout(() => {
      broadcast({ t: 'hello', name: nicknameRef.current || 'Listener', role: roleRef.current });
      if (roleRef.current !== 'host') broadcast({ t: 'request-sync', name: nicknameRef.current || 'Listener' });
    }, 700);

    // If no host state arrived shortly after joining, ask again so live listening starts reliably
    const resyncTimer = window.setTimeout(() => {
      if (roleRef.current !== 'host' && verifiedRef.current) {
        broadcast({ t: 'request-sync', name: nicknameRef.current || 'Listener' });
      }
    }, 6000);

    const presenceTimer = window.setInterval(() => {
      broadcast({ t: 'hello', name: nicknameRef.current || 'Listener', role: roleRef.current });
      setMembers((curr) => {
        const fresh = curr.filter((m) => Date.now() - m.lastSeen < 45000);
        return fresh.length === curr.length ? curr : fresh;
      });
    }, 12000);

    const bye = () => broadcast({ t: 'bye', name: nicknameRef.current || 'Listener' });
    window.addEventListener('beforeunload', bye);

    return () => {
      window.clearTimeout(joinTimer);
      window.clearTimeout(resyncTimer);
      window.clearInterval(presenceTimer);
      window.removeEventListener('beforeunload', bye);
      bye();
      bus.dispose();
      relay.dispose();
      rest.dispose();
      busRef.current = null;
      relayRef.current = null;
      restRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode]);

  // Host heartbeat: keeps every listener locked to the same second of the song
  useEffect(() => {
    if (role !== 'host') return;
    const timer = window.setInterval(() => {
      publishHostState();
    }, 2500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  // Instant room sync the moment the host plays, pauses, or stops playback
  useEffect(() => {
    if (role !== 'host' || showGate) return;
    const timer = window.setTimeout(() => publishHostState(), 160);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, activeTrack?.id, role, showGate]);

  useEffect(() => {
    const trimmed = songQuery.trim();
    if (!trimmed) {
      setSongResults([]);
      setSearchingSongs(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearchingSongs(true);
      searchSongs(trimmed, controller.signal)
        .then((res) => { if (!controller.signal.aborted) setSongResults(res.slice(0, 6)); })
        .catch(() => { if (!controller.signal.aborted) setSongResults([]); })
        .finally(() => { if (!controller.signal.aborted) setSearchingSongs(false); });
    }, 140);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [songQuery]);

  const nowTrack = activeTrack || roomTrack || partyQueue[0] || topHits[0];
  const isHost = role === 'host';
  const effectiveDuration = duration > 1 ? duration : (nowTrack.duration || 200);
  const displayTime = activeTrack?.id === nowTrack.id ? currentTime : 0;
  const progressPct = Math.min(100, Math.max(0, (displayTime / effectiveDuration) * 100));
  const hostLive = members.some((m) => m.role === 'host' && Date.now() - m.lastSeen < 45000);

  const buildInviteUrl = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const sp = new URLSearchParams();
    sp.set('room', roomCode);
    sp.set('code', roomPin);
    sp.set('name', roomName);
    const songPayload = {
      id: nowTrack.id,
      title: nowTrack.title,
      artist: nowTrack.artist,
      album: nowTrack.album,
      image: nowTrack.image,
      previewUrl: nowTrack.previewUrl,
      duration: nowTrack.duration,
    };
    try { sp.set('song', btoa(JSON.stringify(songPayload))); } catch { /* ignore */ }
    sp.set('pos', String(Math.floor(displayTime)));
    sp.set('ts', String(Date.now()));
    return `${origin}/?${sp.toString()}`;
  };

  const handleCopyInvite = async () => {
    const inviteUrl = buildInviteUrl();
    try {
      await navigator.clipboard?.writeText(inviteUrl);
      setCopiedLink(true);
      onToast(`Invite link copied! Friends join with Room Code: ${roomPin}`);
      window.setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      onToast(`Room Code: ${roomPin} · ${inviteUrl}`);
    }
  };

  const handleCopyPin = async () => {
    try {
      await navigator.clipboard?.writeText(roomPin);
      setCopiedPin(true);
      onToast(`Room Code ${roomPin} copied!`);
      window.setTimeout(() => setCopiedPin(false), 2200);
    } catch {
      onToast(`Room Code: ${roomPin}`);
    }
  };

  const enterRoomWithCode = async (rawCode: string, display: string, claimHost: boolean) => {
    void persistProfile(display || nicknameRef.current || 'Friend', loadProfile()?.guest ?? false, '');
    const raw = rawCode.trim().toUpperCase();
    const normalized = normalizeRoomCode(raw);
    const digits = raw.replace(/\D/g, '');
    const matchesCurrent = raw === roomPin || digits === roomPin || normalized === roomCode;

    let targetRoom = roomCode;
    if (!matchesCurrent && normalized && normalized !== roomCode) {
      targetRoom = normalized;
    } else if (!matchesCurrent && !normalized) {
      setGateError(`Wrong code. Enter the 4-digit Room Code (e.g. ${roomPin}).`);
      return;
    }

    setJoining(true);
    setGateError('');
    const cleanName = display.trim() || 'Listener';
    setNickname(cleanName);
    nicknameRef.current = cleanName;

    if (targetRoom !== roomCode) {
      setRoomCode(targetRoom);
      roomCodeRef.current = targetRoom;
    }

    try {
      sessionStorage.setItem(`mg-joined-${targetRoom}`, '1');
      sessionStorage.setItem('mg-last-room', targetRoom);
    } catch { /* ignore */ }
    setShowGate(false);
    verifiedRef.current = true;

    if (claimHost) {
      const token = `h-${Math.random().toString(36).slice(2, 10)}`;
      try { sessionStorage.setItem(`mg-host-token-${targetRoom}`, token); } catch { /* ignore */ }
      const url = new URL(window.location.href);
      url.searchParams.set('room', targetRoom);
      url.searchParams.set('host', token);
      url.pathname = '/party';
      for (const key of ['code', 'name', 'song', 'pos', 'ts']) url.searchParams.delete(key);
      window.history.replaceState({}, '', url.toString());
      setRole('host');
      roleRef.current = 'host';
      broadcast({ t: 'host-claim', name: cleanName });
    }

    // Unlock audio immediately on this user gesture so playback starts without glitches
    const fallbackTrack = sharedUrlSnapshot.current.track || roomTrack || activeTrack || partyQueue[0] || topHits[0];
    const fallbackTime = sharedUrlSnapshot.current.time || 0;
    if (!claimHost) {
      onPlayTrack(fallbackTrack, partyQueue, { keepView: true, initialSeek: fallbackTime });
    }

    broadcast({ t: 'hello', name: cleanName, role: claimHost ? 'host' : 'listener' });
    if (!claimHost) broadcast({ t: 'request-sync', name: cleanName });

    const pin = getPinFromRoom(targetRoom);
    sysMsg(`${cleanName} entered Room ${targetRoom} with code ${pin}${claimHost ? ' as HOST' : ''}. Live sync active!`);
    onToast(`Entered Room ${targetRoom} · Code ${pin} · ${claimHost ? 'You are the HOST' : 'Synced with the host'}`);
    setJoining(false);
  };

  const handleGateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!gateCode.trim() && gateMode === 'code') {
      setGateError(`Please enter the 4-digit Room Code (e.g. ${roomPin}).`);
      return;
    }
    void enterRoomWithCode(gateCode || roomPin, gateName, false);
  };

  const handleJoinForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(joinCodeInput);
    if (!cleaned) {
      onToast('Enter a valid Room Code');
      return;
    }
    void enterRoomWithCode(cleaned, nickname, false);
  };

  const handleCreateRoom = () => {
    const pin = String(Math.floor(1000 + Math.random() * 9000));
    const code = `MG-${pin}`;
    const token = `h-${Math.random().toString(36).slice(2, 10)}`;
    try {
      sessionStorage.setItem(`mg-joined-${code}`, '1');
      sessionStorage.setItem(`mg-host-token-${code}`, token);
    } catch { /* ignore */ }
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    url.searchParams.set('host', token);
    for (const key of ['code', 'name', 'song', 'pos', 'ts']) url.searchParams.delete(key);
    url.pathname = '/party';
    window.history.replaceState({}, '', url.toString());
    try { sessionStorage.setItem('mg-last-room', code); } catch { /* ignore */ }

    setRoomCode(code);
    roomCodeRef.current = code;
    setRole('host');
    roleRef.current = 'host';
    setShowGate(false);
    verifiedRef.current = true;

    const trackToPlay = activeTrack || partyQueue[0] || topHits[0];
    onPlayTrack(trackToPlay, partyQueue, { keepView: true });
    broadcast({ t: 'host-claim', name: nickname || 'Host' });
    sysMsg(`Room ${code} created. Share the invite link — friends join with Room Code ${pin}.`);
    onToast(`Room ${code} created · Room Code: ${pin}`);
  };

  const handleBroadcastSync = () => {
    if (!isHost) {
      broadcast({ t: 'request-sync', name: nickname || 'Listener' });
      onToast('Asked the host to sync you in');
      return;
    }
    const track = activeTrack || roomTrack || partyQueue[0] || topHits[0];
    if (!activeTrack) onPlayTrack(track, partyQueue, { keepView: true });
    publishHostState();
    sysMsg(`${nickname || 'Host'} synced everyone to "${track.title}" at ${Math.floor(currentTime / 60)}:${String(Math.floor(currentTime % 60)).padStart(2, '0')}`);
    onToast('All listeners synced to your playback');
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    const msg = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: nickname || 'You',
      text,
      time: nowClock(),
    };
    setMessages((curr) => [...curr.slice(-200), { id: msg.id, sender: msg.name, text, time: msg.time, kind: 'chat' }]);
    broadcast({ t: 'chat', ...msg });
    setChatInput('');
  };

  const handleSendReaction = (emoji: string) => {
    broadcast({ t: 'reaction', emoji, name: nickname || 'You' });
    setMessages((curr) => [...curr.slice(-200), {
      id: `rx-${Date.now()}`,
      sender: nickname || 'You',
      text: `${emoji} reacted to ${nowTrack.title}`,
      time: nowClock(),
      kind: 'chat',
    }]);
  };

  const joinVoice = async () => {
    if (!voiceManagerRef.current) {
      const manager = new PartyVoiceManager(clientIdRef.current, (event) => broadcast(event));
      manager.onPeers = (peers) => setVoicePeers(peers);
      manager.onError = (message) => onToast(message);
      voiceManagerRef.current = manager;
    }
    const manager = voiceManagerRef.current;
    await manager.join(nicknameRef.current || 'You', [
      { id: clientIdRef.current, name: nicknameRef.current || 'You' },
      ...members.map((m) => ({ id: m.senderId, name: m.name })),
    ]);
    if (manager.joined) {
      setVoiceJoined(true);
      setVoiceMuted(manager.muted);
      setVoicePresence((curr) => ({ ...curr, [clientIdRef.current]: { inVoice: true, muted: manager.muted } }));
    }
  };

  const toggleVoiceMute = () => {
    const manager = voiceManagerRef.current;
    if (!manager?.joined) return;
    const next = !voiceMuted;
    manager.setMuted(next);
    setVoiceMuted(next);
    setVoicePresence((curr) => ({ ...curr, [clientIdRef.current]: { inVoice: true, muted: next } }));
  };

  const leaveVoice = () => {
    voiceManagerRef.current?.leave();
    setVoiceJoined(false);
    setVoiceMuted(false);
    setVoicePeers([]);
    setVoicePresence((curr) => ({ ...curr, [clientIdRef.current]: { inVoice: false, muted: false } }));
  };

  const handleAddTrackToParty = (track: Track) => {
    setPartyQueue((curr) => (curr.some((t) => t.id === track.id) ? curr : [...curr, track]));
    broadcast({ t: 'queue-add', track, name: nickname || 'Listener' });
    onToast(`${isHost ? 'Added' : 'Requested'} "${track.title}" in the room`);
  };

  const handlePlayInRoom = (track: Track) => {
    if (!isHost) {
      handleAddTrackToParty(track);
      return;
    }
    const nextQueue = partyQueue.some((t) => t.id === track.id) ? partyQueue : [track, ...partyQueue];
    setPartyQueue(nextQueue);
    partyQueueRef.current = nextQueue;
    setRoomTrack(track);
    onPlayTrack(track, nextQueue, { keepView: true, initialSeek: 0 });
    window.setTimeout(publishHostState, 350);
    sysMsg(`${nickname || 'Host'} is now playing "${track.title}" for everyone`);
    onToast(`Playing "${track.title}" for the whole room`);
  };

  const applyHostSeek = (nextTime: number) => {
    if (!isHost) return;
    if (!activeTrack || activeTrack.id !== nowTrack.id) {
      onPlayTrack(nowTrack, partyQueue, { keepView: true, initialSeek: nextTime });
      window.setTimeout(publishHostState, 350);
    } else {
      onSeek(nextTime);
      window.setTimeout(publishHostState, 120);
    }
  };

  return (
    <div className="page party-page">
      {showGate && (
        <div className="party-code-gate-overlay">
          <div className="party-code-gate-card">
            <div className="party-gate-header">
              <span className="party-live-badge">
                {gateMode === 'code' ? <><Lock size={13} /> JOIN ROOM {roomCode}</> : <><Radio size={13} /> LISTENING PARTY</>}
              </span>
              {profile?.name && (
              <button type="button" className="icon-button" aria-label="Close" onClick={() => setShowGate(false)}>
                <X size={18} />
              </button>
              )}
            </div>

            {gateMode === 'code' ? (
              <>
                <h2>Enter room code</h2>
                <p className="party-gate-sub">
                  <strong>{roomName}</strong> · share code <strong>{roomPin}</strong> with friends to listen together.
                </p>

                <form className="party-gate-form" onSubmit={handleGateSubmit}>
                  <label className="party-gate-field">
                    <span>Your name</span>
                    <input
                      value={gateName}
                      maxLength={24}
                      placeholder="Enter your name"
                      onChange={(e) => setGateName(e.target.value)}
                    />
                  </label>

                  <label className="party-gate-field">
                    <span>4-digit room code</span>
                    <input
                      className="party-pin-input"
                      value={gateCode}
                      placeholder={`e.g. ${roomPin}`}
                      autoFocus
                      maxLength={12}
                      onChange={(e) => {
                        setGateCode(e.target.value.toUpperCase());
                        setGateError('');
                      }}
                    />
                  </label>

                  <div className="party-gate-hint-row">
                    <span>Invited code: <strong>{roomPin}</strong></span>
                    <button
                      type="button"
                      className="pill-button outline-button small-pill"
                      onClick={() => { setGateCode(roomPin); setGateError(''); }}
                    >
                      <KeyRound size={13} /> Use {roomPin}
                    </button>
                  </div>

                  {gateError && <p className="party-gate-error">{gateError}</p>}

                  <button type="submit" className="pill-button accent-button party-gate-submit" disabled={joining}>
                    {joining ? <LoaderCircle size={16} className="spin" /> : <Unlock size={16} />}
                    {joining ? 'Joining...' : 'Enter & Listen Together'}
                  </button>

                  <button
                    type="button"
                    className="pill-button outline-button party-gate-submit"
                    onClick={() => { void enterRoomWithCode(roomPin, gateName, true); }}
                  >
                    <Crown size={15} /> I am the Host — Take Control
                  </button>
                </form>
              </>
            ) : (
              <>
                <h2>Listening Party</h2>
                <p className="party-gate-sub">
                  Jam together in perfect sync. Enter a friend&apos;s room code to jump straight in, or start your own room — your name shows in members + chat.
                </p>

                <div className="party-gate-form">
                  <form className="party-gate-form" onSubmit={(e) => {
                    e.preventDefault();
                    if (!gateCode.trim()) { setGateError('Enter your friend\'s Room Code.'); return; }
                    void persistProfile(gateName.trim() || nicknameRef.current || 'Friend', false, gatePin);
                    void enterRoomWithCode(gateCode, gateName, false);
                  }}>
                    <label className="party-gate-field">
                      <span>Enter 4-digit room code</span>
                      <input
                        className="party-pin-input"
                        value={gateCode}
                        placeholder="e.g. 8492"
                        maxLength={12}
                        autoFocus
                        onChange={(e) => { setGateCode(e.target.value.toUpperCase()); setGateError(''); }}
                      />
                    </label>
                    {gateError && <p className="party-gate-error">{gateError}</p>}
                    <button type="submit" className="pill-button outline-button party-gate-submit" disabled={joining}>
                      {joining ? <LoaderCircle size={16} className="spin" /> : <LogIn size={16} />}
                      Join Friend&apos;s Room
                    </button>
                  </form>

                  <div className="login-divider"><span>or log in / sign up</span></div>

                  <button type="button" className="pill-button outline-button party-gate-submit" onClick={() => {
                    const chosen = gateName.trim() || 'Host';
                    setNickname(chosen);
                    nicknameRef.current = chosen;
                    void persistProfile(chosen, false, gatePin);
                    handleCreateRoom();
                  }}>
                    <Plus size={16} /> Create New Room &amp; Become Host
                  </button>

                  {profile?.hasPin && !unlocked ? (
                    <form className="party-gate-form" onSubmit={(e) => { e.preventDefault(); void (async () => {
                      const ok = await verifyPin(profile, gatePin);
                      if (!ok) { setGateError('Wrong PIN — try again, or continue as guest below.'); return; }
                      setUnlocked(true);
                      setGateError('');
                      setNickname(profile.name);
                      nicknameRef.current = profile.name;
                      setGateName(profile.name);
                      setShowGate(false);
                    })(); }}>
                      <p className="party-gate-sub">Welcome back, <strong>{profile.name}</strong>. Enter your PIN to continue with this profile.</p>
                      <div className="party-gate-field"><span>Your PIN</span><PinInput value={gatePin} onChange={(v) => { setGatePin(v); setGateError(''); }} autoFocus ariaLabel="Party profile PIN" /></div>
                      {gateError && <p className="party-gate-error">{gateError}</p>}
                      <button type="submit" className="pill-button accent-button party-gate-submit"><Unlock size={16} /> Unlock & Enter</button>
                      <button type="button" className="pill-button outline-button party-gate-submit" onClick={continueAsGuest}><Users size={15} /> Continue as Guest instead</button>
                    </form>
                  ) : (<>
                  
                  <label className="party-gate-field">
                    <span>Your name</span>
                    <input
                      value={gateName}
                      maxLength={24}
                      placeholder="Enter your name"
                      onChange={(e) => setGateName(e.target.value)}
                    />
                  </label>

                  {!profile?.hasPin && (
                    <div className="party-gate-field"><span>4-digit PIN (optional profile lock)</span><PinInput value={gatePin} onChange={(v) => { setGatePin(v); setGateError(''); }} ariaLabel="Optional 4 digit PIN" /></div>
                  )}
                  <button type="button" className="pill-button accent-button party-gate-submit" onClick={() => {
                    const chosen = gateName.trim().slice(0, 24);
                    if (chosen.length < 2) { setGateError('Enter your name to sign up / log in (at least 2 letters) — or continue as guest below.'); return; }
                    if (gatePin && gatePin.length !== 4) { setGateError('PIN must be exactly 4 digits — or leave it empty.'); return; }
                    void persistProfile(chosen, false, gatePin).then(() => {
                      setNickname(chosen);
                      nicknameRef.current = chosen;
                      setUnlocked(true);
                      setGateError('');
                      try { sessionStorage.setItem(`mg-joined-${roomCode}`, '1'); sessionStorage.setItem('mg-last-room', roomCode); } catch { /* ignore */ }
                      setShowGate(false);
                      onToast(`Logged in as ${chosen} — your name now shows in the member list.`);
                    });
                  }}>
                    <LogIn size={15} /> Sign Up / Log In with this name
                  </button>
                  <button type="button" className="pill-button outline-button party-gate-submit" onClick={continueAsGuest}>
                    <Users size={15} /> Continue as Guest
                  </button>
                  
                  </>)}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <div className="party-profile-bar">
        <span className="party-profile-avatar" style={{ background: avatarColorFor(nickname || profile?.name || 'You') }}>{(nickname || profile?.name || 'Y')[0].toUpperCase()}</span>
        <div className="party-profile-meta">
          <strong>{nickname || profile?.name || 'Not logged in'}</strong>
          <small>{profile?.guest ? 'Guest profile — sign up to keep this name with a PIN' : profile?.email ? `Gmail: ${profile.email} — verified` : profile?.name ? 'Logged in — your name shows in members + chat' : 'Log in / sign up so members see your name'}</small>
        </div>
        <span className={`party-profile-badge ${profile?.guest ? 'is-guest' : ''}`}>{profile?.guest ? 'GUEST' : profile?.name ? 'PROFILE' : 'NO LOGIN'}</span>
        <button type="button" className="pill-button outline-button small-pill" onClick={() => { setGateMode('welcome'); setGateError(''); setShowGate(true); }}><LogIn size={13} /> {profile?.name ? 'Edit profile' : 'Log in / Sign up'}</button>
        {profile?.name && (
          <button type="button" className="pill-button outline-button small-pill party-profile-logout" onClick={() => { clearProfile(); setProfile(null); setUnlocked(false); setGateMode('welcome'); setGateError(''); setShowGate(true); onToast('Logged out — log in again or continue as guest.'); }}>
            Log out
          </button>
        )}
      </div>

      <div className="party-top-bar party-join-hero">
        <div className="party-join-hero-copy"><h2>Join a room</h2><p>Type the 4-digit code your friend sent you — no scrolling, no hunting for tabs.</p></div>
        <label className="party-inline-field">
          <span>Your Name</span>
          <input value={nickname} maxLength={24} onChange={(e) => setNickname(e.target.value)} />
        </label>
        <form className="party-join-form" onSubmit={handleJoinForm}>
          <KeyRound size={15} />
          <input
            placeholder={`Friend's Room Code (e.g. ${roomPin})`}
            value={joinCodeInput}
            onChange={(e) => setJoinCodeInput(e.target.value)}
          />
          <button type="submit" className="pill-button accent-button small-pill">
            <LogIn size={13} /> Join
          </button>
        </form>
        <button
          type="button"
          className={`pill-button small-pill ${autoSync ? 'accent-button' : 'outline-button'}`}
          onClick={() => setAutoSync((v) => !v)}
        >
          <Sparkles size={14} /> {autoSync ? 'Auto-Sync On' : 'Auto-Sync Off'}
        </button>
      </div>

      <header className="party-hero">
        <div className="party-hero-left">
          <div className="party-badges-wrap">
            <span className="party-live-badge"><span className="live-dot" /><Radio size={13} /> LIVE ROOM · {roomCode}</span>
            <button type="button" className="party-code-pill" onClick={() => { void handleCopyPin(); }} title="Click to copy Room Code">
              <KeyRound size={13} />
              <span>ROOM CODE: <strong>{roomPin}</strong></span>
              {copiedPin ? <Check size={13} /> : <Copy size={13} />}
            </button>
            <span className={`party-role-chip ${isHost ? 'is-host' : ''}`}>
              {isHost ? <><Crown size={12} /> HOST · YOU CONTROL PLAYBACK</> : <><Headphones size={12} /> LISTENING WITH THE HOST</>}
            </span>
            <span className={`party-conn-pill ${connStatus}`}>
              {connStatus === 'online' ? <Wifi size={12} /> : connStatus === 'local' ? <WifiOff size={12} /> : <LoaderCircle size={12} className="spin" />}
              {connStatus === 'online' ? 'Realtime Connected' : connStatus === 'local' ? 'Local Mode (Same Device)' : 'Connecting...'}
            </span>
          </div>

          <input
            className="party-room-title-input"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            aria-label="Room name"
          />

          <div className="party-listeners-row">
            <div className="party-avatar-stack">
              {members.slice(0, 6).map((m) => (
                <span
                  key={m.senderId}
                  className="party-avatar"
                  style={{ background: m.role === 'host' ? '#c52b45' : '#0e7490' }}
                  title={`${m.name}${m.role === 'host' ? ' (Host)' : ''}`}
                >
                  {(m.name || 'U')[0].toUpperCase()}
                </span>
              ))}
              <span className="party-avatar" style={{ background: '#7e22ce' }}>{(nickname || 'H')[0].toUpperCase()}</span>
            </div>
            <span>
              {Math.max(1, members.length + 1)} in the room
              {isHost ? ' · You are the host' : hostLive ? ' · Host is live' : ' · Waiting for host'}
            </span>
          </div>

          {!isHost && !hostLive && (
            <div className="party-waiting-banner">
              <LoaderCircle size={14} className="spin" />
              Waiting for the host to start playback — you will sync automatically the moment they press play.
            </div>
          )}
        </div>

        <div className="party-hero-actions">
          <button type="button" className="pill-button accent-button" onClick={() => { void handleCopyInvite(); }}>
            {copiedLink ? <Check size={15} /> : <Link2 size={15} />}
            {copiedLink ? `Link Copied (Code: ${roomPin})` : 'Copy Invite Link'}
          </button>
          <button type="button" className="pill-button outline-button" onClick={() => { void handleCopyPin(); }}>
            {copiedPin ? <Check size={15} /> : <KeyRound size={15} />}
            {copiedPin ? `Code ${roomPin} Copied` : `Copy Code (${roomPin})`}
          </button>
          <button type="button" className="pill-button outline-button" onClick={() => { setGateMode('code'); setGateCode(''); setGateError(''); setShowGate(true); }}>
            <Unlock size={15} /> Enter Room Code
          </button>
          <button type="button" className="pill-button outline-button" onClick={handleBroadcastSync}>
            <RefreshCw size={15} /> {isHost ? 'Sync Everyone' : 'Sync Me'}
          </button>
          <button type="button" className="pill-button outline-button" onClick={handleCreateRoom}>
            <Plus size={15} /> New Room
          </button>
        </div>
      </header>

      <div className="party-voice-bar">
        {!voiceJoined ? (
          <button type="button" className="pill-button accent-button small-pill" onClick={() => { void joinVoice(); }}>
            <Mic size={15} /> Join Voice
          </button>
        ) : (
          <>
            <span className="party-voice-live"><span className="live-dot" /> Voice live{voicePeers.length > 1 ? ` · ${voicePeers.length - 1} other${voicePeers.length > 2 ? 's' : ''} here` : ''}</span>
            <button type="button" className={`pill-button small-pill ${voiceMuted ? 'outline-button' : 'accent-button'}`} onClick={toggleVoiceMute}>
              {voiceMuted ? <MicOff size={15} /> : <Mic size={15} />} {voiceMuted ? 'Unmute' : 'Mute'}
            </button>
            <button type="button" className="pill-button outline-button small-pill party-voice-leave" onClick={leaveVoice}>
              <PhoneOff size={15} /> Leave Voice
            </button>
          </>
        )}
        <span className="party-voice-hint">Headphones recommended — কথা বলার সময় গানের echo কমে।</span>
      </div>
      {voiceJoined && voicePeers.length > 0 && (
        <div className="party-voice-chips">
          {voicePeers.map((peer) => (
            <span key={peer.id} className={`party-voice-chip ${peer.speaking ? 'is-speaking' : ''} ${peer.muted ? 'is-muted' : ''}`}>
              <span className="party-voice-chip-avatar" style={{ background: avatarColorFor(peer.name) }}>{(peer.name || 'U')[0].toUpperCase()}</span>
              <span className="party-voice-chip-name">{peer.id === clientIdRef.current ? `${peer.name} (You)` : peer.name}</span>
              {peer.muted ? <MicOff size={13} /> : <Mic size={13} />}
            </span>
          ))}
        </div>
      )}

      <div className="party-grid">
        <div className="party-left-col">
          <section className="shelf party-stage-card">
            <div className="party-now-playing">
              <img
                src={nowTrack.image || defaultCover}
                alt=""
                className={`party-vinyl-art ${playing && activeTrack?.id === nowTrack.id ? 'is-spinning' : ''}`}
                onError={(e) => { e.currentTarget.src = defaultCover; }}
              />
              <div className="party-stage-meta">
                <span className="overline accent-text">
                  {playing && activeTrack?.id === nowTrack.id && <span className="eq-bars"><i /><i /><i /><i /></span>}
                  {isHost ? 'YOU ARE PLAYING FOR THE ROOM' : hostLive ? 'SYNCED WITH THE HOST' : 'ROOM PREVIEW'}
                </span>
                <h2>{nowTrack.title}</h2>
                <p>{nowTrack.artist}</p>

                <div className="party-stage-scrubber">
                  <input
                    type="range"
                    min={0}
                    max={effectiveDuration}
                    step={0.5}
                    value={scrubPreview ?? Math.min(effectiveDuration, displayTime)}
                    style={{ '--progress': `${scrubPreview !== null ? Math.min(100, (scrubPreview / effectiveDuration) * 100).toFixed(1) : progressPct}%` } as React.CSSProperties}
                    aria-label="Room synced seek bar"
                    disabled={!isHost}
                    onPointerDown={(e) => {
                      scrubbingRef.current = true;
                      setScrubPreview(Number(e.currentTarget.value));
                    }}
                    onInput={(e) => {
                      if (scrubbingRef.current) setScrubPreview(Number(e.currentTarget.value));
                    }}
                    onChange={(e) => {
                      if (!scrubbingRef.current) applyHostSeek(Number(e.target.value));
                    }}
                    onPointerUp={(e) => {
                      const nextTime = Number(e.currentTarget.value);
                      scrubbingRef.current = false;
                      setScrubPreview(null);
                      applyHostSeek(nextTime);
                    }}
                    onKeyUp={(e) => {
                      if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
                        const nextTime = Number(e.currentTarget.value);
                        scrubbingRef.current = false;
                        setScrubPreview(null);
                        applyHostSeek(nextTime);
                      }
                    }}
                  />
                  <div className="party-scrubber-times">
                    <span>{Math.floor(displayTime / 60)}:{String(Math.floor(displayTime % 60)).padStart(2, '0')}</span>
                    <span>{Math.floor(effectiveDuration / 60)}:{String(Math.floor(effectiveDuration % 60)).padStart(2, '0')}</span>
                  </div>
                </div>

                <div className="party-stage-controls">
                  {isHost ? (
                    <button
                      type="button"
                      className="pill-button accent-button small-pill"
                      onClick={() => {
                        if (!activeTrack || activeTrack.id !== nowTrack.id) {
                          onPlayTrack(nowTrack, partyQueue, { keepView: true, initialSeek: 0 });
                          window.setTimeout(publishHostState, 350);
                        } else {
                          onTogglePlay();
                          window.setTimeout(publishHostState, 120);
                        }
                      }}
                    >
                      {playing && activeTrack?.id === nowTrack.id ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
                      {playing && activeTrack?.id === nowTrack.id ? 'Pause Room' : 'Play for Room'}
                    </button>
                  ) : (
                    <button type="button" className="pill-button light-button small-pill" onClick={() => { if (!activeTrack) onPlayTrack(nowTrack, partyQueue, { keepView: true, initialSeek: sharedUrlSnapshot.current.time || 0 }); else onTogglePlay(); }}>
                      {playing && activeTrack?.id === nowTrack.id ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
                      {playing && activeTrack?.id === nowTrack.id ? 'Listening Along' : 'Start Listening Along'}
                    </button>
                  )}
                  <button type="button" className="pill-button outline-button small-pill" onClick={handleBroadcastSync}>
                    <Volume2 size={14} /> {isHost ? `Push My Position (${Math.floor(currentTime / 60)}:${String(Math.floor(currentTime % 60)).padStart(2, '0')})` : 'Re-Sync Me'}
                  </button>
                </div>
              </div>
            </div>
            <div className="party-reaction-bar">
              {['🔥', '❤️', '🎧', '✨', '🚀', '👏'].map((emo) => (
                <button key={emo} type="button" className="party-reaction-btn" onClick={() => handleSendReaction(emo)}>
                  {emo}
                </button>
              ))}
            </div>
          </section>

          <section className="shelf">
            <div className="shelf-heading">
              <div><h2>Shared Party Queue ({partyQueue.length})</h2></div>
              <span className="connection-pill">
                <Music2 size={12} /> {isHost ? 'You play songs for everyone' : 'Requests go to the host'}
              </span>
            </div>
            <div className="search-field party-song-search">
              <Search size={18} />
              <input
                placeholder="Search a song to play or request in the room..."
                value={songQuery}
                onChange={(e) => setSongQuery(e.target.value)}
              />
              {searchingSongs && <LoaderCircle size={16} className="spin" />}
              {songQuery && <button type="button" className="icon-button" onClick={() => setSongQuery('')}><X size={16} /></button>}
            </div>
            {songResults.length > 0 && (
              <div className="party-search-results">
                {songResults.map((track) => (
                  <div key={track.id} className="party-track-item">
                    <img src={track.image || defaultCover} alt="" onError={(e) => { e.currentTarget.src = defaultCover; }} />
                    <div>
                      <strong>{track.title}</strong>
                      <small>{track.artist}</small>
                    </div>
                    <button type="button" className="pill-button outline-button small-pill" onClick={() => handleAddTrackToParty(track)}>
                      <Plus size={14} /> {isHost ? 'Add' : 'Request'}
                    </button>
                    <button
                      type="button"
                      className={`pill-button small-pill ${isHost ? 'accent-button' : 'outline-button'}`}
                      onClick={() => handlePlayInRoom(track)}
                    >
                      {isHost ? <Play size={14} fill="currentColor" /> : <Send size={13} />}
                      {isHost ? 'Play in Room' : 'Request Now'}
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="party-queue-list">
              {partyQueue.map((track, idx) => {
                const isCurrent = nowTrack.id === track.id;
                return (
                  <div key={`${track.id}-${idx}`} className={`party-track-item ${isCurrent ? 'active' : ''}`}>
                    <span className="party-track-num">
                      {isCurrent && playing && activeTrack?.id === track.id
                        ? <span className="eq-bars"><i /><i /><i /><i /></span>
                        : idx + 1}
                    </span>
                    <img src={track.image || defaultCover} alt="" onError={(e) => { e.currentTarget.src = defaultCover; }} />
                    <div>
                      <strong>{track.title}</strong>
                      <small>{track.artist}</small>
                    </div>
                    <button
                      type="button"
                      className={`pill-button small-pill ${isCurrent && playing ? 'accent-button' : 'outline-button'}`}
                      onClick={() => handlePlayInRoom(track)}
                    >
                      {isCurrent && playing && activeTrack?.id === track.id
                        ? <><Pause size={13} fill="currentColor" /> {isHost ? 'Playing' : 'Listening'}</>
                        : isHost
                          ? <><Play size={13} fill="currentColor" /> Play in Room</>
                          : <><Send size={12} /> Request</>}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <section className="shelf party-chat-card">
          <div className="shelf-heading">
            <div><h2><MessageCircle size={16} /> Live Room Chat</h2></div>
            <span className="connection-pill"><Users size={13} /> {roomCode} · Code {roomPin}</span>
          </div>
          <div className="party-members">
            <div className="party-members-head"><Users size={13} /> Members in the room · {members.length + 1} · everyone&apos;s name shows here</div>
            {[{ senderId: clientIdRef.current, name: nickname || 'You', role: isHost ? 'host' as const : 'listener' as const }, ...members].map((m) => {
              const speaking = voicePeers.some((peer) => peer.id === m.senderId && peer.speaking);
              const presence = voicePresence[m.senderId];
              const isSelf = m.senderId === clientIdRef.current;
              return (
                <div key={m.senderId} className={`party-member-row ${speaking ? 'is-speaking' : ''}`}>
                  <span className={`party-member-avatar ${speaking ? 'is-speaking' : ''}`} style={{ background: avatarColorFor(m.name) }}>{(m.name || 'U')[0].toUpperCase()}</span>
                  <span className="party-member-name">{m.name}{isSelf ? ' (You)' : ''}</span>
                  {m.role === 'host' && <span className="party-member-host"><Crown size={11} /> Host</span>}
                  {presence?.inVoice && (presence.muted
                    ? <span className="party-member-mic is-muted"><MicOff size={13} /></span>
                    : <span className="party-member-mic"><Mic size={13} /></span>)}
                </div>
              );
            })}
          </div>
          <div className="party-chat-messages">
            {messages.map((m, idx) => {
              const prev = messages[idx - 1];
              const grouped = m.kind !== 'system' && prev && prev.kind !== 'system' && prev.sender === m.sender;
              let hue = 340;
              for (let i = 0; i < m.sender.length; i++) hue = (hue * 31 + m.sender.charCodeAt(i)) % 360;
              const senderColor = `hsl(${(330 + (hue % 100)) % 360}, 72%, 72%)`;
              return (
                <div key={m.id} className={`party-chat-bubble ${m.kind === 'system' ? 'is-system' : m.sender === (nickname || 'You') ? 'is-self' : ''} ${grouped ? 'grouped' : ''}`}>
                  {!grouped && m.kind !== 'system' && (
                    <div className="party-chat-head">
                      <span className="party-chat-avatar" style={{ color: senderColor, borderColor: `${senderColor}66` }}>{(m.sender || 'U')[0].toUpperCase()}</span>
                      <span className="party-chat-sender" style={{ color: senderColor }}>{m.sender}</span>
                      <span className="party-chat-time">{m.time}</span>
                    </div>
                  )}
                  <div className="party-chat-row">
                    <p>{m.text}</p>
                    {grouped && <span className="party-chat-time">{m.time}</span>}
                  </div>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>
          <form className="party-chat-input-row" onSubmit={handleSendMessage}>
            <input
              placeholder="Message friends in the room..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <button type="submit" className="pill-button accent-button small-pill" aria-label="Send message">
              <Send size={15} />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

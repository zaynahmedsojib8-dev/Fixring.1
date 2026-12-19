/**
 * Discord-style voice channels for Listening Party, using WebRTC mesh
 * peer connections. Signaling (offer/answer/ICE) rides the existing party
 * MQTT bus, so voice works wherever party sync works — no extra server.
 *
 * Audio notes:
 * - Mic is captured with echoCancellation + noiseSuppression +
 *   autoGainControl so room music leaking from speakers is reduced as
 *   much as the platform allows (headphones still sound best).
 * - Remote voices play through WebAudio (also gives us per-peer level
 *   metering for the Discord-like "speaking" ring).
 * - Mute toggles the mic track's enabled flag (no silent packets needed)
 *   and is broadcast so others see the muted icon.
 */

import type { PartyEvent } from './partySync';

export type VoicePeerInfo = {
  id: string;
  name: string;
  muted: boolean;
  speaking: boolean;
  connected: boolean;
};

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

const SPEAKING_RMS = 0.02;
const LEVEL_INTERVAL_MS = 150;

export class PartyVoiceManager {
  private pcs = new Map<string, RTCPeerConnection>();
  private names = new Map<string, string>();
  private mutedByPeer = new Map<string, boolean>();
  private pendingIce = new Map<string, RTCIceCandidateInit[]>();
  private analysers = new Map<string, AnalyserNode>();
  private ctx: AudioContext | null = null;
  private localStream: MediaStream | null = null;
  private levelTimer: number | null = null;
  private speakingNow = new Set<string>();
  private selfName = '';
  private scratch = new Float32Array(512);

  joined = false;
  muted = false;

  onPeers: ((peers: VoicePeerInfo[]) => void) | null = null;
  onError: ((message: string) => void) | null = null;

  constructor(
    private selfId: string,
    private send: (event: PartyEvent) => void,
  ) {}

  private ensureCtx(): AudioContext {
    if (!this.ctx) {
      const Ctor = window.AudioContext
        || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  /** Route a stream through an analyser; gain 1 = audible, 0 = meter-only (own mic). */
  private meter(stream: MediaStream, gainValue: number): AnalyserNode {
    const ctx = this.ensureCtx();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    const gain = ctx.createGain();
    gain.gain.value = gainValue;
    source.connect(analyser);
    analyser.connect(gain);
    gain.connect(ctx.destination);
    return analyser;
  }

  private emit() {
    if (!this.joined && this.pcs.size === 0) {
      this.onPeers?.([]);
      return;
    }
    const peers: VoicePeerInfo[] = [{
      id: this.selfId,
      name: this.selfName || 'You',
      muted: this.muted,
      speaking: this.speakingNow.has(this.selfId),
      connected: true,
    }];
    for (const [id, pc] of this.pcs) {
      peers.push({
        id,
        name: this.names.get(id) || 'Listener',
        muted: this.mutedByPeer.get(id) ?? false,
        speaking: this.speakingNow.has(id),
        connected: pc.connectionState === 'connected' || pc.connectionState === 'connecting',
      });
    }
    this.onPeers?.(peers);
  }

  private startLevelMeter() {
    this.stopLevelMeter();
    this.levelTimer = window.setInterval(() => {
      let changed = false;
      for (const [id, analyser] of this.analysers) {
        analyser.getFloatTimeDomainData(this.scratch);
        let sum = 0;
        for (let i = 0; i < this.scratch.length; i += 1) sum += this.scratch[i] * this.scratch[i];
        const rms = Math.sqrt(sum / this.scratch.length);
        const was = this.speakingNow.has(id);
        const is = rms > SPEAKING_RMS;
        if (is !== was) {
          changed = true;
          if (is) this.speakingNow.add(id); else this.speakingNow.delete(id);
        }
      }
      if (changed) this.emit();
    }, LEVEL_INTERVAL_MS);
  }

  private stopLevelMeter() {
    if (this.levelTimer !== null) {
      window.clearInterval(this.levelTimer);
      this.levelTimer = null;
    }
  }

  private createPc(id: string): RTCPeerConnection {
    const existing = this.pcs.get(id);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pcs.set(id, pc);
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.send({ t: 'voice-ice', to: id, candidate: JSON.stringify(ev.candidate.toJSON()) });
      }
    };
    pc.ontrack = (ev) => {
      const stream = ev.streams[0] || new MediaStream([ev.track]);
      if (!this.analysers.has(id)) {
        try {
          this.analysers.set(id, this.meter(stream, 1));
        } catch { /* audio context unavailable */ }
      }
      this.emit();
    };
    pc.onconnectionstatechange = () => this.emit();
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        try { pc.addTrack(track, this.localStream); } catch { /* ignore */ }
      }
    }
    return pc;
  }

  private async startOffer(id: string) {
    try {
      const pc = this.createPc(id);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (pc.localDescription) {
        this.send({ t: 'voice-offer', to: id, sdp: JSON.stringify(pc.localDescription) });
      }
    } catch { /* negotiation failed; user can rejoin voice */ }
  }

  private flushIce(id: string) {
    const pc = this.pcs.get(id);
    const queued = this.pendingIce.get(id);
    if (!pc || !queued?.length) return;
    this.pendingIce.delete(id);
    for (const candidate of queued) {
      void pc.addIceCandidate(candidate).catch(() => {});
    }
  }

  async join(name: string, peers: { id: string; name: string }[]) {
    if (this.joined) return;
    this.selfName = name;

    // Android: make sure RECORD_AUDIO is granted before getUserMedia,
    // otherwise the WebView mic prompt never appears.
    try {
      const cap = (window as unknown as {
        Capacitor?: { Plugins?: { MicPermission?: { request: () => Promise<unknown> } } };
      }).Capacitor;
      if (cap?.Plugins?.MicPermission?.request) {
        await cap.Plugins.MicPermission.request();
      }
    } catch {
      this.onError?.('Microphone permission denied — phone settings থেকে Mic allow করুন।');
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
          sampleRate: 48000,
        },
        video: false,
      });
    } catch {
      this.onError?.('Mic চালু করা যায়নি — mic permission দিন।');
      return;
    }

    this.localStream = stream;
    this.joined = true;
    this.muted = false;
    try {
      this.analysers.set(this.selfId, this.meter(stream, 0));
    } catch { /* meter optional */ }
    this.send({ t: 'voice-join', name });
    // Deterministic initiator (lower client id offers) avoids offer glare.
    for (const peer of peers) {
      if (peer.id === this.selfId) continue;
      this.names.set(peer.id, peer.name);
      if (this.selfId < peer.id) void this.startOffer(peer.id);
    }
    this.startLevelMeter();
    this.emit();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
    if (muted) this.speakingNow.delete(this.selfId);
    this.send({ t: 'voice-state', muted });
    this.emit();
  }

  handleSignal(event: PartyEvent, senderId: string) {
    if (senderId === this.selfId) return;
    void (async () => {
      try {
        switch (event.t) {
          case 'voice-join': {
            this.names.set(senderId, event.name);
            if (this.joined && this.selfId < senderId) await this.startOffer(senderId);
            else if (this.joined) this.createPc(senderId);
            this.emit();
            break;
          }
          case 'voice-leave': {
            this.teardown(senderId);
            break;
          }
          case 'voice-offer': {
            if (event.to !== this.selfId || !this.joined) return;
            const pc = this.createPc(senderId);
            await pc.setRemoteDescription(JSON.parse(event.sdp) as RTCSessionDescriptionInit);
            this.flushIce(senderId);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (pc.localDescription) {
              this.send({ t: 'voice-answer', to: senderId, sdp: JSON.stringify(pc.localDescription) });
            }
            this.emit();
            break;
          }
          case 'voice-answer': {
            if (event.to !== this.selfId) return;
            const pc = this.pcs.get(senderId);
            if (!pc) return;
            await pc.setRemoteDescription(JSON.parse(event.sdp) as RTCSessionDescriptionInit);
            this.flushIce(senderId);
            this.emit();
            break;
          }
          case 'voice-ice': {
            if (event.to !== this.selfId) return;
            const candidate = JSON.parse(event.candidate) as RTCIceCandidateInit;
            const pc = this.pcs.get(senderId);
            if (pc && pc.remoteDescription) {
              await pc.addIceCandidate(candidate).catch(() => {});
            } else {
              const queued = this.pendingIce.get(senderId) || [];
              queued.push(candidate);
              this.pendingIce.set(senderId, queued);
            }
            break;
          }
          case 'voice-state': {
            this.mutedByPeer.set(senderId, event.muted);
            this.emit();
            break;
          }
          default:
            break;
        }
      } catch { /* signaling hiccup; peer can rejoin voice */ }
    })();
  }

  private teardown(id: string) {
    const pc = this.pcs.get(id);
    if (pc) {
      try { pc.close(); } catch { /* ignore */ }
      this.pcs.delete(id);
    }
    const analyser = this.analysers.get(id);
    if (analyser) {
      try { analyser.disconnect(); } catch { /* ignore */ }
      this.analysers.delete(id);
    }
    this.names.delete(id);
    this.mutedByPeer.delete(id);
    this.pendingIce.delete(id);
    this.speakingNow.delete(id);
    this.emit();
  }

  leave() {
    if (!this.joined && this.pcs.size === 0) return;
    this.send({ t: 'voice-leave', name: this.selfName || 'You' });
    for (const id of Array.from(this.pcs.keys())) this.teardown(id);
    this.stopLevelMeter();
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        try { track.stop(); } catch { /* ignore */ }
      }
      this.localStream = null;
    }
    const selfAnalyser = this.analysers.get(this.selfId);
    if (selfAnalyser) {
      try { selfAnalyser.disconnect(); } catch { /* ignore */ }
      this.analysers.delete(this.selfId);
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.joined = false;
    this.muted = false;
    this.speakingNow.clear();
    this.onPeers?.([]);
  }
}

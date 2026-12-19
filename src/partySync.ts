import type { Track } from './data';
import { apiUrl } from './apiBase';

export type PartyEvent =
  | { t: 'hello'; name: string; role: 'host' | 'listener' }
  | { t: 'bye'; name: string }
  | { t: 'host-claim'; name: string }
  | { t: 'state'; seq: number; track: Track | null; pos: number; playing: boolean; queue: Track[]; hostName: string }
  | { t: 'chat'; id: string; name: string; text: string; time: string }
  | { t: 'queue-add'; track: Track; name: string }
  | { t: 'reaction'; emoji: string; name: string }
  | { t: 'request-sync'; name: string }
  | { t: 'voice-join'; name: string }
  | { t: 'voice-leave'; name: string }
  | { t: 'voice-offer'; to: string; sdp: string }
  | { t: 'voice-answer'; to: string; sdp: string }
  | { t: 'voice-ice'; to: string; candidate: string }
  | { t: 'voice-state'; muted: boolean };

export type PartyEnvelope = { senderId: string; ts: number; event: PartyEvent };

export type PartyStatus = 'connecting' | 'online' | 'local';

const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://test.mosquitto.org:8081/',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://mqtt.eclipseprojects.io/mqtt',
];

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function varInt(n: number): number[] {
  const out: number[] = [];
  let value = n;
  do {
    let digit = value % 128;
    value = Math.floor(value / 128);
    if (value > 0) digit |= 128;
    out.push(digit);
  } while (value > 0);
  return out;
}

function mqttStr(text: string): number[] {
  const bytes = encoder.encode(text);
  return [(bytes.length >> 8) & 0xff, bytes.length & 0xff, ...Array.from(bytes)];
}

function packet(type: number, flags: number, body: number[]): Uint8Array {
  return new Uint8Array([(type << 4) | flags, ...varInt(body.length), ...body]);
}

function buildPublish(topic: string, payload: Uint8Array): Uint8Array {
  return packet(3, 0, [...mqttStr(topic), ...Array.from(payload)]);
}

export class PartySyncBus {
  private ws: WebSocket | null = null;
  private brokerIdx = 0;
  private retryTimer: number | null = null;
  private pingTimer: number | null = null;
  private topic: string;
  private clientId: string;
  private closed = false;
  private everConnected = false;
  private retryAttempts = 0;
  private outbox: Uint8Array[] = [];

  status: PartyStatus = 'connecting';
  onStatus: ((status: PartyStatus) => void) | null = null;
  onEvent: ((event: PartyEvent, senderId: string) => void) | null = null;
  onConnected: (() => void) | null = null;

  constructor(roomCode: string, clientId: string) {
    this.topic = `mg/party/v2/${encodeURIComponent(roomCode)}`;
    this.clientId = clientId;
  }

  start() {
    this.open();
  }

  publish(event: PartyEvent) {
    const payload = encoder.encode(JSON.stringify({ senderId: this.clientId, ts: Date.now(), event } satisfies PartyEnvelope));
    const packet = buildPublish(this.topic, payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(packet);
    } else {
      // Buffer while disconnected and flush on reconnect so no chat/state event is ever lost
      this.outbox.push(packet);
      if (this.outbox.length > 24) this.outbox.splice(0, this.outbox.length - 24);
    }
  }

  dispose() {
    this.closed = true;
    if (this.retryTimer !== null) window.clearTimeout(this.retryTimer);
    this.stopPing();
    try { this.ws?.close(); } catch { /* ignore */ }
    this.ws = null;
  }

  private setStatus(next: PartyStatus) {
    if (this.status !== next) {
      this.status = next;
      this.onStatus?.(next);
    }
  }

  private send(bytes: Uint8Array) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(bytes);
    }
  }

  private startPing() {
    this.stopPing();
    this.pingTimer = window.setInterval(() => this.send(new Uint8Array([0xc0, 0x00])), 25000);
  }

  private stopPing() {
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  private scheduleRetry() {
    if (this.closed || this.retryTimer !== null) return;
    this.retryAttempts += 1;
    const backoff = Math.min(10000, 900 * Math.pow(1.7, Math.min(this.retryAttempts, 8)));
    const jitter = Math.random() * 900;
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = null;
      this.open();
    }, backoff + jitter);
  }

  private open() {
    if (this.closed) return;
    const url = BROKERS[this.brokerIdx % BROKERS.length];
    this.setStatus(this.everConnected ? 'local' : 'connecting');

    let ws: WebSocket;
    try {
      ws = new WebSocket(url, 'mqtt');
    } catch {
      this.brokerIdx += 1;
      this.scheduleRetry();
      return;
    }
    ws.binaryType = 'arraybuffer';

    const failTimer = window.setTimeout(() => {
      if (ws.readyState !== WebSocket.OPEN) {
        try { ws.close(); } catch { /* ignore */ }
      }
    }, 4500);

    ws.onopen = () => {
      window.clearTimeout(failTimer);
      ws.send(packet(1, 0, [0, 4, 77, 81, 84, 84, 4, 2, 0, 60, ...mqttStr(this.clientId)]));
    };

    ws.onmessage = (event) => {
      if (!(event.data instanceof ArrayBuffer)) return;
      this.handleFrame(new Uint8Array(event.data));
    };

    ws.onerror = () => { /* close handler retries */ };

    ws.onclose = () => {
      window.clearTimeout(failTimer);
      if (this.ws === ws) this.ws = null;
      this.stopPing();
      if (!this.closed) {
        this.brokerIdx += 1;
        this.setStatus('connecting');
        this.scheduleRetry();
      }
    };

    this.ws = ws;
  }

  private handleFrame(buf: Uint8Array) {
    let offset = 0;
    while (offset < buf.length) {
      const first = buf[offset];
      const type = first >> 4;
      const flags = first & 0x0f;
      let multiplier = 1;
      let length = 0;
      let i = offset + 1;
      while (i < buf.length) {
        const digit = buf[i++];
        length += (digit & 0x7f) * multiplier;
        multiplier *= 128;
        if ((digit & 0x80) === 0) break;
      }
      const body = buf.subarray(i, i + length);
      offset = i + length;

      if (type === 2) {
        if (body.length >= 2 && body[1] === 0) {
          this.everConnected = true;
          this.retryAttempts = 0;
          this.setStatus('online');
          this.send(packet(8, 2, [0, 1, ...mqttStr(this.topic), 0]));
          this.startPing();
          // Flush anything buffered while disconnected
          for (const pending of this.outbox) this.send(pending);
          this.outbox = [];
          this.onConnected?.();
        } else {
          try { this.ws?.close(); } catch { /* ignore */ }
        }
      } else if (type === 3) {
        const qos = (flags >> 1) & 0x03;
        if (body.length < 2) continue;
        const topicLen = (body[0] << 8) | body[1];
        const payloadStart = 2 + topicLen + (qos > 0 ? 2 : 0);
        if (payloadStart > body.length) continue;
        try {
          const parsed = JSON.parse(decoder.decode(body.subarray(payloadStart))) as PartyEnvelope | null;
          if (parsed?.event && typeof parsed.senderId === 'string' && parsed.senderId !== this.clientId) {
            this.onEvent?.(parsed.event, parsed.senderId);
          }
        } catch { /* ignore malformed payload */ }
      }
    }
  }
}

export class LocalPartyRelay {
  private channel: BroadcastChannel | null = null;
  private clientId: string;
  onEvent: ((event: PartyEvent, senderId: string) => void) | null = null;

  constructor(roomCode: string, clientId: string) {
    this.clientId = clientId;
    if (typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(`mg-party-relay-${roomCode}`);
    this.channel.onmessage = (message: MessageEvent<PartyEnvelope>) => {
      const data = message.data;
      if (data?.event && data.senderId && data.senderId !== this.clientId) {
        this.onEvent?.(data.event, data.senderId);
      }
    };
  }

  publish(event: PartyEvent) {
    this.channel?.postMessage({ senderId: this.clientId, ts: Date.now(), event } satisfies PartyEnvelope);
  }

  dispose() {
    try { this.channel?.close(); } catch { /* ignore */ }
    this.channel = null;
  }
}

type RestRoomState = {
  roomName?: string;
  activeTrack?: Track | null;
  currentTime?: number;
  playing?: boolean;
  updatedAt?: number;
  trackUpdatedAt?: number;
  senderId?: string;
  members?: string[];
  queue?: Track[];
  messages?: { id: string; sender: string; text: string; time: string; kind?: 'chat' | 'system' }[];
};

export class PartyRestRelay {
  private roomCode: string;
  private clientId: string;
  private timer: number | null = null;
  private lastStamp = 0;
  private seenChat = new Set<string>();
  private closed = false;

  onEvent: ((event: PartyEvent, senderId: string) => void) | null = null;

  constructor(roomCode: string, clientId: string) {
    this.roomCode = roomCode;
    this.clientId = clientId;
  }

  start(pollMs = 1200) {
    void this.poll();
    this.timer = window.setInterval(() => void this.poll(), pollMs);
  }

  publish(event: PartyEvent) {
    const payload: Record<string, unknown> = {
      senderId: this.clientId,
      memberName: 'name' in event ? event.name : undefined,
    };
    if (event.t === 'state') {
      payload.activeTrack = event.track;
      payload.currentTime = event.pos;
      payload.playing = event.playing;
      payload.trackUpdatedAt = Date.now();
      payload.queue = event.queue;
    } else if (event.t === 'chat') {
      payload.chatMessage = { id: event.id, sender: event.name, text: event.text, time: event.time, kind: 'chat' };
    } else if (event.t === 'queue-add') {
      payload.addTrack = event.track;
      payload.chatMessage = {
        id: `q-${Date.now()}-${event.track.id}`,
        sender: 'System',
        text: `${event.name} added "${event.track.title}" to the room queue`,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        kind: 'system',
      };
    }
    fetch(apiUrl(`/api/fullmusic/party?room=${encodeURIComponent(this.roomCode)}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {});
  }

  private async poll() {
    if (this.closed) return;
    try {
      const res = await fetch(apiUrl(`/api/fullmusic/party?room=${encodeURIComponent(this.roomCode)}`));
      if (!res.ok) return;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return;
      const data = (await res.json()) as { room?: RestRoomState | null };
      const room = data?.room;
      if (!room) return;

      const stamp = room.trackUpdatedAt || room.updatedAt || 0;
      if (room.activeTrack && stamp > this.lastStamp && room.senderId !== this.clientId) {
        this.lastStamp = stamp;
        this.onEvent?.({
          t: 'state',
          seq: stamp,
          track: room.activeTrack,
          pos: room.currentTime || 0,
          playing: !!room.playing,
          queue: room.queue || [],
          hostName: '',
        }, room.senderId || 'rest-sync');
      }

      for (const message of room.messages || []) {
        if (!message?.id || this.seenChat.has(message.id)) continue;
        this.seenChat.add(message.id);
        this.onEvent?.({
          t: 'chat',
          id: message.id,
          name: message.kind === 'system' ? 'System' : message.sender,
          text: message.text,
          time: message.time,
        }, 'rest-sync');
        if (this.seenChat.size > 300) this.seenChat.clear();
      }
    } catch {
      // Ignore transient poll errors
    }
  }

  dispose() {
    this.closed = true;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }
}

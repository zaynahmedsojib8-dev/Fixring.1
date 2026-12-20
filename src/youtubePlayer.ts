/**
 * YouTube IFrame Player controller for full-length playback.
 * The player is mounted on a tiny offscreen host element and driven entirely
 * by the Midnight player bar (play / pause / seek / volume / next).
 */

type YTPlayerInstance = {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy?: () => void;
};

type YTNamespace = {
  Player: new (host: HTMLElement | string, options: Record<string, unknown>) => YTPlayerInstance;
  PlayerState?: { PLAYING: number; ENDED: number; PAUSED: number };
};

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoader: Promise<YTNamespace | null> | null = null;

export function loadYouTubeApi(): Promise<YTNamespace | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiLoader) return apiLoader;

  apiLoader = new Promise((resolve) => {
    const finish = () => {
      if (!window.YT?.Player) apiLoader = null; // allow a later retry
      resolve(window.YT?.Player ? window.YT! : null);
    };
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      finish();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => finish();
    document.head.appendChild(script);
    window.setTimeout(() => finish(), 9000);
  });
  return apiLoader;
}

export type YouTubeControllerEvents = {
  onEnded?: () => void;
  onStateChange?: (playing: boolean) => void;
  onDuration?: (duration: number) => void;
};

export class YouTubeController {
  private player: YTPlayerInstance | null = null;
  private hostId: string;
  private events: YouTubeControllerEvents = {};
  private ready = false;
  private loadFailed = false;

  constructor(hostId: string) {
    this.hostId = hostId;
  }

  setEvents(events: YouTubeControllerEvents) {
    this.events = events;
  }

  async ensureReady(): Promise<boolean> {
    if (this.ready && this.player) return true;
    const YT = await loadYouTubeApi();
    if (!YT) return false;
    const host = document.getElementById(this.hostId);
    if (!host) return false;

    await new Promise<void>((resolve) => {
      this.player = new YT.Player(host, {
        height: '160',
        width: '160',
        videoId: '',
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          iv_load_policy: 3,
        },
        events: {
          onError: () => { this.loadFailed = true; },
          onReady: () => resolve(),
          onStateChange: (event: { data: number }) => {
            const state = event.data;
            if (state === 0) {
              this.events.onEnded?.();
            } else if (state === 1) {
              this.events.onStateChange?.(true);
            } else if (state === 2) {
              this.events.onStateChange?.(false);
            }
          },
        },
      });
      window.setTimeout(() => resolve(), 6000);
    });

    this.ready = Boolean(this.player);
    return this.ready;
  }

  async load(videoId: string, startSeconds = 0): Promise<boolean> {
    const ok = await this.ensureReady();
    if (!ok || !this.player) return false;
    this.loadFailed = false;
    this.player.loadVideoById({ videoId, startSeconds: Math.max(0, startSeconds) });
    // Unembeddable / geo-blocked videos fire onError quickly; playable ones
    // report a duration. Only claim success on real progress (or no error
    // signal inside the window) so callers can try the next candidate
    // instead of dead-ending on a silent player.
    const startedAt = Date.now();
    return new Promise<boolean>((resolve) => {
      const poll = window.setInterval(() => {
        if (this.loadFailed) { window.clearInterval(poll); resolve(false); return; }
        const dur = this.player?.getDuration?.() || 0;
        if (dur > 0) { this.events.onDuration?.(dur); window.clearInterval(poll); resolve(true); return; }
        if (Date.now() - startedAt > 3000) { window.clearInterval(poll); resolve(true); }
      }, 250);
    });
  }

  play() {
    this.player?.playVideo();
  }

  pause() {
    this.player?.pauseVideo();
  }

  seekTo(seconds: number) {
    this.player?.seekTo(seconds, true);
  }

  setVolume(volume0to100: number) {
    this.player?.setVolume(Math.max(0, Math.min(100, volume0to100)));
  }

  getCurrentTime(): number {
    try {
      return this.player?.getCurrentTime?.() ?? 0;
    } catch {
      return 0;
    }
  }

  getDuration(): number {
    try {
      return this.player?.getDuration?.() ?? 0;
    } catch {
      return 0;
    }
  }

  isPlaying(): boolean {
    try {
      return this.player?.getPlayerState?.() === 1;
    } catch {
      return false;
    }
  }
}

let singleton: YouTubeController | null = null;

export function getYouTubeController(): YouTubeController {
  if (!singleton) singleton = new YouTubeController('yt-playback-host');
  return singleton;
}

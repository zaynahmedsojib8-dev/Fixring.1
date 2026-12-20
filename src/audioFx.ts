/**
 * WebAudio equalizer + spatial enhancement ("Dolby Atmos"-style) for the
 * HTML5 player.
 *
 * Routing a <audio> element through WebAudio (createMediaElementSource)
 * only produces sound for media the browser is allowed to expose to the
 * graph: same-origin/blob URLs, or cross-origin URLs served with CORS.
 * For other streams the routed output would be silence, so callers must
 * check isFxRoutableUrl() first and keep those tracks on the direct
 * element path. YouTube iframe playback cannot be routed at all.
 *
 * The "Atmos" toggle applies stereo widening (mid/side expansion), a
 * gentle presence shelf and light bus compression. It is a spatial
 * enhancement of the stereo mix — the web platform cannot decode a true
 * Dolby Atmos object stream.
 */

export type EqBands = [number, number, number, number, number];

export const EQ_BAND_LABELS = ['60', '250', '1k', '4k', '12k'] as const;

export const EQ_PRESETS: Record<string, EqBands> = {
  Flat: [0, 0, 0, 0, 0],
  Bass: [7, 4, 1, 0, 1],
  Vocal: [-2, 0, 4, 5, 2],
  Treble: [-1, 0, 1, 4, 7],
  Dance: [5, 2, -1, 2, 4],
  Soft: [-1, 0, 2, 1, -2],
};

const CORS_OK_HOSTS = [
  /(^|\.)saavncdn\.com$/,
  /(^|\.)itunes\.apple\.com$/,
  /(^|\.)mzstatic\.com$/,
  /(^|\.)dzcdn\.net$/,
];

/** True when audio from this URL can safely be routed through WebAudio. */
export function isFxRoutableUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('blob:')) return true;
  try {
    const parsed = new URL(url, window.location.href);
    if (parsed.origin === window.location.origin) return true;
    return CORS_OK_HOSTS.some((pattern) => pattern.test(parsed.hostname));
  } catch {
    return false;
  }
}

type FxGraph = {
  ctx: AudioContext;
  bands: BiquadFilterNode[];
  presence: BiquadFilterNode;
  widthGains: GainNode[];
  makeup: GainNode;
  analyser: AnalyserNode;
};

const graphs = new WeakMap<HTMLAudioElement, FxGraph>();

function createGraph(element: HTMLAudioElement): FxGraph | null {
  try {
    const AudioContextCtor = window.AudioContext
      || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    const ctx = new AudioContextCtor();
    const source = ctx.createMediaElementSource(element);

    const bandTypes: BiquadFilterType[] = ['lowshelf', 'peaking', 'peaking', 'peaking', 'highshelf'];
    const bandFreqs = [60, 250, 1000, 4000, 12000];
    const bands = bandTypes.map((type, index) => {
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = bandFreqs[index];
      filter.Q.value = 1.1;
      filter.gain.value = 0;
      return filter;
    });

    const presence = ctx.createBiquadFilter();
    presence.type = 'highshelf';
    presence.frequency.value = 7000;
    presence.gain.value = 0;

    // Mid/side stereo widener: splitter -> 2x2 gain matrix -> merger.
    const splitter = ctx.createChannelSplitter(2);
    const merger = ctx.createChannelMerger(2);
    const gains = [0, 1, 2, 3].map(() => {
      const gain = ctx.createGain();
      gain.gain.value = 1;
      return gain;
    });
    // L' = gLL*L + gLR*R ; R' = gRL*L + gRR*R  (set from width in applyAudioFx)
    splitter.connect(gains[0], 0); gains[0].connect(merger, 0, 0);
    splitter.connect(gains[1], 1); gains[1].connect(merger, 0, 0);
    splitter.connect(gains[2], 0); gains[2].connect(merger, 0, 1);
    splitter.connect(gains[3], 1); gains[3].connect(merger, 0, 1);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 20;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;

    const makeup = ctx.createGain();
    makeup.gain.value = 1;

    // Analyser sits at the end of the chain (inaudible) so callers can
    // detect CORS-tainted silence: for cross-origin media without CORS
    // headers the routed output is pure digital zero while the element
    // claims to be playing. See fxOutputIsSilent().
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;

    // Chain: source -> EQ bands -> presence -> [mono duplicate] -> widener
    //        -> compressor -> makeup -> analyser -> destination
    let head: AudioNode = source;
    for (const band of bands) {
      head.connect(band);
      head = band;
    }
    head.connect(presence);

    let wideInput: AudioNode = presence;
    if (source.channelCount === 1) {
      // True mono media: duplicate the single channel to stereo first so
      // the widener matrix cannot collapse it to one side.
      const monoSplit = ctx.createChannelSplitter(1);
      const monoMerge = ctx.createChannelMerger(2);
      presence.connect(monoSplit);
      monoSplit.connect(monoMerge, 0, 0);
      monoSplit.connect(monoMerge, 0, 1);
      wideInput = monoMerge;
    }
    wideInput.connect(splitter);
    merger.connect(compressor);
    compressor.connect(makeup);
    makeup.connect(analyser);
    analyser.connect(ctx.destination);

    const graph: FxGraph = { ctx, bands, presence, widthGains: gains, makeup, analyser };
    graphs.set(element, graph);
    return graph;
  } catch {
    // Element already routed elsewhere, or WebAudio unavailable: caller
    // falls back to direct playback.
    return null;
  }
}

/**
 * Attach (once) and update the FX graph for this element.
 * Returns false when routing is unavailable and the caller should use
 * direct playback instead.
 */
export function applyAudioFx(element: HTMLAudioElement, bands: EqBands, atmos: boolean): boolean {
  const graph = graphs.get(element) || createGraph(element);
  if (!graph) return false;
  const { ctx } = graph;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  const now = ctx.currentTime;

  bands.forEach((db, index) => {
    const clamped = Math.max(-12, Math.min(12, Number(db) || 0));
    graph.bands[index]?.gain.setTargetAtTime(clamped, now, 0.03);
  });

  graph.presence.gain.setTargetAtTime(atmos ? 2.2 : 0, now, 0.05);

  // Width 1 = unity matrix; 1.8 widens the stereo field.
  const width = atmos ? 1.8 : 1;
  const straight = (1 + width) / 2;
  const cross = (1 - width) / 2;
  const matrix = [straight, cross, cross, straight];
  graph.widthGains.forEach((gain, index) => {
    gain.gain.setTargetAtTime(matrix[index], now, 0.05);
  });

  graph.makeup.gain.setTargetAtTime(atmos ? 1.12 : 1, now, 0.05);
  return true;
}

const silentScratch = new Float32Array(2048);

/**
 * True when the FX-routed output is (near-)digital silence while running.
 * This is the signature of CORS-tainted media: the graph runs, the element
 * advances, but the samples are all zero. Callers use this to fall back to
 * direct playback instead of leaving the user with silent audio.
 */
export function fxOutputIsSilent(element: HTMLAudioElement): boolean {
  const graph = graphs.get(element);
  if (!graph || graph.ctx.state !== 'running') return false;
  graph.analyser.getFloatTimeDomainData(silentScratch);
  let sum = 0;
  for (let i = 0; i < silentScratch.length; i += 1) {
    const v = silentScratch[i];
    sum += v * v;
  }
  const rms = Math.sqrt(sum / silentScratch.length);
  return rms < 1e-4;
}

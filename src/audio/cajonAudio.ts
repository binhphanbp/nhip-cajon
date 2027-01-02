import type { ChordFeel, TimeSignature } from "../types/cajon";
import { getGuitarProgression } from "../utils/chords";

export type CajonRoomPreset = "dry" | "room" | "acoustic";

export type CajonWoodModel = "walnut" | "ofram" | "mahogani";

export type CajonBodySeries = "s-series" | "r-series";

export type HiHatArticulation = "closed" | "open" | "loose" | "pedal";

export type SampleBankStatus = "idle" | "loading" | "ready";

export type CajonZoneId =
  | "slap-l"
  | "slap-r"
  | "snare-l"
  | "snare-r"
  | "ghost-l"
  | "ghost-r"
  | "tone"
  | "bass"
  | "side-l"
  | "side-r"
  | "hihat-closed"
  | "hihat-open"
  | "hihat-pedal";

export interface TriggerVoiceOptions {
  /** Stereo pan từ -1 (trái) đến +1 (phải) */
  pan?: number;
  /** Bịt gót chân lên mặt trống (chỉ áp dụng cho Bass) */
  heelMuted?: boolean;
  /** Tạo biến thiên vi mô tự nhiên chống cảm giác máy móc khi gõ liên tục */
  humanize?: boolean;
}

interface WoodTimbreProfile {
  bassRateMul: number;
  toneBrightHz: number;
  snareGainDb: number;
}

const WOOD_TIMBRE_PROFILES: Record<CajonWoodModel, WoodTimbreProfile> = {
  walnut: { bassRateMul: 1.0, toneBrightHz: 5400, snareGainDb: 0.4 },
  ofram: { bassRateMul: 1.03, toneBrightHz: 6800, snareGainDb: 1.5 },
  mahogani: { bassRateMul: 0.97, toneBrightHz: 4600, snareGainDb: -0.3 },
};

type SampleGroupKey =
  | "kickMain"
  | "kickSoft"
  | "heel"
  | "snareMain"
  | "snareWire"
  | "ghost"
  | "wood"
  | "slap"
  | "rim"
  | "hhClosed"
  | "hhPedal"
  | "hhLoose"
  | "hhOpen";

/**
 * 27 mẫu thu âm studio 16-bit 44.1kHz PCM WAV đồng nhất cùng không gian âm học:
 * - Kick & Snare chủ lực lấy từ cùng một cây trống Cajon gỗ thật (cùng phòng, cùng micro)
 * - Cajon Hi-Hat / Ghost cắt gọn sắc nét đúng tiếng đầu ngón tay gõ góc trên
 * - Open Tone & Peruvian Wood mộc hoàn toàn không rè dây
 * - Hi-Hat Cymbal Acoustic 4 mức lực + Pedal Chick + Loose + Open có ngắt âm Choke thật
 */
const SAMPLE_MANIFEST: Record<SampleGroupKey, { files: string[]; targetPeak: number }> = {
  kickMain: {
    files: ["samples/cajon-kick-3.wav", "samples/cajon-kick-2.wav"],
    targetPeak: 0.95,
  },
  kickSoft: {
    files: ["samples/cajon-kick-1.wav", "samples/cajon-kick-4.wav"],
    targetPeak: 0.9,
  },
  heel: {
    files: ["samples/cajon-heel-1.wav", "samples/cajon-heel-2.wav"],
    targetPeak: 0.88,
  },
  snareMain: {
    files: ["samples/cajon-snare-3.wav", "samples/cajon-snare-1.wav"],
    targetPeak: 0.93,
  },
  snareWire: {
    files: ["samples/cajon-snare-2.wav", "samples/cajon-snare-4.wav"],
    targetPeak: 0.92,
  },
  ghost: {
    files: ["samples/cajon-ghost-1.wav", "samples/cajon-ghost-2.wav"],
    targetPeak: 0.82,
  },
  wood: {
    files: ["samples/cajon-wood-1.wav", "samples/cajon-wood-2.wav", "samples/cajon-wood-3.wav"],
    targetPeak: 0.9,
  },
  slap: {
    files: ["samples/cajon-slap-1.wav", "samples/cajon-slap-2.wav"],
    targetPeak: 0.92,
  },
  rim: {
    files: ["samples/cajon-rim-1.wav", "samples/cajon-rim-2.wav"],
    targetPeak: 0.86,
  },
  hhClosed: {
    files: [
      "samples/hihat-closed-1.wav",
      "samples/hihat-closed-2.wav",
      "samples/hihat-closed-3.wav",
      "samples/hihat-closed-4.wav",
    ],
    targetPeak: 0.82,
  },
  hhPedal: {
    files: ["samples/hihat-pedal-1.wav", "samples/hihat-pedal-2.wav"],
    targetPeak: 0.8,
  },
  hhLoose: {
    files: ["samples/hihat-loose-1.wav"],
    targetPeak: 0.82,
  },
  hhOpen: {
    files: ["samples/hihat-open-1.wav"],
    targetPeak: 0.84,
  },
};

interface ActiveChokeVoice {
  gain: GainNode;
  source: AudioBufferSourceNode;
  initialGain: number;
  startTime: number;
  endTime: number;
}

function getBaseUrl(): string {
  try {
    const base = import.meta.env.BASE_URL || "./";
    return base.endsWith("/") ? base : `${base}/`;
  } catch {
    return "./";
  }
}

/**
 * Cắt chính xác khoảng im lặng đầu mẫu thu âm về mốc 0.00ms và chuẩn hóa biên độ đỉnh,
 * giúp mỗi cú chạm Kick / Snare / Hi-Hat bật tức thì không trễ và đồng đều âm lượng studio.
 */
function trimAndNormalizeBuffer(
  ctx: AudioContext,
  raw: AudioBuffer,
  targetPeak: number
): AudioBuffer {
  const numCh = raw.numberOfChannels;
  const len = raw.length;
  let globalPeak = 0;

  for (let c = 0; c < numCh; c++) {
    const data = raw.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const a = Math.abs(data[i]);
      if (a > globalPeak) globalPeak = a;
    }
  }

  if (globalPeak < 1e-5) return raw;

  const onsetThreshold = globalPeak * 0.014;
  let startSample = 0;
  outer: for (let i = 0; i < len; i++) {
    for (let c = 0; c < numCh; c++) {
      if (Math.abs(raw.getChannelData(c)[i]) >= onsetThreshold) {
        startSample = Math.max(0, i - 8);
        break outer;
      }
    }
  }

  const outLen = Math.max(1, len - startSample);
  const scale = targetPeak / globalPeak;
  const trimmed = ctx.createBuffer(numCh, outLen, raw.sampleRate);
  for (let c = 0; c < numCh; c++) {
    const src = raw.getChannelData(c);
    const dst = trimmed.getChannelData(c);
    for (let i = 0; i < outLen; i++) {
      dst[i] = Math.max(-0.99, Math.min(0.99, src[startSample + i] * scale));
    }
  }
  return trimmed;
}

/**
 * Studio Multi-Sample Acoustic Coro Cajon & Hi-Hat Engine
 * Đồng nhất âm sắc từ cùng cây trống thu âm thật (Kick trầm ấm tròn tiếng, Snare dây tem sắc gọn,
 * Hi-Hat góc trên đầu ngón tay tíc gọn, Open Tone gỗ ấm, Heel Mute bịt gót, và Hi-Hat Cymbal có Choke thật).
 */
class CajonAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;

  private snareTension = 0.72;
  private roomPreset: CajonRoomPreset = "room";
  private woodModel: CajonWoodModel = "walnut";
  private bodySeries: CajonBodySeries = "s-series";

  private rawFetches = new Map<string, Promise<ArrayBuffer | null>>();
  private banks: Partial<Record<SampleGroupKey, AudioBuffer[]>> = {};
  private sampleStatus: SampleBankStatus = "idle";
  private decodingInFlight = false;
  private lastDecodeAttemptMs = 0;
  private statusListeners = new Set<(status: SampleBankStatus) => void>();
  private rrCounters: Partial<Record<string, number>> = {};
  private pannerPool = new Map<number, StereoPannerNode>();

  private activeOpenHats: ActiveChokeVoice[] = [];

  private hasAllSampleGroups(): boolean {
    return (Object.keys(SAMPLE_MANIFEST) as SampleGroupKey[]).every(
      (g) => (this.banks[g]?.length ?? 0) > 0
    );
  }

  public getSampleStatus(): SampleBankStatus {
    return this.sampleStatus;
  }

  public subscribeSampleStatus(listener: (status: SampleBankStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.sampleStatus);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private setSampleStatus(next: SampleBankStatus): void {
    if (this.sampleStatus === next) return;
    this.sampleStatus = next;
    this.statusListeners.forEach((fn) => fn(next));
  }

  public preloadSamples(): void {
    if (typeof window === "undefined" || typeof fetch !== "function") return;
    const base = getBaseUrl();

    if (this.sampleStatus === "idle") {
      this.setSampleStatus("loading");
    }

    (Object.keys(SAMPLE_MANIFEST) as SampleGroupKey[]).forEach((group) => {
      for (const relPath of SAMPLE_MANIFEST[group].files) {
        if (!this.rawFetches.has(relPath)) {
          const url = `${base}${relPath}`;
          const p = fetch(url)
            .then((res) => {
              if (!res.ok) {
                this.rawFetches.delete(relPath);
                return null;
              }
              return res.arrayBuffer();
            })
            .catch(() => {
              this.rawFetches.delete(relPath);
              return null;
            });
          this.rawFetches.set(relPath, p);
        }
      }
    });

    if (this.ctx && !this.decodingInFlight && !this.hasAllSampleGroups()) {
      void this.decodeAllSamples(this.ctx);
    }
  }

  private async decodeAllSamples(ctx: AudioContext): Promise<void> {
    if (this.decodingInFlight || this.hasAllSampleGroups()) return;
    const now = Date.now();
    if (this.lastDecodeAttemptMs > 0 && now - this.lastDecodeAttemptMs < 5000) return;

    this.decodingInFlight = true;
    this.lastDecodeAttemptMs = now;
    this.preloadSamples();

    let decodedAny = false;
    const missingGroups = (Object.keys(SAMPLE_MANIFEST) as SampleGroupKey[]).filter(
      (g) => (this.banks[g]?.length ?? 0) === 0
    );

    try {
      await Promise.all(
        missingGroups.map(async (group) => {
          const { files, targetPeak } = SAMPLE_MANIFEST[group];
          const decodedList = await Promise.all(
            files.map(async (relPath) => {
              try {
                const rawBuf = await this.rawFetches.get(relPath);
                if (!rawBuf) return null;
                const copy = rawBuf.slice(0);
                const decoded = await ctx.decodeAudioData(copy);
                return trimAndNormalizeBuffer(ctx, decoded, targetPeak);
              } catch {
                return null;
              }
            })
          );
          const valid = decodedList.filter((b): b is AudioBuffer => b !== null);
          if (valid.length > 0) {
            this.banks[group] = valid;
            decodedAny = true;
          }
        })
      );

      if (decodedAny || this.hasAllSampleGroups()) {
        this.setSampleStatus("ready");
      }
    } finally {
      this.decodingInFlight = false;
    }
  }

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 14;
      this.compressor.ratio.value = 3.0;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.11;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.96;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = this.getReverbWetGain(this.roomPreset);
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createRoomImpulse(this.ctx, this.roomPreset);

      this.compressor.connect(this.reverbSend);
      this.reverbSend.connect(this.reverbNode);
      this.reverbNode.connect(this.masterGain);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }

    if (!this.decodingInFlight && !this.hasAllSampleGroups()) {
      void this.decodeAllSamples(this.ctx);
    }

    return this.ctx;
  }

  public getCurrentTime(): number {
    return this.ensureContext().currentTime;
  }

  public setSnareTension(tension: number): void {
    this.snareTension = Math.max(0, Math.min(1, tension));
  }

  public getSnareTension(): number {
    return this.snareTension;
  }

  public setRoomPreset(preset: CajonRoomPreset): void {
    this.roomPreset = preset;
    if (!this.ctx || !this.reverbSend || !this.reverbNode) return;
    const now = this.ctx.currentTime;
    this.reverbSend.gain.setTargetAtTime(this.getReverbWetGain(preset), now, 0.02);
    if (preset !== "dry") {
      this.reverbNode.buffer = this.createRoomImpulse(this.ctx, preset);
    }
  }

  public getRoomPreset(): CajonRoomPreset {
    return this.roomPreset;
  }

  public setWoodModel(model: CajonWoodModel): void {
    this.woodModel = model;
  }

  public getWoodModel(): CajonWoodModel {
    return this.woodModel;
  }

  public setBodySeries(series: CajonBodySeries): void {
    this.bodySeries = series;
  }

  public getBodySeries(): CajonBodySeries {
    return this.bodySeries;
  }

  private getReverbWetGain(preset: CajonRoomPreset): number {
    if (preset === "dry") return 0;
    if (preset === "acoustic") return 0.25;
    return 0.11;
  }

  private createRoomImpulse(ctx: AudioContext, preset: CajonRoomPreset): AudioBuffer {
    const duration = preset === "acoustic" ? 0.72 : 0.32;
    const decayPower = preset === "acoustic" ? 2.6 : 3.6;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lpState = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decayPower);
        const white = Math.random() * 2 - 1;
        lpState = lpState * 0.65 + white * 0.35;
        data[i] = lpState * env * 0.48;
      }
    }
    return impulse;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2.0;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createVoiceOutput(pan = 0): AudioNode {
    const ctx = this.ensureContext();
    const out = this.compressor!;
    if (Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === "function") {
      const clamped = Math.max(-1, Math.min(1, pan));
      const panKey = Math.round(clamped * 20);
      const cached = this.pannerPool.get(panKey);
      if (cached) return cached;
      const panner = ctx.createStereoPanner();
      panner.pan.value = panKey / 20;
      panner.connect(out);
      this.pannerPool.set(panKey, panner);
      return panner;
    }
    return out;
  }

  private jitter(humanize: boolean | undefined, spread: number): number {
    if (!humanize) return 1;
    return 1 + (Math.random() * 2 - 1) * spread;
  }

  private nextRR(key: string, count: number): number {
    if (count <= 1) return 0;
    const prev = this.rrCounters[key] ?? -1;
    const next = (prev + 1) % count;
    this.rrCounters[key] = next;
    return next;
  }

  private pickVelocitySample(
    group: SampleGroupKey,
    velocity: number,
    rrKey: string
  ): AudioBuffer | null {
    const list = this.banks[group];
    if (!list || list.length === 0) return null;
    if (list.length === 1) return list[0];

    const normVel = Math.max(0, Math.min(1, (velocity - 0.3) / 0.85));
    const exactIdx = Math.round(normVel * (list.length - 1));
    const toggle = this.nextRR(rrKey, 2);
    if (toggle === 1 && list.length >= 3) {
      const alt = exactIdx > 0 ? exactIdx - 1 : exactIdx + 1;
      return list[alt];
    }
    return list[exactIdx];
  }

  private pickRoundRobinSample(group: SampleGroupKey, rrKey: string): AudioBuffer | null {
    const list = this.banks[group];
    if (!list || list.length === 0) return null;
    return list[this.nextRR(rrKey, list.length)];
  }

  public stopSustainedVoices(): void {
    if (!this.ctx) return;
    this.chokeOpenHiHats(this.ctx.currentTime, 0.018, true);
  }

  private chokeOpenHiHats(when: number, fadeSec = 0.016, includeFuture = false): void {
    const remaining: ActiveChokeVoice[] = [];
    for (const voice of this.activeOpenHats) {
      if (voice.endTime <= when) continue;
      if (voice.startTime > when) {
        if (!includeFuture) {
          remaining.push(voice);
          continue;
        }
        try {
          voice.gain.gain.cancelScheduledValues(when);
          voice.gain.gain.setValueAtTime(0.0001, when);
          voice.source.stop(when + 0.005);
        } catch {
          // Ignore already-stopped nodes
        }
        continue;
      }
      try {
        const chokeAt = Math.max(when, voice.startTime + 0.001);
        voice.gain.gain.cancelScheduledValues(chokeAt);
        voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.initialGain), chokeAt);
        voice.gain.gain.exponentialRampToValueAtTime(0.0001, chokeAt + fadeSec);
        voice.source.stop(chokeAt + fadeSec + 0.015);
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeOpenHats = remaining;
  }

  public triggerZone(
    zone: CajonZoneId,
    velocity = 1,
    volume = 0.9,
    heelMuted = false
  ): void {
    switch (zone) {
      case "bass":
        this.triggerBass(undefined, velocity, volume, { pan: 0, heelMuted, humanize: true });
        break;
      case "tone":
        this.triggerTone(undefined, velocity, volume, { pan: 0, humanize: true });
        break;
      case "snare-l":
        this.triggerSnare(undefined, velocity, volume, { pan: -0.18, humanize: true });
        break;
      case "snare-r":
        this.triggerSnare(undefined, velocity, volume, { pan: 0.18, humanize: true });
        break;
      case "slap-l":
        this.triggerCornerSlap(undefined, velocity, volume, { pan: -0.28, humanize: true });
        break;
      case "slap-r":
        this.triggerCornerSlap(undefined, velocity, volume, { pan: 0.28, humanize: true });
        break;
      case "ghost-l":
        this.triggerGhost(undefined, volume * Math.max(0.65, velocity), {
          pan: -0.22,
          humanize: true,
        });
        break;
      case "ghost-r":
        this.triggerGhost(undefined, volume * Math.max(0.65, velocity), {
          pan: 0.22,
          humanize: true,
        });
        break;
      case "side-l":
        this.triggerSideWood(undefined, velocity, volume, { pan: -0.36, humanize: true });
        break;
      case "side-r":
        this.triggerSideWood(undefined, velocity, volume, { pan: 0.36, humanize: true });
        break;
      case "hihat-closed":
        this.triggerHiHat("closed", undefined, velocity, volume, { pan: -0.32, humanize: true });
        break;
      case "hihat-open":
        this.triggerHiHat("open", undefined, velocity, volume, { pan: -0.32, humanize: true });
        break;
      case "hihat-pedal":
        this.triggerHiHat("pedal", undefined, velocity, volume, { pan: -0.32, humanize: true });
        break;
    }
  }

  /**
   * Tiếng Kick / Bass Coro Cajon thật (vùng 1/3 trên–giữa mặt gỗ, lòng bàn tay):
   * - Sâu, tròn, gọn, cắt sạch vùng hộp đục 320Hz, giữ nguyên lực vỗ gỗ + cộng hưởng lỗ trước S-Series 70Hz.
   */
  public triggerBass(
    time?: number,
    velocity = 1,
    volume = 0.85,
    options?: TriggerVoiceOptions
  ): void {
    const ctx = this.ensureContext();
    const when = Math.max(ctx.currentTime, time ?? ctx.currentTime);
    const vel = Math.max(0.25, Math.min(1.25, velocity));
    const level = Math.max(0.05, Math.min(1.35, vel * volume));
    const out = this.createVoiceOutput(options?.pan ?? 0);
    const wood = WOOD_TIMBRE_PROFILES[this.woodModel];
    const heel = Boolean(options?.heelMuted);

    const sample = heel
      ? this.pickRoundRobinSample("heel", "heel") ?? this.banks.kickMain?.[0] ?? null
      : this.pickRoundRobinSample("kickMain", "kickMain") ??
        this.pickVelocitySample("kickSoft", vel, "kickSoft");

    if (sample) {
      const src = ctx.createBufferSource();
      src.buffer = sample;
      const rate = (heel ? 1.14 : 1.0) * wood.bassRateMul * this.jitter(options?.humanize, 0.011);
      src.playbackRate.setValueAtTime(rate, when);

      // Cộng hưởng lỗ thoát âm cửa trước S-Series (70Hz đầy đặn, gọn gàng)
      const subPunch = ctx.createBiquadFilter();
      subPunch.type = this.bodySeries === "s-series" ? "peaking" : "lowshelf";
      subPunch.frequency.setValueAtTime(this.bodySeries === "s-series" ? 70 : 86, when);
      subPunch.Q.value = 1.0;
      subPunch.gain.setValueAtTime(
        heel ? -3.0 : this.bodySeries === "s-series" ? 2.8 : 1.8,
        when
      );

      // Gọt nhẹ dải đục thùng giấy 320Hz để Kick tròn sạch như micro studio đặt đúng cửa hơi
      const boxCut = ctx.createBiquadFilter();
      boxCut.type = "peaking";
      boxCut.frequency.setValueAtTime(320, when);
      boxCut.Q.value = 1.4;
      boxCut.gain.setValueAtTime(heel ? -1.0 : -2.6, when);

      // Lọc thông thấp theo lực đánh (đánh nhẹ ấm dịu, đánh mạnh rõ tiếng vỗ lòng bàn tay)
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(
        Math.min(10000, (heel ? 3200 : 1400 + vel * 2400) * (wood.toneBrightHz / 5400)),
        when
      );

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(level * (heel ? 0.92 : 1.06), when);
      if (heel) {
        gain.gain.setValueAtTime(level * 0.92, when + 0.065);
        gain.gain.exponentialRampToValueAtTime(0.001, when + 0.16);
      }

      src.connect(subPunch);
      subPunch.connect(boxCut);
      boxCut.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      src.start(when);
      if (heel) src.stop(when + 0.175);
      return;
    }

    this.triggerSynthBassFallback(ctx, when, vel, level, out, heel);
  }

  /**
   * Tiếng Snare Coro Cajon thật (sát mép viền trên cùng, đốt 1–2 ngón tay):
   * - Đồng nhất cùng phòng & cây trống với Kick; phối mượt từ gỗ Peru mộc (0%) lên dây Snare sắc gọn (72–100%).
   */
  public triggerSnare(
    time?: number,
    velocity = 1,
    volume = 0.85,
    options?: TriggerVoiceOptions
  ): void {
    const ctx = this.ensureContext();
    const when = Math.max(ctx.currentTime, time ?? ctx.currentTime);
    const vel = Math.max(0.25, Math.min(1.25, velocity));
    const level = Math.max(0.05, Math.min(1.35, vel * volume));
    const out = this.createVoiceOutput(options?.pan ?? 0);
    const wood = WOOD_TIMBRE_PROFILES[this.woodModel];

    const snareMain =
      this.pickRoundRobinSample("snareMain", "snareMain") ??
      this.pickVelocitySample("snareWire", vel, "snareWire");
    const snareAccent = this.pickVelocitySample("snareWire", vel, "snareWire");
    const woodBuf = this.pickRoundRobinSample("wood", "snare-wood");

    if (snareMain || woodBuf) {
      const tension = this.snareTension;

      // 1. Lớp Snare chủ lực đồng nhất với Kick (tiếng vỗ gỗ giòn + dây Snare rõ nét)
      if (snareMain && tension > 0.03) {
        const src = ctx.createBufferSource();
        src.buffer = snareMain;
        src.playbackRate.setValueAtTime(
          (0.98 + tension * 0.04) * this.jitter(options?.humanize, 0.013),
          when
        );

        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.setValueAtTime(115, when);

        const presence = ctx.createBiquadFilter();
        presence.type = "highshelf";
        presence.frequency.setValueAtTime(3800, when);
        presence.gain.setValueAtTime((tension - 0.65) * 4.5 + wood.snareGainDb, when);

        const gain = ctx.createGain();
        const wireWeight = Math.min(1.04, 0.28 + tension * 0.78);
        gain.gain.setValueAtTime(level * wireWeight, when);

        src.connect(hp);
        hp.connect(presence);
        presence.connect(gain);
        gain.connect(out);
        src.start(when);

        // Khi vặn dây Snare cao (> 80%) hoặc đánh nhấn mạnh, cộng thêm lớp dây rè sáng mảnh tự nhiên
        if (snareAccent && tension > 0.76) {
          const wSrc = ctx.createBufferSource();
          wSrc.buffer = snareAccent;
          wSrc.playbackRate.setValueAtTime(1.04 * this.jitter(options?.humanize, 0.015), when);
          const wHp = ctx.createBiquadFilter();
          wHp.type = "highpass";
          wHp.frequency.setValueAtTime(2200, when);
          const wGain = ctx.createGain();
          wGain.gain.setValueAtTime(level * (tension - 0.76) * 0.9, when);
          wSrc.connect(wHp);
          wHp.connect(wGain);
          wGain.connect(out);
          wSrc.start(when);
        }
      }

      // 2. Lớp gỗ Peru mộc (chủ đạo khi tắt dây Snare về 0%, lót thân gỗ ấm khi vặn dây thấp)
      if (woodBuf && tension < 0.78) {
        const woodWeight = tension <= 0.03 ? 0.98 : Math.max(0.08, (0.78 - tension) * 0.95);
        const wSrc = ctx.createBufferSource();
        wSrc.buffer = woodBuf;
        wSrc.playbackRate.setValueAtTime(1.12 * this.jitter(options?.humanize, 0.012), when);

        const wHp = ctx.createBiquadFilter();
        wHp.type = "highpass";
        wHp.frequency.setValueAtTime(150, when);

        const wGain = ctx.createGain();
        wGain.gain.setValueAtTime(level * woodWeight, when);

        wSrc.connect(wHp);
        wHp.connect(wGain);
        wGain.connect(out);
        wSrc.start(when);
      }
      return;
    }

    this.triggerSynthSnareFallback(ctx, when, vel, level, out);
  }

  /**
   * Tiếng Corner Slap mép góc ngoài trên: nổ, sắc, đanh (nhấn Funk, Latin, Bossa).
   */
  public triggerCornerSlap(
    time?: number,
    velocity = 1,
    volume = 0.85,
    options?: TriggerVoiceOptions
  ): void {
    const ctx = this.ensureContext();
    const when = Math.max(ctx.currentTime, time ?? ctx.currentTime);
    const vel = Math.max(0.25, Math.min(1.25, velocity));
    const level = Math.max(0.05, Math.min(1.3, vel * volume));
    const out = this.createVoiceOutput(options?.pan ?? 0);

    const slapBuf = this.pickRoundRobinSample("slap", "slap") ?? this.banks.snareMain?.[0] ?? null;
    if (slapBuf) {
      const src = ctx.createBufferSource();
      src.buffer = slapBuf;
      src.playbackRate.setValueAtTime(1.06 * this.jitter(options?.humanize, 0.014), when);

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(220, when);

      const crisp = ctx.createBiquadFilter();
      crisp.type = "peaking";
      crisp.frequency.setValueAtTime(3400, when);
      crisp.Q.value = 1.1;
      crisp.gain.setValueAtTime(1.4 + this.snareTension * 2.2, when);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(level * 0.94, when);

      src.connect(hp);
      hp.connect(crisp);
      crisp.connect(gain);
      gain.connect(out);
      src.start(when);
      return;
    }

    this.triggerSynthSnareFallback(ctx, when, vel, level * 0.9, out);
  }

  /**
   * Tiếng Open Tone (giữa-trên mặt gỗ): ấm, rỗng tiếng gỗ mộc thật, không rè dây — dùng cho Bolero, Rumba & Fill.
   */
  public triggerTone(
    time?: number,
    velocity = 1,
    volume = 0.85,
    options?: TriggerVoiceOptions
  ): void {
    const ctx = this.ensureContext();
    const when = Math.max(ctx.currentTime, time ?? ctx.currentTime);
    const vel = Math.max(0.25, Math.min(1.2, velocity));
    const level = Math.max(0.05, Math.min(1.25, vel * volume));
    const out = this.createVoiceOutput(options?.pan ?? 0);
    const wood = WOOD_TIMBRE_PROFILES[this.woodModel];

    const woodBuf = this.pickRoundRobinSample("wood", "tone");
    if (woodBuf) {
      const src = ctx.createBufferSource();
      src.buffer = woodBuf;
      src.playbackRate.setValueAtTime(
        0.96 * wood.bassRateMul * this.jitter(options?.humanize, 0.012),
        when
      );

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(3000, when);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(level * 0.92, when);

      src.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      src.start(when);
      return;
    }

    this.triggerSynthBassFallback(ctx, when, vel * 0.7, level * 0.8, out, true);
  }

  /**
   * Tiếng Hi-Hat / Ghost trên Cajon (đầu ngón tay gõ chớp nhoáng vào 2 góc trên cùng sát mép):
   * Sắc, mỏng, gọn gàng ("tíc") đúng kỹ thuật mô phỏng Hi-Hat trên trống Coro Cajon.
   */
  public triggerGhost(
    time?: number,
    volume = 0.85,
    options?: TriggerVoiceOptions
  ): void {
    const ctx = this.ensureContext();
    const when = Math.max(ctx.currentTime, time ?? ctx.currentTime);
    const level = Math.max(0.05, volume * 0.56);
    const out = this.createVoiceOutput(options?.pan ?? 0);

    const ghostBuf = this.pickRoundRobinSample("ghost", "ghost");
    if (ghostBuf) {
      const src = ctx.createBufferSource();
      src.buffer = ghostBuf;
      src.playbackRate.setValueAtTime(this.jitter(options?.humanize, 0.022), when);

      const shelf = ctx.createBiquadFilter();
      shelf.type = "highshelf";
      shelf.frequency.setValueAtTime(3200, when);
      shelf.gain.setValueAtTime((this.snareTension - 0.5) * 3.5, when);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(level, when);

      src.connect(shelf);
      shelf.connect(gain);
      gain.connect(out);
      src.start(when);
      return;
    }

    this.triggerSynthSnareFallback(ctx, when, 0.35, level * 0.65, out);
  }

  /**
   * Tiếng gõ thành hông gỗ Bạch Dương (Side Wood / Rim Knock): gỗ đặc đanh ấm, không chói.
   */
  public triggerSideWood(
    time?: number,
    velocity = 1,
    volume = 0.85,
    options?: TriggerVoiceOptions
  ): void {
    const ctx = this.ensureContext();
    const when = Math.max(ctx.currentTime, time ?? ctx.currentTime);
    const vel = Math.max(0.25, Math.min(1.2, velocity));
    const level = Math.max(0.05, Math.min(1.2, vel * volume));
    const out = this.createVoiceOutput(options?.pan ?? 0);

    const rimBuf = this.pickRoundRobinSample("rim", "rim");
    if (rimBuf) {
      const src = ctx.createBufferSource();
      src.buffer = rimBuf;
      src.playbackRate.setValueAtTime(1.22 * this.jitter(options?.humanize, 0.014), when);

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(340, when);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(3400, when);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(level * 0.9, when);

      src.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      src.start(when);
      return;
    }

    this.triggerClick(when, false, level);
  }

  /**
   * Tiếng Hi-Hat Cymbal Acoustic thu âm studio thật (Đóng / Mở / Hé / Đạp Pedal)
   * Có cơ chế Choke Group chuẩn trống thật: đánh Hi-Hat Đóng hoặc đạp Pedal lập tức ngắt Hi-Hat Mở!
   */
  public triggerHiHat(
    articulation: HiHatArticulation,
    time?: number,
    velocity = 0.9,
    volume = 0.85,
    options?: TriggerVoiceOptions
  ): void {
    const ctx = this.ensureContext();
    const when = Math.max(ctx.currentTime, time ?? ctx.currentTime);
    const vel = Math.max(0.25, Math.min(1.2, velocity));
    const level = Math.max(0.04, Math.min(1.15, vel * volume));
    const out = this.createVoiceOutput(options?.pan ?? -0.32);

    if (articulation === "closed" || articulation === "pedal") {
      this.chokeOpenHiHats(when, articulation === "pedal" ? 0.014 : 0.018);
    }

    const group: SampleGroupKey =
      articulation === "open"
        ? "hhOpen"
        : articulation === "loose"
          ? "hhLoose"
          : articulation === "pedal"
            ? "hhPedal"
            : "hhClosed";

    const buf =
      articulation === "closed"
        ? this.pickVelocitySample("hhClosed", vel, "hhClosed")
        : this.pickRoundRobinSample(group, group);

    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(this.jitter(options?.humanize, 0.008), when);

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(380, when);

      const gain = ctx.createGain();
      const artScale = articulation === "open" ? 0.82 : articulation === "loose" ? 0.78 : 0.88;
      const targetGain = Math.max(0.0001, level * artScale);
      gain.gain.setValueAtTime(targetGain, when);

      src.connect(hp);
      hp.connect(gain);
      gain.connect(out);
      src.start(when);

      if (articulation === "open" || articulation === "loose") {
        this.chokeOpenHiHats(when, 0.03);
        this.activeOpenHats.push({
          gain,
          source: src,
          initialGain: targetGain,
          startTime: when,
          endTime: when + buf.duration,
        });
      }
      return;
    }

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(6800, when);
      const g = ctx.createGain();
      const dur = articulation === "open" ? 0.42 : articulation === "loose" ? 0.2 : 0.065;
      g.gain.setValueAtTime(level * 0.35, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + dur);
      n.connect(hp);
      hp.connect(g);
      g.connect(out);
      n.start(when, Math.random() * 1.1, dur + 0.02);
    }
  }

  /**
   * Đánh tuyến Hi-Hat Cymbal Acoustic đệm cùng band (cân âm lượng mượt nền, không lấn tiếng Cajon).
   */
  public triggerHiHatGrooveStep(
    time: number,
    stepInBar: number,
    timeSignature: TimeSignature,
    feel: ChordFeel,
    volume = 0.48
  ): void {
    if (timeSignature === "3/4") {
      if (stepInBar % 4 === 0) {
        const vel = stepInBar === 0 ? 0.84 : 0.62;
        this.triggerHiHat("closed", time, vel, volume, { pan: -0.32, humanize: true });
      } else if (stepInBar === 2 || stepInBar === 6 || stepInBar === 10) {
        this.triggerHiHat("closed", time, 0.42, volume, { pan: -0.32, humanize: true });
      }
      return;
    }

    if (timeSignature === "6/8") {
      if (stepInBar % 2 === 0) {
        const isStrong = stepInBar === 0 || stepInBar === 6;
        this.triggerHiHat("closed", time, isStrong ? 0.84 : 0.56, volume, {
          pan: -0.32,
          humanize: true,
        });
      }
      return;
    }

    if (feel === "funk") {
      const isDown = stepInBar % 4 === 0;
      const isOff8 = stepInBar % 2 === 0;
      const art: HiHatArticulation = stepInBar === 14 ? "loose" : "closed";
      const vel = isDown ? 0.88 : isOff8 ? 0.6 : 0.38;
      this.triggerHiHat(art, time, vel, volume * 0.9, { pan: -0.32, humanize: true });
      return;
    }

    if (feel === "disco") {
      if (stepInBar % 4 === 0) {
        this.triggerHiHat("closed", time, 0.8, volume, { pan: -0.32, humanize: true });
      } else if (stepInBar % 4 === 2) {
        this.triggerHiHat("loose", time, 0.72, volume, { pan: -0.32, humanize: true });
      }
      return;
    }

    if (feel === "reggae") {
      if (stepInBar === 8) {
        this.triggerHiHat("loose", time, 0.78, volume * 0.9, { pan: -0.32, humanize: true });
      } else if (stepInBar % 2 === 0) {
        const isOff = stepInBar % 4 === 2;
        this.triggerHiHat("closed", time, isOff ? 0.68 : 0.44, volume * 0.85, {
          pan: -0.32,
          humanize: true,
        });
      }
      return;
    }

    if (feel === "slowsurf") {
      if (stepInBar % 2 === 0) {
        const isDownBeat = stepInBar % 4 === 0;
        this.triggerHiHat("closed", time, isDownBeat ? 0.66 : 0.42, volume * 0.82, {
          pan: -0.32,
          humanize: true,
        });
      }
      return;
    }

    if (stepInBar % 2 === 0) {
      const isDownBeat = stepInBar % 4 === 0;
      this.triggerHiHat("closed", time, isDownBeat ? 0.82 : 0.54, volume, {
        pan: -0.32,
        humanize: true,
      });
    }
  }

  public triggerClick(time?: number, isAccent = false, volume = 0.75): void {
    const ctx = this.ensureContext();
    const when = Math.max(ctx.currentTime, time ?? ctx.currentTime);
    const level = Math.max(0.04, volume * (isAccent ? 0.52 : 0.32));
    const out = this.compressor!;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(isAccent ? 1480 : 980, when);
    osc.frequency.exponentialRampToValueAtTime(isAccent ? 1120 : 760, when + 0.025);

    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(level, when + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.036);

    osc.connect(gain);
    gain.connect(out);
    osc.start(when);
    osc.stop(when + 0.045);
  }

  public triggerGuitarChord(
    time: number,
    barIndex: number,
    stepInBar: number,
    timeSignature: TimeSignature,
    feel: ChordFeel,
    volume = 0.45,
    keyNote?: string
  ): void {
    const chordProgression = getGuitarProgression(keyNote, feel).bars;
    const chord = chordProgression[barIndex % chordProgression.length];

    let strumMode: "none" | "bass" | "full" | "soft" | "mute" = "none";
    if (timeSignature === "3/4") {
      if (stepInBar === 0) strumMode = "bass";
      else if (stepInBar === 4 || stepInBar === 8) strumMode = "soft";
    } else if (timeSignature === "6/8") {
      if (stepInBar === 0) strumMode = "bass";
      else if (stepInBar === 2 || stepInBar === 4 || stepInBar === 8 || stepInBar === 10)
        strumMode = "soft";
      else if (stepInBar === 6) strumMode = "full";
    } else if (feel === "bolero") {
      if (stepInBar === 0 || stepInBar === 8 || stepInBar === 12) strumMode = "bass";
      else if (stepInBar === 4 || stepInBar === 6 || stepInBar === 14) strumMode = "soft";
    } else if (feel === "rumba") {
      if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) strumMode = "bass";
      else if (stepInBar === 4 || stepInBar === 12) strumMode = "soft";
    } else if (feel === "chacha") {
      if (stepInBar === 0 || stepInBar === 8) strumMode = "bass";
      else if (stepInBar === 4 || stepInBar === 12) strumMode = "soft";
      else if (stepInBar === 14) strumMode = "full";
    } else if (feel === "disco") {
      if (stepInBar === 0 || stepInBar === 8) strumMode = "bass";
      else if (stepInBar === 2 || stepInBar === 6 || stepInBar === 10 || stepInBar === 14)
        strumMode = "mute";
    } else if (feel === "funk") {
      if (stepInBar === 0 || stepInBar === 10) strumMode = "bass";
      else if (stepInBar === 4 || stepInBar === 12) strumMode = "mute";
      else if (stepInBar === 6 || stepInBar === 14) strumMode = "soft";
    } else if (feel === "reggae") {
      // Đệm Reggae kinh điển: chặt skank gọn ở phách 2 và 4 (off-beat), bass dub ấm ở phách 3
      if (stepInBar === 8) strumMode = "bass";
      else if (stepInBar === 4 || stepInBar === 12) strumMode = "mute";
      else if (stepInBar === 6 || stepInBar === 14) strumMode = "soft";
    } else if (feel === "slowsurf") {
      // Đệm Slow Surf rải dây mộc đều đặn cho nhạc Trịnh & Acoustic 4/4
      if (stepInBar === 0 || stepInBar === 8) strumMode = "bass";
      else if (stepInBar === 2 || stepInBar === 4 || stepInBar === 6 || stepInBar === 10 || stepInBar === 12 || stepInBar === 14)
        strumMode = "soft";
    } else if (feel === "bossa") {
      if (stepInBar === 0 || stepInBar === 8) strumMode = "bass";
      else if (stepInBar === 3 || stepInBar === 6 || stepInBar === 10 || stepInBar === 14)
        strumMode = "soft";
    } else {
      if (stepInBar === 0) strumMode = "full";
      else if (stepInBar === 6 || stepInBar === 10) strumMode = "soft";
      else if (stepInBar === 12) strumMode = "soft";
    }

    if (strumMode === "none") return;

    const ctx = this.ensureContext();
    const baseTime = Math.max(ctx.currentTime, time);
    const out = this.createVoiceOutput(0.16);
    const notes = strumMode === "bass" ? [chord[0]] : strumMode === "soft" ? chord.slice(1) : chord;
    const duration = strumMode === "mute" ? 0.08 : strumMode === "bass" ? 0.5 : 0.38;
    const gainScale = strumMode === "soft" ? 0.55 : strumMode === "mute" ? 0.48 : 0.72;

    notes.forEach((freq, idx) => {
      const noteTime = baseTime + idx * 0.012;
      const osc = ctx.createOscillator();
      const bodyOsc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, noteTime);
      bodyOsc.type = "sine";
      bodyOsc.frequency.setValueAtTime(freq * 2, noteTime);

      const harmonicGain = ctx.createGain();
      harmonicGain.gain.setValueAtTime(strumMode === "mute" ? 0.06 : 0.14, noteTime);
      harmonicGain.gain.exponentialRampToValueAtTime(0.001, noteTime + Math.min(0.14, duration));

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(strumMode === "mute" ? 950 : 2100, noteTime);
      filter.frequency.exponentialRampToValueAtTime(540, noteTime + duration);

      gain.gain.setValueAtTime(0.001, noteTime);
      gain.gain.linearRampToValueAtTime(volume * gainScale * 0.22, noteTime + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.001, noteTime + duration);

      osc.connect(filter);
      bodyOsc.connect(harmonicGain);
      harmonicGain.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      osc.start(noteTime);
      bodyOsc.start(noteTime);
      osc.stop(noteTime + duration + 0.02);
      bodyOsc.stop(noteTime + Math.min(0.16, duration + 0.02));
    });
  }

  private triggerSynthBassFallback(
    ctx: AudioContext,
    when: number,
    vel: number,
    level: number,
    out: AudioNode,
    heel: boolean
  ): void {
    const osc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    const decay = heel ? 0.14 : 0.26;
    osc.type = "sine";
    osc.frequency.setValueAtTime(heel ? 195 : 158, when);
    osc.frequency.exponentialRampToValueAtTime(heel ? 88 : 58, when + 0.075);
    bodyGain.gain.setValueAtTime(0.001, when);
    bodyGain.gain.linearRampToValueAtTime(level * 0.9, when + 0.004);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, when + decay);
    osc.connect(bodyGain);
    bodyGain.connect(out);
    osc.start(when);
    osc.stop(when + decay + 0.02);
    void vel;
  }

  private triggerSynthSnareFallback(
    ctx: AudioContext,
    when: number,
    vel: number,
    level: number,
    out: AudioNode
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(1600, when);
    const g = ctx.createGain();
    g.gain.setValueAtTime(level * Math.min(1, vel) * 0.55, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.14);
    src.connect(hp);
    hp.connect(g);
    g.connect(out);
    src.start(when, Math.random() * 1.1, 0.16);
  }
}

export const cajonAudio = new CajonAudioEngine();

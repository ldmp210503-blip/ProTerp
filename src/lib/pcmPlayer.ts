const OUTPUT_SAMPLE_RATE = 24000;

function base64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const byteLength = binary.length;
  const buffer = new ArrayBuffer(byteLength);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(byteLength / 2);
  const view = new DataView(buffer);
  const samples = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return samples;
}

export class PcmStreamPlayer {
  private audioCtx: AudioContext | null = null;
  private nextStartTime = 0;
  private activeNodes = new Set<AudioBufferSourceNode>();
  private speaking = false;
  private releaseTimer: ReturnType<typeof setTimeout> | null = null;
  private onSpeakingChange: (speaking: boolean) => void;

  constructor(onSpeakingChange: (speaking: boolean) => void) {
    this.onSpeakingChange = onSpeakingChange;
  }

  private ensureContext(): AudioContext {
    if (!this.audioCtx) {
      try {
        this.audioCtx = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
      } catch {
        this.audioCtx = new AudioContext();
      }
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  private setSpeaking(next: boolean): void {
    if (this.speaking !== next) {
      this.speaking = next;
      this.onSpeakingChange(next);
    }
  }

  public enqueue(base64Pcm24k: string): void {
    const samples = base64Pcm16ToFloat32(base64Pcm24k);
    if (samples.length === 0) return;

    const ctx = this.ensureContext();
    const audioBuffer = ctx.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
    audioBuffer.copyToChannel(samples, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    if (this.releaseTimer) {
      clearTimeout(this.releaseTimer);
      this.releaseTimer = null;
    }

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + audioBuffer.duration;

    this.activeNodes.add(source);
    this.setSpeaking(true);

    source.onended = () => {
      this.activeNodes.delete(source);
      if (this.activeNodes.size === 0) {
        // Brief tail buffer so speaker echo decays before auto-resuming mic
        this.releaseTimer = setTimeout(() => {
          this.releaseTimer = null;
          if (this.activeNodes.size === 0) {
            this.setSpeaking(false);
          }
        }, 220);
      }
    };

    source.start(startAt);
  }

  public interrupt(): void {
    if (this.releaseTimer) {
      clearTimeout(this.releaseTimer);
      this.releaseTimer = null;
    }
    for (const node of this.activeNodes) {
      try {
        node.onended = null;
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already stopped nodes
      }
    }
    this.activeNodes.clear();
    this.nextStartTime = 0;
    this.setSpeaking(false);
  }

  public dispose(): void {
    this.interrupt();
    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      try {
        void ctx.close();
      } catch {
        // Ignore close errors
      }
    }
  }
}

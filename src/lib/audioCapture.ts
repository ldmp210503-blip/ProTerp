import type { AudioChannel } from '../types';

const TARGET_SAMPLE_RATE = 16000;

function downsampleTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === TARGET_SAMPLE_RATE) {
    return input;
  }
  const ratio = inputSampleRate / TARGET_SAMPLE_RATE;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const result = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const low = Math.floor(srcIndex);
    const high = Math.min(low + 1, input.length - 1);
    const frac = srcIndex - low;
    result[i] = input[low] * (1 - frac) + input[high] * frac;
  }
  return result;
}

function float32ToPcm16Base64(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function computeRmsLevel(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sum / samples.length);
  // Gentle perceptual scaling for quiet/normal speech
  return Math.min(100, Math.round(Math.pow(rms * 4.5, 0.75) * 100));
}

export interface AudioCaptureHandle {
  channel: AudioChannel;
  label: string;
  stop: () => void;
}

interface CaptureOptions {
  channel: AudioChannel;
  deviceId?: string;
  onPcmChunk: (base64Pcm16k: string) => void;
  onPcmFloat32?: (pcm16k: Float32Array) => void;
  onLevel: (level: number) => void;
  onEnded: () => void;
}

export async function startAudioCapture(options: CaptureOptions): Promise<AudioCaptureHandle> {
  const { channel, deviceId, onPcmChunk, onPcmFloat32, onLevel, onEnded } = options;

  if (!navigator.mediaDevices) {
    throw new Error('Tu navegador no permite la captura de audio en este contexto.');
  }

  let stream: MediaStream;

  if (channel === 'mic') {
    if (!navigator.mediaDevices.getUserMedia) {
      throw new Error('El acceso al micrófono no está disponible en este navegador.');
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
    } catch (err) {
      const domErr = err as DOMException;
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        throw new Error('Permiso de micrófono denegado. Habilita el micrófono en la barra del navegador e inténtalo de nuevo.');
      }
      if (domErr?.name === 'NotFoundError') {
        throw new Error('No se detectó ningún micrófono conectado.');
      }
      throw new Error(`No se pudo iniciar el micrófono: ${domErr?.message || 'error desconocido'}.`);
    }
  } else {
    if (!navigator.mediaDevices.getDisplayMedia) {
      throw new Error('Tu navegador no admite la captura de audio de pantalla. Usa Chrome o Edge en escritorio.');
    }
    try {
      const displayConstraints = {
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        systemAudio: 'include',
        preferCurrentTab: false,
      } as DisplayMediaStreamOptions;

      stream = await navigator.mediaDevices.getDisplayMedia(displayConstraints);
    } catch (err) {
      const domErr = err as DOMException;
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'AbortError') {
        throw new Error('Captura de pantalla cancelada o sin permiso.');
      }
      throw new Error(`No se pudo capturar el audio de la pantalla: ${domErr?.message || 'error desconocido'}.`);
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error(
        'La ventana o pestaña elegida no incluyó audio. Vuelve a intentarlo y marca la casilla «Compartir audio de la pestaña» o «Compartir audio del sistema».'
      );
    }
  }

  const audioTrack = stream.getAudioTracks()[0];
  const label = audioTrack?.label || (channel === 'screen' ? 'Audio de pantalla' : 'Micrófono predeterminado');

  // Create audio graph using a muted GainNode to prevent acoustic feedback while keeping ScriptProcessor alive
  let audioCtx: AudioContext;
  try {
    audioCtx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
  } catch {
    audioCtx = new AudioContext();
  }

  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  const audioOnlyStream = new MediaStream([audioTrack]);
  const source = audioCtx.createMediaStreamSource(audioOnlyStream);
  // Smaller 64ms (@16kHz) / 42ms (@48kHz) frame size cuts browser-to-ASR buffering latency in half
  const bufferSize = audioCtx.sampleRate <= 24000 ? 1024 : 2048;
  const processor = audioCtx.createScriptProcessor(bufferSize, 1, 1);
  const muteGain = audioCtx.createGain();
  muteGain.gain.value = 0;

  let stopped = false;

  processor.onaudioprocess = (event: AudioProcessingEvent) => {
    if (stopped) return;
    const rawChannelData = event.inputBuffer.getChannelData(0);
    const level = computeRmsLevel(rawChannelData);
    onLevel(level);

    const pcm16k = downsampleTo16k(rawChannelData, audioCtx.sampleRate);
    if (onPcmFloat32) {
      onPcmFloat32(pcm16k);
    }
    const base64 = float32ToPcm16Base64(pcm16k);
    onPcmChunk(base64);
  };

  source.connect(processor);
  processor.connect(muteGain);
  muteGain.connect(audioCtx.destination);

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    onLevel(0);
    try {
      processor.disconnect();
      source.disconnect();
      muteGain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    try {
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      // Ignore stop errors
    }
    try {
      void audioCtx.close();
    } catch {
      // Ignore close errors
    }
  };

  const handleTrackEnded = () => {
    if (!stopped) {
      cleanup();
      onEnded();
    }
  };

  audioTrack.addEventListener('ended', handleTrackEnded, { once: true });
  const videoTrack = stream.getVideoTracks()[0];
  if (videoTrack) {
    videoTrack.addEventListener('ended', handleTrackEnded, { once: true });
  }

  return {
    channel,
    label,
    stop: cleanup,
  };
}

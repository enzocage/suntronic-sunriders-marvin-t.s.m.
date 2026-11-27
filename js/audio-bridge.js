/**
 * Main-thread Web Audio bridge for PaulaProcessor AudioWorklet + offline WAV export.
 */

import { M68K } from './m68k.js';
import { SunTronicRuntime } from './suntronic-loader.js';
import { PaulaEngine } from './paula.js';

function serializeSampleMap(sampleMap) {
  const out = {};
  if (!sampleMap) return out;
  const entries =
    sampleMap instanceof Map ? sampleMap.entries() : Object.entries(sampleMap);
  for (const [key, val] of entries) {
    if (!val) continue;
    if (val instanceof Uint8Array) {
      out[key] = new Uint8Array(val);
    } else if (val instanceof ArrayBuffer) {
      out[key] = new Uint8Array(val.slice(0));
    } else if (ArrayBuffer.isView(val)) {
      out[key] = new Uint8Array(
        val.buffer.slice(val.byteOffset, val.byteOffset + val.byteLength)
      );
    }
  }
  return out;
}

function encodeStereoWav(leftFloat, rightFloat, sampleRate) {
  const numFrames = leftFloat.length;
  const dataBytes = numFrames * 4;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(off + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 2, true); // Stereo
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true); // Byte rate
  view.setUint16(32, 4, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, leftFloat[i]));
    const r = Math.max(-1, Math.min(1, rightFloat[i]));
    view.setInt16(offset, l < 0 ? Math.round(l * 32768) : Math.round(l * 32767), true);
    view.setInt16(offset + 2, r < 0 ? Math.round(r * 32768) : Math.round(r * 32767), true);
    offset += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export class AudioBridge {
  constructor() {
    this.ctx = null;
    this.node = null;
    this.initPromise = null;

    this.onTelemetry = null;
    this.onSongEnd = null;
    this.onLoaded = null;
    this.onError = null;

    this._nextRequestId = 1;
    this._pendingLoads = new Map();

    // Cached parameters so exportWav matches live settings
    this._volume = 0.85;
    this._stereo = 0.75;
    this._ledFilter = false;
    this._superMode = true;
    this._clockMode = 'pal';
    this._speedScale = 1.0;
    this._pitchTranspose = 0;
    this._panSwap = false;
    this._eq = [3.5, -1.5, 3.2];
    this._reverbWet = 0.13;
    this._monoMix = false;
    this._channelGains = [1.0, 1.0, 1.0, 1.0];
    this._loopA = null;
    this._loopB = null;
    this._mutes = [false, false, false, false];
    this._recDest = null;
    this._recorder = null;
    this._recChunks = [];
  }

  async init() {
    if (this.node && this.ctx) {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      return;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        throw new Error('Web Audio API is not supported in this browser.');
      }

      const ctx = new AudioCtx();
      const workletUrl = new URL('./paula-worklet.js', import.meta.url).href;
      await ctx.audioWorklet.addModule(workletUrl);

      const node = new AudioWorkletNode(ctx, 'paula-processor', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });

      node.port.onmessage = (event) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'telemetry') {
          this.onTelemetry?.(msg.telemetry);
        } else if (msg.type === 'songEnd') {
          this.onSongEnd?.(msg.songEndCount);
        } else if (msg.type === 'loaded') {
          const pending = this._pendingLoads.get(msg.requestId);
          if (pending) {
            this._pendingLoads.delete(msg.requestId);
            pending.resolve(msg.meta);
          }
          if (msg.telemetry) {
            this.onTelemetry?.(msg.telemetry);
          }
          this.onLoaded?.(msg.meta);
        } else if (msg.type === 'error') {
          const pending = this._pendingLoads.get(msg.requestId);
          if (pending) {
            this._pendingLoads.delete(msg.requestId);
            pending.reject(new Error(msg.error || 'Worklet load error'));
          }
          this.onError?.(msg.error);
        }
      };

      node.connect(ctx.destination);
      if (typeof ctx.createMediaStreamDestination === 'function') {
        try {
          this._recDest = ctx.createMediaStreamDestination();
          node.connect(this._recDest);
        } catch {
          this._recDest = null;
        }
      }
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      this.ctx = ctx;
      this.node = node;
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  async _ensureActive() {
    if (!this.node || !this.ctx) {
      await this.init();
    } else if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  async loadSong(modBuf, sampleMap, subsong = 0) {
    await this._ensureActive();
    const requestId = this._nextRequestId++;
    const moduleBuffer =
      modBuf instanceof ArrayBuffer
        ? modBuf.slice(0)
        : modBuf.buffer.slice(modBuf.byteOffset, modBuf.byteOffset + modBuf.byteLength);

    const serializedSamples = serializeSampleMap(sampleMap);

    return new Promise((resolve, reject) => {
      this._pendingLoads.set(requestId, { resolve, reject });
      this.node.port.postMessage(
        {
          type: 'load',
          requestId,
          moduleBuffer,
          sampleMap: serializedSamples,
          subsong,
        },
        [moduleBuffer]
      );
    });
  }

  play() {
    if (!this.node) return;
    if (this.ctx?.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.node.port.postMessage({ type: 'play' });
  }

  pause() {
    this.node?.port.postMessage({ type: 'pause' });
  }

  stop() {
    this.node?.port.postMessage({ type: 'stop' });
  }

  setSubsong(n) {
    this.node?.port.postMessage({ type: 'setSubsong', subsong: n | 0 });
  }

  setVolume(v) {
    this._volume = Number(v);
    this.node?.port.postMessage({ type: 'setVolume', volume: this._volume });
  }

  setStereo(s) {
    this._stereo = Number(s);
    this.node?.port.postMessage({ type: 'setStereo', stereo: this._stereo });
  }

  setLedFilter(b) {
    this._ledFilter = Boolean(b);
    this.node?.port.postMessage({ type: 'setLedFilter', enabled: this._ledFilter });
  }

  setSuperMode(enabled) {
    this._superMode = Boolean(enabled);
    this.node?.port.postMessage({ type: 'setSuperMode', enabled: this._superMode });
  }

  setChannelMute(ch, m) {
    const idx = ch | 0;
    if (idx >= 0 && idx < 4) {
      this._mutes[idx] = Boolean(m);
    }
    this.node?.port.postMessage({
      type: 'setChannelMute',
      channel: idx,
      muted: Boolean(m),
    });
  }

  setClockMode(mode) {
    this._clockMode = mode === 'ntsc' ? 'ntsc' : 'pal';
    this.node?.port.postMessage({ type: 'setClockMode', mode: this._clockMode });
  }

  setSpeedScale(scale) {
    const s = Number(scale);
    this._speedScale = Number.isFinite(s) ? Math.max(0.5, Math.min(2.0, s)) : 1.0;
    this.node?.port.postMessage({ type: 'setSpeedScale', scale: this._speedScale });
  }

  setPitchTranspose(semitones) {
    const st = Number(semitones);
    this._pitchTranspose = Number.isFinite(st) ? Math.max(-12, Math.min(12, Math.round(st))) : 0;
    this.node?.port.postMessage({ type: 'setPitchTranspose', semitones: this._pitchTranspose });
  }

  setPanSwap(enabled) {
    this._panSwap = Boolean(enabled);
    this.node?.port.postMessage({ type: 'setPanSwap', enabled: this._panSwap });
  }

  setEq(lowDb, midDb, highDb) {
    this._eq = [Number(lowDb) || 0, Number(midDb) || 0, Number(highDb) || 0];
    this.node?.port.postMessage({
      type: 'setEq',
      lowDb: this._eq[0],
      midDb: this._eq[1],
      highDb: this._eq[2],
    });
  }

  setReverbWet(wet) {
    const w = Number(wet);
    this._reverbWet = Number.isFinite(w) ? Math.max(0, Math.min(0.45, w)) : 0.13;
    this.node?.port.postMessage({ type: 'setReverbWet', wet: this._reverbWet });
  }

  setChannelGain(chIdx, gain) {
    const g = Number(gain);
    if (chIdx >= 0 && chIdx < 4 && Number.isFinite(g)) {
      this._channelGains[chIdx] = Math.max(0, Math.min(1.5, g));
      this.node?.port.postMessage({ type: 'setChannelGain', channel: chIdx, gain: this._channelGains[chIdx] });
    }
  }

  setMonoMix(enabled) {
    this._monoMix = Boolean(enabled);
    this.node?.port.postMessage({ type: 'setMonoMix', enabled: this._monoMix });
  }

  canRecordLive() {
    return typeof window !== 'undefined' && typeof window.MediaRecorder === 'function';
  }

  async startRecording() {
    await this._ensureActive();
    if (!this._recDest || typeof window.MediaRecorder !== 'function') {
      throw new Error('Live-Audio-Aufnahme wird von diesem Browser nicht unterstützt.');
    }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((m) =>
      MediaRecorder.isTypeSupported(m)
    );
    this._recChunks = [];
    const rec = mime ? new MediaRecorder(this._recDest.stream, { mimeType: mime }) : new MediaRecorder(this._recDest.stream);
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this._recChunks.push(ev.data);
    };
    rec.start(250);
    this._recorder = rec;
    return mime || 'audio/webm';
  }

  async stopRecording() {
    const rec = this._recorder;
    if (!rec) return null;
    this._recorder = null;
    if (rec.state === 'inactive') {
      return new Blob(this._recChunks, { type: rec.mimeType || 'audio/webm' });
    }
    return new Promise((resolve) => {
      rec.onstop = () => {
        resolve(new Blob(this._recChunks, { type: rec.mimeType || 'audio/webm' }));
      };
      rec.stop();
    });
  }

  setAbLoop(loopA, loopB) {
    this._loopA = loopA;
    this._loopB = loopB;
    this.node?.port.postMessage({ type: 'setAbLoop', loopA, loopB });
  }

  seek(seconds) {
    this.node?.port.postMessage({ type: 'seek', seconds: Math.max(0, Number(seconds) || 0) });
  }

  auditionSample(bytes, period = 250) {
    if (!this.node || !bytes) return;
    if (this.ctx?.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const copy =
      bytes instanceof Int8Array
        ? new Int8Array(bytes)
        : bytes instanceof Uint8Array
          ? new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice()
          : new Int8Array(bytes);
    this.node.port.postMessage({
      type: 'auditionSample',
      bytes: copy,
      period,
    });
  }

  async exportWav(modBuf, sampleMap, subsong = 0, durationSec = 90, options = {}) {
    const sampleRate = options.sampleRate || this.ctx?.sampleRate || 48000;
    const useSuper = options.superMode !== undefined ? Boolean(options.superMode) : this._superMode;
    const fadeOutSec = Math.max(0, Number(options.fadeOutSec ?? 0));
    const dur = Math.max(1, Math.min(600, Number(durationSec) || 90));
    const totalFrames = Math.floor(sampleRate * dur);

    const cpu = new M68K();
    const paula = new PaulaEngine(cpu, null, sampleRate);
    const runtime = new SunTronicRuntime(cpu, paula);
    paula.runtime = runtime;

    paula.setVolume(this._volume);
    paula.setStereo(this._stereo);
    paula.setLedFilter(this._ledFilter);
    paula.setSuperMode(useSuper);
    if (useSuper) paula.superMix = 1;
    paula.setClockMode(this._clockMode);
    if (!options.batch) {
      paula.setSpeedScale(this._speedScale);
      paula.setPitchTranspose(this._pitchTranspose);
      paula.setPanSwap(this._panSwap);
      paula.setEq(this._eq[0], this._eq[1], this._eq[2]);
      paula.setReverbWet(this._reverbWet);
      paula.setMonoMix(this._monoMix);
    }
    const soloCh = typeof options.soloChannel === 'number' ? options.soloChannel : -1;
    for (let i = 0; i < 4; i++) {
      const muted = soloCh >= 0 ? i !== soloCh : this._mutes[i];
      paula.setChannelMute(i, muted);
      if (!options.batch) paula.setChannelGain(i, this._channelGains[i]);
    }

    const modCopy =
      modBuf instanceof ArrayBuffer
        ? modBuf.slice(0)
        : modBuf.buffer.slice(modBuf.byteOffset, modBuf.byteOffset + modBuf.byteLength);

    runtime.load(modCopy, sampleMap || {}, subsong || 0);
    paula.ticks = 0;
    paula.tickAccum = 0;

    const leftAll = new Float32Array(totalFrames);
    const rightAll = new Float32Array(totalFrames);
    const chunkSize = 4096;
    const chunkL = new Float32Array(chunkSize);
    const chunkR = new Float32Array(chunkSize);

    let offset = 0;
    let chunkCounter = 0;
    while (offset < totalFrames) {
      const n = Math.min(chunkSize, totalFrames - offset);
      paula.renderBlock(chunkL, chunkR, n, true);
      leftAll.set(n === chunkSize ? chunkL : chunkL.subarray(0, n), offset);
      rightAll.set(n === chunkSize ? chunkR : chunkR.subarray(0, n), offset);
      offset += n;

      if (++chunkCounter % 16 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    if (fadeOutSec > 0 && totalFrames > sampleRate * 2) {
      const fadeSamples = Math.min(Math.floor(fadeOutSec * sampleRate), Math.floor(totalFrames * 0.25));
      const fadeStart = totalFrames - fadeSamples;
      for (let i = 0; i < fadeSamples; i++) {
        const g = 1 - i / fadeSamples;
        leftAll[fadeStart + i] *= g;
        rightAll[fadeStart + i] *= g;
      }
    }

    return encodeStereoWav(leftAll, rightAll, sampleRate);
  }

  async exportMp3(modBuf, sampleMap, subsong = 0, durationSec = 90, meta = {}) {
    const sampleRate = 44100;
    const wavBlob = await this.exportWav(modBuf, sampleMap, subsong, durationSec, {
      sampleRate,
      superMode: meta.superMode !== undefined ? Boolean(meta.superMode) : this._superMode,
      fadeOutSec: meta.fadeOutSec ?? 1.5,
    });

    const params = new URLSearchParams({
      title: meta.title || 'SunTronic Track',
      artist: meta.artist || 'The Sunriders (TSM)',
      album: meta.album || 'SunTronic Amiga Collection',
      comment: meta.comment || 'Amiga 68000 / Paula 8364 Emulation',
      filename: meta.filename || 'suntronic.mp3',
      sampleRate: String(sampleRate),
    });

    const res = await fetch(`/api/export-mp3?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: wavBlob,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Server MP3 encode failed (${res.status}): ${errText}`);
    }
    return res.blob();
  }
}

/**
 * AudioWorkletProcessor running M68K + SunTronicRuntime + PaulaEngine in real time.
 */

import { M68K } from './m68k.js';
import { SunTronicRuntime } from './suntronic-loader.js';
import { PaulaEngine } from './paula.js';

class PaulaProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    const sr = typeof sampleRate === 'number' && sampleRate > 0 ? sampleRate : 48000;

    this.cpu = new M68K();
    this.paula = new PaulaEngine(this.cpu, null, sr);
    this.runtime = new SunTronicRuntime(this.cpu, this.paula);
    this.paula.runtime = this.runtime;

    this.loaded = false;
    this.playing = false;
    this.lastSongEndCount = 0;

    this.framesSinceTelemetry = 0;
    this.telemetryIntervalFrames = Math.max(128, Math.round(sr / 60));

    this.port.onmessage = (event) => {
      this._handleMessage(event.data);
    };
  }

  _handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    switch (msg.type) {
      case 'load': {
        const reqId = msg.requestId ?? null;
        try {
          this.playing = false;
          this.loaded = false;
          this.paula.reset();
          this.lastSongEndCount = 0;

          const meta = this.runtime.load(
            msg.moduleBuffer,
            msg.sampleMap || {},
            msg.subsong || 0
          );

          // Clear tick counter after InitSound while preserving DMA/timer state written by InitSound
          this.paula.ticks = 0;
          this.paula.tickAccum = 0;
          this.paula.songEnded = false;
          this.paula.songEndCount = 0;
          this.loaded = true;

          this.port.postMessage({
            type: 'loaded',
            requestId: reqId,
            meta,
            telemetry: this.paula.getTelemetry(),
          });
        } catch (err) {
          this.loaded = false;
          this.playing = false;
          this.port.postMessage({
            type: 'error',
            requestId: reqId,
            error: err?.message || String(err),
          });
        }
        break;
      }

      case 'play': {
        if (this.loaded) {
          this.paula.channels[0].auditionBuf = null;
          this.playing = true;
        }
        break;
      }

      case 'pause': {
        this.playing = false;
        break;
      }

      case 'stop': {
        this.playing = false;
        if (this.loaded) {
          if (typeof this.runtime.stop === 'function') {
            try {
              this.runtime.stop();
            } catch {
              // ignore stop hook errors
            }
          }
          this.paula.reset();
          this.lastSongEndCount = 0;
          if (typeof this.runtime.initSubsong === 'function') {
            try {
              this.runtime.initSubsong(this.runtime.subsong || 0);
              this.paula.ticks = 0;
              this.paula.tickAccum = 0;
            } catch {
              // ignore
            }
          }
        } else {
          this.paula.reset();
        }
        break;
      }

      case 'setSubsong': {
        if (!this.loaded) break;
        try {
          this.paula.reset();
          this.lastSongEndCount = 0;
          this.runtime.initSubsong(msg.subsong || 0);
          this.paula.ticks = 0;
          this.paula.tickAccum = 0;
          this.port.postMessage({
            type: 'telemetry',
            telemetry: this.paula.getTelemetry(),
          });
        } catch (err) {
          this.port.postMessage({
            type: 'error',
            error: err?.message || String(err),
          });
        }
        break;
      }

      case 'setVolume':
        this.paula.setVolume(msg.volume);
        break;

      case 'setStereo':
        this.paula.setStereo(msg.stereo);
        break;

      case 'setLedFilter':
        this.paula.setLedFilter(msg.enabled);
        break;

      case 'setSuperMode':
        this.paula.setSuperMode(Boolean(msg.enabled));
        break;

      case 'setChannelMute':
        this.paula.setChannelMute(msg.channel, msg.muted);
        break;

      case 'setClockMode':
        this.paula.setClockMode(msg.mode);
        break;

      case 'setSpeedScale':
        this.paula.setSpeedScale(msg.scale);
        break;

      case 'setPitchTranspose':
        this.paula.setPitchTranspose(msg.semitones);
        break;

      case 'setPanSwap':
        this.paula.setPanSwap(Boolean(msg.enabled));
        break;

      case 'setEq':
        this.paula.setEq(msg.lowDb, msg.midDb, msg.highDb);
        break;

      case 'setReverbWet':
        this.paula.setReverbWet(msg.wet);
        break;

      case 'setChannelGain':
        this.paula.setChannelGain(msg.channel, msg.gain);
        break;

      case 'setMonoMix':
        this.paula.setMonoMix(Boolean(msg.enabled));
        break;

      case 'setAbLoop':
        this.paula.setAbLoop(msg.loopA, msg.loopB);
        break;

      case 'seek':
        if (this.loaded) {
          this.paula.seekToSeconds(msg.seconds);
          this.lastSongEndCount = this.paula.songEndCount;
          this.port.postMessage({
            type: 'telemetry',
            telemetry: this.paula.getTelemetry(),
          });
        }
        break;

      case 'auditionSample':
        this.playing = false;
        this.paula.auditionSample(msg.bytes, msg.period ?? 250);
        this.framesSinceTelemetry = this.telemetryIntervalFrames;
        break;

      default:
        break;
    }
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const left = output[0];
    const right = output.length > 1 ? output[1] : output[0];
    const numFrames = left.length;

    const ch0 = this.paula.channels[0];
    const isAuditioning = ch0.auditionBuf !== null && ch0.dmaOn;

    if (this.playing && this.loaded) {
      this.paula.renderBlock(left, right, numFrames, true);
    } else if (isAuditioning) {
      this.paula.renderBlock(left, right, numFrames, false);
    } else {
      left.fill(0);
      if (right !== left) right.fill(0);
    }

    const endCount = Math.max(
      this.paula.songEndCount,
      this.runtime && typeof this.runtime.songEndCount === 'number'
        ? this.runtime.songEndCount
        : 0
    );
    if (endCount > this.lastSongEndCount) {
      this.lastSongEndCount = endCount;
      this.port.postMessage({ type: 'songEnd', songEndCount: endCount });
    }

    if ((this.playing && this.loaded) || isAuditioning) {
      this.framesSinceTelemetry += numFrames;
      if (this.framesSinceTelemetry >= this.telemetryIntervalFrames) {
        this.framesSinceTelemetry = 0;
        this.port.postMessage({
          type: 'telemetry',
          telemetry: this.paula.getTelemetry(),
        });
      }
    }

    return true;
  }
}

registerProcessor('paula-processor', PaulaProcessor);

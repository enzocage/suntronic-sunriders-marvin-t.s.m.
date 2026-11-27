/**
 * Amiga Paula (8364) 4-Channel DMA Audio Engine
 * Supports PAL/NTSC clocks, double-latched DMA pointers, WaitAudioDMA,
 * ADKCON AM/FM modulation, L-R-R-L stereo panning, A500 + LED filters,
 * and 2048-point FFT 32-band spectrum + oscilloscope telemetry.
 */

export const PAL_CLOCK = 3546895;
export const NTSC_CLOCK = 3579545;
export const CIA_PAL_CLOCK = 709379.0;

const FFT_SIZE = 2048;
const SPECTRUM_BANDS = 32;
const CH_WAVE_LEN = 64;
const MASTER_WAVE_LEN = 128;

function toInt8Array(input) {
  if (!input) return new Int8Array(0);
  if (input instanceof Int8Array) return input;
  if (input instanceof ArrayBuffer) return new Int8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Int8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  const out = new Int8Array(input.length);
  for (let i = 0; i < input.length; i++) {
    out[i] = input[i] & 0xff;
  }
  return out;
}

export class PaulaEngine {
  constructor(cpu = null, runtime = null, sampleRate = 48000) {
    this.cpu = cpu;
    this.runtime = runtime;
    this.sampleRate = sampleRate || 48000;

    this.clockMode = 'pal';
    this.clockHz = PAL_CLOCK;

    this.ciaTimer = 14200;
    this.ciaHz = CIA_PAL_CLOCK / this.ciaTimer;
    this.samplesPerTick = this.sampleRate / this.ciaHz;
    this.tickAccum = 0;

    this.ticks = 0;
    this.dmacon = 0;
    this.adkcon = 0;
    this.songEnded = false;
    this.songEndCount = 0;

    this.stereoSep = 0.75;
    this.masterVolume = 0.85;
    this.ledFilter = false;
    this.superMode = true;
    this.superMix = 1;
    this.superRampStep = 1 / (0.025 * this.sampleRate);
    this.volRampAlpha = 1 - Math.exp((-2 * Math.PI * 350) / this.sampleRate);

    this.speedScale = 1.0;
    this.pitchTranspose = 0;
    this.pitchFactor = 1.0;
    this.panSwap = false;
    this.loopA = null;
    this.loopB = null;
    this.elapsedSec = 0;
    this.peakBlockL = 0;
    this.peakBlockR = 0;
    this.clippedFrames = 0;
    this.lastLoopJumpAtTicks = -999;

    this.eqLowDb = 3.5;
    this.eqMidDb = -1.5;
    this.eqHighDb = 3.2;
    this.reverbWet = 0.13;
    this.monoMix = false;
    this.channelGains = [1.0, 1.0, 1.0, 1.0];

    this.channels = Array.from({ length: 4 }, () => ({
      nextLoc: 0,
      nextLen: 1,
      curLoc: 0,
      curLen: 0,
      pos: 0,
      period: 0,
      vol: 0,
      dmaOn: false,
      justEnabled: false,
      muted: false,
      rawSample: 0,
      smoothVol: 0,
      lastSample: 0,
      declickOffset: 0,
      rmsAcc: 0,
      peakAcc: 0,
      rmsSamples: 0,
      rms: 0,
      peak: 0,
      waveRing: new Float32Array(CH_WAVE_LEN),
      waveOut: new Float32Array(CH_WAVE_LEN),
      waveIdx: 0,
      waveDecim: 0,
      auditionBuf: null,
    }));

    // Master stereo ring buffers (128 samples)
    this.masterRingL = new Float32Array(MASTER_WAVE_LEN);
    this.masterRingR = new Float32Array(MASTER_WAVE_LEN);
    this.masterOutL = new Float32Array(MASTER_WAVE_LEN);
    this.masterOutR = new Float32Array(MASTER_WAVE_LEN);
    this.masterIdx = 0;

    // A500 4.4kHz 1-pole LPF state
    this.a500Alpha = 1 - Math.exp((-2 * Math.PI * 4420) / this.sampleRate);
    this.a500L = 0;
    this.a500R = 0;

    // Switchable LED Filter (3.3kHz 2-pole Butterworth biquad)
    this._initLedBiquad();
    this.ledZ1L = 0;
    this.ledZ2L = 0;
    this.ledZ1R = 0;
    this.ledZ2R = 0;

    // SUPER HD Mastering DSP state (zero-allocation in renderBlock)
    this._initSuperDsp();

    // 2048-point FFT state for 32-band spectrum
    this.fftRing = new Float32Array(FFT_SIZE);
    this.fftRingIdx = 0;
    this.fftRe = new Float32Array(FFT_SIZE);
    this.fftIm = new Float32Array(FFT_SIZE);
    this.spectrum = new Float32Array(SPECTRUM_BANDS);
    this._initFftTables();
  }

  _initSuperDsp() {
    const sr = this.sampleRate;
    const scale = sr / 44100;

    // DC Blocker (22 Hz HPF)
    this.dcAlpha = Math.exp((-2 * Math.PI * 22) / sr);
    this.dcXPrevL = 0;
    this.dcYPrevL = 0;
    this.dcXPrevR = 0;
    this.dcYPrevR = 0;

    // Mono-Bass Side LPF (140 Hz)
    this.monoBassAlpha = 1 - Math.exp((-2 * Math.PI * 140) / sr);
    this.sideLowState = 0;

    // Harmonic Air Exciter HPF (3.2 kHz)
    this.exciterAlpha = 1 - Math.exp((-2 * Math.PI * 3200) / sr);
    this.excLpL = 0;
    this.excLpR = 0;

    // 3-Band Mastering EQ (Low Shelf +3.5dB @85Hz, Mid Cut -1.5dB @380Hz, High Shelf +3.2dB @8500Hz)
    this.eqLow = this._calcShelfBiquad(85, 3.5, 0.7, false);
    this.eqMid = this._calcPeakBiquad(380, -1.5, 1.1);
    this.eqHigh = this._calcShelfBiquad(8500, 3.2, 0.7, true);
    this.eqStates = new Float64Array(12);

    // Subtle Studio Stereo Plate Reverb (4 damped combs + 2 series allpass per channel)
    const combBase = [1116, 1188, 1277, 1356];
    this.combL = combBase.map((len) => new Float32Array(Math.max(64, Math.round(len * scale))));
    this.combR = combBase.map((len) => new Float32Array(Math.max(64, Math.round((len + 23) * scale))));
    this.combIdxL = new Int32Array(4);
    this.combIdxR = new Int32Array(4);
    this.combLpL = new Float32Array(4);
    this.combLpR = new Float32Array(4);

    const apBase = [225, 556];
    this.apL = apBase.map((len) => new Float32Array(Math.max(32, Math.round(len * scale))));
    this.apR = apBase.map((len) => new Float32Array(Math.max(32, Math.round((len + 23) * scale))));
    this.apIdxL = new Int32Array(2);
    this.apIdxR = new Int32Array(2);

    // Bus Limiter
    this.limAttack = 1 - Math.exp(-1 / (0.002 * sr));
    this.limRelease = 1 - Math.exp(-1 / (0.08 * sr));
    this.limEnv = 0;
  }

  _calcShelfBiquad(freq, dbGain, slope, isHigh) {
    const w0 = (2 * Math.PI * Math.min(freq, this.sampleRate * 0.45)) / this.sampleRate;
    const cosw0 = Math.cos(w0);
    const sinw0 = Math.sin(w0);
    const A = Math.pow(10, dbGain / 40);
    const alpha = (sinw0 / 2) * Math.sqrt((A + 1 / A) * (1 / slope - 1) + 2);
    const sq = 2 * Math.sqrt(A) * alpha;
    let b0, b1, b2, a0, a1, a2;
    if (!isHigh) {
      b0 = A * (A + 1 - (A - 1) * cosw0 + sq);
      b1 = 2 * A * (A - 1 - (A + 1) * cosw0);
      b2 = A * (A + 1 - (A - 1) * cosw0 - sq);
      a0 = A + 1 + (A - 1) * cosw0 + sq;
      a1 = -2 * (A - 1 + (A + 1) * cosw0);
      a2 = A + 1 + (A - 1) * cosw0 - sq;
    } else {
      b0 = A * (A + 1 + (A - 1) * cosw0 + sq);
      b1 = -2 * A * (A - 1 + (A + 1) * cosw0);
      b2 = A * (A + 1 + (A - 1) * cosw0 - sq);
      a0 = A + 1 - (A - 1) * cosw0 + sq;
      a1 = 2 * (A - 1 - (A + 1) * cosw0);
      a2 = A + 1 - (A - 1) * cosw0 - sq;
    }
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
  }

  _calcPeakBiquad(freq, dbGain, q) {
    const w0 = (2 * Math.PI * Math.min(freq, this.sampleRate * 0.45)) / this.sampleRate;
    const cosw0 = Math.cos(w0);
    const sinw0 = Math.sin(w0);
    const A = Math.pow(10, dbGain / 40);
    const alpha = sinw0 / (2 * q);
    const b0 = 1 + alpha * A;
    const b1 = -2 * cosw0;
    const b2 = 1 - alpha * A;
    const a0 = 1 + alpha / A;
    const a1 = -2 * cosw0;
    const a2 = 1 - alpha / A;
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
  }

  _initLedBiquad() {
    const w0 = (2 * Math.PI * 3300) / this.sampleRate;
    const cosw0 = Math.cos(w0);
    const sinw0 = Math.sin(w0);
    const alpha = sinw0 / (2 * Math.SQRT2);
    const a0 = 1 + alpha;
    this.ledB0 = (1 - cosw0) / 2 / a0;
    this.ledB1 = (1 - cosw0) / a0;
    this.ledB2 = this.ledB0;
    this.ledA1 = (-2 * cosw0) / a0;
    this.ledA2 = (1 - alpha) / a0;
  }

  _initFftTables() {
    this.hann = new Float32Array(FFT_SIZE);
    for (let i = 0; i < FFT_SIZE; i++) {
      this.hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
    }

    const bits = Math.log2(FFT_SIZE) | 0;
    this.bitRev = new Uint16Array(FFT_SIZE);
    for (let i = 0; i < FFT_SIZE; i++) {
      let x = i;
      let r = 0;
      for (let b = 0; b < bits; b++) {
        r = (r << 1) | (x & 1);
        x >>>= 1;
      }
      this.bitRev[i] = r;
    }

    this.twiddleCos = new Float32Array(FFT_SIZE >> 1);
    this.twiddleSin = new Float32Array(FFT_SIZE >> 1);
    for (let i = 0; i < FFT_SIZE >> 1; i++) {
      const ang = (-2 * Math.PI * i) / FFT_SIZE;
      this.twiddleCos[i] = Math.cos(ang);
      this.twiddleSin[i] = Math.sin(ang);
    }

    // Logarithmic bin ranges for 32 bands (45 Hz .. 18000 Hz)
    const minFreq = 45;
    const maxFreq = Math.min(18000, this.sampleRate * 0.45);
    const binHz = this.sampleRate / FFT_SIZE;
    this.bandLo = new Float32Array(SPECTRUM_BANDS);
    this.bandHi = new Float32Array(SPECTRUM_BANDS);
    for (let b = 0; b < SPECTRUM_BANDS; b++) {
      const f0 = minFreq * Math.pow(maxFreq / minFreq, b / SPECTRUM_BANDS);
      const f1 = minFreq * Math.pow(maxFreq / minFreq, (b + 1) / SPECTRUM_BANDS);
      this.bandLo[b] = Math.max(1, f0 / binHz);
      this.bandHi[b] = Math.min(FFT_SIZE / 2 - 1, Math.max(this.bandLo[b] + 0.5, f1 / binHz));
    }
  }

  reset() {
    this.ticks = 0;
    this.tickAccum = 0;
    this.dmacon = 0;
    this.adkcon = 0;
    this.songEnded = false;
    this.songEndCount = 0;

    for (const ch of this.channels) {
      ch.nextLoc = 0;
      ch.nextLen = 1;
      ch.curLoc = 0;
      ch.curLen = 0;
      ch.pos = 0;
      ch.period = 0;
      ch.vol = 0;
      ch.dmaOn = false;
      ch.justEnabled = false;
      ch.rawSample = 0;
      ch.smoothVol = 0;
      ch.lastSample = 0;
      ch.declickOffset = 0;
      ch.rmsAcc = 0;
      ch.peakAcc = 0;
      ch.rmsSamples = 0;
      ch.rms = 0;
      ch.peak = 0;
      ch.waveRing.fill(0);
      ch.waveOut.fill(0);
      ch.waveIdx = 0;
      ch.waveDecim = 0;
      ch.auditionBuf = null;
    }

    this.masterRingL.fill(0);
    this.masterRingR.fill(0);
    this.masterOutL.fill(0);
    this.masterOutR.fill(0);
    this.masterIdx = 0;

    this.a500L = 0;
    this.a500R = 0;
    this.ledZ1L = 0;
    this.ledZ2L = 0;
    this.ledZ1R = 0;
    this.ledZ2R = 0;

    // Reset SUPER HD DSP states without reallocating buffers
    this.dcXPrevL = 0;
    this.dcYPrevL = 0;
    this.dcXPrevR = 0;
    this.dcYPrevR = 0;
    this.sideLowState = 0;
    this.excLpL = 0;
    this.excLpR = 0;
    this.eqStates.fill(0);
    for (let c = 0; c < 4; c++) {
      this.combL[c].fill(0);
      this.combR[c].fill(0);
    }
    this.combIdxL.fill(0);
    this.combIdxR.fill(0);
    this.combLpL.fill(0);
    this.combLpR.fill(0);
    for (let a = 0; a < 2; a++) {
      this.apL[a].fill(0);
      this.apR[a].fill(0);
    }
    this.apIdxL.fill(0);
    this.apIdxR.fill(0);
    this.limEnv = 0;

    this.fftRing.fill(0);
    this.fftRingIdx = 0;
    this.spectrum.fill(0);
    this.elapsedSec = 0;
    this.peakBlockL = 0;
    this.peakBlockR = 0;
    this.clippedFrames = 0;
    this.lastLoopJumpAtTicks = -999;
  }

  setClockMode(mode) {
    if (mode === 'ntsc') {
      this.clockMode = 'ntsc';
      this.clockHz = NTSC_CLOCK;
    } else {
      this.clockMode = 'pal';
      this.clockHz = PAL_CLOCK;
    }
  }

  setTimer(timerVal) {
    this.ciaTimer = timerVal ? timerVal & 0xffff : 14200;
    if (this.ciaTimer === 0) this.ciaTimer = 14200;
    this.ciaHz = CIA_PAL_CLOCK / this.ciaTimer;
    this.samplesPerTick = this.sampleRate / (this.ciaHz * (this.speedScale || 1.0));
  }

  setVolume(vol) {
    const v = Number(vol);
    if (Number.isFinite(v)) {
      this.masterVolume = Math.max(0, Math.min(1.5, v));
    }
  }

  setStereo(sep) {
    const s = Number(sep);
    if (Number.isFinite(s)) {
      this.stereoSep = Math.max(0, Math.min(1, s));
    }
  }

  setLedFilter(enabled) {
    this.ledFilter = Boolean(enabled);
  }

  setSuperMode(enabled) {
    this.superMode = Boolean(enabled);
  }

  setChannelMute(chIdx, muted) {
    if (chIdx >= 0 && chIdx < 4) {
      this.channels[chIdx].muted = Boolean(muted);
    }
  }

  setSpeedScale(scale) {
    const s = Number(scale);
    if (Number.isFinite(s)) {
      this.speedScale = Math.max(0.5, Math.min(2.0, s));
      this.samplesPerTick = this.sampleRate / (this.ciaHz * this.speedScale);
    }
  }

  setPitchTranspose(semitones) {
    const st = Number(semitones);
    if (Number.isFinite(st)) {
      this.pitchTranspose = Math.max(-12, Math.min(12, Math.round(st)));
      this.pitchFactor = Math.pow(2, this.pitchTranspose / 12);
    }
  }

  setPanSwap(enabled) {
    this.panSwap = Boolean(enabled);
  }

  setEq(lowDb, midDb, highDb) {
    const cl = (v, def) => (Number.isFinite(Number(v)) ? Math.max(-12, Math.min(12, Number(v))) : def);
    this.eqLowDb = cl(lowDb, this.eqLowDb);
    this.eqMidDb = cl(midDb, this.eqMidDb);
    this.eqHighDb = cl(highDb, this.eqHighDb);
    this.eqLow = this._calcShelfBiquad(85, this.eqLowDb, 0.7, false);
    this.eqMid = this._calcPeakBiquad(380, this.eqMidDb, 1.1);
    this.eqHigh = this._calcShelfBiquad(8500, this.eqHighDb, 0.7, true);
  }

  setReverbWet(wet) {
    const w = Number(wet);
    if (Number.isFinite(w)) {
      this.reverbWet = Math.max(0, Math.min(0.45, w));
    }
  }

  setChannelGain(chIdx, gain) {
    const g = Number(gain);
    if (chIdx >= 0 && chIdx < 4 && Number.isFinite(g)) {
      this.channelGains[chIdx] = Math.max(0, Math.min(1.5, g));
    }
  }

  setMonoMix(enabled) {
    this.monoMix = Boolean(enabled);
  }

  setAbLoop(aSec, bSec) {
    const a = Number(aSec);
    const b = Number(bSec);
    if (aSec !== null && bSec !== null && Number.isFinite(a) && Number.isFinite(b) && b > a + 0.25) {
      this.loopA = Math.max(0, a);
      this.loopB = b;
    } else {
      this.loopA = null;
      this.loopB = null;
    }
  }

  seekToSeconds(targetSec) {
    if (!this.runtime || !this.runtime.loaded) return;
    const target = Math.max(0, Number(targetSec) || 0);
    const sub = this.runtime.subsong || 0;
    const savedMutes = this.channels.map((c) => c.muted);

    this.reset();
    for (let i = 0; i < 4; i++) this.channels[i].muted = savedMutes[i];
    this.runtime.initSubsong(sub);
    this.ticks = 0;
    this.tickAccum = 0;

    let elapsed = 0;
    const maxTicks = 18500;
    while (elapsed < target && this.ticks < maxTicks) {
      for (let i = 0; i < 4; i++) this.channels[i].justEnabled = false;
      this.runtime.tick();
      this.ticks++;
      elapsed += (this.ciaTimer || 14200) / CIA_PAL_CLOCK;
    }
    this.elapsedSec = elapsed;
  }

  onSongEnd() {
    this.songEnded = true;
    this.songEndCount++;
  }

  auditionSample(int8Bytes, period = 250) {
    const buf = toInt8Array(int8Bytes);
    if (buf.length === 0) return;

    for (let i = 0; i < 4; i++) {
      const ch = this.channels[i];
      ch.dmaOn = false;
      ch.justEnabled = false;
      ch.auditionBuf = null;
      ch.vol = 0;
    }

    const ch0 = this.channels[0];
    ch0.auditionBuf = buf;
    ch0.curLoc = 0;
    ch0.curLen = buf.length;
    ch0.nextLoc = 0;
    ch0.nextLen = 0;
    ch0.pos = 0;
    ch0.period = Math.max(113, period | 0);
    ch0.vol = 64;
    ch0.dmaOn = true;
    ch0.muted = false;
    this.dmacon = 0x8201;
    this.adkcon = 0;
  }

  writeReg(addr, size, val) {
    const reg = (addr & 0xffffff) - 0xdff000;
    if (reg < 0 || reg >= 0x200) return;

    // Split 32-bit writes to non-AUDxLC registers into two 16-bit writes
    if (size === 4 && reg !== 0xa0 && reg !== 0xb0 && reg !== 0xc0 && reg !== 0xd0) {
      this.writeReg(addr, 2, (val >>> 16) & 0xffff);
      this.writeReg(addr + 2, 2, val & 0xffff);
      return;
    }

    if (reg === 0x96) {
      // DMACON
      const set = (val & 0x8000) !== 0;
      const mask = val & 0x7fff;
      if (set) {
        this.dmacon |= mask;
      } else {
        this.dmacon &= ~mask;
      }
      for (let i = 0; i < 4; i++) {
        const ch = this.channels[i];
        const on = (this.dmacon & (1 << i)) !== 0;
        if (on && !ch.dmaOn) {
          ch.dmaOn = true;
          ch.auditionBuf = null;
          ch.curLoc = ch.nextLoc;
          ch.curLen = (ch.nextLen === 0 ? 65536 : ch.nextLen) * 2;
          ch.pos = 0;
          ch.justEnabled = true;
          ch.declickOffset = ch.lastSample;
        } else if (!on && ch.dmaOn) {
          ch.dmaOn = false;
          ch.justEnabled = false;
          ch.declickOffset = ch.lastSample;
        }
      }
      return;
    }

    if (reg === 0x9e) {
      // ADKCON
      const set = (val & 0x8000) !== 0;
      const mask = val & 0x7fff;
      if (set) {
        this.adkcon |= mask;
      } else {
        this.adkcon &= ~mask;
      }
      return;
    }

    if (reg >= 0xa0 && reg <= 0xdf) {
      const chIdx = (reg - 0xa0) >> 4;
      const off = reg & 0x0f;
      const ch = this.channels[chIdx];

      if (off === 0x00) {
        if (size === 4) {
          ch.nextLoc = val & 0xffffff;
        } else {
          ch.nextLoc = (ch.nextLoc & 0x00ffff) | ((val & 0xffff) << 16);
        }
      } else if (off === 0x02) {
        ch.nextLoc = (ch.nextLoc & 0xffff0000) | (val & 0xffff);
      } else if (off === 0x04) {
        ch.nextLen = val & 0xffff;
      } else if (off === 0x06) {
        ch.period = val & 0xffff;
      } else if (off === 0x08 || off === 0x09) {
        ch.vol = Math.min(64, val & 0x7f);
      }
    }
  }

  waitAudioDMA() {
    for (let i = 0; i < 4; i++) {
      const ch = this.channels[i];
      if (ch.dmaOn && ch.justEnabled) {
        ch.curLoc = ch.nextLoc;
        ch.curLen = (ch.nextLen === 0 ? 65536 : ch.nextLen) * 2;
        ch.pos = 0;
        ch.justEnabled = false;
        ch.declickOffset = ch.lastSample;
      }
    }
  }

  _readS8(addr, ch) {
    if (ch.auditionBuf) {
      return addr < ch.auditionBuf.length ? ch.auditionBuf[addr] : 0;
    }
    if (!this.cpu) return 0;
    const ram = this.cpu.mem || this.cpu.ram;
    if (ram) {
      const masked = addr & 0x1fffff;
      const b = ram[masked];
      return (b << 24) >> 24;
    }
    return this.cpu.readS8(addr);
  }

  _readU16(addr, ch) {
    if (ch.auditionBuf) {
      const hi = addr < ch.auditionBuf.length ? ch.auditionBuf[addr] & 0xff : 0;
      const lo = addr + 1 < ch.auditionBuf.length ? ch.auditionBuf[addr + 1] & 0xff : 0;
      return (hi << 8) | lo;
    }
    if (!this.cpu) return 0;
    const ram = this.cpu.mem || this.cpu.ram;
    if (ram) {
      const a0 = addr & 0x1fffff;
      const a1 = (addr + 1) & 0x1fffff;
      return (ram[a0] << 8) | ram[a1];
    }
    return this.cpu.read16(addr);
  }

  _readChannelSampleCubic(ch, idx0, frac) {
    let s_1, s0, s1, s2;
    if (ch.auditionBuf) {
      const len = ch.curLen;
      const buf = ch.auditionBuf;
      s_1 = buf[idx0 > 0 ? idx0 - 1 : 0] || 0;
      s0 = idx0 < len ? buf[idx0] : 0;
      s1 = buf[idx0 + 1 < len ? idx0 + 1 : len - 1] || 0;
      s2 = buf[idx0 + 2 < len ? idx0 + 2 : len - 1] || 0;
    } else {
      const nextBytes = (ch.nextLen === 0 ? 65536 : ch.nextLen) * 2;
      s_1 = idx0 > 0 ? this._readS8(ch.curLoc + idx0 - 1, ch) : this._readS8(ch.curLoc, ch);
      s0 = this._readS8(ch.curLoc + idx0, ch);
      s1 = idx0 + 1 < ch.curLen
        ? this._readS8(ch.curLoc + idx0 + 1, ch)
        : this._readS8(ch.nextLoc + ((idx0 + 1 - ch.curLen) % nextBytes), ch);
      s2 = idx0 + 2 < ch.curLen
        ? this._readS8(ch.curLoc + idx0 + 2, ch)
        : this._readS8(ch.nextLoc + ((idx0 + 2 - ch.curLen) % nextBytes), ch);
    }
    ch.rawSample = s0;
    const t = frac;
    const t2 = t * t;
    const t3 = t2 * t;
    const val = 0.5 * (
      2 * s0 +
      (-s_1 + s1) * t +
      (2 * s_1 - 5 * s0 + 4 * s1 - s2) * t2 +
      (-s_1 + 3 * s0 - 3 * s1 + s2) * t3
    );
    return val / 128.0;
  }

  renderBlock(leftOut, rightOut, numFrames, runRuntime = true) {
    const chs = this.channels;
    const invSampleRate = 1.0 / this.sampleRate;
    const clockHz = this.clockHz;
    const pitchFactor = this.pitchFactor || 1.0;
    const panSwap = this.panSwap;

    this.peakBlockL = 0;
    this.peakBlockR = 0;
    this.clippedFrames = 0;

    const mainGain = 0.5 + 0.5 * this.stereoSep;
    const crossGain = 0.5 - 0.5 * this.stereoSep;
    const masterGain = 0.5 * this.masterVolume;

    const a500Alpha = this.a500Alpha;
    let a500L = this.a500L;
    let a500R = this.a500R;

    const useLed = this.ledFilter;
    const b0 = this.ledB0;
    const b1 = this.ledB1;
    const b2 = this.ledB2;
    const a1 = this.ledA1;
    const a2 = this.ledA2;
    let z1L = this.ledZ1L;
    let z2L = this.ledZ2L;
    let z1R = this.ledZ1R;
    let z2R = this.ledZ2R;

    const superTarget = this.superMode ? 1 : 0;
    const superRampStep = this.superRampStep;
    const volRampAlpha = this.volRampAlpha;
    let superMix = this.superMix;

    // SUPER DSP locals
    const dcAlpha = this.dcAlpha;
    let dcXPrevL = this.dcXPrevL;
    let dcYPrevL = this.dcYPrevL;
    let dcXPrevR = this.dcXPrevR;
    let dcYPrevR = this.dcYPrevR;
    const monoBassAlpha = this.monoBassAlpha;
    let sideLowState = this.sideLowState;
    const exciterAlpha = this.exciterAlpha;
    let excLpL = this.excLpL;
    let excLpR = this.excLpR;
    const eqLow = this.eqLow;
    const eqMid = this.eqMid;
    const eqHigh = this.eqHigh;
    const eqS = this.eqStates;
    const combL = this.combL;
    const combR = this.combR;
    const combIdxL = this.combIdxL;
    const combIdxR = this.combIdxR;
    const combLpL = this.combLpL;
    const combLpR = this.combLpR;
    const apL = this.apL;
    const apR = this.apR;
    const apIdxL = this.apIdxL;
    const apIdxR = this.apIdxR;
    const limAttack = this.limAttack;
    const limRelease = this.limRelease;
    let limEnv = this.limEnv;

    for (let f = 0; f < numFrames; f++) {
      if (superMix < superTarget) {
        superMix = Math.min(1, superMix + superRampStep);
      } else if (superMix > superTarget) {
        superMix = Math.max(0, superMix - superRampStep);
      }
      const useSuperDsp = superMix > 0.0001;
      const usePaulaDsp = superMix < 0.9999;

      if (runRuntime && this.runtime) {
        this.tickAccum -= 1;
        while (this.tickAccum <= 0) {
          for (let i = 0; i < 4; i++) chs[i].justEnabled = false;
          this.runtime.tick();
          this.ticks++;
          this.elapsedSec += (this.ciaTimer || 14200) / CIA_PAL_CLOCK;
          if (
            this.loopA !== null &&
            this.loopB !== null &&
            this.elapsedSec >= this.loopB &&
            this.ticks !== this.lastLoopJumpAtTicks
          ) {
            this.seekToSeconds(this.loopA);
            this.lastLoopJumpAtTicks = this.ticks;
            this.tickAccum = this.samplesPerTick;
            break;
          }
          this.tickAccum += this.samplesPerTick;
        }
      }

      const adkcon = this.adkcon;
      let mixL = 0;
      let mixR = 0;

      // Step all 4 channels first so modulator channels (i) have fresh values for (i+1)
      for (let i = 0; i < 4; i++) {
        const ch = chs[i];
        let effPeriod = ch.period;
        let effVol = ch.vol;

        // Apply modulation from previous channel (i - 1) if ADKCON bits are set
        if (i > 0) {
          const prev = chs[i - 1];
          const amActive = (adkcon & (1 << (i - 1))) !== 0;
          const fmActive = (adkcon & (1 << (4 + i - 1))) !== 0;
          if (amActive && prev.dmaOn) {
            const modWord = this._readU16(prev.curLoc + ((prev.pos | 0) & ~1), prev);
            effVol = Math.min(64, modWord & 0x7f);
          }
          if (fmActive && prev.dmaOn) {
            const modWord = this._readU16(prev.curLoc + ((prev.pos | 0) & ~1), prev);
            effPeriod = modWord;
          }
        }

        let sampleNorm = 0;
        if (ch.dmaOn && ch.curLen > 0 && effPeriod > 0) {
          const clampedPer = effPeriod < 113 ? 113 : effPeriod;
          const idx0 = ch.pos | 0;
          const frac = ch.pos - idx0;

          if (useSuperDsp) {
            sampleNorm = this._readChannelSampleCubic(ch, idx0, frac);
          } else if (ch.auditionBuf) {
            const s0 = idx0 < ch.curLen ? ch.auditionBuf[idx0] : 0;
            const s1 = idx0 + 1 < ch.curLen ? ch.auditionBuf[idx0 + 1] : 0;
            sampleNorm = (s0 + (s1 - s0) * frac) / 128.0;
            ch.rawSample = s0;
          } else {
            const s0 = this._readS8(ch.curLoc + idx0, ch);
            let s1;
            if (idx0 + 1 < ch.curLen) {
              s1 = this._readS8(ch.curLoc + idx0 + 1, ch);
            } else {
              s1 = this._readS8(ch.nextLoc, ch);
            }
            sampleNorm = (s0 + (s1 - s0) * frac) / 128.0;
            ch.rawSample = s0;
          }

          // Advance DMA cursor
          const pitchMul = ch.auditionBuf ? 1.0 : pitchFactor;
          ch.pos += ((clockHz / clampedPer) * pitchMul) * invSampleRate;
          if (ch.pos >= ch.curLen) {
            if (ch.auditionBuf) {
              ch.dmaOn = false;
              ch.auditionBuf = null;
              ch.pos = 0;
              ch.vol = 0;
            } else {
              const prevLen = ch.curLen;
              ch.curLoc = ch.nextLoc;
              ch.curLen = (ch.nextLen === 0 ? 65536 : ch.nextLen) * 2;
              ch.pos = ch.curLen > 0 ? (ch.pos - prevLen) % ch.curLen : 0;
            }
          }
        } else {
          ch.rawSample = 0;
        }

        // Smooth volume ramping + micro de-click in SUPER mode
        ch.smoothVol += volRampAlpha * (effVol - ch.smoothVol);
        const activeVol = useSuperDsp ? (effVol * (1 - superMix) + ch.smoothVol * superMix) : effVol;
        if (Math.abs(ch.declickOffset) > 1e-6) {
          ch.declickOffset *= 0.92;
        } else {
          ch.declickOffset = 0;
        }

        // Check if this channel is acting as a modulator for channel i+1 (bits i or 4+i)
        const isModulator = i < 3 && (adkcon & ((1 << i) | (1 << (4 + i)))) !== 0;
        let scaled = isModulator ? 0 : sampleNorm * (activeVol / 64.0);
        if (useSuperDsp && ch.declickOffset !== 0) {
          scaled += (ch.declickOffset - scaled) * 0.45 * superMix;
        }
        ch.lastSample = scaled;

        const chGain = this.channelGains[i] ?? 1.0;
        const audioOut = ch.muted ? 0 : scaled * chGain;

        if ((ch.waveDecim++ & 1) === 0) {
          ch.waveRing[ch.waveIdx] = audioOut;
          ch.waveIdx = (ch.waveIdx + 1) & (CH_WAVE_LEN - 1);
        }

        const absVal = Math.abs(audioOut);
        ch.rmsAcc += audioOut * audioOut;
        if (absVal > ch.peakAcc) ch.peakAcc = absVal;
        ch.rmsSamples++;

        // Amiga L-R-R-L panning: Ch0=L, Ch1=R, Ch2=R, Ch3=L (optional Pan-Swap: R-L-L-R)
        const isLeft = panSwap ? (i === 1 || i === 2) : (i === 0 || i === 3);
        if (isLeft) {
          mixL += audioOut * mainGain;
          mixR += audioOut * crossGain;
        } else {
          mixR += audioOut * mainGain;
          mixL += audioOut * crossGain;
        }
      }

      const rawL = mixL * masterGain;
      const rawR = mixR * masterGain;

      // Path A: Authentic Amiga 500 Paula Analog LPF (+ optional LED 3.3kHz filter)
      let paulaL = rawL;
      let paulaR = rawR;
      if (usePaulaDsp) {
        a500L += a500Alpha * (rawL - a500L);
        a500R += a500Alpha * (rawR - a500R);
        paulaL = a500L;
        paulaR = a500R;

        if (useLed) {
          const yL = b0 * paulaL + z1L;
          z1L = b1 * paulaL - a1 * yL + z2L;
          z2L = b2 * paulaL - a2 * yL;
          paulaL = yL;

          const yR = b0 * paulaR + z1R;
          z1R = b1 * paulaR - a1 * yR + z2R;
          z2R = b2 * paulaR - a2 * yR;
          paulaR = yR;
        } else {
          z1L = 0;
          z2L = 0;
          z1R = 0;
          z2R = 0;
        }
      } else {
        a500L = rawL;
        a500R = rawR;
        z1L = 0;
        z2L = 0;
        z1R = 0;
        z2R = 0;
      }

      // Path B: SUPER HD 48kHz Studio Mastering Pipeline
      let superL = rawL;
      let superR = rawR;
      if (useSuperDsp) {
        // 1. DC Blocker (22 Hz)
        const dcL = rawL - dcXPrevL + dcAlpha * dcYPrevL;
        dcXPrevL = rawL;
        dcYPrevL = Math.abs(dcL) < 1e-18 ? 0 : dcL;

        const dcR = rawR - dcXPrevR + dcAlpha * dcYPrevR;
        dcXPrevR = rawR;
        dcYPrevR = Math.abs(dcR) < 1e-18 ? 0 : dcR;

        // 2. Mono-Bass Coherence (< 140 Hz centered, crisp wide stereo above)
        const midSig = 0.5 * (dcL + dcR);
        const sideSig = 0.5 * (dcL - dcR);
        sideLowState += monoBassAlpha * (sideSig - sideLowState);
        const sideClean = (sideSig - sideLowState) * 1.06;
        let sL = midSig + sideClean;
        let sR = midSig - sideClean;

        // 3. Harmonic Air Exciter (> 3.2 kHz gentle asymmetric saturation)
        excLpL += exciterAlpha * (sL - excLpL);
        const hpL = sL - excLpL;
        sL += (Math.tanh(hpL * 2.4 + 0.08 * hpL * hpL) - hpL * 0.85) * 0.22;

        excLpR += exciterAlpha * (sR - excLpR);
        const hpR = sR - excLpR;
        sR += (Math.tanh(hpR * 2.4 + 0.08 * hpR * hpR) - hpR * 0.85) * 0.22;

        // 4. 3-Band Mastering EQ (Low Shelf + Mid Cut + High Shelf)
        let y = eqLow.b0 * sL + eqS[0];
        eqS[0] = eqLow.b1 * sL - eqLow.a1 * y + eqS[1];
        eqS[1] = eqLow.b2 * sL - eqLow.a2 * y;
        sL = y;

        y = eqMid.b0 * sL + eqS[2];
        eqS[2] = eqMid.b1 * sL - eqMid.a1 * y + eqS[3];
        eqS[3] = eqMid.b2 * sL - eqMid.a2 * y;
        sL = y;

        y = eqHigh.b0 * sL + eqS[4];
        eqS[4] = eqHigh.b1 * sL - eqHigh.a1 * y + eqS[5];
        eqS[5] = eqHigh.b2 * sL - eqHigh.a2 * y;
        sL = y;

        y = eqLow.b0 * sR + eqS[6];
        eqS[6] = eqLow.b1 * sR - eqLow.a1 * y + eqS[7];
        eqS[7] = eqLow.b2 * sR - eqLow.a2 * y;
        sR = y;

        y = eqMid.b0 * sR + eqS[8];
        eqS[8] = eqMid.b1 * sR - eqMid.a1 * y + eqS[9];
        eqS[9] = eqMid.b2 * sR - eqMid.a2 * y;
        sR = y;

        y = eqHigh.b0 * sR + eqS[10];
        eqS[10] = eqHigh.b1 * sR - eqHigh.a1 * y + eqS[11];
        eqS[11] = eqHigh.b2 * sR - eqHigh.a2 * y;
        sR = y;

        // 5. Subtle Studio Stereo Plate Reverb (13% wet)
        const revInL = sL * 0.65 + sR * 0.35;
        const revInR = sR * 0.65 + sL * 0.35;
        let wetL = 0;
        let wetR = 0;
        for (let c = 0; c < 4; c++) {
          const bufL = combL[c];
          const idxL = combIdxL[c];
          const outCL = bufL[idxL];
          const lpCL = outCL * 0.65 + combLpL[c] * 0.35;
          combLpL[c] = Math.abs(lpCL) < 1e-18 ? 0 : lpCL;
          bufL[idxL] = revInL + lpCL * 0.78;
          combIdxL[c] = idxL + 1 >= bufL.length ? 0 : idxL + 1;
          wetL += outCL;

          const bufR = combR[c];
          const idxR = combIdxR[c];
          const outCR = bufR[idxR];
          const lpCR = outCR * 0.65 + combLpR[c] * 0.35;
          combLpR[c] = Math.abs(lpCR) < 1e-18 ? 0 : lpCR;
          bufR[idxR] = revInR + lpCR * 0.78;
          combIdxR[c] = idxR + 1 >= bufR.length ? 0 : idxR + 1;
          wetR += outCR;
        }
        wetL *= 0.25;
        wetR *= 0.25;
        for (let a = 0; a < 2; a++) {
          const bufAL = apL[a];
          const idxAL = apIdxL[a];
          const delAL = bufAL[idxAL];
          const vAL = wetL + delAL * 0.5;
          bufAL[idxAL] = vAL;
          wetL = delAL - vAL * 0.5;
          apIdxL[a] = idxAL + 1 >= bufAL.length ? 0 : idxAL + 1;

          const bufAR = apR[a];
          const idxAR = apIdxR[a];
          const delAR = bufAR[idxAR];
          const vAR = wetR + delAR * 0.5;
          bufAR[idxAR] = vAR;
          wetR = delAR - vAR * 0.5;
          apIdxR[a] = idxAR + 1 >= bufAR.length ? 0 : idxAR + 1;
        }
        const revWet = this.reverbWet;
        const revDry = 1.0 - revWet * 0.45;
        sL = sL * revDry + wetL * revWet;
        sR = sR * revDry + wetR * revWet;

        // 6. Transparent Soft-Knee Bus Limiter
        const peakIn = Math.max(Math.abs(sL), Math.abs(sR));
        const coef = peakIn > limEnv ? limAttack : limRelease;
        limEnv += coef * (peakIn - limEnv);
        const limGain = limEnv > 0.82 ? 0.82 / limEnv : 1.0;
        const normTanh = 1.0 / Math.tanh(1.05);
        superL = Math.tanh(sL * limGain * 1.05) * normTanh;
        superR = Math.tanh(sR * limGain * 1.05) * normTanh;
      }

      // Click-free crossfade between Authentic Paula and SUPER HD
      let outL = paulaL * (1 - superMix) + superL * superMix;
      let outR = paulaR * (1 - superMix) + superR * superMix;

      if (this.monoMix) {
        const mono = 0.5 * (outL + outR);
        outL = mono;
        outR = mono;
      }

      const absL = Math.abs(outL);
      const absR = Math.abs(outR);
      if (absL > this.peakBlockL) this.peakBlockL = absL;
      if (absR > this.peakBlockR) this.peakBlockR = absR;
      if (absL > 0.995 || absR > 0.995) this.clippedFrames++;

      if (outL > 1) outL = 1;
      else if (outL < -1) outL = -1;
      if (outR > 1) outR = 1;
      else if (outR < -1) outR = -1;

      leftOut[f] = outL;
      rightOut[f] = outR;

      this.masterRingL[this.masterIdx] = outL;
      this.masterRingR[this.masterIdx] = outR;
      this.masterIdx = (this.masterIdx + 1) & (MASTER_WAVE_LEN - 1);

      this.fftRing[this.fftRingIdx] = 0.5 * (outL + outR);
      this.fftRingIdx = (this.fftRingIdx + 1) & (FFT_SIZE - 1);
    }

    this.a500L = a500L;
    this.a500R = a500R;
    this.ledZ1L = z1L;
    this.ledZ2L = z2L;
    this.ledZ1R = z1R;
    this.ledZ2R = z2R;
    this.superMix = superMix;
    this.dcXPrevL = dcXPrevL;
    this.dcYPrevL = dcYPrevL;
    this.dcXPrevR = dcXPrevR;
    this.dcYPrevR = dcYPrevR;
    this.sideLowState = sideLowState;
    this.excLpL = excLpL;
    this.excLpR = excLpR;
    this.limEnv = limEnv;
  }

  _computeSpectrum() {
    const re = this.fftRe;
    const im = this.fftIm;
    const ring = this.fftRing;
    const hann = this.hann;
    const bitRev = this.bitRev;
    let idx = this.fftRingIdx;

    for (let i = 0; i < FFT_SIZE; i++) {
      const dst = bitRev[i];
      re[dst] = ring[idx] * hann[i];
      im[dst] = 0;
      idx = (idx + 1) & (FFT_SIZE - 1);
    }

    const twCos = this.twiddleCos;
    const twSin = this.twiddleSin;

    for (let size = 2; size <= FFT_SIZE; size <<= 1) {
      const half = size >> 1;
      const step = FFT_SIZE / size;
      for (let i = 0; i < FFT_SIZE; i += size) {
        let twIdx = 0;
        for (let j = 0; j < half; j++) {
          const even = i + j;
          const odd = even + half;
          const c = twCos[twIdx];
          const s = twSin[twIdx];
          const tr = re[odd] * c - im[odd] * s;
          const ti = re[odd] * s + im[odd] * c;
          re[odd] = re[even] - tr;
          im[odd] = im[even] - ti;
          re[even] += tr;
          im[even] += ti;
          twIdx += step;
        }
      }
    }

    const invNorm = 2.0 / FFT_SIZE;
    for (let b = 0; b < SPECTRUM_BANDS; b++) {
      const lo = this.bandLo[b];
      const hi = this.bandHi[b];
      const k0 = Math.floor(lo);
      const k1 = Math.ceil(hi);
      let peakMag = 0;
      for (let k = k0; k <= k1; k++) {
        const mag = Math.hypot(re[k], im[k]) * invNorm;
        if (mag > peakMag) peakMag = mag;
      }
      const db = 20 * Math.log10(peakMag + 1e-6);
      const norm = Math.max(0, Math.min(1, (db + 64) / 58));
      // Smooth temporal response
      const prev = this.spectrum[b];
      this.spectrum[b] = norm > prev ? norm * 0.85 + prev * 0.15 : prev * 0.78 + norm * 0.22;
    }
  }

  getTelemetry() {
    this._computeSpectrum();

    // Unwrap master waveforms
    let mIdx = this.masterIdx;
    for (let i = 0; i < MASTER_WAVE_LEN; i++) {
      this.masterOutL[i] = this.masterRingL[mIdx];
      this.masterOutR[i] = this.masterRingR[mIdx];
      mIdx = (mIdx + 1) & (MASTER_WAVE_LEN - 1);
    }

    let liveVoices = null;
    if (this.runtime && typeof this.runtime.getLiveVoiceState === 'function') {
      try {
        liveVoices = this.runtime.getLiveVoiceState();
      } catch {
        liveVoices = null;
      }
    }

    const channels = this.channels.map((ch, i) => {
      if (ch.rmsSamples > 0) {
        ch.rms = Math.sqrt(ch.rmsAcc / ch.rmsSamples);
        ch.peak = ch.peakAcc;
        ch.rmsAcc = 0;
        ch.peakAcc = 0;
        ch.rmsSamples = 0;
      } else {
        ch.rms *= 0.85;
        ch.peak *= 0.85;
      }

      let wIdx = ch.waveIdx;
      for (let k = 0; k < CH_WAVE_LEN; k++) {
        ch.waveOut[k] = ch.waveRing[wIdx];
        wIdx = (wIdx + 1) & (CH_WAVE_LEN - 1);
      }

      const lv = liveVoices && liveVoices[i] ? liveVoices[i] : null;
      return {
        dmaOn: ch.dmaOn,
        muted: ch.muted,
        loc: ch.curLoc || ch.nextLoc,
        len: ch.nextLen,
        curLen: ch.curLen,
        per: ch.period,
        vol: ch.vol,
        peak: ch.peak,
        rms: ch.rms,
        instPtr: lv ? lv.instPtr >>> 0 : 0,
        patternPos: lv ? lv.patternPos : 0,
        row: lv ? lv.row : 0,
        patLen: lv ? lv.patLen : 16,
        stateFlag: lv ? lv.stateFlag : 0,
        wave: Array.from(ch.waveOut),
      };
    });

    const rtEnded = Boolean(this.runtime && this.runtime.songEnded);
    const rtEndCount = this.runtime && typeof this.runtime.songEndCount === 'number' ? this.runtime.songEndCount : 0;

    const peakDbL = 20 * Math.log10(Math.max(1e-5, this.peakBlockL));
    const peakDbR = 20 * Math.log10(Math.max(1e-5, this.peakBlockR));

    return {
      ticks: this.ticks,
      elapsedSec: this.elapsedSec,
      ciaTimer: this.ciaTimer,
      ciaHz: this.ciaHz,
      dmacon: this.dmacon,
      adkcon: this.adkcon,
      clockMode: this.clockMode,
      ledFilter: this.ledFilter,
      superMode: this.superMode,
      speedScale: this.speedScale,
      pitchTranspose: this.pitchTranspose,
      panSwap: this.panSwap,
      peakDbL,
      peakDbR,
      clipped: this.clippedFrames > 0,
      songEnded: this.songEnded || rtEnded,
      songEndCount: Math.max(this.songEndCount, rtEndCount),
      channels,
      masterWaveL: Array.from(this.masterOutL),
      masterWaveR: Array.from(this.masterOutR),
      spectrum: Array.from(this.spectrum),
    };
  }
}

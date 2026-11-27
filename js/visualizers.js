// SunTronic Real-Time Paula 8364 & CRT Visualizers
import { AmigaFxRenderer, AMIGA_FX_LIST } from './amiga-fx.js';

export { AMIGA_FX_LIST };

const NOTE_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];

export function periodToMidi(period, clockMode = 'pal') {
  if (!period || period < 50 || period > 2000) return -1;
  const baseClock = clockMode === 'ntsc' ? 3579545 : 3546895;
  const freqRef = baseClock / (2 * period);
  const midiFloat = 36 + 12 * Math.log2(freqRef / (3546895 / (2 * 428)));
  const midi = Math.round(midiFloat);
  return midi >= 0 && midi <= 119 ? midi : -1;
}

// PAL Amiga Paula clock divided by 2 (sample rate factor) -> C-1 ~ period 856 (65.4 Hz)
export function periodToNote(period, clockMode = 'pal') {
  const midi = periodToMidi(period, clockMode);
  if (midi < 0) return '---';
  const note = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${Math.max(0, octave)}`;
}

function getThemeColors() {
  const style = getComputedStyle(document.documentElement);
  return {
    bg: style.getPropertyValue('--scope-bg').trim() || '#06080a',
    grid: style.getPropertyValue('--scope-grid').trim() || 'rgba(255,140,40,0.14)',
    traceL: style.getPropertyValue('--scope-trace-l').trim() || '#ff9d3b',
    traceR: style.getPropertyValue('--scope-trace-r').trim() || '#4de8e8',
    primary: style.getPropertyValue('--accent-primary').trim() || '#ff7b1c',
    secondary: style.getPropertyValue('--accent-secondary').trim() || '#ffcf56',
    green: style.getPropertyValue('--accent-green').trim() || '#58f08c',
    red: style.getPropertyValue('--accent-red').trim() || '#ff5964',
    dim: style.getPropertyValue('--text-dim').trim() || '#a89bb8'
  };
}

export class SunTronicVisualizer {
  constructor() {
    this.mode = 'quad';
    this.clockMode = 'pal';
    this.peakCaps = new Float32Array(32);
    this.peakHold = new Uint8Array(32);
    this.vuL = 0;
    this.vuR = 0;
    this.vuPeakL = 0;
    this.vuPeakR = 0;

    this.scopeCanvases = [0, 1, 2, 3].map((i) => document.getElementById(`canvas-scope-${i}`));
    this.spectrumCanvas = document.getElementById('canvas-spectrum');
    this.vuCanvas = document.getElementById('canvas-vu');
    this.stereoCanvas = document.getElementById('canvas-stereo-crt');
    this.lissajousCanvas = document.getElementById('canvas-lissajous');
    this.pianoCanvas = document.getElementById('canvas-piano');
    this.matrixCanvas = document.getElementById('canvas-matrix');
    this.amigaFxCanvas = document.getElementById('canvas-amiga-fx');
    this.amigaFx = new AmigaFxRenderer();
    this.isPlaying = false;
    this._fxRaf = 0;
    this.dbfsEl = document.getElementById('dbfs-readout');
    this.clipLedEl = document.getElementById('clip-led');

    this.matrixHistory = [];
    this.clipHoldFrames = 0;

    this.noteEls = [0, 1, 2, 3].map((i) => document.getElementById(`ch-note-${i}`));
    this.perEls = [0, 1, 2, 3].map((i) => document.getElementById(`ch-per-${i}`));
    this.instEls = [0, 1, 2, 3].map((i) => document.getElementById(`ch-inst-${i}`));
    this.volFillEls = [0, 1, 2, 3].map((i) => document.getElementById(`ch-vol-fill-${i}`));

    this.regDmacon = document.getElementById('reg-dmacon');
    this.regAdkcon = document.getElementById('reg-adkcon');
    this.regAdkBits = document.getElementById('reg-adk-bits');
    this.regCia = document.getElementById('reg-cia');
    this.regTicks = document.getElementById('reg-ticks');
    this.regPatPos = document.getElementById('reg-patpos');
    this.regSongEnd = document.getElementById('reg-songend');
    this.regTbody = document.getElementById('reg-tbody');

    this.lastTelemetry = null;
    this.mutedChannels = [false, false, false, false];
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'amigafx') this.startFxLoop();
    else this.stopFxLoop();
  }

  setPlayingState(playing) {
    this.isPlaying = Boolean(playing);
  }

  startFxLoop() {
    if (this._fxRaf) return;
    const tick = () => {
      if (this.mode !== 'amigafx') {
        this._fxRaf = 0;
        return;
      }
      this.amigaFx.render(this.amigaFxCanvas, this.lastTelemetry, getThemeColors(), this.isPlaying);
      this._fxRaf = requestAnimationFrame(tick);
    };
    this._fxRaf = requestAnimationFrame(tick);
  }

  stopFxLoop() {
    if (this._fxRaf) {
      cancelAnimationFrame(this._fxRaf);
      this._fxRaf = 0;
    }
  }

  setClockMode(clockMode) {
    this.clockMode = clockMode;
  }

  setMutedChannels(mutedArr) {
    this.mutedChannels = mutedArr.slice(0, 4);
  }

  reset() {
    this.peakCaps.fill(0);
    this.peakHold.fill(0);
    this.vuL = 0;
    this.vuR = 0;
    this.vuPeakL = 0;
    this.vuPeakR = 0;
    this.matrixHistory = [];
    this.clipHoldFrames = 0;
    if (this.dbfsEl) this.dbfsEl.textContent = '-∞ dBFS';
    if (this.clipLedEl) this.clipLedEl.classList.remove('lit');
    this.render(null);
  }

  render(telemetry) {
    this.lastTelemetry = telemetry;
    const colors = getThemeColors();

    this.updateChannelLabels(telemetry);
    this.updatePeakMeter(telemetry);

    if (telemetry?.channels) {
      const col = telemetry.channels.map((ch, idx) => {
        const active = Boolean(ch && ch.dmaOn && ch.vol > 0 && !this.mutedChannels[idx]);
        const midi = active ? periodToMidi(ch.per, this.clockMode) : -1;
        return { active, midi, vol: active ? (ch.vol || 0) / 64 : 0 };
      });
      this.matrixHistory.push(col);
      if (this.matrixHistory.length > 44) this.matrixHistory.shift();
    }

    if (this.mode === 'quad') {
      for (let ch = 0; ch < 4; ch++) {
        this.drawChannelScope(ch, telemetry?.channels?.[ch], colors);
      }
      this.drawSpectrum(telemetry?.spectrum, colors);
      this.drawVuMeters(telemetry, colors);
    } else if (this.mode === 'stereo') {
      this.drawStereoCrt(telemetry?.masterWaveL, telemetry?.masterWaveR, colors);
      this.drawLissajous(telemetry?.masterWaveL, telemetry?.masterWaveR, colors);
    } else if (this.mode === 'piano') {
      this.drawPianoRoll(telemetry, colors);
      this.drawMatrix(colors);
    } else if (this.mode === 'amigafx') {
      this.amigaFx.render(this.amigaFxCanvas, telemetry, colors, this.isPlaying);
    } else if (this.mode === 'registers') {
      this.updateRegisterMonitor(telemetry);
    }
  }

  updatePeakMeter(telemetry) {
    if (telemetry) {
      const dbL = Number(telemetry.peakDbL ?? -96);
      const dbR = Number(telemetry.peakDbR ?? -96);
      const peak = Math.max(dbL, dbR);
      if (this.dbfsEl) {
        this.dbfsEl.textContent = peak <= -65 ? '-∞ dBFS' : `${peak >= 0 ? '+' : ''}${peak.toFixed(1)} dBFS`;
        this.dbfsEl.classList.toggle('is-hot', peak > -3);
      }
      if (telemetry.clipped) this.clipHoldFrames = 14;
      else if (this.clipHoldFrames > 0) this.clipHoldFrames--;
    } else {
      this.clipHoldFrames = 0;
      if (this.dbfsEl) {
        this.dbfsEl.textContent = '-∞ dBFS';
        this.dbfsEl.classList.remove('is-hot');
      }
    }
    if (this.clipLedEl) {
      this.clipLedEl.classList.toggle('lit', this.clipHoldFrames > 0);
    }
  }

  updateChannelLabels(telemetry) {
    const channels = telemetry?.channels;
    for (let ch = 0; ch < 4; ch++) {
      const info = channels?.[ch];
      const active = Boolean(info && info.dmaOn && info.vol > 0 && !this.mutedChannels[ch]);
      if (this.noteEls[ch]) {
        this.noteEls[ch].textContent = active ? periodToNote(info.per, this.clockMode) : '---';
      }
      if (this.perEls[ch]) {
        const per = info?.per || 0;
        this.perEls[ch].textContent = '$' + per.toString(16).toUpperCase().padStart(4, '0');
      }
      if (this.instEls[ch]) {
        const ptr = info?.instPtr || 0;
        this.instEls[ch].textContent = ptr ? '$' + (ptr & 0xffff).toString(16).toUpperCase().padStart(4, '0') : '--';
      }
      if (this.volFillEls[ch]) {
        const pct = active ? Math.min(100, Math.round(((info.vol || 0) / 64) * 100)) : 0;
        this.volFillEls[ch].style.width = `${pct}%`;
      }
    }
  }

  drawChannelScope(ch, chInfo, colors) {
    const canvas = this.scopeCanvases[ch];
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const mid = h / 2;

    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle CRT grid
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, mid);
    ctx.lineTo(w, mid);
    for (let x = 0; x < w; x += 35) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    ctx.stroke();

    const wave = chInfo?.wave;
    const isLeft = ch === 0 || ch === 3;
    const strokeColor = this.mutedChannels[ch]
      ? colors.dim
      : isLeft
        ? colors.traceL
        : colors.traceR;

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.8;
    ctx.shadowColor = strokeColor;
    ctx.shadowBlur = this.mutedChannels[ch] ? 0 : 6;
    ctx.beginPath();

    if (wave && wave.length > 1 && chInfo?.dmaOn && !this.mutedChannels[ch]) {
      const step = w / (wave.length - 1);
      for (let i = 0; i < wave.length; i++) {
        // wave values may be normalized -1..1 or signed bytes -128..127
        let sample = wave[i];
        if (Math.abs(sample) > 1.5) sample /= 128;
        const y = mid - Math.max(-1, Math.min(1, sample)) * (h * 0.42);
        if (i === 0) ctx.moveTo(0, y);
        else ctx.lineTo(i * step, y);
      }
    } else {
      ctx.moveTo(0, mid);
      ctx.lineTo(w, mid);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  drawSpectrum(spectrum, colors) {
    const canvas = this.spectrumCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, w, h);

    const bands = 32;
    const gap = w < 220 ? 1 : 3;
    const barW = Math.max(2, Math.floor((w - gap * (bands + 1)) / bands));

    for (let i = 0; i < bands; i++) {
      const val = spectrum && i < spectrum.length ? Math.max(0, Math.min(1, spectrum[i])) : 0;
      if (val >= this.peakCaps[i]) {
        this.peakCaps[i] = val;
        this.peakHold[i] = 14;
      } else if (this.peakHold[i] > 0) {
        this.peakHold[i]--;
      } else {
        this.peakCaps[i] = Math.max(0, this.peakCaps[i] - 0.03);
      }

      const x = gap + i * (barW + gap);
      const barH = Math.round(val * (h - 6));

      // Draw segmented LED blocks for authentic Amiga tracker feel
      const segH = 4;
      const segStep = 6;
      for (let sy = 0; sy < barH; sy += segStep) {
        const ratio = sy / h;
        ctx.fillStyle = ratio > 0.72 ? colors.red : ratio > 0.45 ? colors.secondary : colors.primary;
        ctx.fillRect(x, h - 3 - sy - segH, barW, segH);
      }

      // Falling peak cap
      if (this.peakCaps[i] > 0.02) {
        const capY = h - 4 - Math.round(this.peakCaps[i] * (h - 6));
        ctx.fillStyle = colors.traceR;
        ctx.fillRect(x, Math.max(1, capY), barW, 2);
      }
    }
  }

  drawVuMeters(telemetry, colors) {
    const canvas = this.vuCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, w, h);

    let peakL = 0;
    let peakR = 0;
    if (telemetry?.channels) {
      const c = telemetry.channels;
      if (!this.mutedChannels[0]) peakL = Math.max(peakL, c[0]?.peak || 0);
      if (!this.mutedChannels[3]) peakL = Math.max(peakL, c[3]?.peak || 0);
      if (!this.mutedChannels[1]) peakR = Math.max(peakR, c[1]?.peak || 0);
      if (!this.mutedChannels[2]) peakR = Math.max(peakR, c[2]?.peak || 0);
    }

    this.vuL = Math.max(peakL, this.vuL * 0.84);
    this.vuR = Math.max(peakR, this.vuR * 0.84);
    this.vuPeakL = Math.max(this.vuL, this.vuPeakL - 0.015);
    this.vuPeakR = Math.max(this.vuR, this.vuPeakR - 0.015);

    const gap = Math.max(6, Math.round(w * 0.08));
    const bw = Math.max(20, Math.min(72, Math.floor((w - gap * 3) / 2)));
    const startX = Math.floor((w - (bw * 2 + gap)) / 2);

    const drawBar = (x, label, level, peak, color) => {
      const maxH = h - 18;
      const fillH = Math.min(maxH, Math.round(level * maxH));
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x, 4, bw, maxH);

      const grad = ctx.createLinearGradient(0, 4 + maxH, 0, 4);
      grad.addColorStop(0, colors.green);
      grad.addColorStop(0.65, color);
      grad.addColorStop(1, colors.red);
      ctx.fillStyle = grad;
      ctx.fillRect(x, 4 + maxH - fillH, bw, fillH);

      const peakY = 4 + maxH - Math.min(maxH, Math.round(peak * maxH));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, peakY, bw, 2);

      ctx.fillStyle = colors.dim;
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, x + bw / 2, h - 3);
    };

    drawBar(startX, 'L', this.vuL, this.vuPeakL, colors.traceL);
    drawBar(startX + bw + gap, 'R', this.vuR, this.vuPeakR, colors.traceR);
  }

  drawStereoCrt(waveL, waveR, colors) {
    const canvas = this.stereoCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const mid = h / 2;

    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, w, h);

    // Phosphor reticle grid
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += w / 8) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = 0; y <= h; y += h / 4) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    const drawTrace = (arr, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.9;
      ctx.shadowColor = color;
      ctx.shadowBlur = 7;
      ctx.beginPath();
      if (arr && arr.length > 1) {
        const step = w / (arr.length - 1);
        for (let i = 0; i < arr.length; i++) {
          const y = mid - Math.max(-1, Math.min(1, arr[i])) * (h * 0.41);
          if (i === 0) ctx.moveTo(0, y);
          else ctx.lineTo(i * step, y);
        }
      } else {
        ctx.moveTo(0, mid);
        ctx.lineTo(w, mid);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    };

    drawTrace(waveL, colors.traceL);
    drawTrace(waveR, colors.traceR);
  }

  drawLissajous(waveL, waveR, colors) {
    const canvas = this.lissajousCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;

    // Slight persistence fade for phosphor beam effect
    ctx.fillStyle = 'rgba(6, 8, 10, 0.36)';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.stroke();

    if (!waveL || !waveR || waveL.length < 2) return;
    const len = Math.min(waveL.length, waveR.length);
    const scale = Math.min(w, h) * 0.42;

    ctx.strokeStyle = colors.green;
    ctx.lineWidth = 1.6;
    ctx.shadowColor = colors.green;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    for (let i = 0; i < len; i++) {
      // Rotate 45 deg so mono is vertical and stereo width spreads horizontally
      const l = waveL[i];
      const r = waveR[i];
      const x = cx + (l - r) * 0.707 * scale;
      const y = cy - (l + r) * 0.707 * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  updateRegisterMonitor(telemetry) {
    if (!this.regTbody) return;
    const dmacon = telemetry?.dmacon ?? 0;
    const adkcon = telemetry?.adkcon ?? 0;
    const ciaTimer = telemetry?.ciaTimer ?? 0;
    const ciaHz = telemetry?.ciaHz ?? 0;

    if (this.regDmacon) this.regDmacon.textContent = '$' + dmacon.toString(16).toUpperCase().padStart(4, '0');
    if (this.regAdkcon) this.regAdkcon.textContent = '$' + adkcon.toString(16).toUpperCase().padStart(4, '0');
    if (this.regAdkBits) {
      const modes = [];
      for (let ch = 0; ch < 3; ch++) {
        if (adkcon & (1 << ch)) modes.push(`AM ${ch}->${ch + 1}`);
        if (adkcon & (1 << (ch + 4))) modes.push(`FM ${ch}->${ch + 1}`);
      }
      this.regAdkBits.textContent = modes.length ? modes.join(' ') : 'OFF';
    }
    if (this.regCia) {
      this.regCia.textContent = `$${ciaTimer.toString(16).toUpperCase().padStart(4, '0')} (${ciaHz.toFixed(1)} Hz)`;
    }
    if (this.regTicks) this.regTicks.textContent = String(telemetry?.ticks ?? 0);
    if (this.regPatPos) {
      const p0 = telemetry?.channels?.[0]?.patternPos ?? 0;
      this.regPatPos.textContent = '$' + (p0 >>> 0).toString(16).toUpperCase().padStart(4, '0');
    }
    if (this.regSongEnd) this.regSongEnd.textContent = String(telemetry?.songEndCount ?? 0);

    const rows = [];
    for (let ch = 0; ch < 4; ch++) {
      const c = telemetry?.channels?.[ch];
      const dma = c?.dmaOn ? 'ON' : 'OFF';
      const loc = c ? '$' + (c.loc >>> 0).toString(16).toUpperCase().padStart(6, '0') : '$000000';
      const len = c ? '$' + (c.len >>> 0).toString(16).toUpperCase().padStart(4, '0') : '$0000';
      const per = c ? '$' + (c.per >>> 0).toString(16).toUpperCase().padStart(4, '0') : '$0000';
      const note = c?.dmaOn ? periodToNote(c.per, this.clockMode) : '---';
      const vol = c ? `${c.vol}/64` : '0/64';
      const inst = c?.instPtr ? '$' + (c.instPtr >>> 0).toString(16).toUpperCase().padStart(6, '0') : '---';
      const pat = c ? '$' + ((c.patternPos ?? 0) >>> 0).toString(16).toUpperCase().padStart(4, '0') : '$0000';
      const peak = c ? `${Math.round((c.peak || 0) * 100)}%` : '0%';
      const pan = ch === 0 || ch === 3 ? 'L' : 'R';
      rows.push(
        `<tr>
          <td><strong>CH${ch}</strong> (${pan})</td>
          <td><span class="badge ${c?.dmaOn ? 'badge-ok' : ''}">${dma}</span></td>
          <td>${loc}</td>
          <td>${len}</td>
          <td>${per}</td>
          <td><strong>${note}</strong></td>
          <td>${vol}</td>
          <td>${inst}</td>
          <td>${pat}</td>
          <td>${peak}</td>
        </tr>`
      );
    }
    this.regTbody.innerHTML = rows.join('');
  }

  drawPianoRoll(telemetry, colors) {
    const canvas = this.pianoCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, w, h);

    // Build map of active MIDI notes (C-1=24 .. B-4=71 -> 4 octaves = 28 white keys)
    const chColors = [colors.traceL, colors.traceR, colors.secondary, colors.green];
    const activeNotes = new Map();
    if (telemetry?.channels) {
      for (let ch = 0; ch < 4; ch++) {
        const c = telemetry.channels[ch];
        if (!c || !c.dmaOn || c.vol <= 0 || this.mutedChannels[ch]) continue;
        const midi = periodToMidi(c.per, this.clockMode);
        if (midi >= 24 && midi <= 71) {
          if (!activeNotes.has(midi)) activeNotes.set(midi, []);
          activeNotes.get(midi).push({ ch, color: chColors[ch], vol: (c.vol || 0) / 64 });
        }
      }
    }

    const isBlack = (semi) => [1, 3, 6, 8, 10].includes(semi % 12);
    const totalWhites = 28;
    const keyW = w / totalWhites;
    const blackW = keyW * 0.62;
    const blackH = h * 0.60;

    // 1. White keys
    let whiteIdx = 0;
    for (let midi = 24; midi <= 71; midi++) {
      if (isBlack(midi)) continue;
      const x = whiteIdx * keyW;
      const hits = activeNotes.get(midi);
      if (hits && hits.length > 0) {
        ctx.fillStyle = hits[0].color;
      } else {
        ctx.fillStyle = midi % 12 === 0 ? '#eef2f7' : '#d8dee8';
      }
      ctx.fillRect(x + 0.5, 2, keyW - 1.5, h - 4);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.strokeRect(x + 0.5, 2, keyW - 1.5, h - 4);

      if (midi % 12 === 0) {
        ctx.fillStyle = hits ? '#050608' : '#334155';
        ctx.font = 'bold 9px monospace';
        ctx.fillText(`C${Math.floor(midi / 12) - 1}`, x + 3, h - 7);
      }
      if (hits && hits.length > 0) {
        ctx.fillStyle = '#050608';
        ctx.font = 'bold 8px monospace';
        ctx.fillText(`CH${hits[0].ch}`, x + 2, 13);
      }
      whiteIdx++;
    }

    // 2. Black keys overlay
    whiteIdx = 0;
    for (let midi = 24; midi <= 71; midi++) {
      if (!isBlack(midi)) {
        whiteIdx++;
        continue;
      }
      const x = whiteIdx * keyW - blackW / 2;
      const hits = activeNotes.get(midi);
      ctx.fillStyle = hits && hits.length > 0 ? hits[0].color : '#171c24';
      ctx.fillRect(x, 2, blackW, blackH);
      ctx.strokeStyle = '#000';
      ctx.strokeRect(x, 2, blackW, blackH);
    }
  }

  drawMatrix(colors) {
    const canvas = this.matrixCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, w, h);

    const chColors = [colors.traceL, colors.traceR, colors.secondary, colors.green];
    const lanes = 4;
    const laneH = h / lanes;

    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    for (let i = 1; i < lanes; i++) {
      const y = Math.round(i * laneH) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const cols = 44;
    const colW = (w - 38) / cols;
    const hist = this.matrixHistory;

    for (let ch = 0; ch < 4; ch++) {
      const yTop = ch * laneH;
      ctx.fillStyle = colors.dim;
      ctx.font = 'bold 10px monospace';
      ctx.fillText(`CH${ch}`, 5, yTop + laneH * 0.65);

      for (let t = 0; t < hist.length; t++) {
        const entry = hist[t][ch];
        if (!entry || !entry.active) continue;
        const x = 36 + t * colW;
        const normPitch = entry.midi >= 24 ? Math.max(0.15, Math.min(1, (entry.midi - 20) / 56)) : 0.4;
        const barH = Math.max(3, (laneH - 6) * (0.3 + 0.7 * entry.vol) * normPitch);
        ctx.fillStyle = chColors[ch];
        ctx.globalAlpha = 0.35 + 0.65 * entry.vol;
        ctx.fillRect(x, yTop + laneH - barH - 2, Math.max(2, colW - 2), barH);
      }
      ctx.globalAlpha = 1;
    }
  }
}

export function drawMiniWave(canvas, waveBytes, strokeColor = '#4de8e8') {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const mid = h / 2;

  ctx.fillStyle = '#07090d';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, mid);
  ctx.lineTo(w, mid);
  ctx.stroke();

  if (!waveBytes || waveBytes.length < 2) return;

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const len = waveBytes.length;
  for (let x = 0; x < w; x++) {
    const idx = Math.min(len - 1, Math.floor((x / w) * len));
    let v = waveBytes[idx];
    // Uint8 unsigned-to-signed handling if caller passed raw Uint8Array >127
    if (waveBytes instanceof Uint8Array && v > 127) v -= 256;
    const norm = Math.abs(v) > 1.5 ? v / 128 : v;
    const y = mid - Math.max(-1, Math.min(1, norm)) * (h * 0.42);
    if (x === 0) ctx.moveTo(0, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

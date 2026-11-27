// SunTronic — 10 Audio-Reactive Amiga Demoscene & Music Wave Visualizations

export const AMIGA_FX_LIST = [
  { id: 'boing', short: '1. Boing', name: 'Amiga Boing Ball + Bass Wave Floor' },
  { id: 'copper', short: '2. Copper', name: 'Copper Rasterbars + Sine Wave' },
  { id: 'scroller', short: '3. Scroller', name: 'Amiga Sine-Scroller & Starfield' },
  { id: 'radial', short: '4. Halo', name: '360° Polar Paula Wave Halo' },
  { id: 'horizon', short: '5. Horizon', name: 'Amiga Vector Horizon & Wave Mountains' },
  { id: 'vector3d', short: '6. Vector 3D', name: '3D Vector Cube + Quad Wave Trails' },
  { id: 'plasma', short: '7. Plasma', name: 'Chunky Amiga OCS Plasma + Dual Scope' },
  { id: 'waterfall', short: '8. Ridges', name: '3D Perspective Wave Ridges' },
  { id: 'mirror', short: '9. NeonMirror', name: 'Symmetrical Neon Wave Mirror + Sparks' },
  { id: 'tunnel', short: '10. Tunnel', name: 'Demoscene Hyperspace Wave Tunnel' },
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class AmigaFxRenderer {
  constructor() {
    this.mode = 'boing';
    this.autoCycle = false;
    this.autoCycleIntervalSec = 10;
    this.autoCycleElapsed = 0;
    this.onModeChanged = null;

    this.time = 0;
    this.lastStamp = 0;
    this.trackLabel = 'SUNTRONIC • THE SUNRIDERS • AMIGA 500 PAULA 8364';

    // Persistent demo effect buffers
    this.stars = Array.from({ length: 78 }, () => ({
      x: (Math.random() - 0.5) * 2,
      y: (Math.random() - 0.5) * 2,
      z: Math.random() * 1.8 + 0.2,
    }));
    this.ridgeHistory = [];
    this.sparks = [];
    this.plasmaOff = document.createElement('canvas');
    this.plasmaOff.width = 64;
    this.plasmaOff.height = 36;
    this.plasmaImg = null;

    this.boing = {
      nx: 0.32,
      ny: 0.25,
      vx: 0.30,
      vy: 0.0,
      spin: 0.0,
      spinDir: 1,
    };

    if (typeof Image !== 'undefined') {
      this.brandLogo = new Image();
      this.brandLogo.src = './assets/suntronic-logo.jpg';
    } else {
      this.brandLogo = null;
    }
  }

  setMode(modeId) {
    if (AMIGA_FX_LIST.some((m) => m.id === modeId)) {
      this.mode = modeId;
    }
  }

  getModeMeta() {
    return AMIGA_FX_LIST.find((m) => m.id === this.mode) || AMIGA_FX_LIST[0];
  }

  nextMode(delta = 1) {
    const idx = AMIGA_FX_LIST.findIndex((m) => m.id === this.mode);
    const nextIdx = (idx + delta + AMIGA_FX_LIST.length) % AMIGA_FX_LIST.length;
    this.mode = AMIGA_FX_LIST[nextIdx].id;
    this.autoCycleElapsed = 0;
    this.onModeChanged?.(this.mode);
    return this.mode;
  }

  setAutoCycle(enabled) {
    this.autoCycle = Boolean(enabled);
    this.autoCycleElapsed = 0;
  }

  setTrackInfo(song) {
    if (!song) return;
    const title = (song.title || song.filename || 'SunTronic').toUpperCase();
    const comp = (song.composer || 'T.S.M. / THE SUNRIDERS').toUpperCase();
    const ser = (song.series || 'AMIGA ARCHIVE').toUpperCase();
    this.trackLabel = `${title}  ***  ${comp}  ***  ${ser}  ***  PAULA 8364 + 68000 SOFT-SYNTH  ***  SUNRIDERS / MARVIN / HOLGER BENL  ***  `;
  }

  extractFeatures(telemetry, isPlaying) {
    const t = this.time;
    const spec = telemetry?.spectrum;
    let bass = 0;
    let mid = 0;
    let treble = 0;

    if (spec && spec.length >= 24 && isPlaying) {
      for (let i = 0; i < 6; i++) bass += spec[i] || 0;
      for (let i = 6; i < 16; i++) mid += spec[i] || 0;
      for (let i = 16; i < 28; i++) treble += spec[i] || 0;
      bass /= 6;
      mid /= 10;
      treble /= 12;
    } else {
      bass = 0.14 + 0.1 * Math.abs(Math.sin(t * 2.1));
      mid = 0.12 + 0.08 * Math.abs(Math.sin(t * 3.1));
      treble = 0.1 + 0.07 * Math.abs(Math.cos(t * 4.2));
    }

    const waveL = new Float32Array(128);
    const waveR = new Float32Array(128);
    const rawL = telemetry?.masterWaveL;
    const rawR = telemetry?.masterWaveR;

    if (isPlaying && rawL && rawL.length > 8) {
      const len = rawL.length;
      for (let i = 0; i < 128; i++) {
        const idx = Math.floor((i / 128) * len);
        waveL[i] = clamp(rawL[idx] || 0, -1, 1);
        waveR[i] = clamp(rawR?.[idx] ?? waveL[i], -1, 1);
      }
    } else {
      for (let i = 0; i < 128; i++) {
        const p = (i / 128) * Math.PI * 4;
        waveL[i] = 0.28 * Math.sin(p + t * 3.8) + 0.12 * Math.sin(p * 2.5 - t * 6.2);
        waveR[i] = 0.28 * Math.cos(p + t * 3.4) + 0.12 * Math.sin(p * 3 - t * 5.1);
      }
    }

    const chPeaks = [0, 1, 2, 3].map((ch) =>
      isPlaying && telemetry?.channels?.[ch]?.dmaOn ? clamp(telemetry.channels[ch].peak || 0, 0, 1) : 0.12 + 0.08 * Math.sin(t * (2 + ch))
    );

    const specArr = new Float32Array(32);
    for (let i = 0; i < 32; i++) {
      specArr[i] = isPlaying && spec ? clamp(spec[i] || 0, 0, 1) : 0.12 + 0.12 * Math.abs(Math.sin(t * 2.5 + i * 0.32));
    }

    return { bass, mid, treble, energy: (bass + mid + treble) / 3, waveL, waveR, chPeaks, specArr };
  }

  render(canvas, telemetry, colors, isPlaying = false) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    if (w < 10 || h < 10) return;

    const now = performance.now();
    const dt = this.lastStamp ? Math.min(0.05, Math.max(0.004, (now - this.lastStamp) / 1000)) : 0.016;
    this.lastStamp = now;
    this.time += dt;

    if (this.autoCycle) {
      this.autoCycleElapsed += dt;
      if (this.autoCycleElapsed >= this.autoCycleIntervalSec) {
        this.nextMode(1);
      }
    }

    const feat = this.extractFeatures(telemetry, isPlaying);

    // Rich CRT backdrop so Copper / Neon Amiga FX shine in Light & Dark themes
    ctx.fillStyle = '#060913';
    ctx.fillRect(0, 0, w, h);

    switch (this.mode) {
      case 'boing':
        this.drawBoing(ctx, w, h, feat, dt);
        break;
      case 'copper':
        this.drawCopper(ctx, w, h, feat);
        break;
      case 'scroller':
        this.drawScroller(ctx, w, h, feat, dt);
        break;
      case 'radial':
        this.drawRadial(ctx, w, h, feat, colors);
        break;
      case 'horizon':
        this.drawHorizon(ctx, w, h, feat);
        break;
      case 'vector3d':
        this.drawVector3d(ctx, w, h, feat, telemetry, isPlaying);
        break;
      case 'plasma':
        this.drawPlasma(ctx, w, h, feat);
        break;
      case 'waterfall':
        this.drawWaterfall(ctx, w, h, feat);
        break;
      case 'mirror':
        this.drawMirror(ctx, w, h, feat, dt);
        break;
      case 'tunnel':
        this.drawTunnel(ctx, w, h, feat);
        break;
      default:
        this.drawBoing(ctx, w, h, feat, dt);
        break;
    }

    // Subtle Amiga monitor scanline & mode badge overlay
    ctx.fillStyle = this.mode === 'boing' ? 'rgba(0, 0, 0, 0.05)' : 'rgba(0, 0, 0, 0.16)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }
    const meta = this.getModeMeta();
    const labelTxt = meta.name.toUpperCase();
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    const labelW = ctx.measureText(labelTxt).width + 12;
    ctx.fillStyle = 'rgba(6, 9, 19, 0.68)';
    ctx.fillRect(4, 3, labelW, 15);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fillText(labelTxt, 10, 14);
  }

  // 1. Classic 1984 Amiga Boing Ball + Purple Grid + Wall Shadow + Subtle Horizon Wave
  drawBoing(ctx, w, h, feat, dt = 0.016) {
    // Authentic Amiga Boing 1984 light grey backdrop (#a8a8a8)
    ctx.fillStyle = '#a8a8a8';
    ctx.fillRect(0, 0, w, h);

    const wallL = Math.round(w * 0.08);
    const wallR = Math.round(w * 0.92);
    const wallT = Math.round(h * 0.05);
    const wallB = Math.round(h * 0.80);
    const floorB = Math.round(h * 0.97);
    const wallW = Math.max(40, wallR - wallL);
    const wallH = Math.max(40, wallB - wallT);

    // 1. Iconic purple Amiga back-wall grid + perspective floor grid
    ctx.strokeStyle = '#9c1ca8';
    ctx.lineWidth = 1.4;
    const cols = 15;
    const rows = 10;
    const vanishX = w * 0.5;

    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      const xWall = wallL + (c / cols) * wallW;
      const xFloor = vanishX + (xWall - vanishX) * 1.18;
      ctx.moveTo(xWall, wallT);
      ctx.lineTo(xWall, wallB);
      ctx.lineTo(xFloor, floorB);
    }
    for (let r = 0; r <= rows; r++) {
      const yWall = wallT + (r / rows) * wallH;
      ctx.moveTo(wallL, yWall);
      ctx.lineTo(wallR, yWall);
    }
    for (const p of [0.2, 0.44, 0.71, 1.0]) {
      const yf = wallB + p * (floorB - wallB);
      const halfSpan = (wallW * 0.5) * (1 + p * 0.18);
      ctx.moveTo(vanishX - halfSpan, yf);
      ctx.lineTo(vanishX + halfSpan, yf);
    }
    ctx.stroke();

    // 2. Subtle music waveform along the wall/floor horizon
    ctx.strokeStyle = '#d6002f';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 128; i++) {
      const x = wallL + (i / 127) * wallW;
      const y = wallB + feat.waveL[i] * (h * 0.075);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = '#7c1488';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < 128; i++) {
      const x = wallL + (i / 127) * wallW;
      const y = wallB + feat.waveR[i] * (h * 0.055);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 3. Parabolic bounce & wall-rebound spin physics
    const b = this.boing;
    b.nx += b.vx * dt;
    if (b.nx <= 0) {
      b.nx = 0;
      b.vx = Math.abs(b.vx);
      b.spinDir = 1;
    } else if (b.nx >= 1) {
      b.nx = 1;
      b.vx = -Math.abs(b.vx);
      b.spinDir = -1;
    }

    b.vy += 2.35 * dt;
    b.ny += b.vy * dt;
    if (b.ny >= 1) {
      b.ny = 1;
      b.vy = -(1.52 + feat.bass * 0.35);
    }
    b.spin += b.spinDir * (2.6 + feat.energy * 1.4) * dt;

    const radius = Math.max(24, Math.min(w * 0.19, h * 0.34)) * (1 + feat.bass * 0.07);
    const bx = wallL + radius * 1.05 + b.nx * Math.max(20, wallW - radius * 2.1);
    const maxBottom = wallB + (floorB - wallB) * 0.35;
    const by = wallT + radius * 1.02 + b.ny * Math.max(20, maxBottom - wallT - radius * 2.02);

    // 4. Translucent shadow projected onto the back wall (grid shows through!)
    ctx.fillStyle = 'rgba(28, 28, 28, 0.42)';
    ctx.beginPath();
    ctx.arc(bx + radius * 0.38, by + radius * 0.08, radius, 0, Math.PI * 2);
    ctx.fill();

    // 5. True 3D-projected, ~16 deg tilted, faceted 16x8 Amiga Boing sphere
    const lonCount = 16;
    const latCount = 8;
    const tiltZ = 0.28; // Clockwise ~16 deg axis tilt
    const tiltX = 0.09;
    const cosZ = Math.cos(tiltZ);
    const sinZ = Math.sin(tiltZ);
    const cosX = Math.cos(tiltX);
    const sinX = Math.sin(tiltX);

    const projectVertex = (lat, lon) => {
      const cLat = Math.cos(lat);
      const x0 = cLat * Math.sin(lon);
      const y0 = Math.sin(lat);
      const z0 = cLat * Math.cos(lon);

      const x1 = x0 * cosZ + y0 * sinZ;
      const y1 = -x0 * sinZ + y0 * cosZ;
      const y2 = y1 * cosX - z0 * sinX;
      const z2 = y1 * sinX + z0 * cosX;

      return {
        x: bx + x1 * radius,
        y: by - y2 * radius,
        z: z2,
      };
    };

    const quads = [];
    for (let r = 0; r < latCount; r++) {
      const lat0 = -Math.PI * 0.5 + (r / latCount) * Math.PI;
      const lat1 = -Math.PI * 0.5 + ((r + 1) / latCount) * Math.PI;
      for (let c = 0; c < lonCount; c++) {
        const lon0 = b.spin + (c / lonCount) * Math.PI * 2;
        const lon1 = b.spin + ((c + 1) / lonCount) * Math.PI * 2;
        const p00 = projectVertex(lat0, lon0);
        const p10 = projectVertex(lat0, lon1);
        const p11 = projectVertex(lat1, lon1);
        const p01 = projectVertex(lat1, lon0);
        const avgZ = (p00.z + p10.z + p11.z + p01.z) * 0.25;
        if (avgZ > -0.05) {
          quads.push({ p00, p10, p11, p01, avgZ, red: (r + c) % 2 === 0 });
        }
      }
    }

    quads.sort((a, qB) => a.avgZ - qB.avgZ);
    ctx.lineWidth = 0.7;
    for (const q of quads) {
      const col = q.red ? '#ef0000' : '#ffffff';
      ctx.fillStyle = col;
      ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.moveTo(q.p00.x, q.p00.y);
      ctx.lineTo(q.p10.x, q.p10.y);
      ctx.lineTo(q.p11.x, q.p11.y);
      ctx.lineTo(q.p01.x, q.p01.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  drawBrandLogo(ctx, w, h, feat, yRatio = 0.24, maxH = 66) {
    const img = this.brandLogo;
    if (!img || !img.complete || img.naturalWidth <= 0) return;
    const pulse = 1 + feat.bass * 0.065;
    const drawH = Math.min(maxH, h * 0.34) * pulse;
    const drawW = drawH * (img.naturalWidth / img.naturalHeight);
    const x = (w - drawW) * 0.5;
    const y = h * yRatio - drawH * 0.5;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.92;
    ctx.drawImage(img, x, y, drawW, drawH);
    ctx.restore();
  }

  // 2. Copper Rasterbars + Sine Wave
  drawCopper(ctx, w, h, feat) {
    const bars = 7;
    const palettes = [
      ['#3b0a0a', '#c92a2a', '#ff8a2b', '#ffd166', '#ffffff'],
      ['#06233a', '#0c5aa6', '#2196f3', '#4de8e8', '#e0ffff'],
      ['#18062d', '#6b1fa8', '#c63be0', '#ff8ae2', '#ffffff'],
      ['#052915', '#15803d', '#4ade80', '#bef264', '#ffffff'],
    ];

    for (let b = 0; b < bars; b++) {
      const chPeak = feat.chPeaks[b % 4];
      const cy = h * 0.5 + Math.sin(this.time * (1.8 + b * 0.25) + b * 0.85) * (h * 0.34);
      const barH = clamp(12 + chPeak * 28, 10, 42);
      const pal = palettes[b % palettes.length];
      const grad = ctx.createLinearGradient(0, cy - barH / 2, 0, cy + barH / 2);
      grad.addColorStop(0, pal[0]);
      grad.addColorStop(0.25, pal[2]);
      grad.addColorStop(0.5, pal[4]);
      grad.addColorStop(0.75, pal[2]);
      grad.addColorStop(1, pal[0]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, cy - barH / 2, w, barH);
    }

    // Crisp bright center wave ribbon
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, h * 0.5 - 24, w, 48);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 128; i++) {
      const x = (i / 127) * w;
      const y = h * 0.5 + (feat.waveL[i] + feat.waveR[i]) * 0.5 * (h * 0.36);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    this.drawBrandLogo(ctx, w, h, feat, 0.22, 64);
  }

  // 3. Amiga Sine-Scroller & 3D Starfield
  drawScroller(ctx, w, h, feat, dt) {
    const speed = 0.65 + feat.energy * 2.4;
    const cx = w * 0.5;
    const cy = h * 0.48;

    for (const s of this.stars) {
      s.z -= dt * speed;
      if (s.z <= 0.05) {
        s.x = (Math.random() - 0.5) * 2;
        s.y = (Math.random() - 0.5) * 2;
        s.z = 1.9;
      }
      const px = cx + (s.x / s.z) * (w * 0.45);
      const py = cy + (s.y / s.z) * (h * 0.45);
      if (px < 0 || px > w || py < 0 || py > h) continue;
      const sz = clamp((2 - s.z) * 1.6, 1, 3.2);
      const alpha = clamp((2 - s.z) * 0.55, 0.15, 1);
      ctx.fillStyle = `rgba(180, 235, 255, ${alpha.toFixed(2)})`;
      ctx.fillRect(px, py, sz, sz);
    }

    // Subtle wave horizon behind scroller
    ctx.strokeStyle = 'rgba(77, 232, 232, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 128; i++) {
      const x = (i / 127) * w;
      const y = cy + feat.waveL[i] * (h * 0.25);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Classic Amiga Sine-Scroller glyphs
    const text = this.trackLabel;
    const spacing = Math.max(15, Math.round(w / 34));
    const scrollPx = (this.time * 125) % (text.length * spacing);
    ctx.font = `bold ${Math.max(18, Math.min(28, Math.round(h * 0.13)))}px monospace`;
    ctx.textAlign = 'center';

    const totalVisible = Math.ceil(w / spacing) + 4;
    const firstChar = Math.floor(scrollPx / spacing);
    const fineOffset = scrollPx % spacing;

    for (let k = 0; k < totalVisible; k++) {
      const ch = text[(firstChar + k) % text.length];
      const x = k * spacing - fineOffset;
      const waveIdx = clamp(Math.floor((x / w) * 127), 0, 127);
      const audioPush = feat.waveL[waveIdx] * (h * 0.14);
      const y = cy + Math.sin(this.time * 4.5 + x * 0.022) * (h * 0.22) + audioPush;
      const hue = (k * 16 + this.time * 90) % 360;
      ctx.fillStyle = '#000000';
      ctx.fillText(ch, x + 2, y + 2);
      ctx.fillStyle = `hsl(${hue}, 92%, 64%)`;
      ctx.fillText(ch, x, y);
    }

    this.drawBrandLogo(ctx, w, h, feat, 0.21, 58);
  }

  // 4. 360° Polar Paula Wave Halo
  drawRadial(ctx, w, h, feat, colors) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const baseR = Math.min(w, h) * 0.28;

    // 32 radial FFT rays
    for (let i = 0; i < 32; i++) {
      const ang = (i / 32) * Math.PI * 2 + this.time * 0.45;
      const r0 = baseR * 0.72;
      const r1 = baseR * (1.02 + feat.specArr[i] * 0.65);
      ctx.strokeStyle = i % 2 === 0 ? colors.traceL || '#ff8a2b' : colors.traceR || '#4de8e8';
      ctx.lineWidth = Math.max(2, w * 0.005);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }

    // Inner Wave L ring + Outer Wave R ring
    const drawRing = (wave, scaleR, stroke) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 128; i++) {
        const ang = (i / 128) * Math.PI * 2 - Math.PI / 2;
        const r = scaleR + wave[i % 128] * (baseR * 0.36);
        const x = cx + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    };
    drawRing(feat.waveL, baseR * 0.85, '#4de8e8');
    drawRing(feat.waveR, baseR * 1.12, '#ffcf56');

    // Pulsing center core
    const pulseR = baseR * (0.28 + feat.bass * 0.18);
    ctx.fillStyle = '#ff7b1c';
    ctx.beginPath();
    ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Amiga Vector Horizon & Wave Mountains
  drawHorizon(ctx, w, h, feat) {
    const horizon = h * 0.56;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#09031b');
    sky.addColorStop(1, '#310b47');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizon);

    // Sliced Synthwave / Copper Sun
    const sunR = Math.min(w, h) * 0.23 * (1 + feat.bass * 0.14);
    const sx = w * 0.5;
    const sy = horizon - sunR * 0.25;
    const sunGrad = ctx.createLinearGradient(sx, sy - sunR, sx, sy + sunR);
    sunGrad.addColorStop(0, '#ffd166');
    sunGrad.addColorStop(0.6, '#ff6b2b');
    sunGrad.addColorStop(1, '#d91e7a');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, sunR, 0, Math.PI * 2);
    ctx.fill();

    // Sun CRT gaps
    ctx.fillStyle = '#240836';
    for (let i = 0; i < 5; i++) {
      const gy = sy + sunR * (0.1 + i * 0.17);
      ctx.fillRect(sx - sunR, gy, sunR * 2, 2 + i * 1.1);
    }

    // Music spectrum mountains
    ctx.fillStyle = '#0d061f';
    ctx.strokeStyle = '#ff6b2b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    for (let i = 0; i < 32; i++) {
      const x = (i / 31) * w;
      const distCenter = Math.abs(i - 15.5) / 15.5;
      const peakH = (0.2 + distCenter * 0.8) * feat.specArr[i] * (horizon * 0.68) + 8;
      ctx.lineTo(x, horizon - peakH);
    }
    ctx.lineTo(w, horizon);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Scrolling perspective floor + live wave overlay
    ctx.strokeStyle = 'rgba(77, 232, 232, 0.45)';
    ctx.lineWidth = 1;
    for (let i = -9; i <= 9; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + i * (w * 0.025), horizon);
      ctx.lineTo(w * 0.5 + i * (w * 0.12), h);
      ctx.stroke();
    }
    for (let r = 0; r < 6; r++) {
      const p = (r + ((this.time * 2.5) % 1)) / 6;
      const y = horizon + Math.pow(p, 1.6) * (h - horizon);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#4de8e8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 128; i++) {
      const x = (i / 127) * w;
      const y = horizon + 18 + feat.waveR[i] * (h * 0.14);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // 6. 3D Vector Cube + Quad Channel Wave Trails
  drawVector3d(ctx, w, h, feat, telemetry, isPlaying) {
    const chColors = ['#ff9d3b', '#4de8e8', '#ffcf56', '#58f08c'];
    const laneH = h / 4;

    // Quad background live wave ribbons
    for (let ch = 0; ch < 4; ch++) {
      const cy = laneH * (ch + 0.5);
      const cw = telemetry?.channels?.[ch]?.wave;
      ctx.strokeStyle = chColors[ch];
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 64; i++) {
        const x = (i / 63) * w;
        const val = isPlaying && cw && cw.length > i ? clamp(cw[i], -1, 1) : 0.25 * Math.sin(this.time * 4 + i * 0.22 + ch);
        const y = cy + val * (laneH * 0.42);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 3D wireframe cube
    const verts = [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
    ];
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const ax = this.time * 1.1;
    const ay = this.time * 1.5;
    const scale = Math.min(w, h) * (0.28 + feat.bass * 0.13);
    const proj = verts.map(([vx, vy, vz]) => {
      const x1 = vx * Math.cos(ay) - vz * Math.sin(ay);
      const z1 = vx * Math.sin(ay) + vz * Math.cos(ay);
      const y2 = vy * Math.cos(ax) - z1 * Math.sin(ax);
      const z2 = vy * Math.sin(ax) + z1 * Math.cos(ax) + 3.4;
      const f = scale / z2;
      return [w * 0.5 + x1 * f, h * 0.5 + y2 * f];
    });

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#4de8e8';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    for (const [a, b] of edges) {
      ctx.moveTo(proj[a][0], proj[a][1]);
      ctx.lineTo(proj[b][0], proj[b][1]);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // 7. Chunky Amiga OCS Plasma + Dual Scope
  drawPlasma(ctx, w, h, feat) {
    const pw = this.plasmaOff.width;
    const ph = this.plasmaOff.height;
    const pctx = this.plasmaOff.getContext('2d');
    if (!this.plasmaImg) this.plasmaImg = pctx.createImageData(pw, ph);
    const data = this.plasmaImg.data;
    const t = this.time * (1.8 + feat.bass * 2.0);
    const shift = feat.treble * 4.5;

    let ptr = 0;
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        const v =
          Math.sin(x * 0.16 + t) +
          Math.sin(y * 0.24 - t * 0.8) +
          Math.sin((x + y) * 0.14 + t * 0.6) +
          Math.sin(Math.hypot(x - pw * 0.5, y - ph * 0.5) * 0.28 - t * 1.4);
        const angle = v * 1.4 + shift;
        data[ptr++] = Math.round((Math.sin(angle) * 0.5 + 0.5) * 205);
        data[ptr++] = Math.round((Math.sin(angle + 2.1) * 0.5 + 0.5) * 185);
        data[ptr++] = Math.round((Math.sin(angle + 4.2) * 0.5 + 0.5) * 235);
        data[ptr++] = 255;
      }
    }
    pctx.putImageData(this.plasmaImg, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.plasmaOff, 0, 0, w, h);
    ctx.imageSmoothingEnabled = true;

    // Bright dual stereo wave cut across plasma
    const drawWave = (arr, color, yOff) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i < 128; i++) {
        const x = (i / 127) * w;
        const y = h * 0.5 + yOff + arr[i] * (h * 0.28);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    drawWave(feat.waveL, '#ffffff', -3);
    drawWave(feat.waveR, '#ffcf56', 3);
  }

  // 8. 3D Perspective Wave Ridges (Waterfall)
  drawWaterfall(ctx, w, h, feat) {
    const row = new Float32Array(64);
    for (let i = 0; i < 64; i++) {
      const wIdx = i * 2;
      const specIdx = Math.floor(i / 2);
      row[i] = Math.abs(feat.waveL[wIdx]) * 0.45 + feat.specArr[specIdx] * 0.75;
    }
    this.ridgeHistory.unshift(row);
    if (this.ridgeHistory.length > 18) this.ridgeHistory.pop();

    const rows = this.ridgeHistory.length;
    for (let r = rows - 1; r >= 0; r--) {
      const depth = r / Math.max(1, rows - 1);
      const yBase = h * (0.2 + (1 - depth) * 0.72);
      const margin = depth * (w * 0.14);
      const spanW = w - margin * 2;
      const amp = (1 - depth * 0.55) * (h * 0.24);
      const hue = 190 - (1 - depth) * 155;

      ctx.fillStyle = '#060913';
      ctx.strokeStyle = `hsl(${hue}, 92%, ${45 + (1 - depth) * 25}%)`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(margin, yBase);
      const rData = this.ridgeHistory[r];
      for (let i = 0; i < 64; i++) {
        const x = margin + (i / 63) * spanW;
        const y = yBase - rData[i] * amp;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(margin + spanW, yBase);
      ctx.stroke();
    }
  }

  // 9. Symmetrical Neon Wave Mirror + Sparks
  drawMirror(ctx, w, h, feat, dt) {
    const cy = h * 0.5;
    if (feat.energy > 0.24 && this.sparks.length < 70) {
      for (let i = 0; i < 3; i++) {
        this.sparks.push({
          x: Math.random() * w,
          y: cy,
          vx: (Math.random() - 0.5) * 90,
          vy: (Math.random() > 0.5 ? 1 : -1) * (40 + Math.random() * 110),
          life: 0.7 + Math.random() * 0.5,
          color: Math.random() > 0.5 ? '#ff9d3b' : '#4de8e8',
        });
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      ctx.fillStyle = p.color;
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.fillRect(p.x, p.y, 2.5, 2.5);
    }
    ctx.globalAlpha = 1;

    // Mirrored top/bottom waveform polygons
    for (const dir of [-1, 1]) {
      ctx.strokeStyle = dir < 0 ? '#4de8e8' : '#ff8a2b';
      ctx.fillStyle = dir < 0 ? 'rgba(77, 232, 232, 0.16)' : 'rgba(255, 138, 43, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      for (let i = 0; i < 128; i++) {
        const x = (i / 127) * w;
        const mag = Math.abs(dir < 0 ? feat.waveL[i] : feat.waveR[i]) * (h * 0.42);
        ctx.lineTo(x, cy + dir * mag);
      }
      ctx.lineTo(w, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.stroke();
  }

  // 10. Demoscene Hyperspace Wave Tunnel
  drawTunnel(ctx, w, h, feat) {
    const cx = w * 0.5 + Math.sin(this.time * 1.3) * (w * 0.14);
    const cy = h * 0.5 + Math.cos(this.time * 1.7) * (h * 0.12);
    const maxR = Math.hypot(w, h) * 0.58;
    const rings = 14;
    const speed = 1.2 + feat.bass * 2.2;

    for (let r = 0; r < rings; r++) {
      const z = ((r / rings) + ((this.time * speed * 0.25) % (1 / rings))) % 1;
      const radius = Math.pow(z, 1.85) * maxR;
      const hue = (r * 24 + this.time * 80) % 360;
      ctx.strokeStyle = `hsla(${hue}, 95%, ${42 + z * 34}%, ${clamp(z * 1.3, 0.15, 0.95).toFixed(2)})`;
      ctx.lineWidth = 1 + z * 2.2;
      ctx.beginPath();
      const segs = 36;
      for (let s = 0; s <= segs; s++) {
        const ang = (s / segs) * Math.PI * 2 + this.time * 0.5 * (r % 2 === 0 ? 1 : -1);
        const wSample = feat.waveL[Math.floor(((s % segs) / segs) * 127)];
        const rr = radius * (1 + wSample * 0.28);
        const x = cx + Math.cos(ang) * rr;
        const y = cy + Math.sin(ang) * rr * 0.72;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
}

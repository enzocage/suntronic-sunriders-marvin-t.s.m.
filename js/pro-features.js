// SunTronic Pro Extensions — Studio EQ/Mixer, Live REC, Stems, Cues, Collections, Command Palette & Backup

const PRO_KEYS = {
  dsp: 'suntronic_pro_dsp_v1',
  cues: 'suntronic_cues_v1',
  collections: 'suntronic_collections_v1',
};

const EQ_PRESETS = {
  studio: { low: 3.5, mid: -1.5, high: 3.2 },
  flat: { low: 0, mid: 0, high: 0 },
  club: { low: 7.5, mid: -2.0, high: 2.5 },
  crisp: { low: 1.5, mid: -0.5, high: 6.5 },
  warm: { low: 4.5, mid: -2.8, high: -2.5 },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function fmtSec(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) ?? fallback) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export class SunTronicProFeatures {
  constructor(app) {
    this.app = app;

    const savedDsp = loadJson(PRO_KEYS.dsp, {});
    this.eqLow = clamp(Number(savedDsp.eqLow ?? 3.5), -12, 12);
    this.eqMid = clamp(Number(savedDsp.eqMid ?? -1.5), -12, 12);
    this.eqHigh = clamp(Number(savedDsp.eqHigh ?? 3.2), -12, 12);
    this.reverbWet = clamp(Number(savedDsp.reverbWet ?? 0.13), 0, 0.45);
    this.monoMix = Boolean(savedDsp.monoMix);
    this.channelGains = Array.isArray(savedDsp.channelGains) && savedDsp.channelGains.length === 4
      ? savedDsp.channelGains.map((g) => clamp(Number(g) || 1, 0, 1.5))
      : [1, 1, 1, 1];

    this.cues = loadJson(PRO_KEYS.cues, {});
    if (!this.cues || typeof this.cues !== 'object') this.cues = {};

    this.collections = loadJson(PRO_KEYS.collections, {});
    if (!this.collections || typeof this.collections !== 'object') this.collections = {};
    this.activeCollection = '';

    this.isRecording = false;
    this.recStartMs = 0;
    this.recTimer = null;

    this.cmdItems = [];
    this.cmdSelIdx = 0;

    this.bindDom();
    this.bindEvents();
    this.syncDspUi();
    this.renderCues();
    this.renderCollections();
  }

  bindDom() {
    this.el = {
      btnCmdPalette: document.getElementById('btn-cmd-palette'),
      btnSnapshot: document.getElementById('btn-viz-snapshot'),
      btnLiveRec: document.getElementById('btn-live-rec'),

      eqPresetSelect: document.getElementById('eq-preset-select'),
      sliderEqLow: document.getElementById('slider-eq-low'),
      valEqLow: document.getElementById('val-eq-low'),
      sliderEqMid: document.getElementById('slider-eq-mid'),
      valEqMid: document.getElementById('val-eq-mid'),
      sliderEqHigh: document.getElementById('slider-eq-high'),
      valEqHigh: document.getElementById('val-eq-high'),
      sliderReverb: document.getElementById('slider-reverb'),
      valReverb: document.getElementById('val-reverb'),
      btnMonoCheck: document.getElementById('btn-mono-check'),
      btnMixerReset: document.getElementById('btn-mixer-reset'),
      chGainSliders: [0, 1, 2, 3].map((i) => document.getElementById(`slider-ch-gain-${i}`)),
      chGainVals: [0, 1, 2, 3].map((i) => document.getElementById(`val-ch-gain-${i}`)),

      btnStemButtons: [...document.querySelectorAll('[data-export-stem]')],
      btnBackupExport: document.getElementById('btn-backup-export'),
      btnBackupImport: document.getElementById('btn-backup-import'),
      inputBackupImport: document.getElementById('input-backup-import'),

      cueButtons: [0, 1, 2].map((i) => document.getElementById(`btn-cue-${i}`)),
      inputColName: document.getElementById('input-col-name'),
      btnColCreate: document.getElementById('btn-col-create'),
      btnColAddCurrent: document.getElementById('btn-col-add-current'),
      collectionsList: document.getElementById('ux-collections-list'),

      cmdModal: document.getElementById('cmd-palette-modal'),
      cmdInput: document.getElementById('cmd-palette-input'),
      cmdList: document.getElementById('cmd-palette-list'),
      btnCmdClose: document.getElementById('btn-cmd-close'),
    };
  }

  bindEvents() {
    this.el.btnCmdPalette?.addEventListener('click', () => this.openCommandPalette());
    this.el.btnCmdClose?.addEventListener('click', () => this.closeCommandPalette());
    this.el.cmdModal?.addEventListener('click', (e) => {
      if (e.target === this.el.cmdModal) this.closeCommandPalette();
    });

    this.el.cmdInput?.addEventListener('input', () => {
      this.cmdSelIdx = 0;
      this.renderCommandPalette();
    });
    this.el.cmdInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeCommandPalette();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this.cmdItems.length > 0) {
          this.cmdSelIdx = (this.cmdSelIdx + 1) % this.cmdItems.length;
          this.renderCommandPalette(true);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this.cmdItems.length > 0) {
          this.cmdSelIdx = (this.cmdSelIdx - 1 + this.cmdItems.length) % this.cmdItems.length;
          this.renderCommandPalette(true);
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = this.cmdItems[this.cmdSelIdx];
        if (item) {
          this.closeCommandPalette();
          item.run();
        }
      }
    });
    this.el.cmdList?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cmd-idx]');
      if (!btn) return;
      const item = this.cmdItems[Number(btn.dataset.cmdIdx)];
      if (item) {
        this.closeCommandPalette();
        item.run();
      }
    });

    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (this.el.cmdModal?.hidden) this.openCommandPalette();
        else this.closeCommandPalette();
      }
    });

    // EQ & DSP Rack
    this.el.eqPresetSelect?.addEventListener('change', (e) => {
      const p = EQ_PRESETS[e.target.value];
      if (!p) return;
      this.eqLow = p.low;
      this.eqMid = p.mid;
      this.eqHigh = p.high;
      this.persistDsp();
      this.applyAudioSettings();
      this.syncDspUi();
      this.app.showBanner(`EQ-Preset: ${e.target.options[e.target.selectedIndex].text}`);
    });

    const onEqInput = () => {
      this.eqLow = Number(this.el.sliderEqLow?.value ?? this.eqLow);
      this.eqMid = Number(this.el.sliderEqMid?.value ?? this.eqMid);
      this.eqHigh = Number(this.el.sliderEqHigh?.value ?? this.eqHigh);
      this.persistDsp();
      this.applyAudioSettings();
      this.syncDspUi();
    };
    this.el.sliderEqLow?.addEventListener('input', onEqInput);
    this.el.sliderEqMid?.addEventListener('input', onEqInput);
    this.el.sliderEqHigh?.addEventListener('input', onEqInput);

    this.el.sliderReverb?.addEventListener('input', (e) => {
      this.reverbWet = clamp(Number(e.target.value) / 100, 0, 0.45);
      this.persistDsp();
      this.applyAudioSettings();
      this.syncDspUi();
    });

    this.el.btnMonoCheck?.addEventListener('click', () => {
      this.monoMix = !this.monoMix;
      this.persistDsp();
      this.applyAudioSettings();
      this.syncDspUi();
      this.app.showBanner(this.monoMix ? 'Studio Mono-Check aktiv' : 'Stereo-Ausgang wiederhergestellt');
    });

    this.el.chGainSliders.forEach((sl, ch) => {
      sl?.addEventListener('input', (e) => {
        this.channelGains[ch] = clamp(Number(e.target.value) / 100, 0, 1.5);
        this.persistDsp();
        this.applyAudioSettings();
        this.syncDspUi();
      });
    });

    this.el.btnMixerReset?.addEventListener('click', () => {
      this.eqLow = 3.5;
      this.eqMid = -1.5;
      this.eqHigh = 3.2;
      this.reverbWet = 0.13;
      this.monoMix = false;
      this.channelGains = [1, 1, 1, 1];
      if (this.el.eqPresetSelect) this.el.eqPresetSelect.value = 'studio';
      this.persistDsp();
      this.applyAudioSettings();
      this.syncDspUi();
      this.app.showBanner('Studio EQ & 4-Kanal-Mixer zurückgesetzt');
    });

    // Stem WAV Exports
    for (const btn of this.el.btnStemButtons) {
      btn.addEventListener('click', () => {
        const ch = btn.dataset.exportStem;
        if (ch === 'all') this.exportAllStems();
        else this.exportSingleStem(Number(ch));
      });
    }

    // Live Audio Recorder
    this.el.btnLiveRec?.addEventListener('click', () => this.toggleLiveRecording());

    // Visualizer PNG Snapshot
    this.el.btnSnapshot?.addEventListener('click', () => this.captureVisualizerSnapshot());

    // Cue Points (click sets/jumps, Shift+click deletes)
    this.el.cueButtons.forEach((btn, idx) => {
      btn?.addEventListener('click', (e) => this.handleCueClick(idx, e.shiftKey));
    });

    // Custom Collections
    this.el.btnColCreate?.addEventListener('click', () => this.createCollection());
    this.el.btnColAddCurrent?.addEventListener('click', () => this.addCurrentToCollection());
    this.el.collectionsList?.addEventListener('click', (e) => {
      const sel = e.target.closest('[data-col-select]');
      if (sel) {
        const name = sel.dataset.colSelect;
        this.activeCollection = this.activeCollection === name ? '' : name;
        this.renderCollections();
        this.app.renderPlaylist();
        return;
      }
      const rm = e.target.closest('[data-col-del]');
      if (rm) {
        const name = rm.dataset.colDel;
        delete this.collections[name];
        if (this.activeCollection === name) this.activeCollection = '';
        saveJson(PRO_KEYS.collections, this.collections);
        this.renderCollections();
        this.app.renderPlaylist();
      }
    });

    // Settings Backup & Restore
    this.el.btnBackupExport?.addEventListener('click', () => this.exportBackupJson());
    this.el.btnBackupImport?.addEventListener('click', () => this.el.inputBackupImport?.click());
    this.el.inputBackupImport?.addEventListener('change', (e) => this.importBackupJson(e.target.files?.[0]));
  }

  persistDsp() {
    saveJson(PRO_KEYS.dsp, {
      eqLow: this.eqLow,
      eqMid: this.eqMid,
      eqHigh: this.eqHigh,
      reverbWet: this.reverbWet,
      monoMix: this.monoMix,
      channelGains: this.channelGains,
    });
  }

  applyAudioSettings() {
    if (!this.app.audioInitialized) return;
    this.app.bridge.setEq(this.eqLow, this.eqMid, this.eqHigh);
    this.app.bridge.setReverbWet(this.reverbWet);
    this.app.bridge.setMonoMix(this.monoMix);
    for (let ch = 0; ch < 4; ch++) {
      this.app.bridge.setChannelGain(ch, this.channelGains[ch]);
    }
  }

  syncDspUi() {
    const fmtDb = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`;
    if (this.el.sliderEqLow) this.el.sliderEqLow.value = String(this.eqLow);
    if (this.el.valEqLow) this.el.valEqLow.textContent = fmtDb(this.eqLow);
    if (this.el.sliderEqMid) this.el.sliderEqMid.value = String(this.eqMid);
    if (this.el.valEqMid) this.el.valEqMid.textContent = fmtDb(this.eqMid);
    if (this.el.sliderEqHigh) this.el.sliderEqHigh.value = String(this.eqHigh);
    if (this.el.valEqHigh) this.el.valEqHigh.textContent = fmtDb(this.eqHigh);

    const revPct = Math.round(this.reverbWet * 100);
    if (this.el.sliderReverb) this.el.sliderReverb.value = String(revPct);
    if (this.el.valReverb) this.el.valReverb.textContent = `${revPct}%`;

    if (this.el.btnMonoCheck) {
      this.el.btnMonoCheck.classList.toggle('on', this.monoMix);
      this.el.btnMonoCheck.setAttribute('aria-pressed', String(this.monoMix));
    }

    for (let ch = 0; ch < 4; ch++) {
      const pct = Math.round((this.channelGains[ch] ?? 1) * 100);
      if (this.el.chGainSliders[ch]) this.el.chGainSliders[ch].value = String(pct);
      if (this.el.chGainVals[ch]) this.el.chGainVals[ch].textContent = `${pct}%`;
    }
  }

  /* ==================== LIVE REC & STEM WAV EXPORT ==================== */

  async toggleLiveRecording() {
    if (!this.isRecording) {
      try {
        await this.app.ensureAudioInit();
        if (!this.app.bridge.canRecordLive()) {
          this.app.showBanner('Live-REC wird in diesem Browser nicht unterstützt', 4000);
          return;
        }
        await this.app.bridge.startRecording();
        this.isRecording = true;
        this.recStartMs = Date.now();
        this.el.btnLiveRec?.classList.add('is-recording');
        this.recTimer = setInterval(() => {
          if (this.el.btnLiveRec) {
            this.el.btnLiveRec.textContent = `■ ${fmtSec((Date.now() - this.recStartMs) / 1000)}`;
          }
        }, 500);
        this.app.showBanner('● Live-Performance-Aufnahme gestartet');
      } catch (err) {
        this.app.showBanner(`Aufnahmefehler: ${err.message}`, 4000);
      }
    } else {
      clearInterval(this.recTimer);
      this.recTimer = null;
      this.isRecording = false;
      if (this.el.btnLiveRec) {
        this.el.btnLiveRec.classList.remove('is-recording');
        this.el.btnLiveRec.textContent = '● REC';
      }
      const blob = await this.app.bridge.stopRecording();
      if (blob && blob.size > 0) {
        const stem = (this.app.currentSong?.filename || 'suntronic_live').replace(/\.src$/i, '');
        this.downloadBlob(`${stem}_live.webm`, blob);
        this.app.showBanner(`Live-Aufnahme gespeichert (${(blob.size / 1024).toFixed(1)} KB)`);
      }
    }
  }

  async exportSingleStem(chIdx) {
    const song = this.app.currentSong;
    if (!song) return;
    try {
      this.app.showBanner(`Rendere Stem CH${chIdx} (${song.filename})...`, 0);
      await this.app.ensureAudioInit();
      const modBuf = this.app.currentModBuffer || (await this.app.fetchModuleBytes(song));
      const sampleMap = this.app.currentSampleMap || (await this.app.buildSampleMapForSong(song));
      const sub = this.app.currentSubsong || 0;
      const dur = Math.min(180, this.app.getCurrentSubsongInfo()?.durationSec || song.durationSec || 60);
      const blob = await this.app.bridge.exportWav(modBuf, sampleMap, sub, dur, {
        superMode: this.app.superMode,
        fadeOutSec: 1.5,
        soloChannel: chIdx,
      });
      const base = song.filename.replace(/\.src$/i, '');
      this.downloadBlob(`${base}_CH${chIdx}.wav`, blob);
      this.app.showBanner(`Stem CH${chIdx} exportiert (${(blob.size / 1024).toFixed(0)} KB)`);
    } catch (err) {
      this.app.showBanner(`Stem-Fehler: ${err.message}`, 4000);
    }
  }

  async exportAllStems() {
    for (let ch = 0; ch < 4; ch++) {
      await this.exportSingleStem(ch);
    }
  }

  downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  /* ==================== VISUALIZER PNG SNAPSHOT ==================== */

  captureVisualizerSnapshot() {
    const mode = this.app.visualizer?.mode || 'quad';
    const stem = (this.app.currentSong?.filename || 'suntronic').replace(/\.src$/i, '');
    let outCanvas = null;

    if (mode === 'amigafx') {
      outCanvas = document.getElementById('canvas-amiga-fx');
    } else if (mode === 'stereo') {
      const c1 = document.getElementById('canvas-stereo-crt');
      const c2 = document.getElementById('canvas-lissajous');
      if (c1 && c2) outCanvas = this.composeCanvasesHorizontal([c1, c2]);
    } else if (mode === 'piano') {
      const c1 = document.getElementById('canvas-piano');
      const c2 = document.getElementById('canvas-matrix');
      if (c1 && c2) outCanvas = this.composeCanvasesVertical([c1, c2]);
    } else if (mode === 'quad') {
      const scopes = [0, 1, 2, 3].map((i) => document.getElementById(`canvas-scope-${i}`)).filter(Boolean);
      const spec = document.getElementById('canvas-spectrum');
      const vu = document.getElementById('canvas-vu');
      if (scopes.length === 4 && spec && vu) {
        const topRow = this.composeCanvasesHorizontal(scopes);
        const botRow = this.composeCanvasesHorizontal([spec, vu]);
        outCanvas = this.composeCanvasesVertical([topRow, botRow]);
      }
    }

    if (!outCanvas) {
      this.app.showBanner('Für diesen Tab ist kein Canvas-Snapshot verfügbar', 3000);
      return;
    }

    outCanvas.toBlob((blob) => {
      if (!blob) return;
      this.downloadBlob(`${stem}_${mode}_snap.png`, blob);
      this.app.showBanner(`📷 Snapshot gespeichert (${stem}_${mode}_snap.png)`);
    }, 'image/png');
  }

  composeCanvasesHorizontal(canvases) {
    const pad = 6;
    const totalW = canvases.reduce((s, c) => s + c.width, 0) + pad * (canvases.length + 1);
    const maxH = Math.max(...canvases.map((c) => c.height)) + pad * 2;
    const out = document.createElement('canvas');
    out.width = totalW;
    out.height = maxH;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, totalW, maxH);
    let x = pad;
    for (const c of canvases) {
      ctx.drawImage(c, x, pad);
      x += c.width + pad;
    }
    return out;
  }

  composeCanvasesVertical(canvases) {
    const pad = 6;
    const maxW = Math.max(...canvases.map((c) => c.width)) + pad * 2;
    const totalH = canvases.reduce((s, c) => s + c.height, 0) + pad * (canvases.length + 1);
    const out = document.createElement('canvas');
    out.width = maxW;
    out.height = totalH;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, maxW, totalH);
    let y = pad;
    for (const c of canvases) {
      ctx.drawImage(c, pad, y, maxW - pad * 2, c.height);
      y += c.height + pad;
    }
    return out;
  }

  /* ==================== CUE POINTS & CUSTOM COLLECTIONS ==================== */

  handleCueClick(idx, clearRequested = false) {
    const song = this.app.currentSong;
    if (!song) return;
    const key = `${song.id}:${this.app.currentSubsong || 0}`;
    const arr = Array.isArray(this.cues[key]) ? this.cues[key] : [null, null, null];

    if (clearRequested) {
      arr[idx] = null;
      this.cues[key] = arr;
      saveJson(PRO_KEYS.cues, this.cues);
      this.renderCues();
      this.app.showBanner(`Cue M${idx + 1} gelöscht`);
      return;
    }

    if (typeof arr[idx] === 'number') {
      this.app.seekToSeconds(arr[idx]);
      this.app.showBanner(`Springe zu Cue M${idx + 1} (${fmtSec(arr[idx])})`);
    } else {
      arr[idx] = Math.max(0, Number(this.app.elapsedSec) || 0);
      this.cues[key] = arr;
      saveJson(PRO_KEYS.cues, this.cues);
      this.renderCues();
      this.app.showBanner(`Cue M${idx + 1} gesetzt bei ${fmtSec(arr[idx])} (Shift+Klick zum Löschen)`);
    }
  }

  renderCues() {
    const song = this.app.currentSong;
    const key = song ? `${song.id}:${this.app.currentSubsong || 0}` : '';
    const arr = (key && this.cues[key]) || [null, null, null];
    this.el.cueButtons.forEach((btn, i) => {
      if (!btn) return;
      const val = arr[i];
      const has = typeof val === 'number';
      btn.classList.toggle('on', has);
      btn.textContent = has ? `M${i + 1}: ${fmtSec(val)}` : `M${i + 1} Set`;
    });
  }

  createCollection() {
    const name = (this.el.inputColName?.value || '').trim();
    if (!name) return;
    if (!Array.isArray(this.collections[name])) {
      this.collections[name] = [];
    }
    if (this.app.currentSong && !this.collections[name].includes(this.app.currentSong.id)) {
      this.collections[name].push(this.app.currentSong.id);
    }
    this.activeCollection = name;
    if (this.el.inputColName) this.el.inputColName.value = '';
    saveJson(PRO_KEYS.collections, this.collections);
    this.renderCollections();
    this.app.renderPlaylist();
    this.app.showBanner(`Sammlung "${name}" erstellt`);
  }

  addCurrentToCollection() {
    const song = this.app.currentSong;
    if (!song) return;
    const names = Object.keys(this.collections);
    const target = this.activeCollection || names[0] || 'Meine Favoriten-Mix';
    if (!Array.isArray(this.collections[target])) this.collections[target] = [];
    if (!this.collections[target].includes(song.id)) {
      this.collections[target].push(song.id);
      saveJson(PRO_KEYS.collections, this.collections);
    }
    this.activeCollection = target;
    this.renderCollections();
    this.app.showBanner(`+ "${song.title || song.filename}" zu "${target}"`);
  }

  matchesActiveCollection(song) {
    if (!this.activeCollection) return true;
    const ids = this.collections[this.activeCollection];
    return Array.isArray(ids) && ids.includes(song.id);
  }

  renderCollections() {
    if (!this.el.collectionsList) return;
    const names = Object.keys(this.collections);
    if (names.length === 0) {
      this.el.collectionsList.innerHTML = '<span class="muted-note">Noch keine eigenen Sammlungen angelegt.</span>';
      return;
    }
    this.el.collectionsList.innerHTML = names
      .map((name) => {
        const count = this.collections[name]?.length || 0;
        const active = this.activeCollection === name ? ' active' : '';
        return `
          <span class="col-chip-wrap">
            <button type="button" class="filter-pill${active}" data-col-select="${esc(name)}">${esc(name)} <span class="pill-count">${count}</span></button>
            <button type="button" class="amiga-btn btn-xs" data-col-del="${esc(name)}" title="Sammlung löschen">&times;</button>
          </span>
        `;
      })
      .join('');
  }

  /* ==================== COMMAND PALETTE (CTRL+K) ==================== */

  openCommandPalette() {
    if (!this.el.cmdModal) return;
    this.el.cmdModal.hidden = false;
    this.cmdSelIdx = 0;
    if (this.el.cmdInput) {
      this.el.cmdInput.value = '';
      this.el.cmdInput.focus();
    }
    this.renderCommandPalette();
  }

  closeCommandPalette() {
    if (this.el.cmdModal) this.el.cmdModal.hidden = true;
  }

  renderCommandPalette(keepSelection = false) {
    if (!this.el.cmdList) return;
    const q = (this.el.cmdInput?.value || '').trim().toLowerCase();

    const baseActions = [
      { kind: 'ACT', label: '▶ Play / Pause (Space)', run: () => this.app.togglePlayPause() },
      { kind: 'ACT', label: '🎲 Zufalls-Fund abspielen (R)', run: () => this.app.ux?.playLuckyTrack() },
      { kind: 'ACT', label: '⚡ SUPER HD 48kHz umschalten (U)', run: () => this.app.toggleSuperMode() },
      { kind: 'ACT', label: '📷 Visualizer PNG-Snapshot speichern', run: () => this.captureVisualizerSnapshot() },
      { kind: 'VIZ', label: 'Visualizer: 🎨 Amiga FX (10)', run: () => document.querySelector('[data-viz-mode="amigafx"]')?.click() },
      { kind: 'VIZ', label: 'Visualizer: Piano & Matrix', run: () => document.querySelector('[data-viz-mode="piano"]')?.click() },
      { kind: 'VIZ', label: 'Visualizer: Quad Paula Scopes', run: () => document.querySelector('[data-viz-mode="quad"]')?.click() },
      { kind: 'THM', label: 'Theme: Sunriders Copper', run: () => this.app.setTheme('copper', true) },
      { kind: 'THM', label: 'Theme: Light (Modern)', run: () => this.app.setTheme('light', true) },
      { kind: 'THM', label: 'Theme: Amiga Workbench 1.3', run: () => this.app.setTheme('wb13', true) },
      { kind: 'THM', label: 'Theme: Amiga Workbench 3.1', run: () => this.app.setTheme('wb31', true) },
      { kind: 'LAY', label: 'Layout auf Standard zurücksetzen (⊞)', run: () => this.app.layout?.resetAll() },
    ];

    const matchedActions = baseActions.filter((a) => !q || a.label.toLowerCase().includes(q));
    const matchedSongs = this.app.songs
      .filter((s) => !q || (s.title || '').toLowerCase().includes(q) || (s.filename || '').toLowerCase().includes(q) || (s.series || '').toLowerCase().includes(q))
      .slice(0, 18)
      .map((s) => ({
        kind: 'TRK',
        label: `${s.title || s.filename} — ${s.series || s.filename} (${fmtSec(s.durationSec)})`,
        run: () => this.app.loadAndPlay(s, 0),
      }));

    this.cmdItems = [...matchedActions, ...matchedSongs].slice(0, 22);
    if (!keepSelection || this.cmdSelIdx >= this.cmdItems.length) {
      this.cmdSelIdx = 0;
    }

    this.el.cmdList.innerHTML =
      this.cmdItems
        .map(
          (item, i) => `
          <button type="button" class="cmd-item${i === this.cmdSelIdx ? ' is-selected' : ''}" data-cmd-idx="${i}">
            <span class="badge">${item.kind}</span>
            <span>${esc(item.label)}</span>
          </button>`
        )
        .join('') || '<p class="muted-note" style="padding:8px">Keine Treffer in Playlist oder Aktionen.</p>';
  }

  /* ==================== SETTINGS BACKUP & RESTORE ==================== */

  exportBackupJson() {
    const dump = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('suntronic_')) {
        dump[k] = localStorage.getItem(k);
      }
    }
    const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), storage: dump }, null, 2)], {
      type: 'application/json',
    });
    this.downloadBlob('suntronic_backup.json', blob);
    this.app.showBanner('Komplettes Backup als suntronic_backup.json exportiert');
  }

  async importBackupJson(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const storage = parsed?.storage;
      if (!storage || typeof storage !== 'object') throw new Error('Ungültiges Backup-Format');
      let restored = 0;
      for (const [k, v] of Object.entries(storage)) {
        if (k.startsWith('suntronic_') && typeof v === 'string') {
          localStorage.setItem(k, v);
          restored++;
        }
      }
      this.app.showBanner(`Backup wiederhergestellt (${restored} Einträge) — Seite wird neu geladen...`, 2000);
      setTimeout(() => window.location.reload(), 900);
    } catch (err) {
      this.app.showBanner(`Backup-Importfehler: ${err.message}`, 4000);
    }
  }
}

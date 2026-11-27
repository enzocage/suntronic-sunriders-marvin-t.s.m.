// SunTronic Retro Amiga Synthesizer Player — 20 Studio & UX Features

const UX_KEYS = {
  speed: 'suntronic_speed_v1',
  pitch: 'suntronic_pitch_v1',
  panSwap: 'suntronic_panswap_v1',
  floppy: 'suntronic_floppy_v1',
  history: 'suntronic_history_v1',
  counts: 'suntronic_counts_v1',
  notes: 'suntronic_notes_v1',
  session: 'suntronic_session_v1',
};

const JAM_NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK_SEMIS = new Set([1, 3, 6, 8, 10]);

// Map PC keyboard lower row -> C-2..B-2 (indices 12..23 in C-1..C-3 25-key layout)
const PC_JAM_KEYMAP = {
  KeyZ: 12,
  KeyS: 13,
  KeyX: 14,
  KeyD: 15,
  KeyC: 16,
  KeyV: 17,
  KeyG: 18,
  KeyB: 19,
  KeyH: 20,
  KeyN: 21,
  KeyJ: 22,
  KeyM: 23,
  Comma: 24,
};

const FALLBACK_SAWTOOTH = (() => {
  const arr = new Int8Array(32);
  for (let i = 0; i < 32; i++) {
    arr[i] = Math.round(((i / 31) * 2 - 1) * 118);
  }
  return arr;
})();

function formatTimeShort(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function saveJsonStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export class SunTronicUxExtras {
  constructor(app) {
    this.app = app;

    this.speedScale = Math.max(0.5, Math.min(2.0, Number(localStorage.getItem(UX_KEYS.speed) || 1.0) || 1.0));
    this.pitchTranspose = Math.max(-12, Math.min(12, Math.round(Number(localStorage.getItem(UX_KEYS.pitch) || 0) || 0)));
    this.panSwap = localStorage.getItem(UX_KEYS.panSwap) === 'true';
    this.floppyEnabled = localStorage.getItem(UX_KEYS.floppy) !== 'false';

    this.loopA = null;
    this.loopB = null;
    this.pendingResumeSeek = null;

    this.queue = []; // Array of { songId, subsong }
    this.history = loadJsonStorage(UX_KEYS.history, []);
    if (!Array.isArray(this.history)) this.history = [];
    this.playCounts = loadJsonStorage(UX_KEYS.counts, {});
    if (!this.playCounts || typeof this.playCounts !== 'object') this.playCounts = {};
    this.songNotes = loadJsonStorage(UX_KEYS.notes, {});
    if (!this.songNotes || typeof this.songNotes !== 'object') this.songNotes = {};

    this.sleepEndMs = 0;
    this.sleepStopOnEnd = false;
    this.sleepTimerInterval = null;
    this.sleepFading = false;

    this.zenMode = false;
    this.dragDepth = 0;
    this.lastSessionSaveAt = 0;
    this.lastHashUpdateAt = 0;
    this.jamWaveBytes = FALLBACK_SAWTOOTH;
    this.jamSources = [];
    this.floppyCtx = null;

    this.bindDom();
    this.buildJamKeyboard();
    this.bindEvents();
    this.syncStudioRackUi();
    this.renderQueue();
    this.renderHistory();
    this.restoreStartupState();
  }

  bindDom() {
    this.el = {
      btnLucky: document.getElementById('btn-lucky'),
      btnCopyLink: document.getElementById('btn-copy-link'),
      btnZen: document.getElementById('btn-zen'),
      btnZenExit: document.getElementById('btn-zen-exit'),
      btnShortcuts: document.getElementById('btn-shortcuts'),
      shortcutsModal: document.getElementById('shortcuts-modal'),
      btnShortcutsClose: document.getElementById('btn-shortcuts-close'),
      dropOverlay: document.getElementById('drop-overlay'),

      btnLoopA: document.getElementById('btn-loop-a'),
      btnLoopB: document.getElementById('btn-loop-b'),
      btnLoopClear: document.getElementById('btn-loop-ab-clear'),
      seekAbBar: document.getElementById('seek-ab-bar'),

      sessionResumeBar: document.getElementById('session-resume-bar'),
      btnResumeSession: document.getElementById('btn-resume-session'),
      btnDismissSession: document.getElementById('btn-dismiss-session'),

      sliderSpeed: document.getElementById('slider-speed'),
      valSpeed: document.getElementById('val-speed'),
      btnSpeedReset: document.getElementById('btn-speed-reset'),
      sliderPitch: document.getElementById('slider-pitch'),
      valPitch: document.getElementById('val-pitch'),
      btnPitchReset: document.getElementById('btn-pitch-reset'),
      btnPanSwap: document.getElementById('btn-pan-swap'),
      btnFloppyClick: document.getElementById('btn-floppy-click'),

      sleepSelect: document.getElementById('sleep-select'),
      sleepBadge: document.getElementById('sleep-badge'),
      btnExportM3u: document.getElementById('btn-export-m3u'),
      btnExportJson: document.getElementById('btn-export-json'),

      jamWaveSelect: document.getElementById('jam-wave-select'),
      jamKeyboard: document.getElementById('jam-keyboard'),

      queueBadge: document.getElementById('queue-count-badge'),
      uxQueueList: document.getElementById('ux-queue-list'),
      btnQueueClear: document.getElementById('btn-queue-clear'),
      btnQueuePlayNext: document.getElementById('btn-queue-next'),
      uxHistoryList: document.getElementById('ux-history-list'),
      btnHistoryClear: document.getElementById('btn-history-clear'),
    };
  }

  bindEvents() {
    this.el.btnLucky?.addEventListener('click', () => this.playLuckyTrack());
    this.el.btnCopyLink?.addEventListener('click', () => this.copyDeepLink());
    this.el.btnZen?.addEventListener('click', () => this.toggleZenMode());
    this.el.btnZenExit?.addEventListener('click', () => this.setZenMode(false));

    this.el.btnShortcuts?.addEventListener('click', () => this.toggleShortcutsModal(true));
    this.el.btnShortcutsClose?.addEventListener('click', () => this.toggleShortcutsModal(false));
    this.el.shortcutsModal?.addEventListener('click', (e) => {
      if (e.target === this.el.shortcutsModal) this.toggleShortcutsModal(false);
    });

    // A-B Loop
    this.el.btnLoopA?.addEventListener('click', () => this.setLoopA());
    this.el.btnLoopB?.addEventListener('click', () => this.setLoopB());
    this.el.btnLoopClear?.addEventListener('click', () => this.clearAbLoop(true));

    // Studio DSP Rack
    this.el.sliderSpeed?.addEventListener('input', (e) => {
      this.setSpeedScale(Number(e.target.value) / 100);
    });
    this.el.btnSpeedReset?.addEventListener('click', () => this.setSpeedScale(1.0));

    this.el.sliderPitch?.addEventListener('input', (e) => {
      this.setPitchTranspose(Number(e.target.value));
    });
    this.el.btnPitchReset?.addEventListener('click', () => this.setPitchTranspose(0));

    this.el.btnPanSwap?.addEventListener('click', () => this.setPanSwap(!this.panSwap));
    this.el.btnFloppyClick?.addEventListener('click', () => {
      this.floppyEnabled = !this.floppyEnabled;
      localStorage.setItem(UX_KEYS.floppy, String(this.floppyEnabled));
      this.syncStudioRackUi();
      if (this.floppyEnabled) this.playFloppyClick();
      this.app.showBanner(this.floppyEnabled ? 'DF0: Floppy-Klick aktiviert' : 'DF0: Floppy-Klick stumm');
    });

    // Sleep Timer
    this.el.sleepSelect?.addEventListener('change', (e) => this.setSleepTimer(e.target.value));

    // Playlist Export
    this.el.btnExportM3u?.addEventListener('click', () => this.exportPlaylistM3u());
    this.el.btnExportJson?.addEventListener('click', () => this.exportPlaylistJson());

    // Queue & History buttons
    this.el.btnQueueClear?.addEventListener('click', () => {
      this.queue = [];
      this.renderQueue();
      this.app.showBanner('Warteschlange geleert');
    });
    this.el.btnQueuePlayNext?.addEventListener('click', () => this.consumeNextFromQueue());
    this.el.btnHistoryClear?.addEventListener('click', () => {
      this.history = [];
      saveJsonStorage(UX_KEYS.history, this.history);
      this.renderHistory();
      this.app.showBanner('Verlauf gelöscht');
    });

    this.el.uxQueueList?.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-queue-rm]');
      if (rm) {
        const idx = Number(rm.dataset.queueRm);
        this.queue.splice(idx, 1);
        this.renderQueue();
        return;
      }
      const play = e.target.closest('[data-queue-play]');
      if (play) {
        const idx = Number(play.dataset.queuePlay);
        const item = this.queue.splice(idx, 1)[0];
        this.renderQueue();
        const song = item && this.app.songById.get(item.songId);
        if (song) this.app.loadAndPlay(song, item.subsong || 0);
      }
    });

    this.el.uxHistoryList?.addEventListener('click', (e) => {
      const row = e.target.closest('[data-hist-id]');
      if (!row) return;
      const song = this.app.songById.get(row.dataset.histId);
      if (song) this.app.loadAndPlay(song, Number(row.dataset.histSub || 0));
    });

    // Jam-Keyboard Wave Select & Keys
    this.el.jamWaveSelect?.addEventListener('change', async (e) => {
      await this.selectJamSource(Number(e.target.value));
    });

    this.el.jamKeyboard?.addEventListener('pointerdown', (e) => {
      const keyEl = e.target.closest('[data-jam-semi]');
      if (!keyEl) return;
      const semi = Number(keyEl.dataset.jamSemi);
      keyEl.classList.add('is-pressed');
      this.triggerJamNote(semi);
      const release = () => keyEl.classList.remove('is-pressed');
      window.addEventListener('pointerup', release, { once: true });
      window.addEventListener('pointercancel', release, { once: true });
    });

    // Global Window Drag & Drop (.src / instr samples)
    window.addEventListener('dragenter', (e) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
        this.dragDepth++;
        if (this.el.dropOverlay) this.el.dropOverlay.hidden = false;
      }
    });
    window.addEventListener('dragover', (e) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    });
    window.addEventListener('dragleave', () => {
      if (this.dragDepth > 0) this.dragDepth--;
      if (this.dragDepth <= 0 && this.el.dropOverlay) {
        this.dragDepth = 0;
        this.el.dropOverlay.hidden = true;
      }
    });
    window.addEventListener('drop', async (e) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      this.dragDepth = 0;
      if (this.el.dropOverlay) this.el.dropOverlay.hidden = true;
      const files = [...e.dataTransfer.files];
      await this.app.handleFolderImport(files);
      const firstMod = files.find((f) => !f.name.toLowerCase().endsWith('.sfk') && f.name.toLowerCase() !== 'logfile');
      if (firstMod) {
        const song = this.app.songByFilename.get(firstMod.name.toLowerCase());
        if (song) this.app.loadAndPlay(song, 0);
      }
    });

    // Global Keyboard Shortcuts Extension
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.key === 'Escape') {
        if (this.el.shortcutsModal && !this.el.shortcutsModal.hidden) {
          this.toggleShortcutsModal(false);
          return;
        }
        if (this.zenMode) {
          this.setZenMode(false);
          return;
        }
      }

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        this.toggleShortcutsModal();
        return;
      }

      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        this.playLuckyTrack();
        return;
      }

      if (e.key === 'a' || e.key === 'A') {
        if (!e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          this.setLoopA();
          return;
        }
      }

      if (e.key === 'b' || e.key === 'B') {
        if (!e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          this.setLoopB();
          return;
        }
      }

      // Mute / Solo Channels 1..4 (Shift+1..4 for Solo; note Jam keys don't overlap digits)
      const digitMatch = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
      if (digitMatch) {
        e.preventDefault();
        const ch = Number(digitMatch[1]) - 1;
        if (e.shiftKey) this.app.toggleChannelSolo(ch);
        else this.app.toggleChannelMute(ch);
        return;
      }

      // Jam-Keyboard PC keys (only when not in Tracker Edit Mode typing)
      if (!this.app.trackerEditMode && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.code === 'KeyZ' && e.shiftKey) {
          e.preventDefault();
          this.toggleZenMode();
          return;
        }
        const semi = PC_JAM_KEYMAP[e.code];
        if (semi !== undefined) {
          e.preventDefault();
          this.triggerJamNote(semi);
          const keyEl = this.el.jamKeyboard?.querySelector(`[data-jam-semi="${semi}"]`);
          if (keyEl) {
            keyEl.classList.add('is-pressed');
            setTimeout(() => keyEl.classList.remove('is-pressed'), 180);
          }
        }
      }
    });

    window.addEventListener('beforeunload', () => {
      this.saveSessionNow();
    });
  }

  /* ==================== AUDIO BRIDGE / STUDIO RACK ==================== */

  applyAudioSettings() {
    if (!this.app.audioInitialized) return;
    this.app.bridge.setSpeedScale(this.speedScale);
    this.app.bridge.setPitchTranspose(this.pitchTranspose);
    this.app.bridge.setPanSwap(this.panSwap);
    this.app.bridge.setAbLoop(this.loopA, this.loopB);
  }

  setSpeedScale(scale) {
    this.speedScale = Math.max(0.5, Math.min(2.0, Number(scale) || 1.0));
    localStorage.setItem(UX_KEYS.speed, String(this.speedScale));
    if (this.app.audioInitialized) this.app.bridge.setSpeedScale(this.speedScale);
    this.syncStudioRackUi();
  }

  setPitchTranspose(semis) {
    this.pitchTranspose = Math.max(-12, Math.min(12, Math.round(Number(semis) || 0)));
    localStorage.setItem(UX_KEYS.pitch, String(this.pitchTranspose));
    if (this.app.audioInitialized) this.app.bridge.setPitchTranspose(this.pitchTranspose);
    this.syncStudioRackUi();
  }

  setPanSwap(enabled) {
    this.panSwap = Boolean(enabled);
    localStorage.setItem(UX_KEYS.panSwap, String(this.panSwap));
    if (this.app.audioInitialized) this.app.bridge.setPanSwap(this.panSwap);
    this.syncStudioRackUi();
    this.app.showBanner(this.panSwap ? 'Paula Stereo: R-L-L-R (Vertauscht)' : 'Paula Stereo: L-R-R-L (Original)');
  }

  syncStudioRackUi() {
    const pct = Math.round(this.speedScale * 100);
    if (this.el.sliderSpeed) this.el.sliderSpeed.value = String(pct);
    if (this.el.valSpeed) this.el.valSpeed.textContent = `${pct}%`;

    if (this.el.sliderPitch) this.el.sliderPitch.value = String(this.pitchTranspose);
    if (this.el.valPitch) {
      const sign = this.pitchTranspose > 0 ? '+' : '';
      this.el.valPitch.textContent = `${sign}${this.pitchTranspose} HT`;
    }

    if (this.el.btnPanSwap) {
      this.el.btnPanSwap.classList.toggle('on', this.panSwap);
      this.el.btnPanSwap.textContent = this.panSwap ? '⇄ R-L-L-R' : '⇄ L-R-R-L';
    }

    if (this.el.btnFloppyClick) {
      this.el.btnFloppyClick.classList.toggle('on', this.floppyEnabled);
      this.el.btnFloppyClick.textContent = this.floppyEnabled ? 'DF0: AN' : 'DF0: AUS';
    }
  }

  /* ==================== A-B LOOP ==================== */

  setLoopA() {
    if (!this.app.currentSong) return;
    this.loopA = Math.max(0, Number(this.app.elapsedSec) || 0);
    if (this.loopB !== null && this.loopB <= this.loopA + 0.25) {
      this.loopB = null;
    }
    this.syncAbLoopUi();
    if (this.app.audioInitialized) this.app.bridge.setAbLoop(this.loopA, this.loopB);
    this.app.showBanner(`Loop-Punkt A gesetzt: ${formatTimeShort(this.loopA)}`);
  }

  setLoopB() {
    if (!this.app.currentSong) return;
    if (this.loopA === null) this.loopA = 0;
    const cur = Math.max(this.loopA + 0.3, Number(this.app.elapsedSec) || 0);
    this.loopB = cur;
    this.syncAbLoopUi();
    if (this.app.audioInitialized) this.app.bridge.setAbLoop(this.loopA, this.loopB);
    this.app.showBanner(`A-B Loop aktiv: ${formatTimeShort(this.loopA)} – ${formatTimeShort(this.loopB)}`);
  }

  clearAbLoop(notify = false) {
    this.loopA = null;
    this.loopB = null;
    this.syncAbLoopUi();
    if (this.app.audioInitialized) this.app.bridge.setAbLoop(null, null);
    if (notify) this.app.showBanner('A-B Loop aufgehoben');
  }

  syncAbLoopUi() {
    if (this.el.btnLoopA) {
      this.el.btnLoopA.classList.toggle('on', this.loopA !== null);
      this.el.btnLoopA.textContent = this.loopA !== null ? `A:${formatTimeShort(this.loopA)}` : 'A';
    }
    if (this.el.btnLoopB) {
      this.el.btnLoopB.classList.toggle('on', this.loopB !== null);
      this.el.btnLoopB.textContent = this.loopB !== null ? `B:${formatTimeShort(this.loopB)}` : 'B';
    }
    if (this.el.btnLoopClear) {
      this.el.btnLoopClear.disabled = this.loopA === null && this.loopB === null;
    }
    if (this.el.seekAbBar) {
      const total = this.app.getCurrentSubsongInfo()?.durationSec ?? this.app.currentSong?.durationSec ?? 0;
      if (this.loopA !== null && this.loopB !== null && total > 0) {
        const leftPct = Math.max(0, Math.min(100, (this.loopA / total) * 100));
        const rightPct = Math.max(leftPct, Math.min(100, (this.loopB / total) * 100));
        this.el.seekAbBar.hidden = false;
        this.el.seekAbBar.style.left = `${leftPct.toFixed(2)}%`;
        this.el.seekAbBar.style.width = `${Math.max(1, rightPct - leftPct).toFixed(2)}%`;
      } else {
        this.el.seekAbBar.hidden = true;
      }
    }
  }

  /* ==================== DF0: FLOPPY SEEK CLICK SYNTH ==================== */

  playFloppyClick() {
    if (!this.floppyEnabled) return;
    try {
      const ctx = this.app.bridge?.ctx || this.floppyCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (!this.app.bridge?.ctx) this.floppyCtx = ctx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});

      const t = ctx.currentTime;
      // Short stepper coil thump + mechanical relay click
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.028);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.036);

      const ping = ctx.createOscillator();
      const pingGain = ctx.createGain();
      ping.type = 'square';
      ping.frequency.setValueAtTime(1650, t);
      ping.frequency.exponentialRampToValueAtTime(640, t + 0.011);
      pingGain.gain.setValueAtTime(0.035, t);
      pingGain.gain.exponentialRampToValueAtTime(0.001, t + 0.013);
      ping.connect(pingGain);
      pingGain.connect(ctx.destination);
      ping.start(t);
      ping.stop(t + 0.016);
    } catch {
      // Ignore WebAudio restrictions before first gesture
    }
  }

  /* ==================== LIVE JAM-KEYBOARD ==================== */

  buildJamKeyboard() {
    const wrap = this.el.jamKeyboard;
    if (!wrap) return;

    const pcHints = {};
    for (const [code, idx] of Object.entries(PC_JAM_KEYMAP)) {
      pcHints[idx] = code.replace('Key', '').replace('Comma', ',');
    }

    const whiteKeys = [];
    const blackKeys = [];
    let whiteIdx = 0;

    for (let i = 0; i <= 24; i++) {
      const octave = 1 + Math.floor(i / 12);
      const semi = i % 12;
      const label = `${JAM_NOTE_NAMES[semi]}${octave}`;
      const hint = pcHints[i] || '';
      if (BLACK_SEMIS.has(semi)) {
        // Positioned in percentage relative to 15 white keys in 25 semitones
        const leftPct = ((whiteIdx - 0.34) / 15) * 100;
        blackKeys.push(
          `<button type="button" class="jam-key jam-black" data-jam-semi="${i}" style="left:${leftPct.toFixed(2)}%" title="${label}${hint ? ` (${hint})` : ''}"><span>${hint}</span></button>`
        );
      } else {
        whiteKeys.push(
          `<button type="button" class="jam-key jam-white" data-jam-semi="${i}" title="${label}${hint ? ` (${hint})` : ''}"><span class="jam-note-lbl">${semi === 0 ? label : ''}</span><span class="jam-hint">${hint}</span></button>`
        );
        whiteIdx++;
      }
    }

    wrap.innerHTML = `<div class="jam-whites">${whiteKeys.join('')}</div><div class="jam-blacks">${blackKeys.join('')}</div>`;
  }

  async populateJamSources(song) {
    this.jamSources = [];
    if (song && Array.isArray(song.synths)) {
      for (const syn of song.synths) {
        if (syn.previewWave && syn.previewWave.length >= 8) {
          this.jamSources.push({
            label: `Synth #${syn.index ?? this.jamSources.length} (M${syn.mode ?? 0})`,
            bytes: new Int8Array(syn.previewWave),
          });
        }
      }
    }
    if (song && Array.isArray(song.samples)) {
      for (const smp of song.samples) {
        if (smp.status !== 'missing') {
          this.jamSources.push({
            label: `PCM: ${smp.resolvedFile || smp.name}`,
            sampleObj: smp,
            bytes: null,
          });
        }
      }
    }
    this.jamSources.push({ label: 'Standard Sawtooth (32B)', bytes: FALLBACK_SAWTOOTH });

    if (this.el.jamWaveSelect) {
      this.el.jamWaveSelect.innerHTML = this.jamSources
        .map((src, i) => `<option value="${i}">${escapeHtml(src.label)}</option>`)
        .join('');
    }
    await this.selectJamSource(0);
  }

  async selectJamSource(idx) {
    const src = this.jamSources[idx];
    if (!src) {
      this.jamWaveBytes = FALLBACK_SAWTOOTH;
      return;
    }
    if (!src.bytes && src.sampleObj) {
      const loaded = await this.app.fetchSampleBytes(src.sampleObj);
      if (loaded) {
        src.bytes = new Int8Array(loaded.buffer, loaded.byteOffset, Math.min(loaded.byteLength, 32768));
      }
    }
    this.jamWaveBytes = src.bytes || FALLBACK_SAWTOOTH;
  }

  async triggerJamNote(semisFromC1) {
    await this.app.ensureAudioInit();
    // Period 856 = C-1, 428 = C-2, 214 = C-3 (all strictly >= 113)
    const period = Math.max(113, Math.round(856 * Math.pow(2, -semisFromC1 / 12)));
    const octave = 1 + Math.floor(semisFromC1 / 12);
    const noteName = `${JAM_NOTE_NAMES[semisFromC1 % 12]}${octave}`;
    this.app.bridge.auditionSample(this.jamWaveBytes || FALLBACK_SAWTOOTH, period);
    this.app.isPlaying = false;
    this.app.isPaused = false;
    this.app.updateTransportUi();
    this.app.showBanner(`🎹 Jam: ${noteName} (Period $${period.toString(16).toUpperCase()})`, 1600);
  }

  /* ==================== QUEUE, HISTORY, COUNTS, LUCKY ==================== */

  enqueueSong(song, subsong = 0) {
    if (!song) return;
    this.queue.push({ songId: song.id, subsong });
    this.renderQueue();
    this.app.showBanner(`+Queue: ${song.title || song.filename} (${this.queue.length} vorgemerkt)`);
  }

  consumeNextFromQueue() {
    while (this.queue.length > 0) {
      const next = this.queue.shift();
      this.renderQueue();
      const song = this.app.songById.get(next.songId);
      if (song) {
        this.app.loadAndPlay(song, next.subsong || 0);
        return true;
      }
    }
    return false;
  }

  renderQueue() {
    if (this.el.queueBadge) {
      this.el.queueBadge.textContent = this.queue.length > 0 ? String(this.queue.length) : '';
      this.el.queueBadge.hidden = this.queue.length === 0;
    }
    if (!this.el.uxQueueList) return;
    if (this.queue.length === 0) {
      this.el.uxQueueList.innerHTML = '<p class="muted-note">Warteschlange leer — nutze <strong>+Q</strong> in der Playlist.</p>';
      return;
    }
    this.el.uxQueueList.innerHTML = this.queue
      .map((item, idx) => {
        const song = this.app.songById.get(item.songId);
        if (!song) return '';
        return `
          <div class="ux-list-row">
            <button type="button" class="ux-row-link" data-queue-play="${idx}">${idx + 1}. ${escapeHtml(song.title || song.filename)}</button>
            <button type="button" class="amiga-btn btn-xs" data-queue-rm="${idx}" title="Entfernen">&times;</button>
          </div>
        `;
      })
      .join('');
  }

  getPlayCount(songId) {
    return Number(this.playCounts[songId] || 0);
  }

  recordPlay(song, subsong = 0) {
    if (!song) return;
    this.playCounts[song.id] = this.getPlayCount(song.id) + 1;
    saveJsonStorage(UX_KEYS.counts, this.playCounts);

    this.history = [
      { id: song.id, title: song.title || song.filename, filename: song.filename, subsong, ts: Date.now() },
      ...this.history.filter((h) => h.id !== song.id || h.subsong !== subsong),
    ].slice(0, 40);
    saveJsonStorage(UX_KEYS.history, this.history);
    this.renderHistory();
  }

  renderHistory() {
    if (!this.el.uxHistoryList) return;
    if (this.history.length === 0) {
      this.el.uxHistoryList.innerHTML = '<p class="muted-note">Noch keine gespielten Tracks in dieser Sitzung.</p>';
      return;
    }
    this.el.uxHistoryList.innerHTML = this.history
      .slice(0, 18)
      .map((h) => {
        const cnt = this.getPlayCount(h.id);
        return `
          <div class="ux-list-row">
            <button type="button" class="ux-row-link" data-hist-id="${escapeHtml(h.id)}" data-hist-sub="${h.subsong || 0}">
              &#9654; ${escapeHtml(h.title)} <span class="muted-note">(${cnt}x)</span>
            </button>
          </div>
        `;
      })
      .join('');
  }

  playLuckyTrack() {
    const pool = this.app.filteredSongs.length > 0 ? this.app.filteredSongs : this.app.songs;
    if (!pool.length) return;
    const unplayedUnique = pool.filter((s) => !s.duplicateOf && this.getPlayCount(s.id) === 0 && s.id !== this.app.currentSong?.id);
    const unique = pool.filter((s) => !s.duplicateOf && s.id !== this.app.currentSong?.id);
    const candidates = unplayedUnique.length ? unplayedUnique : (unique.length ? unique : pool);
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    if (pick) {
      this.app.loadAndPlay(pick, 0);
      this.app.showBanner(`🎲 Zufalls-Fund: ${pick.title || pick.filename}`);
    }
  }

  /* ==================== SONG NOTES & SEARCH INTEGRATION ==================== */

  getSongNote(songId) {
    return String(this.songNotes[songId] || '');
  }

  setSongNote(songId, text) {
    const trimmed = String(text || '').trim();
    if (trimmed) this.songNotes[songId] = trimmed;
    else delete this.songNotes[songId];
    saveJsonStorage(UX_KEYS.notes, this.songNotes);
  }

  /* ==================== SLEEP TIMER ==================== */

  setSleepTimer(val) {
    clearInterval(this.sleepTimerInterval);
    this.sleepTimerInterval = null;
    this.sleepEndMs = 0;
    this.sleepStopOnEnd = false;
    this.sleepFading = false;

    if (val === 'off' || !val) {
      if (this.el.sleepBadge) this.el.sleepBadge.textContent = 'Aus';
      if (this.app.audioInitialized) this.app.bridge.setVolume(this.app.volume);
      return;
    }

    if (val === 'track-end') {
      this.sleepStopOnEnd = true;
      if (this.el.sleepBadge) this.el.sleepBadge.textContent = 'Track-Ende';
      this.app.showBanner('Sleep-Timer: Stoppt am Ende dieses Tracks');
      return;
    }

    const mins = Number(val);
    if (!Number.isFinite(mins) || mins <= 0) return;
    this.sleepEndMs = Date.now() + mins * 60 * 1000;
    this.app.showBanner(`Sleep-Timer: ${mins} Min aktiv`);

    this.sleepTimerInterval = setInterval(() => {
      const remMs = this.sleepEndMs - Date.now();
      if (remMs <= 0) {
        clearInterval(this.sleepTimerInterval);
        this.sleepTimerInterval = null;
        this.sleepEndMs = 0;
        if (this.el.sleepSelect) this.el.sleepSelect.value = 'off';
        if (this.el.sleepBadge) this.el.sleepBadge.textContent = 'Aus';
        this.app.stopPlayback();
        if (this.app.audioInitialized) this.app.bridge.setVolume(this.app.volume);
        this.app.showBanner('Sleep-Timer abgelaufen — Wiedergabe gestoppt');
        return;
      }

      if (remMs <= 5000 && this.app.audioInitialized && this.app.isPlaying) {
        this.sleepFading = true;
        this.app.bridge.setVolume(this.app.volume * Math.max(0.05, remMs / 5000));
      }

      if (this.el.sleepBadge) {
        this.el.sleepBadge.textContent = formatTimeShort(Math.ceil(remMs / 1000));
      }
    }, 400);
  }

  /* ==================== PLAYLIST EXPORT (.M3U / .JSON) ==================== */

  exportPlaylistM3u() {
    const list = this.app.filteredSongs.length > 0 ? this.app.filteredSongs : this.app.songs;
    const lines = ['#EXTM3U', '#PLAYLIST:SunTronic Amiga 500 Playlist'];
    for (const s of list) {
      const stem = (s.filename || 'track').replace(/\.src$/i, '');
      const subCount = s.subsongs?.length || 1;
      const dur = Math.round(s.durationSec || 90);
      if (subCount > 1) {
        lines.push(`#EXTINF:${dur},${s.composer || 'The Sunriders'} - ${s.title || stem} [Sub 1]`);
        lines.push(`mp3/${stem}_sub01.mp3`);
      } else {
        lines.push(`#EXTINF:${dur},${s.composer || 'The Sunriders'} - ${s.title || stem}`);
        lines.push(`mp3/${stem}.mp3`);
      }
    }
    this.triggerDownload('suntronic_playlist.m3u', lines.join('\n'), 'audio/x-mpegurl');
    this.app.showBanner(`M3U exportiert (${list.length} Einträge)`);
  }

  exportPlaylistJson() {
    const list = this.app.filteredSongs.length > 0 ? this.app.filteredSongs : this.app.songs;
    const payload = list.map((s) => ({
      id: s.id,
      filename: s.filename,
      title: s.title,
      series: s.series,
      composer: s.composer,
      durationSec: s.durationSec,
      subsongs: s.subsongs?.length || 1,
      synths: s.synthCount || 0,
      samples: s.sampleCount || 0,
      favorite: this.app.favorites.has(s.id),
      playCount: this.getPlayCount(s.id),
      note: this.getSongNote(s.id),
    }));
    this.triggerDownload('suntronic_playlist.json', JSON.stringify(payload, null, 2), 'application/json');
    this.app.showBanner(`JSON exportiert (${list.length} Einträge)`);
  }

  triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /* ==================== ZEN MODE & SHORTCUTS MODAL ==================== */

  toggleZenMode() {
    this.setZenMode(!this.zenMode);
  }

  setZenMode(enabled) {
    this.zenMode = Boolean(enabled);
    document.body.classList.toggle('zen-mode', this.zenMode);
    if (this.el.btnZen) this.el.btnZen.classList.toggle('on', this.zenMode);
    this.app.visualizer?.render(this.app.visualizer.lastTelemetry);
  }

  toggleShortcutsModal(force) {
    if (!this.el.shortcutsModal) return;
    const show = force !== undefined ? Boolean(force) : this.el.shortcutsModal.hidden;
    this.el.shortcutsModal.hidden = !show;
  }

  /* ==================== DEEP LINKS, SESSION RESTORE & MEDIASESSION ==================== */

  updateUrlHash(song, subsong = 0, sec = 0) {
    if (!song) return;
    const params = new URLSearchParams();
    params.set('track', song.filename);
    if (subsong > 0) params.set('sub', String(subsong + 1));
    if (sec >= 3) params.set('t', String(Math.floor(sec)));
    try {
      history.replaceState(null, '', `#${params.toString()}`);
    } catch {
      // Ignore in sandboxed contexts
    }
  }

  async copyDeepLink() {
    if (!this.app.currentSong) return;
    this.updateUrlHash(this.app.currentSong, this.app.currentSubsong, this.app.elapsedSec);
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      this.app.showBanner('🔗 Track-Link in Zwischenablage kopiert!');
    } catch {
      this.app.showBanner(`Link: #${url.split('#')[1] || ''}`, 5000);
    }
  }

  saveSessionNow() {
    if (!this.app.currentSong) return;
    saveJsonStorage(UX_KEYS.session, {
      id: this.app.currentSong.id,
      filename: this.app.currentSong.filename,
      title: this.app.currentSong.title || this.app.currentSong.filename,
      subsong: this.app.currentSubsong || 0,
      elapsedSec: Math.floor(this.app.elapsedSec || 0),
      ts: Date.now(),
    });
  }

  restoreStartupState() {
    const hash = window.location.hash.replace(/^#/, '');
    if (hash) {
      const params = new URLSearchParams(hash);
      const trackParam = params.get('track');
      const song =
        (trackParam && (this.app.songByFilename.get(trackParam.toLowerCase()) || this.app.songById.get(trackParam))) ||
        null;
      if (song) {
        const sub = Math.max(0, (Number(params.get('sub') || 1) || 1) - 1);
        const seekT = Math.max(0, Number(params.get('t') || 0) || 0);
        this.app.selectTrackOnly(song);
        this.app.currentSubsong = sub;
        if (seekT > 0) this.pendingResumeSeek = { songId: song.id, sec: seekT };
        this.app.showBanner(`🔗 Deep-Link: ${song.title || song.filename}${seekT > 0 ? ` @ ${formatTimeShort(seekT)}` : ''}`, 5000);
        return;
      }
    }

    const saved = loadJsonStorage(UX_KEYS.session, null);
    if (saved && saved.filename && this.el.sessionResumeBar && this.el.btnResumeSession) {
      const song = this.app.songByFilename.get(saved.filename.toLowerCase()) || this.app.songById.get(saved.id);
      if (song) {
        const subTxt = saved.subsong > 0 ? ` [Sub ${saved.subsong + 1}]` : '';
        this.el.btnResumeSession.textContent = `▶ Fortsetzen: ${song.title || song.filename}${subTxt} (${formatTimeShort(saved.elapsedSec || 0)})`;
        this.el.sessionResumeBar.hidden = false;
        this.el.btnResumeSession.onclick = async () => {
          this.el.sessionResumeBar.hidden = true;
          await this.app.loadAndPlay(song, saved.subsong || 0);
          if ((saved.elapsedSec || 0) > 1) {
            await this.app.seekToSeconds(saved.elapsedSec);
          }
        };
        this.el.btnDismissSession?.addEventListener('click', () => {
          this.el.sessionResumeBar.hidden = true;
        });
      }
    }
  }

  updateMediaSession(song) {
    if (!('mediaSession' in navigator) || !song) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: song.title || song.filename,
        artist: song.composer || 'T.S.M. / The Sunriders',
        album: `${song.series || 'SunTronic Archive'} (Amiga 500 Paula)`,
      });
      navigator.mediaSession.setActionHandler('play', () => this.app.togglePlayPause());
      navigator.mediaSession.setActionHandler('pause', () => this.app.togglePlayPause());
      navigator.mediaSession.setActionHandler('previoustrack', () => this.app.playRelative(-1));
      navigator.mediaSession.setActionHandler('nexttrack', () => this.app.playRelative(1));
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') this.app.seekToSeconds(details.seekTime);
      });
    } catch {
      // Ignore partial browser MediaSession support
    }
  }

  /* ==================== LIFECYCLE HOOKS CALLED BY SUNTRONICAPP ==================== */

  onTrackSelected(song) {
    this.populateJamSources(song);
  }

  onTrackStart(song, subsong) {
    this.clearAbLoop(false);
    this.applyAudioSettings();
    this.playFloppyClick();
    this.recordPlay(song, subsong);
    this.populateJamSources(song);
    this.updateUrlHash(song, subsong, 0);
    this.updateMediaSession(song);
    if (this.el.sessionResumeBar) this.el.sessionResumeBar.hidden = true;

    if (this.pendingResumeSeek && this.pendingResumeSeek.songId === song.id) {
      const target = this.pendingResumeSeek.sec;
      this.pendingResumeSeek = null;
      setTimeout(() => {
        if (this.app.currentSong?.id === song.id) this.app.seekToSeconds(target);
      }, 120);
    }
    this.saveSessionNow();
  }

  onTelemetry(_telemetry) {
    const now = performance.now();
    if (now - this.lastSessionSaveAt > 2500) {
      this.lastSessionSaveAt = now;
      this.saveSessionNow();
    }
    if (now - this.lastHashUpdateAt > 3000 && this.app.currentSong && this.app.isPlaying) {
      this.lastHashUpdateAt = now;
      this.updateUrlHash(this.app.currentSong, this.app.currentSubsong, this.app.elapsedSec);
    }
  }

  onSongEndCheckSleep() {
    if (this.sleepStopOnEnd) {
      this.sleepStopOnEnd = false;
      if (this.el.sleepSelect) this.el.sleepSelect.value = 'off';
      if (this.el.sleepBadge) this.el.sleepBadge.textContent = 'Aus';
      this.app.stopPlayback();
      this.app.showBanner('Sleep-Timer: Wiedergabe nach Track-Ende gestoppt');
      return true;
    }
    return false;
  }
}

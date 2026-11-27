import { SUNTRONIC_CATALOG } from './catalog-data.js';
import { AudioBridge } from './audio-bridge.js';
import { SunTronicVisualizer, drawMiniWave, AMIGA_FX_LIST } from './visualizers.js';
import { disassembleModule } from './m68k-disasm.js';
import { SunTronicUxExtras } from './ux-extras.js';
import { SunTronicLayoutResizer } from './layout-resizer.js';
import { SunTronicProFeatures } from './pro-features.js';
import { SunTronicHwDocs } from './hw-docs.js';
import {
  NOTE_NAMES,
  EFFECT_DEFS,
  decodeSunTronicTracker,
  encodeEditedSunTronicModule,
  exportTrackerToMidi,
  formatInstrumentCode,
  formatEffectShort,
} from './suntronic-tracker.js';

const STORAGE_KEYS = {
  favorites: 'suntronic_favorites_v1',
  theme: 'suntronic_theme_v1',
  scanlines: 'suntronic_scanlines_v1',
  volume: 'suntronic_volume_v1',
  stereo: 'suntronic_stereo_v1',
  ledFilter: 'suntronic_ledfilter_v1',
  superMode: 'suntronic_super_hq_v1',
  clockMode: 'suntronic_clock_v1'
};

const SYNTH_MODE_INFO = {
  0: 'Wavetable Morph — blendet zwischen zwei Wellenformen über',
  1: 'LPF / PRNG Noise — 68k-Zufallsrauschen mit Software-Tiefpass',
  2: 'Dual-Wave Blend — mischt zwei verstimmte Wavetables',
  3: 'Phase-Distortion — nichtlineare Phasenverzerrung (CZ-Stil)',
  4: '2-Pole Resonant Filter — Echtzeit-Resonanzfilter auf 68000',
  5: 'Direct Wavetable — direkte Wellenform mit Hüllkurve/Vibrato',
  6: 'SID Resonant PWM — C64-inspirierte Pulsweitenmodulation + Resonanz'
};

const FILTER_LABELS = {
  all: 'Alle',
  unique: 'Unique',
  cover: 'Game Covers',
  original: 'Sunriders Originals',
  puresynth: 'Pure Synth',
  hybrid: 'Hybrid PCM',
  multisub: 'Multi-Subsong',
  favorites: 'Favoriten ★'
};

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (b >= 1024) return `${(b / 1024).toFixed(1)}K`;
  return `${b}B`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function encodePathSegments(path) {
  return path
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

class SunTronicApp {
  constructor() {
    this.bridge = new AudioBridge();
    this.visualizer = new SunTronicVisualizer();

    this.songs = Array.isArray(SUNTRONIC_CATALOG?.songs) ? [...SUNTRONIC_CATALOG.songs] : [];
    this.instrMap = { ...(SUNTRONIC_CATALOG?.instrMap || {}) };
    this.basePath = (SUNTRONIC_CATALOG?.basePath || 'SUNTronicTunes-20261127T164806Z-1-001/SUNTronicTunes/').replace(/\/?$/, '/');

    this.songById = new Map();
    this.songByFilename = new Map();
    this.rebuildSongIndex();

    this.localModuleFiles = new Map(); // filename -> File
    this.localInstrBytes = new Map();  // lowerName -> Uint8Array
    this.moduleCache = new Map();      // filename -> ArrayBuffer
    this.sampleCache = new Map();      // lowerFile -> Uint8Array

    this.favorites = this.loadFavorites();
    this.filter = 'all';
    this.searchQuery = '';
    this.sortBy = 'title';
    this.sortDir = 'asc';

    this.currentSong = null;
    this.currentSubsong = 0;
    this.currentModBuffer = null;
    this.currentSampleMap = new Map();

    this.audioInitialized = false;
    this.isPlaying = false;
    this.isPaused = false;
    this.shuffle = false;
    this.loopMode = 'auto'; // 'auto' | 'loop' | 'stop'
    this.mutedChannels = [false, false, false, false];
    this.clockMode = localStorage.getItem(STORAGE_KEYS.clockMode) || 'pal';
    this.ledFilter = localStorage.getItem(STORAGE_KEYS.ledFilter) !== 'false';
    this.superMode = localStorage.getItem(STORAGE_KEYS.superMode) !== 'false';
    this.volume = Number(localStorage.getItem(STORAGE_KEYS.volume) ?? 0.85);
    this.stereo = Number(localStorage.getItem(STORAGE_KEYS.stereo) ?? 0.75);

    this.elapsedSec = 0;
    this.isSeeking = false;
    this.lastSongEndHandledAt = 0;
    this.lastInspectorUpdateAt = 0;
    this.activeInfoTab = 'instruments';

    this.disasmData = null;
    this.asmQuery = '';
    this.trackerModel = null;
    this.trackerPatternIdx = 0;
    this.trackerEditMode = false;
    this.trackerDirty = false;
    this.trackerSelectedCell = { row: 0, ch: 0 };
    this.trackerPlayingRow = -1;
    this.trackerPlayingPat = -1;
    this.trackerUndoStack = [];
    this.trackerRedoStack = [];
    this.asmQuickFilter = '';

    this.synthCardRefs = [];
    this.sampleCardRefs = [];
    this.filteredSongs = [];

    this.bindDom();
    this.applySavedUiPrefs();
    this.bindEvents();
    this.bindBridgeCallbacks();
    this.renderPlaylist();
    this.updateFilterCounts();
    this.scanServerForAdditions();

    // Pre-select first meaningful unique track without auto-starting audio (respects browser gesture policy)
    if (this.filteredSongs.length > 0) {
      this.selectTrackOnly(this.filteredSongs[0]);
    }
    this.ux = new SunTronicUxExtras(this);
    if (this.currentSong) {
      this.ux.onTrackSelected(this.currentSong);
    }
    this.layout = new SunTronicLayoutResizer(this);
    this.pro = new SunTronicProFeatures(this);
    this.hwDocs = new SunTronicHwDocs(this);
  }

  rebuildSongIndex() {
    this.songById.clear();
    this.songByFilename.clear();
    for (const s of this.songs) {
      this.songById.set(s.id, s);
      this.songByFilename.set(s.filename.toLowerCase(), s);
    }
  }

  loadFavorites() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.favorites);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  saveFavorites() {
    try {
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify([...this.favorites]));
    } catch {
      // Ignore storage quota errors
    }
  }

  bindDom() {
    this.el = {
      ledCpu: document.getElementById('led-cpu'),
      ledDma: document.getElementById('led-dma'),
      btnLedFilter: document.getElementById('btn-led-filter'),
      btnSuperHq: document.getElementById('btn-super-hq'),
      btnClockMode: document.getElementById('btn-clock-mode'),
      labelClockMode: document.getElementById('label-clock-mode'),
      btnScanlines: document.getElementById('btn-scanlines'),
      themeBtns: [...document.querySelectorAll('.theme-btn')],

      lcdStatusTag: document.getElementById('lcd-status-tag'),
      lcdTitle: document.getElementById('lcd-title'),
      lcdSubtitle: document.getElementById('lcd-subtitle'),
      lcdBadges: document.getElementById('lcd-badges'),
      lcdTimer: document.getElementById('lcd-timer'),
      lcdCia: document.getElementById('lcd-cia'),
      subsongBar: document.getElementById('subsong-bar'),
      subsongReadout: document.getElementById('subsong-readout'),
      btnSubPrev: document.getElementById('btn-sub-prev'),
      btnSubNext: document.getElementById('btn-sub-next'),

      btnPrev: document.getElementById('btn-prev'),
      btnPlay: document.getElementById('btn-play'),
      btnStop: document.getElementById('btn-stop'),
      btnNext: document.getElementById('btn-next'),
      btnShuffle: document.getElementById('btn-shuffle'),
      btnLoopMode: document.getElementById('btn-loop-mode'),
      btnExportWav: document.getElementById('btn-export-wav'),
      btnExportMp3: document.getElementById('btn-export-mp3'),
      btnImportFolder: document.getElementById('btn-import-folder'),
      inputFolder: document.getElementById('input-folder'),

      sliderVolume: document.getElementById('slider-volume'),
      valVolume: document.getElementById('val-volume'),
      sliderStereo: document.getElementById('slider-stereo'),
      valStereo: document.getElementById('val-stereo'),
      sliderSeek: document.getElementById('slider-seek'),
      seekCur: document.getElementById('seek-cur'),
      seekTot: document.getElementById('seek-tot'),
      statusBanner: document.getElementById('status-banner'),

      playlistCountPill: document.getElementById('playlist-count-pill'),
      sortSelect: document.getElementById('sort-select'),
      btnSortDir: document.getElementById('btn-sort-dir'),
      searchInput: document.getElementById('search-input'),
      btnClearSearch: document.getElementById('btn-clear-search'),
      filterPillsWrap: document.getElementById('filter-pills'),
      playlistTbody: document.getElementById('playlist-tbody'),
      playlistEmpty: document.getElementById('playlist-empty'),
      sortableHeaders: [...document.querySelectorAll('.playlist-table thead th[data-sort]')],

      vizTabs: [...document.querySelectorAll('[data-viz-mode]')],
      vizViews: {
        quad: document.getElementById('viz-view-quad'),
        stereo: document.getElementById('viz-view-stereo'),
        piano: document.getElementById('viz-view-piano'),
        amigafx: document.getElementById('viz-view-amigafx'),
        registers: document.getElementById('viz-view-registers')
      },
      fxSelectorBar: document.getElementById('fx-selector-bar'),
      btnFxPrev: document.getElementById('btn-fx-prev'),
      btnFxNext: document.getElementById('btn-fx-next'),
      btnFxAuto: document.getElementById('btn-fx-auto'),
      fxModeCaption: document.getElementById('fx-mode-caption'),
      scopeHeads: [...document.querySelectorAll('.scope-head[data-ch-mute]')],
      scopeCards: [0, 1, 2, 3].map((i) => document.querySelector(`.scope-card[data-ch="${i}"]`)),

      infoTabs: [...document.querySelectorAll('[data-info-tab]')],
      infoPanels: {
        instruments: document.getElementById('info-panel-instruments'),
        tracker: document.getElementById('info-panel-tracker'),
        assembler: document.getElementById('info-panel-assembler'),
        background: document.getElementById('info-panel-background'),
        lore: document.getElementById('info-panel-lore'),
        studio: document.getElementById('info-panel-studio'),
        hwdocs: document.getElementById('info-panel-hwdocs')
      },
      instrSummary: document.getElementById('instr-summary'),
      instrSynthsSection: document.getElementById('instr-synths-section'),
      instrSamplesSection: document.getElementById('instr-samples-section'),
      bgStoryContent: document.getElementById('bg-story-content'),

      btnPatPrev: document.getElementById('btn-pat-prev'),
      btnPatNext: document.getElementById('btn-pat-next'),
      trackerPatReadout: document.getElementById('tracker-pat-readout'),
      chkTrackerFollow: document.getElementById('chk-tracker-follow'),
      btnTrackerEdit: document.getElementById('btn-tracker-edit'),
      btnTrackerUndo: document.getElementById('btn-tracker-undo'),
      btnTrackerRedo: document.getElementById('btn-tracker-redo'),
      btnPatTrDown: document.getElementById('btn-pat-tr-down'),
      btnPatTrUp: document.getElementById('btn-pat-tr-up'),
      btnTrackerApply: document.getElementById('btn-tracker-apply'),
      inputSaveName: document.getElementById('input-save-name'),
      btnTrackerSave: document.getElementById('btn-tracker-save'),
      btnTrackerDownload: document.getElementById('btn-tracker-download'),
      btnTrackerMidi: document.getElementById('btn-tracker-midi'),
      btnTrackerReset: document.getElementById('btn-tracker-reset'),
      trackerTransBar: document.getElementById('tracker-trans-bar'),
      trackerEditorBar: document.getElementById('tracker-editor-bar'),
      editorCellLabel: document.getElementById('editor-cell-label'),
      editNote: document.getElementById('edit-note'),
      editInst: document.getElementById('edit-inst'),
      editEff: document.getElementById('edit-eff'),
      editEffArg: document.getElementById('edit-eff-arg'),
      btnCellSet: document.getElementById('btn-cell-set'),
      btnCellClear: document.getElementById('btn-cell-clear'),
      trackerTbody: document.getElementById('tracker-tbody'),

      asmSections: document.getElementById('asm-sections'),
      asmQuickFilters: document.getElementById('asm-quick-filters'),
      asmSearch: document.getElementById('asm-search'),
      btnAsmCopy: document.getElementById('btn-asm-copy'),
      btnAsmDownload: document.getElementById('btn-asm-download'),
      bpmReadout: document.getElementById('bpm-readout'),
      asmListing: document.getElementById('asm-listing')
    };
  }

  applySavedUiPrefs() {
    const savedTheme = localStorage.getItem(STORAGE_KEYS.theme) || 'light';
    this.setTheme(savedTheme, false);

    const savedScanlines = localStorage.getItem(STORAGE_KEYS.scanlines) || 'on';
    this.setScanlines(savedScanlines === 'on', false);

    this.el.sliderVolume.value = String(Math.round(this.volume * 100));
    this.el.valVolume.textContent = `${Math.round(this.volume * 100)}%`;

    this.el.sliderStereo.value = String(Math.round(this.stereo * 100));
    this.el.valStereo.textContent = `${Math.round(this.stereo * 100)}%`;

    this.updateLedFilterUi();
    this.updateSuperModeUi();
    this.updateClockModeUi();
  }

  bindEvents() {
    // Theme switcher
    for (const btn of this.el.themeBtns) {
      btn.addEventListener('click', () => this.setTheme(btn.dataset.themeTarget, true));
    }

    // Hardware toggle LEDs
    this.el.btnScanlines.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-scanlines') === 'on';
      this.setScanlines(!current, true);
    });

    this.el.btnLedFilter.addEventListener('click', () => {
      this.ledFilter = !this.ledFilter;
      localStorage.setItem(STORAGE_KEYS.ledFilter, String(this.ledFilter));
      this.updateLedFilterUi();
      if (this.audioInitialized) this.bridge.setLedFilter(this.ledFilter);
    });

    this.el.btnSuperHq?.addEventListener('click', () => {
      this.toggleSuperMode();
    });

    this.el.btnClockMode.addEventListener('click', () => {
      this.clockMode = this.clockMode === 'pal' ? 'ntsc' : 'pal';
      localStorage.setItem(STORAGE_KEYS.clockMode, this.clockMode);
      this.updateClockModeUi();
      this.visualizer.setClockMode(this.clockMode);
      if (this.audioInitialized) this.bridge.setClockMode(this.clockMode);
    });

    // Transport
    this.el.btnPlay.addEventListener('click', () => this.togglePlayPause());
    this.el.btnStop.addEventListener('click', () => this.stopPlayback());
    this.el.btnPrev.addEventListener('click', () => this.playRelative(-1));
    this.el.btnNext.addEventListener('click', () => this.playRelative(1));

    this.el.btnSubPrev.addEventListener('click', () => this.switchSubsong(-1));
    this.el.btnSubNext.addEventListener('click', () => this.switchSubsong(1));

    this.el.btnShuffle.addEventListener('click', () => {
      this.shuffle = !this.shuffle;
      this.el.btnShuffle.setAttribute('aria-pressed', String(this.shuffle));
      this.showBanner(this.shuffle ? 'Shuffle aktiv' : 'Shuffle aus');
    });

    this.el.btnLoopMode.addEventListener('click', () => {
      const order = ['auto', 'loop', 'stop'];
      const next = order[(order.indexOf(this.loopMode) + 1) % order.length];
      this.loopMode = next;
      const labels = { auto: 'AUTO-NEXT', loop: 'LOOP TRACK', stop: 'ONE-SHOT' };
      this.el.btnLoopMode.textContent = labels[next];
    });

    this.el.btnExportWav.addEventListener('click', () => this.exportCurrentWav());
    this.el.btnExportMp3?.addEventListener('click', () => this.exportCurrentMp3());

    this.el.btnImportFolder.addEventListener('click', () => this.el.inputFolder.click());
    this.el.inputFolder.addEventListener('change', (e) => this.handleFolderImport(e.target.files));

    // Audio Sliders
    this.el.sliderVolume.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      this.volume = pct / 100;
      this.el.valVolume.textContent = `${pct}%`;
      localStorage.setItem(STORAGE_KEYS.volume, String(this.volume));
      if (this.audioInitialized) this.bridge.setVolume(this.volume);
    });

    this.el.sliderStereo.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      this.stereo = pct / 100;
      this.el.valStereo.textContent = `${pct}%`;
      localStorage.setItem(STORAGE_KEYS.stereo, String(this.stereo));
      if (this.audioInitialized) this.bridge.setStereo(this.stereo);
    });

    // Seek Slider
    this.el.sliderSeek?.addEventListener('input', (e) => {
      this.isSeeking = true;
      const total = this.getCurrentSubsongInfo()?.durationSec ?? this.currentSong?.durationSec ?? 0;
      const target = (Number(e.target.value) / 1000) * total;
      if (this.el.seekCur) this.el.seekCur.textContent = formatTime(target);
      this.el.lcdTimer.textContent = `${formatTime(target)} / ${formatTime(total)}`;
    });

    this.el.sliderSeek?.addEventListener('change', async (e) => {
      const total = this.getCurrentSubsongInfo()?.durationSec ?? this.currentSong?.durationSec ?? 0;
      const target = (Number(e.target.value) / 1000) * total;
      this.isSeeking = false;
      await this.seekToSeconds(target);
    });

    // Tracker & Editor Controls
    this.el.btnPatPrev?.addEventListener('click', () => this.stepTrackerPattern(-1));
    this.el.btnPatNext?.addEventListener('click', () => this.stepTrackerPattern(1));
    this.el.btnTrackerEdit?.addEventListener('click', () => this.toggleTrackerEditMode());
    this.el.btnTrackerUndo?.addEventListener('click', () => this.undoTracker());
    this.el.btnTrackerRedo?.addEventListener('click', () => this.redoTracker());
    this.el.btnPatTrDown?.addEventListener('click', () => this.transposeCurrentPattern(-1));
    this.el.btnPatTrUp?.addEventListener('click', () => this.transposeCurrentPattern(1));
    this.el.btnTrackerApply?.addEventListener('click', () => this.applyTrackerLive());
    this.el.btnTrackerSave?.addEventListener('click', () => this.saveEditedModuleToServer());
    this.el.btnTrackerDownload?.addEventListener('click', () => this.downloadEditedModule());
    this.el.btnTrackerMidi?.addEventListener('click', () => this.exportCurrentTrackerMidi());
    this.el.btnTrackerReset?.addEventListener('click', () => this.resetTrackerEdits());
    this.el.btnCellSet?.addEventListener('click', () => this.applyCellEditorValues());
    this.el.btnCellClear?.addEventListener('click', () => this.clearSelectedTrackerCell());

    this.el.trackerTbody?.addEventListener('click', (e) => {
      const td = e.target.closest('td.trk-cell');
      if (!td) return;
      const row = Number(td.dataset.row);
      const ch = Number(td.dataset.ch);
      this.selectTrackerCell(row, ch);
    });

    // Assembler Controls
    this.el.asmSearch?.addEventListener('input', (e) => {
      this.asmQuery = e.target.value.trim().toLowerCase();
      this.renderAssemblerListing();
    });
    this.el.asmQuickFilters?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-asm-q]');
      if (!btn) return;
      this.asmQuickFilter = btn.dataset.asmQ || '';
      for (const b of this.el.asmQuickFilters.querySelectorAll('[data-asm-q]')) {
        b.classList.toggle('active', b === btn);
      }
      this.renderAssemblerListing();
    });
    this.el.btnAsmCopy?.addEventListener('click', () => this.copyAssemblerToClipboard());
    this.el.btnAsmDownload?.addEventListener('click', () => this.downloadAssemblerFile());

    // Search, Filter & Sort
    this.el.searchInput.addEventListener('input', (e) => {
      this.searchQuery = e.target.value.trim().toLowerCase();
      this.renderPlaylist();
    });

    this.el.btnClearSearch.addEventListener('click', () => {
      this.el.searchInput.value = '';
      this.searchQuery = '';
      this.renderPlaylist();
    });

    this.el.filterPillsWrap.addEventListener('click', (e) => {
      const pill = e.target.closest('.filter-pill');
      if (!pill) return;
      this.filter = pill.dataset.filter;
      for (const p of this.el.filterPillsWrap.querySelectorAll('.filter-pill')) {
        p.classList.toggle('active', p === pill);
      }
      this.renderPlaylist();
    });

    this.el.sortSelect.addEventListener('change', (e) => {
      this.setSort(e.target.value, this.sortDir);
    });

    this.el.btnSortDir.addEventListener('click', () => {
      this.setSort(this.sortBy, this.sortDir === 'asc' ? 'desc' : 'asc');
    });

    for (const th of this.el.sortableHeaders) {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        const nextDir = this.sortBy === key ? (this.sortDir === 'asc' ? 'desc' : 'asc') : (key === 'title' || key === 'series' ? 'asc' : 'desc');
        this.setSort(key, nextDir);
      });
    }

    // Playlist table clicks (event delegation)
    this.el.playlistTbody.addEventListener('click', (e) => {
      const favBtn = e.target.closest('.fav-btn');
      if (favBtn) {
        e.stopPropagation();
        this.toggleFavorite(favBtn.dataset.songId);
        return;
      }
      const qBtn = e.target.closest('.queue-add-btn');
      if (qBtn) {
        e.stopPropagation();
        const qSong = this.songById.get(qBtn.dataset.queueId);
        if (qSong) this.ux?.enqueueSong(qSong, 0);
        return;
      }
      const tr = e.target.closest('tr[data-song-id]');
      if (!tr) return;
      const song = this.songById.get(tr.dataset.songId);
      if (song) this.loadAndPlay(song, 0);
    });

    // Visualizer tabs
    for (const tab of this.el.vizTabs) {
      tab.addEventListener('click', () => {
        const mode = tab.dataset.vizMode;
        for (const t of this.el.vizTabs) {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        }
        for (const [k, view] of Object.entries(this.el.vizViews)) {
          view.classList.toggle('active', k === mode);
        }
        this.visualizer.setMode(mode);
        this.layout?.syncCanvasSizes();
        this.visualizer.render(this.visualizer.lastTelemetry);
      });
    }

    // 10 Amiga FX Visualizations toolbar
    if (this.el.fxSelectorBar) {
      this.el.fxSelectorBar.innerHTML = AMIGA_FX_LIST.map(
        (m, idx) =>
          `<button type="button" class="amiga-btn btn-xs fx-pill${idx === 0 ? ' active' : ''}" data-fx-id="${m.id}" title="${m.name}">${m.short}</button>`
      ).join('');
      this.el.fxSelectorBar.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-fx-id]');
        if (!btn) return;
        this.setAmigaFxMode(btn.dataset.fxId);
      });
    }
    this.el.btnFxPrev?.addEventListener('click', () => {
      this.visualizer.amigaFx.nextMode(-1);
    });
    this.el.btnFxNext?.addEventListener('click', () => {
      this.visualizer.amigaFx.nextMode(1);
    });
    this.el.btnFxAuto?.addEventListener('click', () => {
      const next = !this.visualizer.amigaFx.autoCycle;
      this.visualizer.amigaFx.setAutoCycle(next);
      this.el.btnFxAuto.classList.toggle('on', next);
      this.el.btnFxAuto.setAttribute('aria-pressed', String(next));
      this.showBanner(next ? 'Amiga FX Auto-Cycle: Alle 10s' : 'Amiga FX Auto-Cycle aus');
    });
    this.visualizer.amigaFx.onModeChanged = (id) => this.syncAmigaFxUi(id);
    this.syncAmigaFxUi(this.visualizer.amigaFx.mode);

    // Channel Mute (click) & Solo (dblclick)
    for (const head of this.el.scopeHeads) {
      const ch = Number(head.dataset.chMute);
      head.addEventListener('click', () => this.toggleChannelMute(ch));
      head.addEventListener('dblclick', () => this.toggleChannelSolo(ch));
    }

    // Info tabs
    for (const tab of this.el.infoTabs) {
      tab.addEventListener('click', () => {
        const target = tab.dataset.infoTab;
        this.activeInfoTab = target;
        for (const t of this.el.infoTabs) {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        }
        for (const [k, panel] of Object.entries(this.el.infoPanels)) {
          panel.classList.toggle('active', k === target);
        }
      });
    }

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        this.togglePlayPause();
      } else if (e.code === 'ArrowDown' || e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        this.playRelative(1);
      } else if (e.code === 'ArrowUp' || e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        this.playRelative(-1);
      } else if (e.key === 's' || e.key === 'S') {
        this.stopPlayback();
      } else if (e.key === 'f' || e.key === 'F') {
        if (this.currentSong) this.toggleFavorite(this.currentSong.id);
      } else if (e.key === 'l' || e.key === 'L') {
        this.el.btnLedFilter.click();
      } else if (e.key === 'u' || e.key === 'U') {
        this.toggleSuperMode();
      } else if (e.key === 'v' || e.key === 'V') {
        if (this.visualizer.mode !== 'amigafx') {
          document.querySelector('[data-viz-mode="amigafx"]')?.click();
        } else {
          this.visualizer.amigaFx.nextMode(1);
        }
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        this.seekByDelta(5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        this.seekByDelta(-5);
      } else if ((e.code === 'Delete' || e.code === 'Backspace') && this.activeInfoTab === 'tracker' && this.trackerEditMode) {
        e.preventDefault();
        this.clearSelectedTrackerCell();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && this.activeInfoTab === 'tracker' && this.trackerEditMode) {
        e.preventDefault();
        if (e.shiftKey) this.redoTracker();
        else this.undoTracker();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && this.activeInfoTab === 'tracker' && this.trackerEditMode) {
        e.preventDefault();
        this.redoTracker();
      }
    });
  }

  bindBridgeCallbacks() {
    this.bridge.onTelemetry = (t) => {
      if (!t) return;
      this.visualizer.render(t);

      // Update live clock / elapsed time from ticks and CIA Hz
      if (this.isPlaying && !this.isPaused) {
        const hz = t.ciaHz || this.getCurrentSubsongInfo()?.ciaHz || 50;
        if (!this.isSeeking) {
          this.elapsedSec = t.elapsedSec ?? ((t.ticks || 0) / hz);
          this.updateTimerDisplay(hz);
        }
        this.updateHardwareLeds(t);
        if (this.el.bpmReadout) {
          const speed = this.trackerModel?.tracks?.[this.trackerModel.patterns?.[0]?.ptrs?.[0]]?.speed || 6;
          const bpmEst = Math.max(45, Math.min(260, Math.round((hz / Math.max(2, speed)) * 15)));
          this.el.bpmReadout.textContent = `${bpmEst} BPM`;
        }
        this.ux?.onTelemetry(t);

        const now = performance.now();
        if (now - this.lastInspectorUpdateAt > 65) {
          this.lastInspectorUpdateAt = now;
          this.updateLiveInstrumentHighlights(t);
          this.syncTrackerPlayhead(t);
        }
      }
    };

    this.bridge.onSongEnd = () => {
      const now = performance.now();
      if (now - this.lastSongEndHandledAt < 800) return;
      this.lastSongEndHandledAt = now;

      if (!this.isPlaying || !this.currentSong) return;
      if (this.ux?.onSongEndCheckSleep()) return;
      if (this.loopMode === 'stop') {
        this.stopPlayback();
      } else if (this.loopMode === 'loop') {
        this.loadAndPlay(this.currentSong, this.currentSubsong);
      } else if (this.loopMode === 'auto') {
        this.playRelative(1);
      }
    };
  }

  setTheme(theme, persist = true) {
    const valid = ['copper', 'wb13', 'wb31', 'light'].includes(theme) ? theme : 'light';
    document.documentElement.setAttribute('data-theme', valid);
    for (const btn of this.el.themeBtns) {
      btn.classList.toggle('active', btn.dataset.themeTarget === valid);
    }
    if (persist) localStorage.setItem(STORAGE_KEYS.theme, valid);
    this.visualizer.render(this.visualizer.lastTelemetry);
  }

  setScanlines(enabled, persist = true) {
    document.documentElement.setAttribute('data-scanlines', enabled ? 'on' : 'off');
    this.el.btnScanlines.classList.toggle('on', enabled);
    this.el.btnScanlines.setAttribute('aria-pressed', String(enabled));
    if (persist) localStorage.setItem(STORAGE_KEYS.scanlines, enabled ? 'on' : 'off');
  }

  updateLedFilterUi() {
    this.el.btnLedFilter.classList.toggle('on', this.ledFilter);
    this.el.btnLedFilter.classList.toggle('led-red', this.ledFilter);
    this.el.btnLedFilter.classList.toggle('is-bypassed', this.superMode);
    this.el.btnLedFilter.setAttribute('aria-pressed', String(this.ledFilter));
  }

  updateSuperModeUi() {
    if (this.el.btnSuperHq) {
      this.el.btnSuperHq.classList.toggle('on', this.superMode);
      this.el.btnSuperHq.setAttribute('aria-pressed', String(this.superMode));
    }
    this.updateLedFilterUi();
    if (this.currentSong) {
      this.updateLcd(this.currentSong);
    }
  }

  toggleSuperMode() {
    this.superMode = !this.superMode;
    localStorage.setItem(STORAGE_KEYS.superMode, String(this.superMode));
    this.updateSuperModeUi();
    if (this.audioInitialized) this.bridge.setSuperMode(this.superMode);
    this.showBanner(
      this.superMode
        ? '⚡ SUPER HD aktiv — 48 kHz Cubic Spline • Air Exciter • Bass EQ • Stereo Space'
        : 'Amiga 500 Paula Original-Modus'
    );
  }

  updateClockModeUi() {
    const isPal = this.clockMode === 'pal';
    this.el.labelClockMode.textContent = isPal ? 'PAL 50Hz' : 'NTSC 60Hz';
    this.el.btnClockMode.classList.toggle('on', true);
    this.el.btnClockMode.classList.toggle('led-amber', !isPal);
  }

  updateHardwareLeds(telemetry) {
    const activeDma = Boolean(
      this.isPlaying &&
      !this.isPaused &&
      telemetry?.channels?.some((c, idx) => c.dmaOn && c.vol > 0 && !this.mutedChannels[idx])
    );
    this.el.ledCpu.classList.toggle('on', this.isPlaying && !this.isPaused);
    this.el.ledDma.classList.toggle('on', activeDma);
  }

  showBanner(msg, timeoutMs = 3200) {
    if (!this.el.statusBanner) return;
    this.el.statusBanner.textContent = msg;
    clearTimeout(this._bannerTimer);
    if (timeoutMs > 0) {
      this._bannerTimer = setTimeout(() => {
        if (this.el.statusBanner.textContent === msg) {
          this.el.statusBanner.textContent = '';
        }
      }, timeoutMs);
    }
  }

  async ensureAudioInit() {
    if (this.audioInitialized) return;
    await this.bridge.init();
    this.bridge.setVolume(this.volume);
    this.bridge.setStereo(this.stereo);
    this.bridge.setLedFilter(this.ledFilter);
    this.bridge.setSuperMode(this.superMode);
    this.bridge.setClockMode(this.clockMode);
    for (let ch = 0; ch < 4; ch++) {
      this.bridge.setChannelMute(ch, this.mutedChannels[ch]);
    }
    this.audioInitialized = true;
    this.ux?.applyAudioSettings();
    this.pro?.applyAudioSettings();
  }

  async scanServerForAdditions() {
    if (window.location.protocol === 'file:') return;
    try {
      const res = await fetch('/api/scan');
      if (!res.ok) return;
      const data = await res.json();
      let added = 0;

      if (Array.isArray(data.instr)) {
        for (const item of data.instr) {
          const fname = typeof item === 'string' ? item : item?.file;
          if (!fname) continue;
          const lower = fname.toLowerCase();
          if (!this.instrMap[lower]) {
            this.instrMap[lower] = { file: fname, size: item?.size || 0 };
          }
        }
      }

      if (Array.isArray(data.files)) {
        for (const item of data.files) {
          const fname = typeof item === 'string' ? item : item?.file || item?.name;
          if (!fname) continue;
          if (this.songByFilename.has(fname.toLowerCase())) continue;
          this.songs.push(this.createDynamicSongEntry(fname, item?.size || 0));
          added++;
        }
      }

      if (added > 0) {
        this.rebuildSongIndex();
        this.updateFilterCounts();
        this.renderPlaylist();
        this.showBanner(`+${added} neue Module vom Server erkannt`);
      }
    } catch {
      // Static mode without Node server — safely ignored
    }
  }

  createDynamicSongEntry(filename, size = 0) {
    const cleanTitle = filename.replace(/\.src$/i, '').replace(/[_-]+/g, ' ');
    return {
      id: `dyn:${filename}`,
      filename,
      title: cleanTitle,
      series: 'Neu / Importiert',
      category: 'demo',
      composer: 'Unbekannt (Dynamisch geladen)',
      originalComposer: '',
      originalWork: '',
      year: '',
      size,
      md5: '',
      duplicateOf: null,
      duplicates: [],
      related: [],
      variant: 'Custom / Live Scan',
      hunk0Size: 0,
      hunk1Size: 0,
      relocCount: 0,
      subsongs: [{ index: 0, ticks: 0, durationSec: 120, looped: true, ciaTimer: 14200, ciaHz: 50, activeChannelsMask: 15, usesAdkcon: false }],
      durationSec: 120,
      ciaHz: 50,
      activeChannelsMask: 15,
      usesAdkcon: false,
      synthCount: 0,
      sampleCount: 0,
      instrumentCount: 0,
      isPureSynth: false,
      missingSamplesCount: 0,
      chipRamBytes: 0,
      synths: [],
      samples: [],
      story: `Dynamisch aus dem Dateisystem oder lokalen Ordner geladenes SunTronic-Modul (${filename}).`
    };
  }

  async handleFolderImport(fileList) {
    if (!fileList || fileList.length === 0) return;
    let modCount = 0;
    let instrCount = 0;

    for (const file of fileList) {
      const rel = (file.webkitRelativePath || file.name).replaceAll('\\', '/');
      const parts = rel.split('/');
      const base = parts[parts.length - 1];
      if (!base || base.startsWith('.')) continue;

      const isInstr = parts.some((p) => p.toLowerCase() === 'instr');
      if (isInstr) {
        if (base.toLowerCase().endsWith('.sfk') || base.toLowerCase() === 'logfile') continue;
        const buf = new Uint8Array(await file.arrayBuffer());
        const lower = base.toLowerCase();
        this.localInstrBytes.set(lower, buf);
        this.sampleCache.set(lower, buf);
        this.instrMap[lower] = { file: base, size: buf.length };
        instrCount++;
      } else {
        this.localModuleFiles.set(base.toLowerCase(), file);
        if (!this.songByFilename.has(base.toLowerCase())) {
          this.songs.push(this.createDynamicSongEntry(base, file.size));
        }
        modCount++;
      }
    }

    this.rebuildSongIndex();
    this.updateFilterCounts();
    this.renderPlaylist();
    this.showBanner(`Ordner importiert: ${modCount} Module, ${instrCount} Samples`);

    if (!this.currentSong && this.filteredSongs.length > 0) {
      this.selectTrackOnly(this.filteredSongs[0]);
    }
  }

  matchesFilter(song, filterKey) {
    switch (filterKey) {
      case 'unique':
        return !song.duplicateOf;
      case 'cover':
        return song.category === 'cover';
      case 'original':
        return song.category === 'original' || song.category === 'series';
      case 'puresynth':
        return Boolean(song.isPureSynth || ((song.synthCount || 0) > 0 && (song.sampleCount || 0) === 0));
      case 'hybrid':
        return (song.sampleCount || 0) > 0;
      case 'multisub':
        return (song.subsongs?.length || 1) > 1;
      case 'favorites':
        return this.favorites.has(song.id);
      case 'all':
      default:
        return true;
    }
  }

  matchesSearch(song, q) {
    if (!q) return true;
    if ((song.filename || '').toLowerCase().includes(q)) return true;
    if ((song.title || '').toLowerCase().includes(q)) return true;
    if ((song.series || '').toLowerCase().includes(q)) return true;
    if ((song.composer || '').toLowerCase().includes(q)) return true;
    if ((song.originalComposer || '').toLowerCase().includes(q)) return true;
    if ((song.originalWork || '').toLowerCase().includes(q)) return true;
    if ((song.story || '').toLowerCase().includes(q)) return true;
    if ((this.ux?.getSongNote(song.id) || '').toLowerCase().includes(q)) return true;
    if (Array.isArray(song.samples)) {
      for (const smp of song.samples) {
        if ((smp.name || '').toLowerCase().includes(q)) return true;
      }
    }
    return false;
  }

  updateFilterCounts() {
    for (const pill of this.el.filterPillsWrap.querySelectorAll('.filter-pill')) {
      const f = pill.dataset.filter;
      const count = this.songs.filter((s) => this.matchesFilter(s, f)).length;
      const span = pill.querySelector('.pill-count');
      if (span) span.textContent = String(count);
    }
  }

  setSort(key, dir) {
    this.sortBy = key;
    this.sortDir = dir;
    this.el.sortSelect.value = key;
    this.el.btnSortDir.innerHTML = dir === 'asc' ? 'ASC &#9650;' : 'DESC &#9660;';
    for (const th of this.el.sortableHeaders) {
      th.classList.toggle('active-sort', th.dataset.sort === key);
    }
    this.renderPlaylist();
  }

  getFilteredAndSortedSongs() {
    const list = this.songs.filter(
      (s) =>
        this.matchesFilter(s, this.filter) &&
        this.matchesSearch(s, this.searchQuery) &&
        (this.pro ? this.pro.matchesActiveCollection(s) : true)
    );

    const mul = this.sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      let cmp = 0;
      switch (this.sortBy) {
        case 'series':
          cmp = (a.series || '').localeCompare(b.series || '', 'de');
          break;
        case 'duration':
          cmp = (a.durationSec || 0) - (b.durationSec || 0);
          break;
        case 'synth':
          cmp = (a.synthCount || 0) - (b.synthCount || 0);
          break;
        case 'samples':
          cmp = (a.sampleCount || 0) - (b.sampleCount || 0);
          break;
        case 'instruments':
          cmp = (a.instrumentCount || 0) - (b.instrumentCount || 0);
          break;
        case 'size':
          cmp = (a.size || 0) - (b.size || 0);
          break;
        case 'subsongs':
          cmp = (a.subsongs?.length || 1) - (b.subsongs?.length || 1);
          break;
        case 'favorite': {
          const fa = this.favorites.has(a.id) ? 1 : 0;
          const fb = this.favorites.has(b.id) ? 1 : 0;
          cmp = fa - fb;
          break;
        }
        case 'plays':
          cmp = (this.ux?.getPlayCount(a.id) || 0) - (this.ux?.getPlayCount(b.id) || 0);
          break;
        case 'title':
        default:
          cmp = (a.title || a.filename).localeCompare(b.title || b.filename, 'de');
          break;
      }
      if (cmp !== 0) return cmp * mul;
      return (a.filename || '').localeCompare(b.filename || '', 'de');
    });

    return list;
  }

  renderPlaylist() {
    this.filteredSongs = this.getFilteredAndSortedSongs();
    this.el.playlistCountPill.textContent = `${this.filteredSongs.length} / ${this.songs.length}`;
    this.el.playlistEmpty.hidden = this.filteredSongs.length > 0;

    const rows = this.filteredSongs.map((song) => {
      const isFav = this.favorites.has(song.id);
      const isActive = this.currentSong && this.currentSong.id === song.id;
      const isActivePlaying = isActive && this.isPlaying && !this.isPaused;
      const subCount = song.subsongs?.length || 1;
      const instrTotal = song.instrumentCount ?? ((song.synthCount || 0) + (song.sampleCount || 0));
      const subtitle = song.originalWork
        ? `${song.originalWork} • ${song.filename}`
        : `${song.composer || 'The Sunriders'} • ${song.filename}`;

      return `
        <tr class="${isActive ? 'active-track' : ''}" data-song-id="${escapeHtml(song.id)}">
          <td class="col-fav">
            <button type="button" class="fav-btn ${isFav ? 'is-fav' : ''}" data-song-id="${escapeHtml(song.id)}" title="Favorit umschalten">
              ${isFav ? '★' : '☆'}
            </button>
          </td>
          <td class="col-title">
            <div class="track-title-cell">
              ${isActivePlaying ? '<span class="track-eq" aria-hidden="true"><i></i><i></i><i></i></span>' : ''}
              <div class="track-text">
                <div class="track-name">
                  <span>${escapeHtml(song.title || song.filename)}</span>
                  ${song.missingSamplesCount > 0 ? `<span class="mini-pill miss" title="${song.missingSamplesCount} Sample(s) fehlen">!${song.missingSamplesCount}</span>` : ''}
                  ${song.duplicateOf ? '<span class="mini-pill dup" title="Duplikat">DUP</span>' : ''}
                  ${this.ux?.getSongNote(song.id) ? '<span class="mini-pill syn" title="Persönliche Notiz vorhanden">&#9998;</span>' : ''}
                </div>
                <div class="track-sub">${escapeHtml(subtitle)}</div>
              </div>
            </div>
          </td>
          <td class="col-series" title="${escapeHtml(song.series || '')}">${escapeHtml(song.series || '—')}</td>
          <td class="col-dur">${formatTime(song.durationSec)}</td>
          <td class="col-synth"><span class="mini-pill syn">${song.synthCount || 0}</span></td>
          <td class="col-samp"><span class="mini-pill smp">${song.sampleCount || 0}</span></td>
          <td class="col-instr">${instrTotal}</td>
          <td class="col-size">${formatBytes(song.size)}</td>
          <td class="col-sub">${subCount > 1 ? subCount : '1'}</td>
          <td class="col-q"><button type="button" class="amiga-btn btn-xs queue-add-btn" data-queue-id="${escapeHtml(song.id)}" title="In Warteschlange (+Q)">+Q</button></td>
        </tr>
      `;
    });

    this.el.playlistTbody.innerHTML = rows.join('');
  }

  toggleFavorite(songId) {
    if (!songId) return;
    if (this.favorites.has(songId)) this.favorites.delete(songId);
    else this.favorites.add(songId);
    this.saveFavorites();
    this.updateFilterCounts();
    this.renderPlaylist();
  }

  selectTrackOnly(song) {
    this.currentSong = song;
    this.currentSubsong = 0;
    this.elapsedSec = 0;
    this.trackerDirty = false;
    this.updateDefaultSaveName(song);
    this.updateLcd(song);
    this.renderPlaylist();
    this.renderInstrumentInspector(song);
    this.renderBackgroundTab(song);
    this.visualizer.amigaFx?.setTrackInfo(song);
    this.pro?.renderCues();
    this.ux?.onTrackSelected(song);
    this.fetchModuleBytes(song)
      .then((buf) => {
        if (this.currentSong?.id === song.id) {
          this.currentModBuffer = buf;
          this.loadCodeAndTracker(buf, 0);
        }
      })
      .catch(() => {});
  }

  async fetchModuleBytes(song) {
    const lowerName = song.filename.toLowerCase();
    if (this.localModuleFiles.has(lowerName)) {
      const f = this.localModuleFiles.get(lowerName);
      return await f.arrayBuffer();
    }
    if (this.moduleCache.has(lowerName)) {
      return this.moduleCache.get(lowerName).slice(0);
    }
    const url = './' + encodePathSegments(this.basePath + song.filename);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} beim Laden von ${song.filename}`);
    }
    const buf = await res.arrayBuffer();
    this.moduleCache.set(lowerName, buf);
    return buf.slice(0);
  }

  resolveInstrFilename(name) {
    if (!name) return null;
    const lower = name.toLowerCase();
    if (this.instrMap[lower]) return this.instrMap[lower].file;
    const toggled = lower.endsWith('.x') ? lower.slice(0, -2) : `${lower}.x`;
    if (this.instrMap[toggled]) return this.instrMap[toggled].file;
    return null;
  }

  async fetchSampleBytes(sampleObj) {
    const candidates = [];
    if (sampleObj.resolvedFile) candidates.push(sampleObj.resolvedFile);
    if (sampleObj.name) {
      const mapped = this.resolveInstrFilename(sampleObj.name);
      if (mapped) candidates.push(mapped);
      candidates.push(sampleObj.name);
    }

    for (const cand of candidates) {
      const lower = cand.toLowerCase();
      if (this.localInstrBytes.has(lower)) return this.localInstrBytes.get(lower);
      if (this.sampleCache.has(lower)) return this.sampleCache.get(lower);
    }

    if (window.location.protocol === 'file:') return null;

    for (const cand of candidates) {
      if (!cand) continue;
      const lower = cand.toLowerCase();
      try {
        const url = './' + encodePathSegments(`${this.basePath}instr/${cand}`);
        const res = await fetch(url);
        if (res.ok) {
          const bytes = new Uint8Array(await res.arrayBuffer());
          this.sampleCache.set(lower, bytes);
          return bytes;
        }
      } catch {
        // try next candidate
      }
    }
    return null;
  }

  async buildSampleMapForSong(song) {
    const sampleMap = new Map();
    if (!Array.isArray(song.samples) || song.samples.length === 0) return sampleMap;

    await Promise.all(
      song.samples.map(async (smp) => {
        const bytes = await this.fetchSampleBytes(smp);
        if (!bytes) return;
        if (smp.name) sampleMap.set(smp.name.toLowerCase(), bytes);
        if (smp.resolvedFile) sampleMap.set(smp.resolvedFile.toLowerCase(), bytes);
      })
    );
    return sampleMap;
  }

  async loadAndPlay(song, subsong = 0) {
    if (!song) return;
    try {
      this.showBanner(`Lade ${song.filename}...`, 0);
      await this.ensureAudioInit();

      const [modBuf, sampleMap] = await Promise.all([
        this.fetchModuleBytes(song),
        this.buildSampleMapForSong(song)
      ]);

      this.currentSong = song;
      this.currentSubsong = subsong;
      this.currentModBuffer = modBuf;
      this.currentSampleMap = sampleMap;
      this.elapsedSec = 0;
      this.trackerDirty = false;
      this.updateDefaultSaveName(song);

      await this.bridge.loadSong(modBuf.slice(0), sampleMap, subsong);
      this.bridge.play();
      this.isPlaying = true;
      this.isPaused = false;
      this.visualizer.setPlayingState(true);
      this.visualizer.amigaFx?.setTrackInfo(song);

      this.updateTransportUi();
      this.updateLcd(song);
      this.renderPlaylist();
      this.renderInstrumentInspector(song);
      this.renderBackgroundTab(song);
      this.loadCodeAndTracker(modBuf, subsong);
      this.scrollActiveRowIntoView();
      this.ux?.onTrackStart(song, subsong);
      this.pro?.applyAudioSettings();
      this.pro?.renderCues();
      this.preloadNextTrack();
      this.showBanner(`Spielt: ${song.title || song.filename}`);
    } catch (err) {
      console.error('Fehler beim Laden:', err);
      this.showBanner(
        window.location.protocol === 'file:'
          ? 'Hinweis: Für Direktzugriff start_player.bat nutzen oder "ORDNER" importieren.'
          : `Ladefehler: ${err.message}`,
        6000
      );
    }
  }

  scrollActiveRowIntoView() {
    const active = this.el.playlistTbody.querySelector('tr.active-track');
    if (active) active.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  async togglePlayPause() {
    if (!this.currentSong) {
      if (this.filteredSongs.length > 0) {
        await this.loadAndPlay(this.filteredSongs[0], 0);
      }
      return;
    }

    if (!this.audioInitialized || !this.currentModBuffer) {
      await this.loadAndPlay(this.currentSong, this.currentSubsong);
      return;
    }

    if (!this.isPlaying) {
      await this.loadAndPlay(this.currentSong, this.currentSubsong);
      return;
    }

    if (this.isPaused) {
      this.bridge.play();
      this.isPaused = false;
    } else {
      this.bridge.pause();
      this.isPaused = true;
    }
    this.visualizer.setPlayingState(this.isPlaying && !this.isPaused);
    this.updateTransportUi();
    this.updateLcd(this.currentSong);
    this.renderPlaylist();
    this.updateHardwareLeds(this.visualizer.lastTelemetry);
  }

  stopPlayback() {
    if (this.audioInitialized) {
      this.bridge.stop();
    }
    this.isPlaying = false;
    this.isPaused = false;
    this.visualizer.setPlayingState(false);
    this.elapsedSec = 0;
    this.visualizer.reset();
    if (this.el.bpmReadout) this.el.bpmReadout.textContent = '--- BPM';
    this.updateTransportUi();
    this.updateLcd(this.currentSong);
    this.renderPlaylist();
    this.updateHardwareLeds(null);
    this.updateLiveInstrumentHighlights(null);
  }

  async switchSubsong(delta) {
    if (!this.currentSong) return;
    const count = this.currentSong.subsongs?.length || 1;
    if (count <= 1) return;
    const next = (this.currentSubsong + delta + count) % count;
    this.currentSubsong = next;
    this.elapsedSec = 0;

    if (this.audioInitialized && this.currentModBuffer) {
      this.bridge.setSubsong(next);
      if (!this.isPlaying || this.isPaused) {
        this.bridge.play();
        this.isPlaying = true;
        this.isPaused = false;
      }
      this.loadCodeAndTracker(this.currentModBuffer, next);
      this.updateTransportUi();
      this.updateLcd(this.currentSong);
    } else {
      await this.loadAndPlay(this.currentSong, next);
    }
  }

  playRelative(delta) {
    if (delta > 0 && this.ux?.consumeNextFromQueue()) {
      return;
    }
    const list = this.filteredSongs.length > 0 ? this.filteredSongs : this.songs;
    if (list.length === 0) return;

    if (this.shuffle && list.length > 1) {
      let randIdx = Math.floor(Math.random() * list.length);
      if (this.currentSong && list[randIdx].id === this.currentSong.id) {
        randIdx = (randIdx + 1) % list.length;
      }
      this.loadAndPlay(list[randIdx], 0);
      return;
    }

    const idx = this.currentSong ? list.findIndex((s) => s.id === this.currentSong.id) : -1;
    const nextIdx = idx < 0 ? 0 : (idx + delta + list.length) % list.length;
    this.loadAndPlay(list[nextIdx], 0);
  }

  toggleChannelMute(ch) {
    this.mutedChannels[ch] = !this.mutedChannels[ch];
    this.applyChannelMutes();
  }

  toggleChannelSolo(ch) {
    const othersMuted = [0, 1, 2, 3].every((i) => i === ch || this.mutedChannels[i]);
    const isAlreadySolo = !this.mutedChannels[ch] && othersMuted;
    for (let i = 0; i < 4; i++) {
      this.mutedChannels[i] = isAlreadySolo ? false : i !== ch;
    }
    this.applyChannelMutes();
  }

  applyChannelMutes() {
    for (let ch = 0; ch < 4; ch++) {
      this.el.scopeCards[ch]?.classList.toggle('is-muted', this.mutedChannels[ch]);
      if (this.audioInitialized) this.bridge.setChannelMute(ch, this.mutedChannels[ch]);
    }
    this.visualizer.setMutedChannels(this.mutedChannels);
  }

  updateTransportUi() {
    const active = this.isPlaying && !this.isPaused;
    this.el.btnPlay.innerHTML = active ? '&#9208; PAUSE' : '&#9654; PLAY';
    this.el.btnPlay.classList.toggle('active', active);
  }

  setAmigaFxMode(modeId) {
    this.visualizer.amigaFx.setMode(modeId);
    this.syncAmigaFxUi(this.visualizer.amigaFx.mode);
    this.visualizer.render(this.visualizer.lastTelemetry);
  }

  syncAmigaFxUi(activeId) {
    if (this.el.fxSelectorBar) {
      for (const btn of this.el.fxSelectorBar.querySelectorAll('[data-fx-id]')) {
        btn.classList.toggle('active', btn.dataset.fxId === activeId);
      }
    }
    if (this.el.fxModeCaption) {
      const meta = AMIGA_FX_LIST.find((m) => m.id === activeId);
      this.el.fxModeCaption.textContent = meta ? meta.name : '';
    }
  }

  getCurrentSubsongInfo() {
    if (!this.currentSong?.subsongs?.length) return null;
    return this.currentSong.subsongs[this.currentSubsong] || this.currentSong.subsongs[0];
  }

  updateTimerDisplay(liveHz = null) {
    const subInfo = this.getCurrentSubsongInfo();
    const total = subInfo?.durationSec ?? this.currentSong?.durationSec ?? 0;
    const hz = liveHz || subInfo?.ciaHz || this.currentSong?.ciaHz || 50;
    this.el.lcdTimer.textContent = `${formatTime(this.elapsedSec)} / ${formatTime(total)}`;
    this.el.lcdCia.textContent = `CIA: ${hz.toFixed(1)} Hz`;
    if (this.el.seekCur) this.el.seekCur.textContent = formatTime(this.elapsedSec);
    if (this.el.seekTot) this.el.seekTot.textContent = formatTime(total);
    if (this.el.sliderSeek && !this.isSeeking) {
      const ratio = total > 0 ? Math.max(0, Math.min(1, this.elapsedSec / total)) : 0;
      this.el.sliderSeek.value = String(Math.round(ratio * 1000));
    }
  }

  updateLcd(song) {
    if (!song) return;
    const statusText = this.isPlaying ? (this.isPaused ? 'PAUSE' : 'PLAYING') : 'BEREIT';
    this.el.lcdStatusTag.textContent = statusText;
    this.el.lcdStatusTag.classList.toggle('playing', this.isPlaying && !this.isPaused);
    this.el.lcdTitle.textContent = song.title || song.filename;
    const prefix = this.isPlaying ? (this.isPaused ? '⏸ ' : '▶ ') : '';
    document.title = `${prefix}${song.title || song.filename} — SunTronic Amiga 500`;

    const originParts = [song.composer || 'The Sunriders'];
    if (song.originalWork) {
      originParts.push(`Cover: ${song.originalWork}${song.originalComposer ? ` (${song.originalComposer})` : ''}`);
    }
    originParts.push(song.filename);
    this.el.lcdSubtitle.textContent = originParts.join(' • ');

    const badges = [];
    if (this.superMode) {
      badges.push('<span class="badge badge-super">&#9889; SUPER HD 48kHz</span>');
    }
    if (song.isPureSynth || (song.synthCount > 0 && song.sampleCount === 0)) {
      badges.push('<span class="badge badge-synth">Pure Synth</span>');
    } else if (song.sampleCount > 0) {
      badges.push('<span class="badge badge-pcm">Hybrid PCM</span>');
    }
    if ((song.subsongs?.length || 1) > 1) {
      badges.push(`<span class="badge">${song.subsongs.length} Subsongs</span>`);
    }
    if (song.variant && /^0x/i.test(song.variant)) {
      badges.push(`<span class="badge">${escapeHtml(song.variant)}</span>`);
    }
    if (song.usesAdkcon) badges.push('<span class="badge badge-adk">ADKCON AM/FM</span>');
    if (song.missingSamplesCount > 0) {
      badges.push(`<span class="badge badge-warn">${song.missingSamplesCount} Sample fehlt</span>`);
    }
    this.el.lcdBadges.innerHTML = badges.join('');

    const subCount = song.subsongs?.length || 1;
    this.el.subsongBar.hidden = subCount <= 1;
    this.el.subsongReadout.textContent = `${this.currentSubsong + 1} / ${subCount}`;
    this.updateTimerDisplay();
  }

  async exportCurrentWav() {
    if (!this.currentSong) return;
    try {
      this.el.btnExportWav.disabled = true;
      this.showBanner('Rendere Stereo-WAV offline...', 0);
      const modBuf = this.currentModBuffer || (await this.fetchModuleBytes(this.currentSong));
      const sampleMap = this.currentSampleMap.size ? this.currentSampleMap : await this.buildSampleMapForSong(this.currentSong);
      const subInfo = this.getCurrentSubsongInfo();
      const dur = Math.max(10, Math.min(360, Math.ceil(subInfo?.durationSec || this.currentSong.durationSec || 90)));

      const blob = await this.bridge.exportWav(modBuf.slice(0), sampleMap, this.currentSubsong, dur);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const base = this.currentSong.filename.replace(/\.src$/i, '');
      a.download = `${base}_sub${this.currentSubsong + 1}.wav`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      this.showBanner(`WAV exportiert (${formatTime(dur)})`);
    } catch (err) {
      console.error(err);
      this.showBanner(`WAV-Export fehlgeschlagen: ${err.message}`, 5000);
    } finally {
      this.el.btnExportWav.disabled = false;
    }
  }

  async exportCurrentMp3() {
    if (!this.currentSong) return;
    if (window.location.protocol === 'file:') {
      this.showBanner('MP3-Export benötigt den lokalen Server (start_player.bat).', 5000);
      return;
    }
    try {
      if (this.el.btnExportMp3) this.el.btnExportMp3.disabled = true;
      const modeTag = this.superMode ? 'SUPER HD' : 'Amiga Paula';
      this.showBanner(`Rendere 44.1 kHz MP3 (${modeTag})...`, 0);
      const modBuf = this.currentModBuffer || (await this.fetchModuleBytes(this.currentSong));
      const sampleMap = this.currentSampleMap.size ? this.currentSampleMap : await this.buildSampleMapForSong(this.currentSong);
      const subInfo = this.getCurrentSubsongInfo();
      const dur = Math.max(4, Math.min(380, Math.ceil(subInfo?.durationSec || this.currentSong.durationSec || 90)));

      const base = this.currentSong.filename.replace(/\.src$/i, '');
      const subCount = this.currentSong.subsongs?.length || 1;
      const subSuffix = subCount > 1 ? `_sub${String(this.currentSubsong + 1).padStart(2, '0')}` : '';
      const modeSuffix = this.superMode ? '_super' : '';
      const outName = `${base}${subSuffix}${modeSuffix}.mp3`;

      const blob = await this.bridge.exportMp3(modBuf.slice(0), sampleMap, this.currentSubsong, dur, {
        title: subCount > 1 ? `${this.currentSong.title} (Subsong ${this.currentSubsong + 1})` : this.currentSong.title,
        artist: this.currentSong.composer || 'The Sunriders (TSM)',
        album: `SunTronic Amiga Collection (${modeTag} 44.1kHz)`,
        comment: `${this.currentSong.filename} — Amiga 68000 + Paula 8364`,
        filename: outName,
        superMode: this.superMode,
        fadeOutSec: subInfo?.looped ? 1.5 : 0,
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = outName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      this.showBanner(`MP3 exportiert (44.1 kHz / 320k, ${formatTime(dur)})`);
    } catch (err) {
      console.error(err);
      this.showBanner(`MP3-Export fehlgeschlagen: ${err.message}`, 5000);
    } finally {
      if (this.el.btnExportMp3) this.el.btnExportMp3.disabled = false;
    }
  }

  renderInstrumentInspector(song) {
    if (!song) return;
    const chipKb = ((song.chipRamBytes || song.hunk1Size || 0) / 1024).toFixed(1);
    this.el.instrSummary.innerHTML = `
      <div><strong>${song.synthCount || 0}</strong> Synth-Stimmen &bull; <strong>${song.sampleCount || 0}</strong> PCM-Samples &bull; <strong>${chipKb} KB</strong> Chip-RAM</div>
      <div>${song.missingSamplesCount > 0 ? `<span class="badge badge-warn">${song.missingSamplesCount} fehlende Samples</span>` : '<span class="badge badge-ok">Alle Samples verfügbar</span>'}</div>
    `;

    // Synths
    this.synthCardRefs = [];
    if (Array.isArray(song.synths) && song.synths.length > 0) {
      const cardsHtml = song.synths.map((syn, idx) => {
        const modeDesc = SYNTH_MODE_INFO[syn.mode] || syn.modeName || `Mode ${syn.mode}`;
        return `
          <div class="instr-card" data-synth-idx="${idx}">
            <div class="instr-card-head">
              <span class="instr-card-title">Synth #${syn.index ?? idx}</span>
              <span class="mode-badge mode-${syn.mode}" title="${escapeHtml(modeDesc)}">M${syn.mode}: ${escapeHtml(syn.modeName || 'Synth')}</span>
            </div>
            <canvas class="mini-wave-canvas" id="mini-synth-wave-${idx}" width="220" height="36"></canvas>
            <div class="instr-card-meta">
              <span>Wave: ${syn.waveBytes || 32}B</span>
              <span>Vol: ${syn.volLen ?? 0}/${syn.volRep ?? 0}</span>
              <span>Vib: ${syn.vibLen ?? 0} (Spd ${syn.vibSpd ?? 0})</span>
              <span>Mod: ${syn.modLen ?? 0}/${syn.modRep ?? 0}</span>
            </div>
            <div class="instr-live-chs">
              <span class="ch-live-pill" data-ch="0">CH0</span>
              <span class="ch-live-pill" data-ch="1">CH1</span>
              <span class="ch-live-pill" data-ch="2">CH2</span>
              <span class="ch-live-pill" data-ch="3">CH3</span>
            </div>
          </div>
        `;
      }).join('');

      this.el.instrSynthsSection.innerHTML = `
        <h4 class="instr-section-title">Soft-Synth Instrumente (${song.synths.length})</h4>
        <div class="cards-grid">${cardsHtml}</div>
      `;

      song.synths.forEach((syn, idx) => {
        const card = this.el.instrSynthsSection.querySelector(`.instr-card[data-synth-idx="${idx}"]`);
        const canvas = document.getElementById(`mini-synth-wave-${idx}`);
        const chPills = [0, 1, 2, 3].map((c) => card?.querySelector(`.ch-live-pill[data-ch="${c}"]`));
        drawMiniWave(canvas, syn.previewWave, '#4de8e8');
        this.synthCardRefs.push({
          syn,
          card,
          canvas,
          chPills,
          ramAddr: 0x20000 + (syn.tableAddrOffset || 0)
        });
      });
    } else {
      this.el.instrSynthsSection.innerHTML = '';
    }

    // Samples
    this.sampleCardRefs = [];
    if (Array.isArray(song.samples) && song.samples.length > 0) {
      const cardsHtml = song.samples.map((smp, idx) => {
        const badgeCls = smp.status === 'ok' ? 'badge-ok' : smp.status === 'fuzzy' ? 'badge-fuzzy' : 'badge-warn';
        const badgeLabel = smp.status === 'ok' ? 'OK' : smp.status === 'fuzzy' ? '.x Fallback' : 'Fehlt';
        const loopText = smp.looped ? `Loop @${smp.repOffset}+${smp.repLength}` : 'One-Shot';
        return `
          <div class="instr-card" data-sample-idx="${idx}">
            <div class="instr-card-head">
              <span class="instr-card-title" title="${escapeHtml(smp.name)}">${escapeHtml(smp.resolvedFile || smp.name)}</span>
              <span class="badge ${badgeCls}">${badgeLabel}</span>
            </div>
            <canvas class="mini-wave-canvas" id="mini-sample-wave-${idx}" width="220" height="36"></canvas>
            <div class="instr-card-meta">
              <span>${formatBytes(smp.bytes)}</span>
              <span>${escapeHtml(loopText)}</span>
              <span>VolLen: ${smp.volLen ?? 0}</span>
            </div>
            <div class="instr-card-head">
              <span class="muted-note" style="font-size:9.5px">${escapeHtml(smp.name !== smp.resolvedFile && smp.resolvedFile ? `orig: ${smp.name}` : 'PCM 8-Bit')}</span>
              <button type="button" class="amiga-btn btn-xs btn-audition" data-sample-idx="${idx}" ${smp.status === 'missing' ? 'disabled' : ''}>&#9654; Audition</button>
            </div>
          </div>
        `;
      }).join('');

      this.el.instrSamplesSection.innerHTML = `
        <h4 class="instr-section-title">Externe PCM-Samples (${song.samples.length})</h4>
        <div class="cards-grid">${cardsHtml}</div>
      `;

      song.samples.forEach((smp, idx) => {
        const canvas = document.getElementById(`mini-sample-wave-${idx}`);
        const btn = this.el.instrSamplesSection.querySelector(`.btn-audition[data-sample-idx="${idx}"]`);
        this.sampleCardRefs.push({ smp, canvas, btn });

        // Fetch sample waveform asynchronously for preview & audition
        if (smp.status !== 'missing') {
          this.fetchSampleBytes(smp).then((bytes) => {
            if (!bytes) return;
            // Ensure card is still for current song
            if (this.currentSong?.id === song.id) {
              drawMiniWave(canvas, bytes, '#ffcf56');
            }
          });
        }

        if (btn) {
          btn.addEventListener('click', async () => {
            try {
              await this.ensureAudioInit();
              const bytes = await this.fetchSampleBytes(smp);
              if (!bytes) {
                this.showBanner(`Sample nicht gefunden: ${smp.name}`, 3500);
                return;
              }
              this.bridge.auditionSample(bytes, 250);
              this.showBanner(`Audition: ${smp.resolvedFile || smp.name}`);
            } catch (err) {
              this.showBanner(`Audition-Fehler: ${err.message}`, 3500);
            }
          });
        }
      });
    } else {
      this.el.instrSamplesSection.innerHTML = '';
    }
  }

  updateLiveInstrumentHighlights(telemetry) {
    if (!this.synthCardRefs.length) return;
    const channels = telemetry?.channels || [];

    for (const ref of this.synthCardRefs) {
      let triggeredAny = false;
      let activeWave = null;
      for (let ch = 0; ch < 4; ch++) {
        const c = channels[ch];
        const ptr = c?.instPtr || 0;
        // Match absolute RAM address of synth entry (0x20000 + tableAddrOffset)
        const matches = Boolean(
          c && c.dmaOn && c.vol > 0 && ptr &&
          (ptr === ref.ramAddr || (ptr & 0xffff) === (ref.ramAddr & 0xffff))
        );
        if (ref.chPills[ch]) ref.chPills[ch].classList.toggle('lit', matches);
        if (matches) {
          triggeredAny = true;
          if (!activeWave && c.wave) activeWave = c.wave;
        }
      }
      if (ref.card) ref.card.classList.toggle('is-triggered', triggeredAny);
      if (triggeredAny && activeWave && this.activeInfoTab === 'instruments') {
        drawMiniWave(ref.canvas, activeWave, '#58f08c');
      }
    }
  }

  renderBackgroundTab(song) {
    if (!song) return;

    const dupHtml = song.duplicateOf
      ? `<div class="badge badge-fuzzy">Identisches MD5-Duplikat von: <button type="button" class="related-chip" data-jump-file="${escapeHtml(song.duplicateOf)}" style="margin-left:6px">${escapeHtml(song.duplicateOf)}</button></div>`
      : Array.isArray(song.duplicates) && song.duplicates.length > 0
        ? `<div class="badge badge-ok">Originaldatei (weitere Kopien: ${song.duplicates.map((d) => escapeHtml(d)).join(', ')})</div>`
        : '';

    const relatedFiles = Array.isArray(song.related) ? song.related : [];
    const relatedHtml = relatedFiles.length > 0
      ? `<div>
          <h4 class="instr-section-title">Verwandte Versionen / Serie (${relatedFiles.length})</h4>
          <div class="related-chips">
            ${relatedFiles.map((rf) => `<button type="button" class="related-chip" data-jump-file="${escapeHtml(rf)}">${escapeHtml(rf)}</button>`).join('')}
          </div>
        </div>`
      : '';

    const activeChs = [0, 1, 2, 3]
      .filter((ch) => (song.activeChannelsMask ?? 15) & (1 << ch))
      .map((ch) => `CH${ch}`)
      .join(', ') || 'Keine';

    const subsongsHtml = Array.isArray(song.subsongs) && song.subsongs.length > 0
      ? `<div>
          <h4 class="instr-section-title">Subsongs (${song.subsongs.length})</h4>
          <table class="reg-table">
            <thead><tr><th>#</th><th>Ticks</th><th>Dauer</th><th>CIA Hz</th><th>Modus</th><th>ADKCON</th></tr></thead>
            <tbody>
              ${song.subsongs.map((ss, idx) => `
                <tr>
                  <td><button type="button" class="amiga-btn btn-xs" data-jump-subsong="${idx}">#${idx + 1}</button></td>
                  <td>${ss.ticks ?? 0}</td>
                  <td>${formatTime(ss.durationSec)}</td>
                  <td>${(ss.ciaHz || 50).toFixed(1)} Hz</td>
                  <td>${ss.looped ? 'Loop' : 'One-Shot'}</td>
                  <td>${ss.usesAdkcon ? 'AM/FM' : '—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>`
      : '';

    this.el.bgStoryContent.innerHTML = `
      <div class="story-header">
        <div>
          <h3>${escapeHtml(song.title || song.filename)}</h3>
          <div class="muted-note">
            ${escapeHtml(song.composer || 'The Sunriders')}
            ${song.originalWork ? ` &bull; Original: <strong>${escapeHtml(song.originalWork)}</strong> (${escapeHtml(song.originalComposer || '?')})` : ''}
            ${song.year ? ` &bull; ${escapeHtml(song.year)}` : ''}
          </div>
        </div>
        <span class="badge">${escapeHtml((song.category || 'demo').toUpperCase())}</span>
      </div>

      ${dupHtml}

      <p class="story-text">${escapeHtml(song.story || 'Keine historische Beschreibung hinterlegt.')}</p>

      <div class="song-note-card" id="song-note-card">
        <div class="subviz-head">
          <h4 class="instr-section-title" style="margin:0">Persönliche Notiz &amp; Tags (durchsuchbar)</h4>
          <button type="button" class="amiga-btn btn-xs" id="btn-save-song-note">&#128190; Notiz speichern</button>
        </div>
        <textarea id="song-note-input" class="song-note-textarea" placeholder="Eigene Bewertung, Demo-Referenz oder Tags eingeben...">${escapeHtml(this.ux?.getSongNote(song.id) || '')}</textarea>
      </div>

      ${relatedHtml}

      <div>
        <h4 class="instr-section-title">AmigaDOS Hunk &amp; Replay-Technik</h4>
        <div class="tech-grid">
          <div class="tech-kv"><span>Dateiname</span><strong>${escapeHtml(song.filename)}</strong></div>
          <div class="tech-kv"><span>Dateigröße</span><strong>${song.size || 0} Bytes (${formatBytes(song.size)})</strong></div>
          <div class="tech-kv"><span>Hunk 0 (68k Code)</span><strong>${song.hunk0Size || 0} Bytes</strong></div>
          <div class="tech-kv"><span>Hunk 1 (Daten/Chip-RAM)</span><strong>${song.hunk1Size || 0} Bytes</strong></div>
          <div class="tech-kv"><span>Reloc32-Einträge</span><strong>${song.relocCount ?? 0}</strong></div>
          <div class="tech-kv"><span>Replay-Variante</span><strong>${escapeHtml(song.variant || 'Standard')}</strong></div>
          <div class="tech-kv"><span>CIA-A Takt</span><strong>${(song.ciaHz || 50).toFixed(2)} Hz</strong></div>
          <div class="tech-kv"><span>Aktive Paula-Kanäle</span><strong>${activeChs}</strong></div>
          <div class="tech-kv"><span>ADKCON AM/FM</span><strong>${song.usesAdkcon ? 'Ja' : 'Nein'}</strong></div>
          <div class="tech-kv"><span>MD5-Prüfsumme</span><strong>${escapeHtml(song.md5 || '—')}</strong></div>
        </div>
      </div>

      ${subsongsHtml}
    `;

    // Wire clickable related/duplicate chips & subsong jump buttons
    for (const chip of this.el.bgStoryContent.querySelectorAll('[data-jump-file]')) {
      chip.addEventListener('click', () => {
        const target = this.songByFilename.get(chip.dataset.jumpFile.toLowerCase());
        if (target) this.loadAndPlay(target, 0);
      });
    }

    for (const btn of this.el.bgStoryContent.querySelectorAll('[data-jump-subsong]')) {
      btn.addEventListener('click', () => {
        const subIdx = Number(btn.dataset.jumpSubsong);
        this.loadAndPlay(song, subIdx);
      });
    }

    const noteInput = document.getElementById('song-note-input');
    const noteSaveBtn = document.getElementById('btn-save-song-note');
    const saveNote = (notify = false) => {
      if (!noteInput || !this.ux) return;
      this.ux.setSongNote(song.id, noteInput.value);
      this.renderPlaylist();
      if (notify) this.showBanner('Song-Notiz gespeichert');
    };
    noteSaveBtn?.addEventListener('click', () => saveNote(true));
    noteInput?.addEventListener('blur', () => saveNote(false));
  }

  /* ==================== SEEKING ==================== */

  async seekToSeconds(seconds) {
    if (!this.currentSong) return;
    const total = this.getCurrentSubsongInfo()?.durationSec ?? this.currentSong.durationSec ?? 0;
    const clamped = Math.max(0, total > 0 ? Math.min(total, seconds) : seconds);

    if (!this.audioInitialized || !this.currentModBuffer) {
      await this.loadAndPlay(this.currentSong, this.currentSubsong);
    }
    this.elapsedSec = clamped;
    this.updateTimerDisplay();
    this.bridge.seek(clamped);
    if (!this.isPlaying || this.isPaused) {
      this.bridge.play();
      this.isPlaying = true;
      this.isPaused = false;
      this.updateTransportUi();
      this.updateLcd(this.currentSong);
    }
  }

  seekByDelta(deltaSec) {
    const total = this.getCurrentSubsongInfo()?.durationSec ?? this.currentSong?.durationSec ?? 0;
    const next = Math.max(0, total > 0 ? Math.min(total - 0.25, this.elapsedSec + deltaSec) : this.elapsedSec + deltaSec);
    this.seekToSeconds(next);
  }

  /* ==================== 68K ASSEMBLER & TRACKER + EDITOR ==================== */

  updateDefaultSaveName(song) {
    if (!this.el.inputSaveName || !song) return;
    const base = song.filename.replace(/\.src$/i, '');
    this.el.inputSaveName.value = `${base}_edit.src`;
  }

  loadCodeAndTracker(modBuf, subsong = 0) {
    try {
      this.disasmData = disassembleModule(modBuf);
      this.renderAssemblerSections();
      this.renderAssemblerListing();
    } catch (err) {
      if (this.el.asmListing) {
        this.el.asmListing.innerHTML = `<p class="muted-note">Disassembly-Fehler: ${escapeHtml(err.message)}</p>`;
      }
    }

    try {
      this.trackerModel = decodeSunTronicTracker(modBuf, subsong);
      this.trackerPatternIdx = 0;
      this.trackerDirty = false;
      this.trackerUndoStack = [];
      this.trackerRedoStack = [];
      this.trackerPlayingRow = -1;
      this.trackerPlayingPat = -1;
      this.populateTrackerEditorDropdowns();
      this.updateTrackerToolbarState();
      this.renderTrackerView();
    } catch (err) {
      if (this.el.trackerTbody) {
        this.el.trackerTbody.innerHTML = `<tr><td colspan="5" class="muted-note">Tracker-Fehler: ${escapeHtml(err.message)}</td></tr>`;
      }
    }
  }

  renderAssemblerSections() {
    if (!this.el.asmSections || !this.disasmData) return;
    this.el.asmSections.innerHTML = this.disasmData.sections
      .map((s) => `<button type="button" class="amiga-btn btn-xs" data-asm-sec="${escapeHtml(s.id)}">${escapeHtml(s.label.split(' — ')[0])}</button>`)
      .join('');
    for (const btn of this.el.asmSections.querySelectorAll('[data-asm-sec]')) {
      btn.addEventListener('click', () => {
        const el = this.el.asmListing?.querySelector(`[data-sec-id="${btn.dataset.asmSec}"]`);
        if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
    }
  }

  renderAssemblerListing() {
    if (!this.el.asmListing || !this.disasmData) return;
    const q = this.asmQuery;
    const qf = (this.asmQuickFilter || '').toLowerCase();
    const html = [];
    for (const ln of this.disasmData.lines) {
      if (ln.isLabel) {
        if ((q && !ln.mnemonic.toLowerCase().includes(q)) || qf) continue;
        const secAttr = ln.sectionId ? ` data-sec-id="${escapeHtml(ln.sectionId)}"` : '';
        html.push(`<div class="asm-label-line"${secAttr}>${escapeHtml(ln.mnemonic)}</div>`);
        continue;
      }
      if (q || qf) {
        const hay = `${ln.addr} ${ln.rel} ${ln.mnemonic} ${ln.operands} ${ln.comment}`.toLowerCase();
        if (q && !hay.includes(q)) continue;
        if (qf === 'jsr') {
          if (!/\b(jsr|bsr|bra|beq|bne|bpl|bmi|dbf|dbra|jmp)\b/.test(ln.mnemonic.toLowerCase())) continue;
        } else if (qf && !hay.includes(qf)) {
          continue;
        }
      }
      html.push(
        `<div class="asm-line">` +
          `<span class="asm-addr">H${ln.hunk}:${escapeHtml(ln.addr)}</span>` +
          `<span class="asm-rel">${escapeHtml(ln.rel)}</span>` +
          `<span class="asm-hex">${escapeHtml(ln.hex)}</span>` +
          `<span class="asm-mn">${escapeHtml(ln.mnemonic)}</span>` +
          `<span class="asm-op">${escapeHtml(ln.operands)}</span>` +
          `<span class="asm-cmt">${ln.comment ? `; ${escapeHtml(ln.comment)}` : ''}</span>` +
        `</div>`
      );
    }
    this.el.asmListing.innerHTML = html.join('') || '<p class="muted-note">Keine passenden Assembler-Zeilen gefunden.</p>';
  }

  async copyAssemblerToClipboard() {
    if (!this.disasmData) return;
    const text = this.disasmData.lines
      .map((ln) =>
        ln.isLabel
          ? `\n; === ${ln.mnemonic} ===`
          : `H${ln.hunk}:${ln.addr}  ${ln.rel.padEnd(6)} ${ln.hex.padEnd(16)} ${ln.mnemonic.padEnd(10)} ${ln.operands.padEnd(24)} ${ln.comment ? '; ' + ln.comment : ''}`
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      this.showBanner(`68000 Assembler (${this.disasmData.lines.length} Zeilen) kopiert`);
    } catch {
      this.showBanner('Zwischenablage nicht verfügbar', 3000);
    }
  }

  downloadAssemblerFile() {
    if (!this.disasmData || !this.currentSong) return;
    const text = this.disasmData.lines
      .map((ln) =>
        ln.isLabel
          ? `\n; === ${ln.mnemonic} ===`
          : `H${ln.hunk}:${ln.addr}  ${ln.rel.padEnd(6)} ${ln.hex.padEnd(16)} ${ln.mnemonic.padEnd(10)} ${ln.operands.padEnd(24)} ${ln.comment ? '; ' + ln.comment : ''}`
      )
      .join('\n');
    const base = this.currentSong.filename.replace(/\.src$/i, '');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    this.pro?.downloadBlob(`${base}_68k.asm`, blob);
    this.showBanner(`Assembler-Code gespeichert (${base}_68k.asm)`);
  }

  preloadNextTrack() {
    if (window.location.protocol === 'file:') return;
    const list = this.filteredSongs.length > 0 ? this.filteredSongs : this.songs;
    if (!list.length || !this.currentSong) return;
    const idx = list.findIndex((s) => s.id === this.currentSong.id);
    const next = idx >= 0 ? list[(idx + 1) % list.length] : null;
    if (!next || next.id === this.currentSong.id) return;
    if (!this.moduleCache.has(next.filename.toLowerCase())) {
      this.fetchModuleBytes(next).catch(() => {});
    }
  }

  populateTrackerEditorDropdowns() {
    if (!this.trackerModel) return;
    if (this.el.editNote) {
      this.el.editNote.innerHTML =
        `<option value="">--- (Note)</option>` +
        NOTE_NAMES.map((nm, idx) => `<option value="${idx}">${nm}</option>`).join('');
    }
    if (this.el.editInst) {
      const synOpts = this.trackerModel.synths
        .map((s) => `<option value="${s.instByte}">${s.code} (${escapeHtml(s.modeName)})</option>`)
        .join('');
      const smpOpts = this.trackerModel.samples
        .map((s) => `<option value="${s.instByte}">${s.code} (${escapeHtml(s.name)})</option>`)
        .join('');
      this.el.editInst.innerHTML = `<option value="">-- (Instr)</option>${synOpts}${smpOpts}`;
    }
    if (this.el.editEff) {
      const effOpts = Object.entries(EFFECT_DEFS)
        .map(([cmd, def]) => `<option value="${cmd}">${def.code} ($${Number(cmd).toString(16).toUpperCase()} - ${escapeHtml(def.desc)})</option>`)
        .join('');
      this.el.editEff.innerHTML = `<option value="">--- (Effekt)</option>${effOpts}`;
    }
  }

  updateTrackerToolbarState() {
    const hasModel = Boolean(this.trackerModel && this.trackerModel.patterns.length > 0);
    if (this.el.btnTrackerEdit) {
      this.el.btnTrackerEdit.classList.toggle('active', this.trackerEditMode);
      this.el.btnTrackerEdit.setAttribute('aria-pressed', String(this.trackerEditMode));
    }
    if (this.el.trackerEditorBar) {
      this.el.trackerEditorBar.hidden = !(this.trackerEditMode && hasModel);
    }
    const enableEditActions = hasModel && this.trackerDirty;
    if (this.el.btnTrackerApply) this.el.btnTrackerApply.disabled = !enableEditActions;
    if (this.el.btnTrackerSave) this.el.btnTrackerSave.disabled = !hasModel;
    if (this.el.btnTrackerDownload) this.el.btnTrackerDownload.disabled = !hasModel;
    if (this.el.btnTrackerMidi) this.el.btnTrackerMidi.disabled = !hasModel;
    if (this.el.btnTrackerReset) this.el.btnTrackerReset.disabled = !enableEditActions;
    if (this.el.btnTrackerUndo) this.el.btnTrackerUndo.disabled = !(hasModel && this.trackerUndoStack.length > 0);
    if (this.el.btnTrackerRedo) this.el.btnTrackerRedo.disabled = !(hasModel && this.trackerRedoStack.length > 0);
    if (this.el.btnPatTrDown) this.el.btnPatTrDown.disabled = !(hasModel && this.trackerEditMode);
    if (this.el.btnPatTrUp) this.el.btnPatTrUp.disabled = !(hasModel && this.trackerEditMode);
  }

  snapshotTrackerState() {
    if (!this.trackerModel) return null;
    return JSON.stringify({
      patterns: this.trackerModel.patterns,
      tracks: this.trackerModel.tracks,
      dirty: this.trackerDirty,
    });
  }

  pushTrackerUndo() {
    const snap = this.snapshotTrackerState();
    if (!snap) return;
    this.trackerUndoStack.push(snap);
    if (this.trackerUndoStack.length > 40) this.trackerUndoStack.shift();
    this.trackerRedoStack = [];
  }

  restoreTrackerSnapshot(snapStr) {
    if (!snapStr || !this.trackerModel) return;
    const parsed = JSON.parse(snapStr);
    this.trackerModel.patterns = parsed.patterns;
    this.trackerModel.tracks = parsed.tracks;
    this.trackerDirty = Boolean(parsed.dirty);
    this.syncEditorBarFromCell();
    this.updateTrackerToolbarState();
    this.renderTrackerView();
  }

  undoTracker() {
    if (!this.trackerUndoStack.length) return;
    const cur = this.snapshotTrackerState();
    if (cur) this.trackerRedoStack.push(cur);
    this.restoreTrackerSnapshot(this.trackerUndoStack.pop());
    this.showBanner('Tracker-Änderung rückgängig gemacht');
  }

  redoTracker() {
    if (!this.trackerRedoStack.length) return;
    const cur = this.snapshotTrackerState();
    if (cur) this.trackerUndoStack.push(cur);
    this.restoreTrackerSnapshot(this.trackerRedoStack.pop());
    this.showBanner('Tracker-Änderung wiederhergestellt');
  }

  transposeCurrentPattern(deltaSemi) {
    if (!this.trackerModel) return;
    const pat = this.trackerModel.patterns[this.trackerPatternIdx];
    if (!pat) return;
    this.pushTrackerUndo();
    const touched = new Set();
    for (let ch = 0; ch < 4; ch++) {
      const ptr = pat.ptrs[ch];
      if (touched.has(ptr)) continue;
      touched.add(ptr);
      const tr = this.trackerModel.tracks[ptr];
      if (!tr?.rows) continue;
      for (const cell of tr.rows) {
        if (cell.noteRaw !== null && cell.noteRaw !== undefined) {
          cell.noteRaw = Math.max(0, Math.min(71, cell.noteRaw + deltaSemi));
        }
      }
      tr.dirty = true;
    }
    this.trackerDirty = true;
    this.syncEditorBarFromCell();
    this.updateTrackerToolbarState();
    this.renderTrackerView();
    this.showBanner(`Pattern #${this.trackerPatternIdx + 1} um ${deltaSemi > 0 ? '+' : ''}${deltaSemi} HT transponiert`);
  }

  exportCurrentTrackerMidi() {
    if (!this.trackerModel || !this.currentSong) return;
    try {
      const midiBytes = exportTrackerToMidi(this.trackerModel, this.currentSong.title || this.currentSong.filename);
      const base = this.currentSong.filename.replace(/\.src$/i, '');
      const blob = new Blob([midiBytes], { type: 'audio/midi' });
      this.pro?.downloadBlob(`${base}.mid`, blob);
      this.showBanner(`MIDI exportiert: ${base}.mid (${midiBytes.length} Bytes)`);
    } catch (err) {
      this.showBanner(`MIDI-Fehler: ${err.message}`, 4000);
    }
  }

  stepTrackerPattern(delta) {
    if (!this.trackerModel || !this.trackerModel.patterns.length) return;
    const len = this.trackerModel.patterns.length;
    this.trackerPatternIdx = (this.trackerPatternIdx + delta + len) % len;
    this.renderTrackerView();
  }

  toggleTrackerEditMode() {
    this.trackerEditMode = !this.trackerEditMode;
    this.updateTrackerToolbarState();
    this.syncEditorBarFromCell();
    this.renderTrackerView();
  }

  selectTrackerCell(row, ch) {
    this.trackerSelectedCell = { row, ch };
    this.syncEditorBarFromCell();
    this.renderTrackerView();
  }

  syncEditorBarFromCell() {
    if (!this.trackerModel || !this.el.editorCellLabel) return;
    const pat = this.trackerModel.patterns[this.trackerPatternIdx];
    if (!pat) return;
    const { row, ch } = this.trackerSelectedCell;
    const tr = this.trackerModel.tracks[pat.ptrs[ch]];
    const cell = tr?.rows?.[row];
    this.el.editorCellLabel.textContent = `Zelle: R${String(row).padStart(2, '0')} CH${ch}`;
    if (this.el.editNote) {
      this.el.editNote.value = cell && cell.noteRaw !== null && cell.noteRaw !== undefined ? String(cell.noteRaw) : '';
    }
    if (this.el.editInst) {
      this.el.editInst.value = cell && cell.instByte ? String(cell.instByte) : '';
    }
    const eff = cell?.effects?.[0];
    if (this.el.editEff) {
      this.el.editEff.value = eff ? String(eff.cmd) : '';
    }
    if (this.el.editEffArg) {
      this.el.editEffArg.value = eff && eff.argBytes?.length
        ? eff.argBytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('')
        : '';
    }
  }

  applyCellEditorValues() {
    if (!this.trackerModel) return;
    const pat = this.trackerModel.patterns[this.trackerPatternIdx];
    if (!pat) return;
    const { row, ch } = this.trackerSelectedCell;
    const tr = this.trackerModel.tracks[pat.ptrs[ch]];
    if (!tr || !tr.rows[row]) return;
    this.pushTrackerUndo();

    const noteVal = this.el.editNote?.value ?? '';
    const instVal = this.el.editInst?.value ?? '';
    const effVal = this.el.editEff?.value ?? '';
    const argHex = (this.el.editEffArg?.value || '0').replace(/[^0-9a-fA-F]/g, '');

    tr.rows[row].noteRaw = noteVal === '' ? null : Number(noteVal);
    tr.rows[row].instByte = instVal === '' ? null : Number(instVal);

    if (effVal !== '') {
      const cmd = Number(effVal);
      const def = EFFECT_DEFS[cmd];
      const need = def ? def.args : 0;
      const argNum = parseInt(argHex || '0', 16) || 0;
      const argBytes = [];
      if (need === 1) argBytes.push(argNum & 0xff);
      else if (need === 2) {
        argBytes.push((argNum >>> 8) & 0xff, argNum & 0xff);
      }
      tr.rows[row].effects = [{ cmd, argBytes }];
    } else {
      tr.rows[row].effects = [];
    }

    tr.dirty = true;
    this.trackerDirty = true;
    this.updateTrackerToolbarState();
    this.renderTrackerView();
  }

  clearSelectedTrackerCell() {
    if (!this.trackerModel) return;
    const pat = this.trackerModel.patterns[this.trackerPatternIdx];
    const tr = pat && this.trackerModel.tracks[pat.ptrs[this.trackerSelectedCell.ch]];
    const cell = tr?.rows?.[this.trackerSelectedCell.row];
    if (!cell) return;
    this.pushTrackerUndo();
    cell.noteRaw = null;
    cell.instByte = null;
    cell.effects = [];
    tr.dirty = true;
    this.trackerDirty = true;
    this.syncEditorBarFromCell();
    this.updateTrackerToolbarState();
    this.renderTrackerView();
  }

  renderTrackerView() {
    if (!this.el.trackerTbody || !this.trackerModel) return;
    const pats = this.trackerModel.patterns;
    const pat = pats[this.trackerPatternIdx];
    if (this.el.trackerPatReadout) {
      this.el.trackerPatReadout.textContent = pat
        ? `PAT ${String(this.trackerPatternIdx + 1).padStart(2, '0')} / ${String(pats.length).padStart(2, '0')}`
        : 'PAT 00 / 00';
    }
    if (!pat) {
      this.el.trackerTbody.innerHTML = '<tr><td colspan="5" class="muted-note">Keine Pattern gefunden.</td></tr>';
      return;
    }

    // Transpose bar
    if (this.el.trackerTransBar) {
      this.el.trackerTransBar.innerHTML = `<span>Transpose (Halbtöne):</span>` + pat.trans.map((tv, ch) => {
        if (this.trackerEditMode) {
          return `<label class="trans-chip">CH${ch} <input type="number" min="-36" max="36" value="${tv}" data-trans-ch="${ch}" /></label>`;
        }
        return `<span class="trans-chip">CH${ch}: <strong>${tv >= 0 ? '+' + tv : tv}</strong></span>`;
      }).join('');
      if (this.trackerEditMode) {
        for (const inp of this.el.trackerTransBar.querySelectorAll('input[data-trans-ch]')) {
          inp.addEventListener('change', (e) => {
            const c = Number(inp.dataset.transCh);
            pat.trans[c] = Math.max(-36, Math.min(36, Number(e.target.value) || 0));
            this.trackerDirty = true;
            this.updateTrackerToolbarState();
          });
        }
      }
    }

    const chTracks = [0, 1, 2, 3].map((ch) => this.trackerModel.tracks[pat.ptrs[ch]]);
    const maxRows = Math.max(16, ...chTracks.map((t) => t?.rows?.length || 0));
    const isPlayingThisPat = this.isPlaying && !this.isPaused && this.trackerPlayingPat === this.trackerPatternIdx;

    const synthLookup = new Map(this.trackerModel.synths.map((s) => [s.instByte, s]));
    const smpLookup = new Map(this.trackerModel.samples.map((s) => [s.instByte, s]));

    const html = [];
    for (let r = 0; r < maxRows; r++) {
      const rowCls = isPlayingThisPat && this.trackerPlayingRow === r ? 'is-playing-row' : '';
      const cells = [0, 1, 2, 3].map((ch) => {
        const cell = chTracks[ch]?.rows?.[r];
        const noteStr = cell && cell.noteRaw !== null && cell.noteRaw !== undefined ? NOTE_NAMES[cell.noteRaw] || '---' : '---';
        const instStr = cell && cell.instByte ? formatInstrumentCode(cell.instByte) : '--';
        const effStr = cell?.effects?.length ? cell.effects.map(formatEffectShort).join(' ') : '...';

        let instTitle = '';
        if (cell?.instByte) {
          const syn = synthLookup.get(cell.instByte);
          const smp = smpLookup.get(cell.instByte);
          instTitle = syn ? `Synth #${syn.index}: ${syn.modeName}` : smp ? `Sample #${smp.index}: ${smp.name}` : '';
        }

        const sel = this.trackerEditMode && this.trackerSelectedCell.row === r && this.trackerSelectedCell.ch === ch ? 'is-selected' : '';
        return (
          `<td class="trk-cell ${sel}" data-row="${r}" data-ch="${ch}" title="${escapeHtml(instTitle)}">` +
            `<span class="trk-note ${noteStr === '---' ? 'empty' : ''}">${noteStr}</span>` +
            `<span class="trk-inst ${instStr === '--' ? 'empty' : ''}">${instStr}</span>` +
            `<span class="trk-eff ${effStr === '...' ? 'empty' : ''}">${escapeHtml(effStr)}</span>` +
          `</td>`
        );
      }).join('');
      html.push(`<tr class="${rowCls}" data-trk-row="${r}"><td class="trk-row-col">${String(r).padStart(2, '0')}</td>${cells}</tr>`);
    }
    this.el.trackerTbody.innerHTML = html.join('');
  }

  syncTrackerPlayhead(telemetry) {
    if (!this.trackerModel || !telemetry?.channels?.[0]) return;
    const patPos = telemetry.channels[0].patternPos || 0;
    const row = telemetry.channels[0].row || 0;
    const patsLen = this.trackerModel.patterns.length;
    if (patsLen === 0) return;

    const safePat = patPos % patsLen;
    if (safePat === this.trackerPlayingPat && row === this.trackerPlayingRow) return;
    this.trackerPlayingPat = safePat;
    this.trackerPlayingRow = row;

    if (this.activeInfoTab !== 'tracker') return;
    const follow = this.el.chkTrackerFollow?.checked;
    if (follow && safePat !== this.trackerPatternIdx) {
      this.trackerPatternIdx = safePat;
      this.renderTrackerView();
    } else if (safePat === this.trackerPatternIdx) {
      const prev = this.el.trackerTbody?.querySelector('tr.is-playing-row');
      if (prev) prev.classList.remove('is-playing-row');
      const next = this.el.trackerTbody?.querySelector(`tr[data-trk-row="${row}"]`);
      if (next) next.classList.add('is-playing-row');
    }
  }

  async applyTrackerLive() {
    if (!this.currentModBuffer || !this.trackerModel || !this.currentSong) return;
    try {
      const editedBuf = encodeEditedSunTronicModule(this.currentModBuffer, this.trackerModel);
      this.currentModBuffer = editedBuf;
      this.trackerDirty = false;
      await this.ensureAudioInit();
      const sampleMap = this.currentSampleMap.size ? this.currentSampleMap : await this.buildSampleMapForSong(this.currentSong);
      await this.bridge.loadSong(editedBuf.slice(0), sampleMap, this.currentSubsong);
      this.bridge.play();
      this.isPlaying = true;
      this.isPaused = false;
      this.elapsedSec = 0;
      this.updateTransportUi();
      this.updateLcd(this.currentSong);
      this.updateTrackerToolbarState();
      this.showBanner('Tracker-Änderungen live in 68k-Engine übernommen');
    } catch (err) {
      console.error(err);
      this.showBanner(`Live-Apply Fehler: ${err.message}`, 4000);
    }
  }

  async saveEditedModuleToServer() {
    if (!this.currentModBuffer || !this.trackerModel || !this.currentSong) return;
    if (window.location.protocol === 'file:') {
      this.downloadEditedModule();
      return;
    }
    try {
      const editedBuf = encodeEditedSunTronicModule(this.currentModBuffer, this.trackerModel);
      this.currentModBuffer = editedBuf;
      this.trackerDirty = false;
      const fname = (this.el.inputSaveName?.value || `${this.currentSong.filename.replace(/\.src$/i, '')}_edit.src`).trim();
      const res = await fetch(`/api/save-module?filename=${encodeURIComponent(fname)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: editedBuf,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      this.updateTrackerToolbarState();
      await this.scanServerForAdditions();
      this.showBanner(`Gespeichert: ${json.filename} (${formatBytes(json.bytes)})`);
    } catch (err) {
      console.error(err);
      this.showBanner(`Speichern fehlgeschlagen: ${err.message}`, 5000);
    }
  }

  downloadEditedModule() {
    if (!this.currentModBuffer || !this.trackerModel || !this.currentSong) return;
    const editedBuf = encodeEditedSunTronicModule(this.currentModBuffer, this.trackerModel);
    this.currentModBuffer = editedBuf;
    this.trackerDirty = false;
    this.updateTrackerToolbarState();
    const fname = (this.el.inputSaveName?.value || `${this.currentSong.filename.replace(/\.src$/i, '')}_edit.src`).trim();
    const blob = new Blob([editedBuf], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    this.showBanner(`Modul heruntergeladen: ${fname}`);
  }

  async resetTrackerEdits() {
    if (!this.currentSong) return;
    this.moduleCache.delete(this.currentSong.filename.toLowerCase());
    const fresh = await this.fetchModuleBytes(this.currentSong);
    this.currentModBuffer = fresh;
    this.loadCodeAndTracker(fresh, this.currentSubsong);
    this.showBanner('Original-Pattern wiederhergestellt');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__suntronicApp = new SunTronicApp();
});

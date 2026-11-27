// SunTronic Responsive & Touch/Mouse Interactive Layout Resizer

const LAYOUT_STORAGE_KEY = 'suntronic_layout_v1';

const CANVAS_IDS = [
  'canvas-scope-0',
  'canvas-scope-1',
  'canvas-scope-2',
  'canvas-scope-3',
  'canvas-spectrum',
  'canvas-vu',
  'canvas-stereo-crt',
  'canvas-lissajous',
  'canvas-piano',
  'canvas-matrix',
  'canvas-amiga-fx',
];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function loadSavedLayout() {
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch {
    return {};
  }
}

export class SunTronicLayoutResizer {
  constructor(app) {
    this.app = app;
    this.shell = document.querySelector('.app-shell');
    this.deckEl = document.querySelector('.hardware-deck');
    this.deckMainRow = document.querySelector('.deck-main-row');
    this.workspaceEl = document.querySelector('.workspace');
    this.playlistEl = document.querySelector('.pane-playlist');
    this.paneRightEl = document.querySelector('.pane-right');
    this.vizDeckEl = document.querySelector('.viz-deck');
    this.infoDeckEl = document.querySelector('.info-deck');

    this.handles = {
      deck: document.getElementById('resizer-deck'),
      top: document.getElementById('resizer-top'),
      main: document.getElementById('resizer-main'),
      right: document.getElementById('resizer-right'),
      infoBottom: document.getElementById('resizer-info-bottom'),
    };
    this.btnReset = document.getElementById('btn-reset-layout');

    this.state = loadSavedLayout();
    this.activeDrag = null;
    this._syncRaf = 0;

    this.bindHandles();
    this.applyAll();
    this.setupObservers();
  }

  isMobileStacked() {
    return window.innerWidth <= 1024;
  }

  getMaxVizHeight() {
    if (this.isMobileStacked()) return 1200;
    const prH = this.paneRightEl?.clientHeight || 560;
    return Math.max(200, Math.round(prH * 0.72));
  }

  saveState() {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota errors
    }
  }

  setCssVar(name, val) {
    const root = document.documentElement;
    if (val === null || val === undefined || val === '') {
      root.style.removeProperty(name);
    } else {
      root.style.setProperty(name, String(val));
    }
  }

  applyAll() {
    const vw = window.innerWidth || 1440;
    const vh = window.innerHeight || 900;

    // 1. Header deck LCD split (desktop > 980px)
    if (vw > 980 && typeof this.state.deckLcdPct === 'number') {
      const pct = clamp(this.state.deckLcdPct, 32, 72);
      this.setCssVar('--deck-lcd-pct', `${pct.toFixed(1)}%`);
    } else {
      this.setCssVar('--deck-lcd-pct', null);
    }

    // 2. Top hardware deck height
    if (typeof this.state.topHeight === 'number') {
      const maxTop = Math.max(120, Math.round(vh * 0.45));
      const h = clamp(this.state.topHeight, 108, maxTop);
      this.setCssVar('--top-deck-height', `${h}px`);
    } else {
      this.setCssVar('--top-deck-height', null);
    }

    // 3. Main split: playlist width on desktop OR playlist height on tablet/mobile
    if (!this.isMobileStacked()) {
      this.setCssVar('--playlist-height', null);
      if (typeof this.state.playlistWidth === 'number') {
        const wsW = this.workspaceEl?.clientWidth || vw - 16;
        const maxW = Math.max(260, Math.round(wsW * 0.72));
        const w = clamp(this.state.playlistWidth, 240, maxW);
        this.setCssVar('--playlist-width', `${w}px`);
      } else {
        this.setCssVar('--playlist-width', null);
      }
      if (this.handles.main) {
        this.handles.main.setAttribute('aria-orientation', 'vertical');
      }
    } else {
      this.setCssVar('--playlist-width', null);
      if (typeof this.state.playlistHeight === 'number') {
        const maxPh = Math.max(220, Math.round(vh * 0.75));
        const h = clamp(this.state.playlistHeight, 170, maxPh);
        this.setCssVar('--playlist-height', `${h}px`);
      } else {
        this.setCssVar('--playlist-height', null);
      }
      if (this.handles.main) {
        this.handles.main.setAttribute('aria-orientation', 'horizontal');
      }
    }

    // 4. Visualizer deck height inside pane-right
    if (typeof this.state.vizHeight === 'number') {
      const h = clamp(this.state.vizHeight, 160, this.getMaxVizHeight());
      this.setCssVar('--viz-height', `${h}px`);
    } else {
      this.setCssVar('--viz-height', null);
    }

    // 5. Inspector height on mobile/tablet bottom grip
    if (this.isMobileStacked() && typeof this.state.infoHeight === 'number') {
      const maxInfo = Math.max(280, Math.round(vh * 0.85));
      const h = clamp(this.state.infoHeight, 220, maxInfo);
      this.setCssVar('--info-height', `${h}px`);
    } else {
      this.setCssVar('--info-height', null);
    }

    this.scheduleCanvasSync();
  }

  resetSection(kind) {
    if (kind === 'deck') delete this.state.deckLcdPct;
    else if (kind === 'top') delete this.state.topHeight;
    else if (kind === 'main') {
      if (this.isMobileStacked()) delete this.state.playlistHeight;
      else delete this.state.playlistWidth;
    } else if (kind === 'right') delete this.state.vizHeight;
    else if (kind === 'infoBottom') delete this.state.infoHeight;
    this.saveState();
    this.applyAll();
  }

  resetAll() {
    this.state = {};
    try {
      localStorage.removeItem(LAYOUT_STORAGE_KEY);
    } catch {
      // ignore
    }
    const defaults = {
      'canvas-scope-0': 68,
      'canvas-scope-1': 68,
      'canvas-scope-2': 68,
      'canvas-scope-3': 68,
      'canvas-spectrum': 76,
      'canvas-vu': 76,
      'canvas-stereo-crt': 196,
      'canvas-lissajous': 196,
      'canvas-piano': 114,
      'canvas-matrix': 82,
      'canvas-amiga-fx': 214,
    };
    for (const [id, defH] of Object.entries(defaults)) {
      const el = document.getElementById(id);
      if (el) el.height = defH;
    }
    this.applyAll();
    this.app?.showBanner?.('Layout auf Standard zurückgesetzt');
  }

  bindHandles() {
    this.btnReset?.addEventListener('click', () => this.resetAll());

    const bindOne = (key, el) => {
      if (!el) return;

      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        this.startDrag(key, el, e);
      });

      el.addEventListener('dblclick', () => {
        this.resetSection(key);
        this.app?.showBanner?.('Bereichsgröße zurückgesetzt');
      });

      el.addEventListener('keydown', (e) => {
        this.handleKeyAdjust(key, e);
      });
    };

    bindOne('deck', this.handles.deck);
    bindOne('top', this.handles.top);
    bindOne('main', this.handles.main);
    bindOne('right', this.handles.right);
    bindOne('infoBottom', this.handles.infoBottom);
  }

  getAxisFor(key) {
    if (key === 'deck') return 'x';
    if (key === 'main') return this.isMobileStacked() ? 'y' : 'x';
    return 'y';
  }

  startDrag(key, handleEl, startEvent) {
    const axis = this.getAxisFor(key);
    const startX = startEvent.clientX;
    const startY = startEvent.clientY;

    const deckRect = this.deckEl?.getBoundingClientRect();
    const deckRowRect = this.deckMainRow?.getBoundingClientRect();
    const lcdRect = document.querySelector('.lcd-screen')?.getBoundingClientRect();
    const playlistRect = this.playlistEl?.getBoundingClientRect();
    const vizRect = this.vizDeckEl?.getBoundingClientRect();
    const infoRect = this.infoDeckEl?.getBoundingClientRect();

    const initialDeckPct =
      deckRowRect && deckRowRect.width > 0 && lcdRect
        ? (lcdRect.width / deckRowRect.width) * 100
        : (this.state.deckLcdPct ?? 56);

    const initialVal = {
      deckPct: initialDeckPct,
      deckRowWidth: deckRowRect?.width || window.innerWidth,
      topHeight: deckRect?.height || 130,
      playlistWidth: playlistRect?.width || 500,
      playlistHeight: playlistRect?.height || 340,
      vizHeight: vizRect?.height || 260,
      infoHeight: infoRect?.height || 360,
    };

    try {
      handleEl.setPointerCapture(startEvent.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }

    handleEl.classList.add('is-active');
    document.body.classList.add('is-resizing');
    document.body.setAttribute('data-resize-axis', axis);

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (key === 'deck') {
        const deltaPct = (dx / Math.max(300, initialVal.deckRowWidth)) * 100;
        this.state.deckLcdPct = clamp(initialVal.deckPct + deltaPct, 32, 72);
      } else if (key === 'top') {
        const maxTop = Math.max(120, Math.round(window.innerHeight * 0.45));
        this.state.topHeight = clamp(Math.round(initialVal.topHeight + dy), 108, maxTop);
      } else if (key === 'main') {
        if (this.isMobileStacked()) {
          const maxPh = Math.max(220, Math.round(window.innerHeight * 0.75));
          this.state.playlistHeight = clamp(Math.round(initialVal.playlistHeight + dy), 170, maxPh);
        } else {
          const wsW = this.workspaceEl?.clientWidth || window.innerWidth - 16;
          const maxPw = Math.max(260, Math.round(wsW * 0.72));
          this.state.playlistWidth = clamp(Math.round(initialVal.playlistWidth + dx), 240, maxPw);
        }
      } else if (key === 'right') {
        this.state.vizHeight = clamp(Math.round(initialVal.vizHeight + dy), 160, this.getMaxVizHeight());
      } else if (key === 'infoBottom') {
        const maxInfo = Math.max(280, Math.round(window.innerHeight * 0.85));
        this.state.infoHeight = clamp(Math.round(initialVal.infoHeight + dy), 220, maxInfo);
      }
      this.applyAll();
    };

    const stopDrag = () => {
      handleEl.classList.remove('is-active');
      document.body.classList.remove('is-resizing');
      document.body.removeAttribute('data-resize-axis');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
      this.saveState();
      this.scheduleCanvasSync();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
  }

  handleKeyAdjust(key, e) {
    const axis = this.getAxisFor(key);
    if (e.key === 'Enter' || e.key === '0') {
      e.preventDefault();
      this.resetSection(key);
      return;
    }

    let step = 0;
    if (axis === 'x') {
      if (e.key === 'ArrowLeft') step = -24;
      else if (e.key === 'ArrowRight') step = 24;
    } else {
      if (e.key === 'ArrowUp') step = -24;
      else if (e.key === 'ArrowDown') step = 24;
    }
    if (!step) return;
    e.preventDefault();

    if (key === 'deck') {
      const cur = this.state.deckLcdPct ?? 56;
      this.state.deckLcdPct = clamp(cur + (step > 0 ? 3 : -3), 32, 72);
    } else if (key === 'top') {
      const cur = this.state.topHeight ?? (this.deckEl?.getBoundingClientRect().height || 130);
      this.state.topHeight = clamp(Math.round(cur + step), 108, Math.round(window.innerHeight * 0.45));
    } else if (key === 'main') {
      if (this.isMobileStacked()) {
        const cur = this.state.playlistHeight ?? (this.playlistEl?.getBoundingClientRect().height || 340);
        this.state.playlistHeight = clamp(Math.round(cur + step), 170, Math.round(window.innerHeight * 0.75));
      } else {
        const cur = this.state.playlistWidth ?? (this.playlistEl?.getBoundingClientRect().width || 500);
        const wsW = this.workspaceEl?.clientWidth || window.innerWidth - 16;
        this.state.playlistWidth = clamp(Math.round(cur + step), 240, Math.round(wsW * 0.72));
      }
    } else if (key === 'right') {
      const cur = this.state.vizHeight ?? (this.vizDeckEl?.getBoundingClientRect().height || 260);
      this.state.vizHeight = clamp(Math.round(cur + step), 160, this.getMaxVizHeight());
    } else if (key === 'infoBottom') {
      const cur = this.state.infoHeight ?? (this.infoDeckEl?.getBoundingClientRect().height || 360);
      this.state.infoHeight = clamp(Math.round(cur + step), 220, Math.round(window.innerHeight * 0.85));
    }
    this.saveState();
    this.applyAll();
  }

  setupObservers() {
    window.addEventListener('resize', () => {
      this.applyAll();
    });

    if (typeof ResizeObserver === 'function' && this.vizDeckEl) {
      this._ro = new ResizeObserver(() => {
        this.scheduleCanvasSync();
      });
      this._ro.observe(this.vizDeckEl);
    }
  }

  scheduleCanvasSync() {
    if (this._syncRaf) return;
    this._syncRaf = requestAnimationFrame(() => {
      this._syncRaf = 0;
      this.syncCanvasSizes();
    });
  }

  syncCanvasSizes() {
    let changed = false;
    for (const id of CANVAS_IDS) {
      const canvas = document.getElementById(id);
      if (!canvas) continue;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const targetW = Math.max(96, Math.round(rect.width));
      const targetH = Math.max(44, Math.round(rect.height));
      if (Math.abs(canvas.width - targetW) >= 2 || Math.abs(canvas.height - targetH) >= 2) {
        canvas.width = targetW;
        canvas.height = targetH;
        changed = true;
      }
    }
    if (changed && this.app?.visualizer) {
      this.app.visualizer.render(this.app.visualizer.lastTelemetry);
    }
  }
}

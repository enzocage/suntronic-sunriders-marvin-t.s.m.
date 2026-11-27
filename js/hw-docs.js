// SunTronic Hardware Documentation Deck — Motorola MC68000 & MOS 8364 Paula

import { periodToNote } from './visualizers.js';

const HW_IMAGES = {
  mobo: {
    src: './assets/hw/amiga500_motherboard_hero.jpg',
    title: 'Commodore Amiga 500 Rev 6A — Mainboard-Architektur',
    caption: '64-Pin MC68000 CPU, PLCC Fat Agnus (DMA-Arbiter), Denise (Video) und MOS 8364 Paula (4x Audio + DF0:/UART/IRQ) teilen sich denselben Chip-RAM-Bus.',
  },
  studio: {
    src: './assets/hw/amiga_studio_workstation_art.jpg',
    title: '1988 Amiga 500 Demoszene-Soundstudio',
    caption: 'Typisches Amiga-500-Setup der Sunriders-Ära mit Commodore-1084S-Monitor, Disketten-Laufwerk DF0: und 4-Kanal-Stereo-Abhöre.',
  },
  cpuChip: {
    src: './assets/hw/mc68000_chip_closeup.jpg',
    title: 'Motorola MC68000P8 (64-Pin DIP)',
    caption: '16/32-Bit-CISC-Prozessor mit 7,09379 MHz PAL-Takt, Big-Endian-Speichermodell und linearem 24-Bit-Adressraum (16 MB).',
  },
  cpuDie: {
    src: './assets/hw/m68k_silicon_die_art.jpg',
    title: 'Silizium-Die-Mikrostruktur des 68000',
    caption: 'Ca. 68.000 Transistoren aufgeteilt in 16/32-Bit-Daten-/Adressregisterbank, Dual-ALU, Bus-Control und Mikrocode-ROM.',
  },
  paulaChip: {
    src: './assets/hw/paula_8364_chip_closeup.jpg',
    title: 'MOS 8364 „Paula“ Sound- & I/O-Chip (48-Pin DIP)',
    caption: 'Herzstück der Amiga-Klangerzeugung: 4 unabhängige 8-Bit-DMA-Kanäle mit hardwareseitigem L-R-R-L Stereo-Panning.',
  },
  paulaPipe: {
    src: './assets/hw/paula_audio_pipeline_art.jpg',
    title: '4-Kanal-DMA → DAC → Analogfilter Audio-Pipeline',
    caption: 'Datenfluss vom Chip-RAM über 16-Bit-Word-FIFOs in 8-Bit-PCM-DACs, 6-Bit-PWM-Lautstärke und den schaltbaren 3,3-kHz-LED-Tiefpass.',
  },
  marvinTsm: {
    src: './marvin%26tsm.png',
    title: 'Marvin the Sunrider & T.S.M. — The Sunriders',
    caption: 'Originales Schwarzweiß-Archivporträt von Marvin the Sunrider und T.S.M. (Felix Vincent Enzio Schmidt / Enzo Cage) — kreativer Kern hinter The Sunriders und dem SunTronic-Amiga-Musikarchiv (1987–1992).',
  },
  suntronicLogo: {
    src: './assets/suntronic-logo.jpg',
    title: 'Original SunTronic Logo — The Sunriders (1988)',
    caption: 'Authentisches Amiga-500-Chrome-/Kupfer-Logo des SunTronic-Soundsystems von The Sunriders (T.S.M., Holger Benl & Marvin the Sunrider, 1988).',
  },
};

const PAL_CLOCK = 3546895;
const NTSC_CLOCK = 3579545;

function imgCardHtml(key) {
  const item = HW_IMAGES[key];
  return `
    <figure class="hw-img-card bevel-inset" data-hw-img="${key}" tabindex="0" role="button" title="Klicken zum Vergrößern">
      <div class="hw-img-wrap">
        <img src="${item.src}" alt="${item.title}" loading="lazy" />
        <span class="hw-zoom-pill">&#128269; Zoom</span>
      </div>
      <figcaption>
        <strong>${item.title}</strong>
        <span>${item.caption}</span>
      </figcaption>
    </figure>
  `;
}

export class SunTronicHwDocs {
  constructor(app) {
    this.app = app;
    this.container = document.getElementById('info-panel-hwdocs');
    this.lightboxModal = document.getElementById('hw-lightbox-modal');
    this.lightboxImg = document.getElementById('hw-lightbox-img');
    this.lightboxTitle = document.getElementById('hw-lightbox-title');
    this.lightboxCaption = document.getElementById('hw-lightbox-caption');
    this.btnLightboxClose = document.getElementById('btn-hw-lightbox-close');

    if (this.container) {
      this.render();
      this.bindEvents();
    }
  }

  render() {
    this.container.innerHTML = `
      <div class="hw-docs-shell">
        <div class="hw-logo-header bevel-inset" data-hw-img="suntronicLogo" tabindex="0" role="button" title="Original SunTronic Logo (1988) vergrößern">
          <img src="./assets/suntronic-logo.jpg" alt="SUNTRONIC Original Amiga Logo" />
          <div class="hw-logo-header-copy">
            <strong>SUNTRONIC AMIGA 500 SOUND SYSTEM &bull; HARDWARE-ARCHITEKTUR</strong>
            <span>Die technische Basis hinter The Sunriders &bull; Motorola MC68000 + MOS 8364 Paula</span>
          </div>
          <span class="hw-zoom-pill">&#128269; Logo</span>
        </div>

        <nav class="hw-doc-nav" aria-label="Hardware-Kapitel">
          <button type="button" class="amiga-btn btn-xs" data-hw-jump="sec-hw-overview">1. Amiga 500 Bus</button>
          <button type="button" class="amiga-btn btn-xs" data-hw-jump="sec-hw-68k">2. MC68000 CPU</button>
          <button type="button" class="amiga-btn btn-xs" data-hw-jump="sec-hw-paula">3. MOS 8364 Paula</button>
          <button type="button" class="amiga-btn btn-xs" data-hw-jump="sec-hw-regs">4. Register &amp; Rechner</button>
          <button type="button" class="amiga-btn btn-xs" data-hw-jump="sec-hw-pipeline">5. SunTronic 68k Pipeline</button>
        </nav>

        <!-- SECTION 1: AMIGA 500 ARCHITECTURE -->
        <section class="hw-section" id="sec-hw-overview">
          <h3>1. Commodore Amiga 500 — Custom-Chip- &amp; Shared-DMA-Architektur</h3>
          <p class="hw-prose">
            Der Erfolg des <strong>Amiga 500 (1987)</strong> basiert auf einer radikalen Arbeitsteilung: Während die
            <strong>Motorola-68000-CPU</strong> (<code>7,09 MHz</code> PAL) mit Programmcode, Spiel- und Musiklogik arbeitet,
            übernehmen die drei Custom-Chips <strong>Agnus</strong> (DMA &amp; Copper/Blitter), <strong>Denise</strong> (Grafik) und
            <strong>Paula</strong> (Audio, Floppy <code>DF0:</code>, UART, Interrupts) zeitkritische Hardware-Transfers selbstständig per
            <strong>Direct Memory Access (DMA)</strong> direkt aus dem gemeinsamen <strong>Chip-RAM</strong>.
          </p>

          <div class="hw-hero-grid">
            ${imgCardHtml('mobo')}
            ${imgCardHtml('studio')}
          </div>

          <div class="hw-svg-box bevel-inset">
            <div class="hw-svg-title">AMIGA 500 SPEICHER- &amp; CUSTOM-CHIP-BUS ($000000 – $FFFFFF • 16 MB ADRESSRAUM)</div>
            <svg viewBox="0 0 760 190" class="hw-diagram-svg" aria-label="Amiga 500 Speicher- und Bus-Architektur">
              <rect x="8" y="8" width="744" height="174" rx="4" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
              <!-- CPU Box -->
              <rect x="24" y="24" width="150" height="58" rx="3" fill="#172033" stroke="#ff8a2b" stroke-width="2"/>
              <text x="99" y="45" fill="#ffd166" font-size="11" font-family="monospace" font-weight="bold" text-anchor="middle">MC68000 CPU</text>
              <text x="99" y="59" fill="#cbd5e1" font-size="9" font-family="monospace" text-anchor="middle">7.09379 MHz (PAL)</text>
              <text x="99" y="72" fill="#58f08c" font-size="8.5" font-family="monospace" text-anchor="middle">24-Bit Adr • 16-Bit Data</text>

              <!-- Agnus DMA Arbiter -->
              <rect x="218" y="24" width="160" height="58" rx="3" fill="#172033" stroke="#4de8e8" stroke-width="2"/>
              <text x="298" y="45" fill="#4de8e8" font-size="11" font-family="monospace" font-weight="bold" text-anchor="middle">FAT AGNUS (8372)</text>
              <text x="298" y="59" fill="#cbd5e1" font-size="9" font-family="monospace" text-anchor="middle">25 DMA-Kanäle • Blitter</text>
              <text x="298" y="72" fill="#94a3b8" font-size="8.5" font-family="monospace" text-anchor="middle">Gerade Slots: Custom • Ungerade: 68k</text>

              <!-- Paula Audio -->
              <rect x="422" y="24" width="160" height="58" rx="3" fill="#172033" stroke="#e28cff" stroke-width="2"/>
              <text x="502" y="45" fill="#e28cff" font-size="11" font-family="monospace" font-weight="bold" text-anchor="middle">MOS 8364 PAULA</text>
              <text x="502" y="59" fill="#cbd5e1" font-size="9" font-family="monospace" text-anchor="middle">4x Audio DMA ($DFF0A0–DF)</text>
              <text x="502" y="72" fill="#ffcf56" font-size="8.5" font-family="monospace" text-anchor="middle">4 Slots/Scanline @ 15.6 kHz</text>

              <!-- CIA-A -->
              <rect x="614" y="24" width="122" height="58" rx="3" fill="#172033" stroke="#58f08c" stroke-width="2"/>
              <text x="675" y="45" fill="#58f08c" font-size="11" font-family="monospace" font-weight="bold" text-anchor="middle">8520 CIA-A</text>
              <text x="675" y="59" fill="#cbd5e1" font-size="9" font-family="monospace" text-anchor="middle">$BFE401 Timer A</text>
              <text x="675" y="72" fill="#ff6b6b" font-size="8.5" font-family="monospace" text-anchor="middle">$BFE001 LED Filter</text>

              <!-- Bus Arrows -->
              <path d="M174 53 H218 M378 53 H422 M582 53 H614" stroke="#94a3b8" stroke-width="2"/>
              <!-- Memory Map Bar -->
              <text x="24" y="108" fill="#94a3b8" font-size="9" font-family="monospace" font-weight="bold">24-BIT MEMORY MAP ($000000 – $FFFFFF):</text>
              <rect x="24" y="118" width="175" height="44" rx="2" fill="#0f3b5c" stroke="#4de8e8"/>
              <text x="111" y="136" fill="#ffffff" font-size="10" font-family="monospace" font-weight="bold" text-anchor="middle">$000000–$07FFFF</text>
              <text x="111" y="151" fill="#93c5fd" font-size="8.5" font-family="monospace" text-anchor="middle">512 KB CHIP-RAM (Audio/Video)</text>

              <rect x="205" y="118" width="125" height="44" rx="2" fill="#1e293b" stroke="#64748b"/>
              <text x="267" y="136" fill="#e2e8f0" font-size="10" font-family="monospace" font-weight="bold" text-anchor="middle">$C00000</text>
              <text x="267" y="151" fill="#94a3b8" font-size="8.5" font-family="monospace" text-anchor="middle">Slow / Trapdoor RAM</text>

              <rect x="336" y="118" width="128" height="44" rx="2" fill="#143a24" stroke="#58f08c"/>
              <text x="400" y="136" fill="#58f08c" font-size="10" font-family="monospace" font-weight="bold" text-anchor="middle">$BFD000–$BFEFFF</text>
              <text x="400" y="151" fill="#cbd5e1" font-size="8.5" font-family="monospace" text-anchor="middle">CIA-A &amp; CIA-B (Timing/LED)</text>

              <rect x="470" y="118" width="142" height="44" rx="2" fill="#431a08" stroke="#ff8a2b"/>
              <text x="541" y="136" fill="#ffd166" font-size="10" font-family="monospace" font-weight="bold" text-anchor="middle">$DFF000–$DFF1FF</text>
              <text x="541" y="151" fill="#fed7aa" font-size="8.5" font-family="monospace" text-anchor="middle">Paula / Agnus / Denise Regs</text>

              <rect x="618" y="118" width="118" height="44" rx="2" fill="#2e1848" stroke="#c084fc"/>
              <text x="677" y="136" fill="#e9d5ff" font-size="10" font-family="monospace" font-weight="bold" text-anchor="middle">$FC0000</text>
              <text x="677" y="151" fill="#d8b4fe" font-size="8.5" font-family="monospace" text-anchor="middle">256K Kickstart ROM</text>
            </svg>
          </div>
        </section>

        <!-- SECTION 2: MOTOROLA MC68000 -->
        <section class="hw-section" id="sec-hw-68k">
          <h3>2. Motorola MC68000 — 16/32-Bit CISC-CPU &amp; SunTronic-Engine</h3>
          <p class="hw-prose">
            Der <strong>MC68000</strong> (1979 entwickelt, ca. 68.000 Transistoren) besitzt intern volle <strong>32-Bit-Register und ALUs</strong>,
            arbeitet nach außen über einen <strong>16-Bit-Datenbus</strong> und einen <strong>24-Bit-Adressbus (16 MB)</strong> in strikter
            <strong>Big-Endian-Bytefolge</strong> (<code>$12345678</code> liegt mit <code>$12</code> auf der niedrigsten Adresse).
            Weil SunTronic-Dateien echte Amiga-Binaries (<code>0x000003F3</code>) sind, rechnet der emulierte 68000 alle Hüllkurven,
            Resonanzfilter (Modi <code>M0–M6</code>) und DMA-Updates pro Tick exakt wie auf der Original-Hardware.
          </p>

          <div class="hw-hero-grid">
            ${imgCardHtml('cpuChip')}
            ${imgCardHtml('cpuDie')}
          </div>

          <div class="hw-svg-box bevel-inset">
            <div class="hw-svg-title">MC68000 PROGRAMMIERMODELL: 32-BIT-DATEN-/ADRESSREGISTER, SR/CCR &amp; BIG-ENDIAN</div>
            <svg viewBox="0 0 760 206" class="hw-diagram-svg" aria-label="MC68000 Register-Architektur und Statusregister">
              <rect x="8" y="8" width="744" height="190" rx="4" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
              <!-- Data Registers D0-D7 -->
              <rect x="22" y="22" width="215" height="162" rx="3" fill="#131c2e" stroke="#4de8e8"/>
              <text x="129" y="39" fill="#4de8e8" font-size="10.5" font-family="monospace" font-weight="bold" text-anchor="middle">DATENREGISTER (32-Bit)</text>
              <text x="34" y="57" fill="#e2e8f0" font-size="9.5" font-family="monospace">D0..D7 [31......16|15...8|7...0]</text>
              <rect x="34" y="66" width="190" height="18" fill="#1e293b" stroke="#475569"/>
              <text x="66" y="79" fill="#94a3b8" font-size="8.5" font-family="monospace">.L (32)</text>
              <rect x="129" y="66" width="48" height="18" fill="#164e63" stroke="#22d3ee"/>
              <text x="153" y="79" fill="#cffafe" font-size="8.5" font-family="monospace" text-anchor="middle">.W</text>
              <rect x="177" y="66" width="47" height="18" fill="#14532d" stroke="#4ade80"/>
              <text x="200" y="79" fill="#dcfce7" font-size="8.5" font-family="monospace" text-anchor="middle">.B</text>
              <text x="34" y="104" fill="#cbd5e1" font-size="8.5" font-family="monospace">• D0–D3: Periode, Volume, Sample</text>
              <text x="34" y="119" fill="#cbd5e1" font-size="8.5" font-family="monospace">• D4–D7: Synth-Phase &amp; Filter-Akku</text>
              <text x="34" y="138" fill="#ffcf56" font-size="8.5" font-family="monospace">• Big-Endian Byte-Order:</text>
              <text x="34" y="153" fill="#94a3b8" font-size="8.5" font-family="monospace">  Addr+0 = MSB | Addr+1 = LSB</text>
              <text x="34" y="168" fill="#58f08c" font-size="8.5" font-family="monospace">• DBF Dn,loop: Zähler + Branch (10 Cyc)</text>

              <!-- Address Registers A0-A7 -->
              <rect x="252" y="22" width="225" height="162" rx="3" fill="#131c2e" stroke="#ff8a2b"/>
              <text x="364" y="39" fill="#ff9d3b" font-size="10.5" font-family="monospace" font-weight="bold" text-anchor="middle">ADRESSREGISTER (32-Bit / 24-Bit Bus)</text>
              <text x="264" y="58" fill="#e2e8f0" font-size="9.5" font-family="monospace">A0..A6: Zeiger (Chip-RAM, Tables)</text>
              <text x="264" y="76" fill="#ffd166" font-size="9" font-family="monospace">A3 → DeliTracker / Param-Block</text>
              <text x="264" y="92" fill="#ffd166" font-size="9" font-family="monospace">A5 → $DFF000 / Channel Base</text>
              <text x="264" y="108" fill="#ffd166" font-size="9" font-family="monospace">A6 → ExecBase / Module Reloc Base</text>
              <text x="264" y="127" fill="#4de8e8" font-size="9.5" font-family="monospace">A7 (USP / SSP): Dual Stack Pointer</text>
              <text x="264" y="146" fill="#e2e8f0" font-size="9.5" font-family="monospace">PC (32-Bit Program Counter)</text>
              <text x="264" y="166" fill="#94a3b8" font-size="8.5" font-family="monospace">Hunk 0: $010000 | Hunk 1: $020000</text>

              <!-- SR / CCR Bits -->
              <rect x="492" y="22" width="246" height="162" rx="3" fill="#131c2e" stroke="#58f08c"/>
              <text x="615" y="39" fill="#58f08c" font-size="10.5" font-family="monospace" font-weight="bold" text-anchor="middle">STATUSREGISTER SR (16-Bit)</text>
              <text x="504" y="58" fill="#ffcf56" font-size="9" font-family="monospace">System-Byte [15..8] (Supervisor):</text>
              <rect x="504" y="65" width="220" height="22" fill="#1e293b" stroke="#64748b"/>
              <text x="614" y="79" fill="#ffffff" font-size="9.5" font-family="monospace" text-anchor="middle">T | 0 | S | 0 | 0 | I2 | I1 | I0</text>
              <text x="504" y="106" fill="#4de8e8" font-size="9" font-family="monospace">Condition Code CCR [7..0] (User):</text>
              <rect x="504" y="113" width="220" height="22" fill="#1e293b" stroke="#4de8e8"/>
              <text x="614" y="127" fill="#ffffff" font-size="9.5" font-family="monospace" text-anchor="middle">0 | 0 | 0 | X | N | Z | V | C</text>
              <text x="504" y="153" fill="#cbd5e1" font-size="8.5" font-family="monospace">T=Trace • S=Supervisor • I2..0=IRQ Mask</text>
              <text x="504" y="168" fill="#cbd5e1" font-size="8.5" font-family="monospace">X=Extend • N=Neg • Z=Zero • V=Ov • C=Cry</text>
            </svg>
          </div>

          <div class="hw-spec-grid">
            <div class="tech-kv"><span>Taktfrequenz</span><strong>7,09379 MHz (PAL) • 7,15909 MHz (NTSC)</strong></div>
            <div class="tech-kv"><span>Transistoren / Bauform</span><strong>~68.000 Transistoren • 64-Pin DIP / PLCC</strong></div>
            <div class="tech-kv"><span>Befehlssatz</span><strong>56 Basis-Instruktionen • 14 Adressierungsarten</strong></div>
            <div class="tech-kv"><span>Typische SunTronic-Opcodes</span><strong>MOVE, LEA, DBF, MULS, ASR/LSR, BSET, JSR/RTS</strong></div>
          </div>
        </section>

        <!-- SECTION 3: MOS 8364 PAULA -->
        <section class="hw-section" id="sec-hw-paula">
          <h3>3. MOS 8364 „Paula“ — 4-Kanal 8-Bit Audio DMA, PWM &amp; Analogfilter</h3>
          <p class="hw-prose">
            Paula vereint <strong>Audio (4 DMA-Kanäle)</strong>, <strong>Disketten-Controller (DF0:)</strong>, <strong>serielle Schnittstelle (UART)</strong>,
            <strong>analoge Potentiometer</strong> und den zentralen <strong>Interrupt-Controller</strong> in einem 48-Pin-DIP-Gehäuse.
            Für Audio holt sich Agnus pro Video-Scanline (ca. <code>15,625 kHz</code> PAL) jeweils ein <strong>16-Bit-Wort (2 Signed-PCM-Bytes)</strong>
            pro aktivem Kanal aus dem Chip-RAM. Die beiden Kanäle <strong>CH0 &amp; CH3 sind fest auf Links (L)</strong> verdrahtet,
            <strong>CH1 &amp; CH2 fest auf Rechts (R)</strong> (<code>L-R-R-L</code>).
          </p>

          <div class="hw-hero-grid">
            ${imgCardHtml('paulaChip')}
            ${imgCardHtml('paulaPipe')}
          </div>

          <div class="hw-svg-box bevel-inset">
            <div class="hw-svg-title">MOS 8364 PAULA — INTERNES AUDIO-BLOCKSCHALTBILD &amp; ANALOGFILTER-PFAD</div>
            <svg viewBox="0 0 760 198" class="hw-diagram-svg" aria-label="MOS 8364 Paula Audio Pipeline">
              <rect x="8" y="8" width="744" height="182" rx="4" fill="#0b1220" stroke="#334155" stroke-width="1.5"/>
              <!-- 4 DMA Channels -->
              <rect x="20" y="22" width="155" height="32" rx="2" fill="#2c1608" stroke="#ff9d3b"/>
              <text x="97" y="42" fill="#ffd166" font-size="9.5" font-family="monospace" font-weight="bold" text-anchor="middle">CH0 (L) AUD0 DMA 16B</text>

              <rect x="20" y="62" width="155" height="32" rx="2" fill="#082433" stroke="#4de8e8"/>
              <text x="97" y="82" fill="#cffafe" font-size="9.5" font-family="monospace" font-weight="bold" text-anchor="middle">CH1 (R) AUD1 DMA 16B</text>

              <rect x="20" y="102" width="155" height="32" rx="2" fill="#082433" stroke="#4de8e8"/>
              <text x="97" y="122" fill="#cffafe" font-size="9.5" font-family="monospace" font-weight="bold" text-anchor="middle">CH2 (R) AUD2 DMA 16B</text>

              <rect x="20" y="142" width="155" height="32" rx="2" fill="#2c1608" stroke="#ff9d3b"/>
              <text x="97" y="162" fill="#ffd166" font-size="9.5" font-family="monospace" font-weight="bold" text-anchor="middle">CH3 (L) AUD3 DMA 16B</text>

              <!-- Period + 8-bit DAC + 6-bit PWM Vol -->
              <path d="M175 38 H212 M175 78 H212 M175 118 H212 M175 158 H212" stroke="#94a3b8" stroke-width="1.5"/>
              <rect x="212" y="22" width="170" height="152" rx="3" fill="#172033" stroke="#64748b"/>
              <text x="297" y="45" fill="#ffffff" font-size="10" font-family="monospace" font-weight="bold" text-anchor="middle">AUDxPER + 8-BIT DAC</text>
              <text x="297" y="64" fill="#4de8e8" font-size="8.5" font-family="monospace" text-anchor="middle">Takt: 3.546895 MHz / PER</text>
              <text x="297" y="82" fill="#e2e8f0" font-size="8.5" font-family="monospace" text-anchor="middle">Signed 8-Bit (-128..+127)</text>
              <text x="297" y="104" fill="#ffcf56" font-size="9.5" font-family="monospace" font-weight="bold" text-anchor="middle">6-BIT PWM VOLUME</text>
              <text x="297" y="121" fill="#cbd5e1" font-size="8.5" font-family="monospace" text-anchor="middle">AUDxVOL: 0 .. 64 ($40)</text>
              <text x="297" y="141" fill="#e28cff" font-size="8.5" font-family="monospace" text-anchor="middle">ADKCON: AM / FM Verkopplung</text>
              <text x="297" y="159" fill="#94a3b8" font-size="8" font-family="monospace" text-anchor="middle">Max ~28.8 kHz (OCS PER≥124)</text>

              <!-- Stereo Sum -->
              <path d="M382 58 H420 M382 138 H420" stroke="#ff9d3b" stroke-width="2"/>
              <rect x="420" y="34" width="136" height="48" rx="3" fill="#2c1608" stroke="#ff9d3b"/>
              <text x="488" y="55" fill="#ffd166" font-size="10" font-family="monospace" font-weight="bold" text-anchor="middle">AUDIO LEFT OUT</text>
              <text x="488" y="70" fill="#fed7aa" font-size="8.5" font-family="monospace" text-anchor="middle">Pin 31 • CH0 + CH3</text>

              <rect x="420" y="114" width="136" height="48" rx="3" fill="#082433" stroke="#4de8e8"/>
              <text x="488" y="135" fill="#4de8e8" font-size="10" font-family="monospace" font-weight="bold" text-anchor="middle">AUDIO RIGHT OUT</text>
              <text x="488" y="150" fill="#cffafe" font-size="8.5" font-family="monospace" text-anchor="middle">Pin 32 • CH1 + CH2</text>

              <!-- Analog Filter -->
              <path d="M556 58 H588 M556 138 H588" stroke="#cbd5e1" stroke-width="2"/>
              <rect x="588" y="28" width="150" height="140" rx="3" fill="#1e1b2e" stroke="#ff5964"/>
              <text x="663" y="49" fill="#ffffff" font-size="9.5" font-family="monospace" font-weight="bold" text-anchor="middle">A500 ANALOGFILTER</text>
              <text x="663" y="69" fill="#cbd5e1" font-size="8.5" font-family="monospace" text-anchor="middle">1) Fixer LPF (~4.5 kHz)</text>
              <text x="663" y="89" fill="#ff8fa3" font-size="8.5" font-family="monospace" text-anchor="middle">2) LED Filter 3.3 kHz</text>
              <text x="663" y="105" fill="#94a3b8" font-size="8" font-family="monospace" text-anchor="middle">2-Pole Butterworth Op-Amp</text>
              <text x="663" y="128" fill="#4de8e8" font-size="8.5" font-family="monospace" text-anchor="middle">⚡ ODER: SUPER HD 48kHz</text>
              <text x="663" y="144" fill="#58f08c" font-size="8" font-family="monospace" text-anchor="middle">Cubic Spline + Exciter</text>
              <text x="663" y="157" fill="#58f08c" font-size="8" font-family="monospace" text-anchor="middle">Mono-Bass + Plate Reverb</text>
            </svg>
          </div>
        </section>

        <!-- SECTION 4: PAULA & CIA REGISTER REFERENCE + INTERACTIVE CALCULATOR -->
        <section class="hw-section" id="sec-hw-regs">
          <h3>4. Paula- &amp; CIA-Register-Referenz + Interaktiver Perioden-Rechner</h3>

          <div class="hw-svg-box bevel-inset">
            <div class="hw-svg-title">BITFELDER: $DFF096 DMACON (AUDIO DMA) &amp; $DFF09E ADKCON (HW AM/FM MODULATION)</div>
            <svg viewBox="0 0 760 120" class="hw-diagram-svg" aria-label="DMACON und ADKCON Bitfelder">
              <rect x="8" y="8" width="744" height="104" rx="4" fill="#0b1220" stroke="#334155"/>
              <text x="20" y="29" fill="#ffd166" font-size="10" font-family="monospace" font-weight="bold">$DFF096 DMACON:</text>
              <rect x="138" y="16" width="600" height="26" fill="#172033" stroke="#ff8a2b"/>
              <text x="438" y="33" fill="#ffffff" font-size="9" font-family="monospace" text-anchor="middle">15:SET/CLR | 9:DMAEN (Master) | 3:AUD3EN | 2:AUD2EN | 1:AUD1EN | 0:AUD0EN</text>

              <text x="20" y="69" fill="#e28cff" font-size="10" font-family="monospace" font-weight="bold">$DFF09E ADKCON:</text>
              <rect x="138" y="56" width="600" height="26" fill="#172033" stroke="#e28cff"/>
              <text x="438" y="73" fill="#ffffff" font-size="9" font-family="monospace" text-anchor="middle">15:SET/CLR | 6:USE2P3 (FM) | 5:USE1P2 | 4:USE0P1 | 2:USE2V3 (AM) | 1:USE1V2 | 0:USE0V1</text>
              <text x="138" y="99" fill="#94a3b8" font-size="8.5" font-family="monospace">Bit 15 = 1 → Bits setzen • Bit 15 = 0 → Bits löschen • Kanal i moduliert Volume (AM) oder Period (FM) von Kanal i+1.</text>
            </svg>
          </div>

          <div class="hw-calc-bar bevel-inset">
            <div class="subviz-head">
              <strong>Interaktiver Amiga-Paula-Perioden- &amp; Frequenz-Rechner</strong>
              <span class="muted-note">SampleRate = Takt / (2 &times; Periode)</span>
            </div>
            <div class="hw-calc-controls">
              <label>Periode (113–1200): <input type="number" id="hw-calc-per" class="amiga-input" min="113" max="1200" value="428" style="width:74px" /></label>
              <label>Takt:
                <select id="hw-calc-clock" class="amiga-select btn-xs">
                  <option value="pal">PAL (3.546895 MHz)</option>
                  <option value="ntsc">NTSC (3.579545 MHz)</option>
                </select>
              </label>
              <label>Wave Bytes:
                <select id="hw-calc-wave" class="amiga-select btn-xs">
                  <option value="32">32 Bytes</option>
                  <option value="64">64 Bytes</option>
                </select>
              </label>
              <button type="button" class="amiga-btn btn-xs" id="btn-hw-calc-play">&#9654; Ton testen</button>
            </div>
            <div class="hw-calc-output" id="hw-calc-output"></div>
          </div>

          <div class="demos-table-wrap">
            <table class="reg-table">
              <thead>
                <tr><th>Adresse</th><th>Register</th><th>Breite</th><th>Funktion im SunTronic-Replay</th></tr>
              </thead>
              <tbody>
                <tr><td><code>$DFF0A0..D0</code></td><td><code>AUDxLCH / AUDxLCL</code></td><td>32-Bit</td><td>Startadresse des Chip-RAM-Sample-/Synth-Puffers für CH0..CH3</td></tr>
                <tr><td><code>$DFF0A4..D4</code></td><td><code>AUDxLEN</code></td><td>16-Bit Words</td><td>Länge in 16-Bit-Wörtern (Bytes / 2); <code>0</code> = 128 KB (65.536 Words)</td></tr>
                <tr><td><code>$DFF0A6..D6</code></td><td><code>AUDxPER</code></td><td>16-Bit</td><td>Abtastperiode; PAL Sample-Rate = <code>3546895 / AUDxPER</code> (ab 113)</td></tr>
                <tr><td><code>$DFF0A8..D8</code></td><td><code>AUDxVOL</code></td><td>6-Bit (0–64)</td><td>Kanal-Lautstärke (0 = stumm, 64 / $40 = Maximum)</td></tr>
                <tr><td><code>$DFF096</code></td><td><code>DMACON</code></td><td>16-Bit</td><td>Aktiviert/deaktiviert Audio-DMA pro Kanal (Bits 0..3 + Bit 9 DMAEN)</td></tr>
                <tr><td><code>$DFF09E</code></td><td><code>ADKCON</code></td><td>16-Bit</td><td>Schaltet Nachbarkanal-AM/FM-Modulation zwischen CH0→CH1→CH2→CH3</td></tr>
                <tr><td><code>$BFE401 / $BFE501</code></td><td><code>CIA-A Timer A</code></td><td>16-Bit</td><td>Programmierbarer Timer-Interrupt (<code>709.379 Hz / Timer</code>, z. B. $3770 ≈ 50 Hz)</td></tr>
                <tr><td><code>$BFE001</code></td><td><code>CIA-A PRA (Bit 1)</code></td><td>8-Bit</td><td>Power-LED &amp; hardwaremäßiger 3,3-kHz-Analog-Tiefpass (0 = LED hell / Filter AN)</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- SECTION 5: SUNTRONIC 68000 PIPELINE -->
        <section class="hw-section" id="sec-hw-pipeline">
          <h3>5. Wie SunTronic MC68000 &amp; Paula in Echtzeit verbindet</h3>
          <p class="hw-prose">
            Jedes SunTronic-Modul enthält zwei ausführbare AmigaDOS-Hunks: <strong>Hunk 0 (68000-Code)</strong> und
            <strong>Hunk 1 (Daten / Chip-RAM)</strong>. Bei jedem CIA-A-Timer-Tick ruft der Play-Interrupt die 68k-Routine auf.
            Diese liest 4-Kanal-Tracker-Befehle, berechnet je nach Instrumenten-Modus (<code>M0–M6</code>) frische 32-/64-Byte-Wellenformen
            direkt in Chip-RAM-Puffer und beschreibt sofort danach die Paula-Hardware-Register <code>$DFF0A0..DFF0DF</code>.
          </p>

          <div class="hw-svg-box bevel-inset">
            <div class="hw-svg-title">ECHTZEIT-ABLAUF PRO CIA-A TIMER-TICK (~50 HZ PAL / VARIABEL BIS 200 HZ)</div>
            <svg viewBox="0 0 760 112" class="hw-diagram-svg" aria-label="SunTronic 68k zu Paula Pipeline">
              <rect x="8" y="8" width="744" height="96" rx="4" fill="#0b1220" stroke="#334155"/>
              <rect x="20" y="24" width="150" height="62" rx="3" fill="#143a24" stroke="#58f08c"/>
              <text x="95" y="48" fill="#58f08c" font-size="9.5" font-family="monospace" font-weight="bold" text-anchor="middle">1. CIA-A IRQ</text>
              <text x="95" y="64" fill="#cbd5e1" font-size="8.5" font-family="monospace" text-anchor="middle">709.379 kHz / Timer</text>
              <text x="95" y="77" fill="#94a3b8" font-size="8" font-family="monospace" text-anchor="middle">Default ≈ 50.0 Hz</text>

              <path d="M170 55 H196" stroke="#ffcf56" stroke-width="2"/>
              <rect x="196" y="24" width="170" height="62" rx="3" fill="#2c1608" stroke="#ff9d3b"/>
              <text x="281" y="48" fill="#ffd166" font-size="9.5" font-family="monospace" font-weight="bold" text-anchor="middle">2. 68000 TRACKER</text>
              <text x="281" y="64" fill="#cbd5e1" font-size="8.5" font-family="monospace" text-anchor="middle">Noten, Effekte, Arps</text>
              <text x="281" y="77" fill="#94a3b8" font-size="8" font-family="monospace" text-anchor="middle">Hunk 0 Code ($010000)</text>

              <path d="M366 55 H392" stroke="#ffcf56" stroke-width="2"/>
              <rect x="392" y="24" width="170" height="62" rx="3" fill="#082433" stroke="#4de8e8"/>
              <text x="477" y="48" fill="#4de8e8" font-size="9.5" font-family="monospace" font-weight="bold" text-anchor="middle">3. SOFT-SYNTH M0–M6</text>
              <text x="477" y="64" fill="#cbd5e1" font-size="8.5" font-family="monospace" text-anchor="middle">Schreibt 32/64B Waves</text>
              <text x="477" y="77" fill="#94a3b8" font-size="8" font-family="monospace" text-anchor="middle">in Chip-RAM ($020000)</text>

              <path d="M562 55 H588" stroke="#ffcf56" stroke-width="2"/>
              <rect x="588" y="24" width="152" height="62" rx="3" fill="#2e1848" stroke="#e28cff"/>
              <text x="664" y="48" fill="#e28cff" font-size="9.5" font-family="monospace" font-weight="bold" text-anchor="middle">4. PAULA 8364 DMA</text>
              <text x="664" y="64" fill="#cbd5e1" font-size="8.5" font-family="monospace" text-anchor="middle">Liest zyklisch → L/R</text>
              <text x="664" y="77" fill="#58f08c" font-size="8" font-family="monospace" text-anchor="middle">+ SUPER HD 48kHz DSP</text>
            </svg>
          </div>
        </section>
      </div>
    `;
  }

  bindEvents() {
    for (const btn of this.container.querySelectorAll('[data-hw-jump]')) {
      btn.addEventListener('click', () => {
        const el = document.getElementById(btn.dataset.hwJump);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    document.addEventListener('click', (e) => {
      const trigger = e.target.closest?.('[data-hw-img]');
      if (!trigger) return;
      this.openLightbox(trigger.dataset.hwImg);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const trigger = e.target.closest?.('[data-hw-img]');
      if (!trigger || trigger.tagName === 'BUTTON' || trigger.tagName === 'A') return;
      e.preventDefault();
      this.openLightbox(trigger.dataset.hwImg);
    });

    document.getElementById('btn-jump-lore')?.addEventListener('click', () => {
      document.querySelector('[data-info-tab="lore"]')?.click();
      document.getElementById('lore-marvin-tsm-hero')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    const toggleDuoBtn = document.getElementById('btn-toggle-duo-banner');
    const duoBanner = document.getElementById('sunriders-duo-banner');
    toggleDuoBtn?.addEventListener('click', () => {
      if (!duoBanner) return;
      const collapsed = duoBanner.classList.toggle('is-collapsed');
      toggleDuoBtn.setAttribute('aria-expanded', String(!collapsed));
      toggleDuoBtn.textContent = collapsed ? '\u25BE' : '\u25B4';
    });

    this.btnLightboxClose?.addEventListener('click', () => this.closeLightbox());
    this.lightboxModal?.addEventListener('click', (e) => {
      if (e.target === this.lightboxModal) this.closeLightbox();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.lightboxModal && !this.lightboxModal.hidden) {
        this.closeLightbox();
      }
    });

    const perInp = document.getElementById('hw-calc-per');
    const clkSel = document.getElementById('hw-calc-clock');
    const wavSel = document.getElementById('hw-calc-wave');
    const playBtn = document.getElementById('btn-hw-calc-play');

    const updateCalc = () => {
      const rawPer = Math.max(113, Math.min(2000, Math.round(Number(perInp?.value || 428))));
      const clkMode = clkSel?.value === 'ntsc' ? 'ntsc' : 'pal';
      const clkHz = clkMode === 'ntsc' ? NTSC_CLOCK : PAL_CLOCK;
      const waveLen = Math.max(2, Number(wavSel?.value || 32));
      const sampleRate = clkHz / rawPer;
      const pitchHz = sampleRate / waveLen;
      const note = periodToNote(rawPer, clkMode);
      const hex = '$' + rawPer.toString(16).toUpperCase().padStart(4, '0');
      const out = document.getElementById('hw-calc-output');
      if (out) {
        out.innerHTML =
          `<span>Hex: <strong>${hex}</strong></span>` +
          `<span>Note: <strong>${note}</strong></span>` +
          `<span>Paula DMA-Rate: <strong>${Math.round(sampleRate)} Hz</strong></span>` +
          `<span>Grundton (${waveLen}B Wave): <strong>${pitchHz.toFixed(1)} Hz</strong></span>`;
      }
      return rawPer;
    };

    perInp?.addEventListener('input', updateCalc);
    clkSel?.addEventListener('change', updateCalc);
    wavSel?.addEventListener('change', updateCalc);
    playBtn?.addEventListener('click', async () => {
      const per = updateCalc();
      const waveLen = Math.max(8, Number(wavSel?.value || 32));
      const saw = new Int8Array(waveLen);
      for (let i = 0; i < waveLen; i++) {
        saw[i] = Math.round(((i / (waveLen - 1)) * 2 - 1) * 116);
      }
      await this.app.ensureAudioInit();
      this.app.bridge.auditionSample(saw, per);
      this.app.isPlaying = false;
      this.app.isPaused = false;
      this.app.updateTransportUi();
      this.app.showBanner(`Hardware-Testton: Period $${per.toString(16).toUpperCase()} (${periodToNote(per, clkSel?.value || 'pal')})`);
    });

    updateCalc();
  }

  openLightbox(key) {
    const item = HW_IMAGES[key];
    if (!item || !this.lightboxModal) return;
    if (this.lightboxImg) {
      this.lightboxImg.src = item.src;
      this.lightboxImg.alt = item.title;
    }
    if (this.lightboxTitle) this.lightboxTitle.textContent = item.title;
    if (this.lightboxCaption) this.lightboxCaption.textContent = item.caption;
    this.lightboxModal.hidden = false;
  }

  closeLightbox() {
    if (this.lightboxModal) this.lightboxModal.hidden = true;
  }
}

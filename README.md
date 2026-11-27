<p align="center">
  <img src="./assets/suntronic-logo.jpg" alt="SUNTRONIC — Originales Amiga 500 Chrome/Copper Logo (1988)" width="440" />
</p>

# 🎹 SunTronic Amiga 500 Paula 8364 & Motorola 68000 Synth Workstation

[![Platform](https://img.shields.io/badge/Platform-Commodore%20Amiga%20500%20(OCS%2FECS)-0055AA?style=for-the-badge)](https://www.amiga.com)
[![CPU](https://img.shields.io/badge/CPU-Motorola%2068000%20Emu-FF7B1C?style=for-the-badge)](#technisches-deep-dive-68000-paula-8364--soft-synth)
[![Audio](https://img.shields.io/badge/Audio-MOS%208364%20Paula%20%2B%20SUPER%20HD%2048kHz-1D70B8?style=for-the-badge)](#super-hd-48-khz-studio-mastering-dsp-default-an)
[![Archive](https://img.shields.io/badge/Archive-212%20Modules%20%E2%80%A2%20245%20Subsongs-28A745?style=for-the-badge)](#katalog--serien-%C3%BCbersicht)
[![Visualizers](https://img.shields.io/badge/Visualizers-5%20Modi%20%2B%2010%20Amiga%20FX-E5243B?style=for-the-badge)](#die-5-echtzeit-visualisierer--10-amiga-wave-fx)
[![UI](https://img.shields.io/badge/UI-Responsive%20%2B%20Resizable%20%E2%80%A2%204%20Themes-6F42C1?style=for-the-badge)](#workstation-oberfl%C3%A4che-resizer--inspektor)
[![Dependencies](https://img.shields.io/badge/Runtime%20Deps-Zero%20(Vanilla%20ESM%20%2B%20AudioWorklet)-334155?style=for-the-badge)](#systemarchitektur--dateistruktur)

> **Native Motorola-68000- & MOS-8364-„Paula“-Web-Workstation für das komplette SunTronic-Musikarchiv von *The Sunriders* (*T.S.M.*, *Holger Benl*, *Marvin the Sunrider* & *OKS Import Division*, 1987–1992).**
> 📚 **Bebilderte Hardware-Architektur-Doku (68000 & Paula 8364):** [docs/68000-PAULA-ARCHITEKTUR.md](docs/68000-PAULA-ARCHITEKTUR.md) (sowie interaktiv im App-Tab `📚 68k & Paula`).
> Spielt alle **212 originalen AmigaDOS-Hunk-Assembler-Module** (**245 Subsongs**, ca. **270,7 Minuten** / 4,5 Stunden Laufzeit) samt **160 externer 8-Bit-PCM-Samples** direkt im Browser — wahlweise im **SUPER HD 48 kHz Studio-Mastering-Modus (Default)** oder als originalgetreue **Amiga 500 Paula (3,54 MHz PAL / NTSC + 3,3 kHz LED-Filter)** — inklusive **Live-68k-Disassembler**, **SunTronic-Tracker & Binary-Re-Encoder mit Edit/Save/MIDI**, **5 Echtzeit-Visualisierern + 10 Amiga FX** (inkl. authentischem 1984 3D Boing Ball), **voll responsivem & skalierbarem Split-Layout**, **20 Retro-UX-Features** und **20 Pro-Studio-Funktionen**.

<p align="center">
  <img src="./marvin%26tsm.png" alt="Marvin the Sunrider & T.S.M. (Felix Vincent Enzio Schmidt / Enzo Cage) — The Sunriders" width="420" /><br/>
  <em>Marvin the Sunrider &amp; T.S.M. (Felix Vincent Enzio Schmidt / Enzo Cage) — The Sunriders (Original-Archivfoto)</em>
</p>

<p align="center">
  <img src="./assets/ui/suntronic_workstation_preview.png" alt="SunTronic Player Workstation UI im Light-Theme mit Marvin & T.S.M. Porträt, Playlist Spotlight und Szene-Chronik" width="960" /><br/>
  <em>Live-Workstation im Standard-Light-Theme: LCD-Deck mit Porträt, Playlist Duo-Spotlight, Quad Paula Scopes &amp; Spektrum sowie Szene-Chronik (<code>Szene &amp; Demos</code>)</em>
</p>

---

## Inhaltsverzeichnis

1. [Projekt-Überblick & Kennzahlen](#projekt-%C3%BCberblick--kennzahlen)
2. [Demoszene-Chronik: The Sunriders, SunTronic, Marvin the Sunrider & T.S.M. (1987–1992)](#demoszene-chronik-the-sunriders-suntronic-marvin-the-sunrider--tsm-19871992)
   - [Gruppenhistorie: The Sunriders & OKS Import Division](#gruppenhistorie-the-sunriders--oks-import-division)
   - [Biografien, Credits & Original-Archiv](#biografien-credits--original-archiv)
   - [Demos, Intros, Cracktros & Musicdisks mit SunTronic-Musik (inkl. URLs)](#demos-intros-cracktros--musicdisks-mit-suntronic-musik-inkl-urls)
   - [C64-SID-, Amiga- & Film-Tributes im SunTronic-Archiv (41 Cover)](#c64-sid--amiga---film-tributes-im-suntronic-archiv-41-cover)
   - [Verwandte Amiga-HTML5-Restaurationen von Enzo Cage auf GitHub](#verwandte-amiga-html5-restaurationen-von-enzo-cage-auf-github)
3. [Hardware-Galerie & Technisches Deep-Dive: Motorola 68000 & MOS 8364 Paula](#hardware-galerie--technisches-deep-dive-motorola-68000--mos-8364-paula)
   - [Amiga 500, MC68000 & Paula in Bildern](#amiga-500-mc68000--paula-in-bildern)
   - [MOS 8364 „Paula“ Soundchip-Emulation](#mos-8364-paula-soundchip-emulation)
   - [Die 7 SunTronic Soft-Synth-Modi (M0–M6)](#die-7-suntronic-soft-synth-modi-m0m6)
   - [AmigaDOS-Hunk-Format & 68k-Replay-Varianten](#amigados-hunk-format--68k-replay-varianten)
   - [SUPER HD 48 kHz Studio-Mastering-DSP (Default AN)](#super-hd-48-khz-studio-mastering-dsp-default-an)
4. [Workstation-Oberfläche, Resizer & Inspektor](#workstation-oberfl%C3%A4che-resizer--inspektor)
   - [Die 5 Echtzeit-Visualisierer & 10 Amiga Wave FX](#die-5-echtzeit-visualisierer--10-amiga-wave-fx)
   - [Die 7 Workstation-Inspektor-Tabs](#die-7-workstation-inspektor-tabs)
   - [Responsives Design & Maus-/Touch-Resizing](#responsives-design--maus-touch-resizing)
   - [Die 20 Retro-Amiga-UX-Funktionen](#die-20-retro-amiga-ux-funktionen)
   - [Die 20 Pro-Features auf Studio-, Tracker-, UX- & Server-Ebene](#die-20-pro-features-auf-studio--tracker--ux---server-ebene)
   - [Tastaturkürzel-Referenz](#tastaturk%C3%BCrzel-referenz)
5. [Katalog- & Serien-Übersicht](#katalog--serien-%C3%BCbersicht)
6. [Systemarchitektur & Dateistruktur](#systemarchitektur--dateistruktur)
7. [Installation, Schnellstart, MP3-Export & Tests](#installation-schnellstart-mp3-export--tests)
8. [Preservation & Danksagungen](#preservation--danksagungen)

---

## Projekt-Überblick & Kennzahlen

Im Gegensatz zu Standard-Soundtracker-/ProTracker-MODs handelt es sich bei SunTronic-Dateien **nicht um reine Pattern-Daten**, sondern um **ausführbare AmigaDOS-Hunk-Binaries (`0x000003F3`)** mit eigenem **68000-Maschinencode** (`Hunk 0`) und **Chip-RAM-Synthese-/Pattern-Daten** (`Hunk 1`). Jeder Tick ruft echte Motorola-68000-Instruktionen auf, welche Wellenformen live berechnen und direkt in die Hardware-Register des Paula-Chips schreiben.

| Archiv- & Engine-Kennzahl | Wert |
| :--- | :--- |
| **Gesamte Modul-Dateien** | **212** originale SunTronic Amiga-Binaries |
| **Unique Kompositionen / Duplikate** | **193** Unique • **19** MD5-identische Archivvarianten |
| **Abspielbare Subsongs gesamt** | **245** Subsongs (darunter 4 Multi-Subsong-Suiten) |
| **Gesamte Musik-Laufzeit** | **270,7 Minuten** (~4,5 Stunden Amiga-Synthesizer-Musik) |
| **Pure-Synth vs. Hybrid-PCM** | **58** Pure-Synth-Module • **154** Hybrid-PCM-Module |
| **Externe PCM-Samples (`instr/`)** | **160** originale 8-Bit-Samples mit `.x`-Fallback-Auflösung |
| **Hardware AM/FM (`ADKCON $DFF09E`)** | **4** Module mit aktiver Nachbarkanal-Modulation |
| **Repertoire** | **146** Sunriders Originals / Serien • **41** C64-/Game-/Film-Covers |
| **Visualisierer & Amiga FX** | **5** Visualisierungs-Modi • **10** audioreaktive Amiga Wave FX |
| **Inspektor-Tabs & Bildergalerie** | **7** Tabs (inkl. `📚 68k & Paula` mit 6 Hardware-Grafiken + Lightbox) |
| **UI-Designs (Themes) & Layout** | **Light (Default)**, **Copper**, **WB 1.3**, **WB 3.1** • Maus-/Touch-Resizable |
| **Abhängigkeiten zur Laufzeit** | **0** npm-Pakete — reines HTML5, CSS3, ES Modules & AudioWorklet |

---

## Demoszene-Chronik: The Sunriders, SunTronic, Marvin the Sunrider & T.S.M. (1987–1992)

### Gruppenhistorie: The Sunriders & OKS Import Division

**The Sunriders** waren eine zwischen ca. **1987 und 1990** international aktive Amiga-Demo-, Cracking- und Musikgruppe mit Mitgliedern in **Deutschland, Schweden, den Niederlanden und Island** (zeitweise auch als Untersektion bzw. in enger Kooperation mit der **OKS Import Division** — *OKS = Olly, Kalle & Sam*). Im deutsch-europäischen Amiga-Netzwerk pflegten *The Sunriders* außerdem Kontakte und Releases im Umfeld von Gruppen wie **ESI**, **Savage**, **Mad Monks**, **Paranoimia**, **Illusion** und **Vision Factory**.

Aus dem deutschen Kern gingen insbesondere folgende Schwerpunkte hervor:
- Das eigene **SunTronic-Soundsystem** (1988), dessen extrem kompakte Module (**oft nur 6–12 KB** statt großer PCM-Soundtracker-Files) prädestiniert waren für **Bootblocks, Cracktros, Packdisks, Diskmags und Musicdisks**.
- Zahlreiche frühe OCS/ECS-Intros, Copper-Demonstrationen, die **Suntronic Music Collections (#1, #4, #7)**, die **Suntronic Sounddisks (#3 & #4)** sowie das Diskmag **The Golden Sun News**.

<table align="center">
  <tr>
    <td align="center" width="50%">
      <img src="./marvin%26tsm.png" alt="Marvin the Sunrider & T.S.M. — The Sunriders" width="380" /><br/>
      <sub><strong>Marvin the Sunrider &amp; T.S.M. (Enzo Cage)</strong><br/>Originales Schwarzweiß-Archivporträt aus der Sunriders-Ära</sub>
    </td>
    <td align="center" width="50%">
      <img src="./assets/hw/amiga_studio_workstation_art.jpg" alt="1988 Amiga 500 Demoszene-Soundstudio" width="380" /><br/>
      <sub><strong>Amiga 500 Demoszene-Soundstudio (ca. 1988)</strong><br/>Commodore Amiga 500, 1084S-Monitor, DF0:-Disketten &amp; 4-Kanal-Abhöre</sub>
    </td>
  </tr>
</table>

---

### Biografien, Credits & Original-Archiv

| Scener / Mitglied | Rolle | Historischer Beitrag & Links |
| :--- | :--- | :--- |
| **T.S.M.** (*The Sound Machine* / **Felix Vincent Enzio Schmidt** / **Enzo Cage**) | Komponist, Grafiker, Musiker | Schöpfer von über **200 SunTronic-Tracks** (sowohl zahlreiche *Sunriders Originals* wie *Time-*, *Tank-*, *Kompo-*, *Orbital-* & *Bluesong-*Serien als auch Amiga-Softsynth-Umsetzungen klassischer C64-SID- und Film-Melodien). Seine einprägsamen Synth-Melodien verbreiteten sich über Dutzende Cracktros und Musicdisks in der gesamten Amiga-Szene.<br>• [Demozoo: T.S.M.](https://demozoo.org/sceners/66034/) • [Janeway Exotica: TSM](https://janeway.exotica.org.uk/author.php?id=50086) • [Enzo Cage (Archiv)](https://www.enzocage.de/?page_id=1575) |
| **Holger Benl** | Engine-Coder (68000 Assembler) | Schulfreund von Felix Schmidt; entwickelte **1988 auf einem Commodore Amiga 500** die komplette 68000-Assembler-Replay-Routine und den Echtzeit-Softsynth-Kern (Modi **M0–M6**) von SunTronic — einschließlich Live-Wavetable-Morphing, Phase-Distortion, 2-Pol-Resonanzfilter und SID-PWM direkt auf der CPU. |
| **Marvin the Sunrider** | Intro-Coder, Copper-Artist, Text-Autor | Deutsches Kernmitglied von **The Sunriders**. Bekannt für markante frühe Amiga-Copper-Color-Listen, Vektor-/Scroll-Intros und Scroller-Texte (u. a. in *TSM Sample - Intro* Aug 1988, *Released A New Intro Again* 1988 und *Mega-Lomania Demo* 1989).<br>• [Demozoo: The Sunriders](https://demozoo.org/groups/53734/) • [Demozoo: Sunriders / OKS](https://demozoo.org/groups/54209/) |

---

### Demos, Intros, Cracktros & Musicdisks mit SunTronic-Musik (inkl. URLs)

| Produktion / Intro / Demo | Gruppe / Beteiligte | Jahr | Quellen & Szene-Links |
| :--- | :--- | :--- | :--- |
| **Suntronic Music Collection #1, #4, #7** | The Sunriders (**T.S.M.**) | 1988–1990 | [Demozoo MC #1](https://demozoo.org/productions/233259/) • [Demozoo MC #4](https://demozoo.org/productions/233262/) • [Demozoo MC #7](https://demozoo.org/productions/288947/) |
| **Suntronic Sounddisk #3 & #4** | The Sunriders / **T.S.M.** | 1988–1989 | [Pouët Sounddisk #3](https://www.pouet.net/prod.php?which=72119) • [Pouët Sounddisk #4](https://www.pouet.net/prod.php?which=31223) • [Janeway Exotica](https://janeway.exotica.org.uk/release.php?id=33259) |
| **TSM Sample - Intro** | The Sunriders (Code: **Marvin**, Music/Gfx: **T.S.M.**) | Aug 1988 | [Demozoo](https://demozoo.org/productions/288941/) |
| **Released A New Intro Again** | The Sunriders (Code/Text: **Marvin**, Music: **T.S.M.**) | 1988 | [Demozoo](https://demozoo.org/productions/123014/) |
| **Mega-Lomania Demo** | The Sunriders / OKS (**Marvin** & Crew) | 1989 | [Janeway Exotica](https://janeway.exotica.org.uk/release.php?id=27393) |
| **Paranoimia Cracktros** (u. a. *Shinobi*, *Kick Pascal*, *Illusion & Paranoimia*) | Paranoimia / Illusion (**T.S.M.** SunTronic-Tune) | 1989–1991 | [Pouët](https://www.pouet.net/prod.php?which=31005) • [Janeway](https://janeway.exotica.org.uk/release.php?id=90685) • [EAB-Thread](https://eab.abime.net/showthread.php?t=97315) • [YouTube](https://www.youtube.com/watch?v=BWG-zseM6rU) |
| **Vision Factory — Atomix Cracktro & Intros** | Vision Factory (u. a. ex-Paranoimia-Member) | 1990 | [Flashtro](https://flashtro.com/vision-factory-atomix/) • [Pouët VF](https://www.pouet.net/prod.php?which=10664) |
| **The Sunriders Gruppe & Kooperationen** (OKS, ESI, Savage, Mad Monks) | The Sunriders / OKS Import Division | 1987–1990 | [Demozoo Gruppe](https://demozoo.org/groups/53734/) • [Pouët Gruppe](https://www.pouet.net/groups.php?which=3572) • [Janeway Sunriders](https://janeway.exotica.org.uk/author.php?id=3811) |

---

### C64-SID-, Amiga- & Film-Tributes im SunTronic-Archiv (41 Cover)

Neben über 146 eigenen Kompositionen und Serien übertrug **T.S.M.** klassische Commodore-64-SID-, frühe Amiga-Tracker- sowie Film-/Synthwave-Themen auf Holger Benls 68000-Softsynth-Engine (insgesamt **41 Cover-Module** im Archiv):

| Original-Werk / Künstler | Serie im Archiv | System / Jahr |
| :--- | :--- | :--- |
| **Nebulus / Tower Toppler** (John M. Phillips) | Nebulus-Serie (inkl. `nebulus-two.src`, `nebulusend.src` je 12 Subsongs) | Hewson / C64 (1987) |
| **Paradroid** (Andrew Braybrook / Steve Turner) | Paradroid-Serie (inkl. `paradroid.final` 7 Subsongs, `paradroid.4` 6 Subsongs) | Hewson / C64 (1985) |
| **Ballblazer** & **The Eidolon** | Lucasfilm Games | Lucasfilm Games (1984 / 1985) |
| **M.U.L.E.** (Roy Glover / Ozark Softscape) | Ozark Softscape / C64 | Electronic Arts / C64 (1983) |
| **Shades** (Chris Hülsbeck) | Chris Hülsbeck Tribute | C64 (1986) |
| **Lightforce** & **Rob Hubbard SID Tribute** (Rob Hubbard) | C64 Classics Tribute | FTL / C64 (1986) |
| **Shadowfire** & **Zoids** | C64 Classics Tribute | C64 (1985 / 1986) |
| **Winter Games** | Epyx Games Tribute | Epyx / C64 (1985) |
| **Bamiga Sector One / Ultimate Soundtracker** (Karsten Obarski) | Amiga Demoscene Tribute | Amiga (1987) |
| **Aliens** (James Horner / Martin Galway C64-Tribute) | Film & C64 Tribute | Film / C64 (1986) |
| **The Terminator — Tech Noir** (Brad Fiedel) & **Magnum, P.I.** | Film-/Synthwave- & TV-Tribute | Film / TV (1980 / 1984) |

---

### Verwandte Amiga-HTML5-Restaurationen von Enzo Cage auf GitHub

Dieses Archiv ergänzt eine ganze Serie direkter HTML5-Portierungen und Restaurationen historischer Sunriders-/OKS-Produktionen im GitHub-Profil [`enzocage`](https://github.com/enzocage):

- [`amiga-suntronic-music-collection-4-html`](https://github.com/enzocage/amiga-suntronic-music-collection-4-html) — *Suntronic Music Collection #4* (HTML5 Edition)
- [`amiga-sunriders-destroyer-html`](https://github.com/enzocage/amiga-sunriders-destroyer-html) — *The Sunriders Destroyer*
- [`amiga-bs1-tkt-destroyer-html`](https://github.com/enzocage/amiga-bs1-tkt-destroyer-html) — *BS1 / TKT / Sunriders Destroyer*
- [`amiga-oks-latest-demo-html`](https://github.com/enzocage/amiga-oks-latest-demo-html) — *OKS Latest Demo*
- [`amiga-the-ripping-yarns-html`](https://github.com/enzocage/amiga-the-ripping-yarns-html) — *The Ripping Yarns*
- [`amiga-mega-lomania-demo-html`](https://github.com/enzocage/amiga-mega-lomania-demo-html) — *Mega-Lomania Demo*
- [`amiga-latest-list-sunriders-html`](https://github.com/enzocage/amiga-latest-list-sunriders-html) — *Latest List (The Sunriders)*
- [`amiga-3rd-intro-update-html`](https://github.com/enzocage/amiga-3rd-intro-update-html) — *Sunriders 3rd Intro Update*
- [`sunriders`](https://github.com/enzocage/sunriders) — *The Sunriders Haupt-Archiv*

---

## Hardware-Galerie & Technisches Deep-Dive: Motorola 68000 & MOS 8364 Paula

Die vollständige Hardware-Referenz inklusive Chip-RAM-/Register-Tabellen, Assembler-Typika, inline SVG-Architekturschaltbildern und interaktivem **Paula-Perioden-Rechner** liegt in [docs/68000-PAULA-ARCHITEKTUR.md](docs/68000-PAULA-ARCHITEKTUR.md) sowie interaktiv im App-Tab **`📚 68k & Paula`** ([js/hw-docs.js](js/hw-docs.js)).

### Amiga 500, MC68000 & Paula in Bildern

<table align="center">
  <tr>
    <td align="center" width="50%">
      <img src="./assets/hw/amiga500_motherboard_hero.jpg" alt="Commodore Amiga 500 Rev 6A Mainboard-Architektur" width="410" /><br/>
      <sub><strong>Amiga 500 Rev 6A Mainboard</strong> — MC68000 CPU, Fat Agnus, Denise &amp; Paula am gemeinsamen Chip-RAM-Bus</sub>
    </td>
    <td align="center" width="50%">
      <img src="./assets/hw/paula_audio_pipeline_art.jpg" alt="Paula 4-Kanal Audio DMA zu DAC und Analogfilter Pipeline" width="410" /><br/>
      <sub><strong>Paula Audio-Pipeline</strong> — Chip-RAM 16-Bit-FIFO → 8-Bit-PCM-DAC → 6-Bit-PWM-Volume → 3,3 kHz Filter</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="./assets/hw/mc68000_chip_closeup.jpg" alt="Motorola MC68000 64-Pin DIP Prozessor" width="410" /><br/>
      <sub><strong>Motorola MC68000P8 (64-Pin DIP)</strong> — 7,09 MHz PAL, Big-Endian, 32-Bit-Register D0–D7 / A0–A7</sub>
    </td>
    <td align="center" width="50%">
      <img src="./assets/hw/m68k_silicon_die_art.jpg" alt="Silizium-Die-Mikrostruktur des Motorola 68000" width="410" /><br/>
      <sub><strong>MC68000 Silizium-Die</strong> — ca. 68.000 Transistoren, Dual-ALU, Mikrocode-ROM &amp; Bus-Control</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="./assets/hw/paula_8364_chip_closeup.jpg" alt="MOS 8364 Paula 48-Pin DIP Soundchip" width="410" /><br/>
      <sub><strong>MOS 8364 „Paula“ (48-Pin DIP)</strong> — 4 unabhängige 8-Bit-DMA-Kanäle mit festem L-R-R-L Panning</sub>
    </td>
    <td align="center" width="50%">
      <img src="./assets/hw/amiga_studio_workstation_art.jpg" alt="1988 Amiga 500 Demoszene-Workstation" width="410" /><br/>
      <sub><strong>1988 Amiga-Soundstudio</strong> — Historisches Arbeitsumfeld der SunTronic-Kompositionen</sub>
    </td>
  </tr>
</table>

---

### MOS 8364 „Paula“ Soundchip-Emulation

Die Emulation bildet Hardware-CPU, Speicherbus und Soundchip zyklus- bzw. samplegenau ab:

- **Motorola 68000 CPU ([js/m68k.js](js/m68k.js)):** Eigene Big-Endian-68k-CPU-Implementierung mit vollständiger Supervisor-/User-Registerbank (`D0–D7`, `A0–A7`, `PC`, `SR/CCR`), Hardware-Traps für Memory-Mapped I/O (`$DFF000–$DFF1FF` Paula/Custom-Chips, `$BFE001–$BFEFFF` CIA-A) und **20/20 bit-exakter Verifikation** gegen *Unicorn M68000* ([scripts/test_m68k.mjs](scripts/test_m68k.mjs)).
- **4× 8-Bit-DMA-Kanäle (`L-R-R-L`):**
  - Kanal `0` & `3` → **Links**, Kanal `1` & `2` → **Rechts** (live per **Pan-Swap** umschaltbar auf `R-L-L-R`).
  - Hardware-Periodenregister `AUDxPER` (`>= 113`) mit Umschaltung zwischen **PAL** (`3.546895 MHz`, `50 Hz`) und **NTSC** (`3.579545 MHz`, `60 Hz`).
  - **CIA-A Timer (`$BFE401/$BFE501`):** Dynamische Interrupt-Frequenz für variable Song-Tempi, Arpeggios und Synth-Updates.
  - **`ADKCON` (`$DFF09E`):** Hardware-Amplitudenmodulation (**AM**) und Frequenzmodulation (**FM**) benachbarter Paula-Kanäle.

---

### Die 7 SunTronic Soft-Synth-Modi (M0–M6)

Holger Benls Replay-Engine berechnet im Chip-RAM dynamisch 32-/64-Byte-Wellenformen in sieben charakteristischen Synthese-Modi:

| Modus | Name | Technische Funktionsweise auf dem 68000 | Typischer Klangcharakter |
| :---: | :--- | :--- | :--- |
| **M0** | **Wavetable Morph** | Interpoliert / überblendet schrittweise zwischen zwei Basis-Wellenformen | Fließende Pads, warme Übergänge |
| **M1** | **LPF / PRNG Noise** | Deterministisches 68k-Pseudozufallsrauschen + Software-Tiefpassfilter | Analoge Snares, Hi-Hats, Wind/FX |
| **M2** | **Dual-Wave Blend** | Addiert/mischt zwei getrennte Wavetables mit verstimmter Phase | Breite Chords, Detuned Leads |
| **M3** | **Phase-Distortion** | Verzerrt den Phasen-Lesezeiger (Casio-CZ-Prinzip) | Metallische FM-Leads, harte Bässe |
| **M4** | **2-Pole Resonant Filter** | Echtzeit-2-Pol-Resonanzfilter direkt auf der 68000-CPU | Klassische Acid-/Filter-Sweeps |
| **M5** | **Direct Wavetable** | Direkte Wellenform-Wiedergabe mit Hüllkurve, Vibrato & Ringpuffer | Klare Synth-Leads, Arpeggios |
| **M6** | **SID Resonant PWM** | Pulsweitenmodulation (PWM) + Resonanz im Stil des C64 SID 6581 | Authentische C64-Tribute-Leads & Bässe |

---

### AmigaDOS-Hunk-Format & 68k-Replay-Varianten

Die Loader-/Disassembler-/Tracker-Suite ([js/suntronic-loader.js](js/suntronic-loader.js), [js/m68k-disasm.js](js/m68k-disasm.js), [js/suntronic-tracker.js](js/suntronic-tracker.js)) unterstützt alle im Archiv vorkommenden Hunk-Layouts:

- **Magic Header `0x000003F3`** → Parsing von `HUNK_HEADER`, `HUNK_CODE` (`Hunk 0`), `HUNK_DATA` (`Hunk 1`), `HUNK_RELOC32` und `HUNK_END` direkt in einen virtuellen Amiga-Speicherraum (`Hunk 0 @ 0x010000`, `Hunk 1 @ 0x020000`).
- **3 Replay-Code-Varianten & 6 Voice-Area-Offsets:** Automatische Erkennung der Player-Offsets (`0xbec`, `0xbee`, `0xc0a` sowie `varB`) für Live-Tracking von Pattern-Position, Row, Instrumenten-Pointer, **MIDI-Export** (`exportTrackerToMidi`) sowie verlustfreies Binary-Re-Encoding beim Editieren & Speichern.

---

### SUPER HD 48 kHz Studio-Mastering-DSP (Default AN)

Der klassische Amiga 500 beschneidet Höhen durch den fixen Analog-Tiefpass (~4,5 kHz) sowie den schaltbaren **3,3 kHz LED-Filter**. Der standardmäßig aktive **⚡ SUPER HD**-Modus ([js/paula.js](js/paula.js)) hebt alle Tonquellen auf modernes Studio-Niveau — inklusive klickfreiem Crossfade beim Live-Umschalten:

1. **4-Punkt Catmull-Rom Cubic Spline Resampling:** Eliminiert Treppchen-/Aliasing-Artefakte niedriger Paula-Perioden.
2. **Volume Ramp & Micro De-Click:** Glättet harte 8-Bit-DMA-Lautstärkesprünge ohne Knackser.
3. **22 Hz DC-Blocker & < 140 Hz Mono-Bass-Kohärenz:** Zentriert den Subbass aus dem harten `L-R-R-L`-Panning (optional kompletter **Mono-Mix** per Pro-Studio-Schalter).
4. **Harmonic Air Exciter (> 3,2 kHz) & frei regelbarer 3-Band-Mastering-EQ (`Low` / `Mid` / `High`, ±12 dB):** Mit 5 Studio-Presets (*Studio*, *Flat*, *Club*, *Crisp*, *Warm*).
5. **Regelbarer Stereo Plate Reverb (0–45%, Default 13%, 4× Comb + 2× Allpass):** Natürliche Stereo-Tiefe ohne Verwaschen der Transienten.
6. **Transparent Soft-Knee Bus Limiter:** Verhindert hartes Digital-Clipping bei maximalem Headroom.

---

## Workstation-Oberfläche, Resizer & Inspektor

### Die 5 Echtzeit-Visualisierer & 10 Amiga Wave FX

| Tab | Visualisierung | Details |
| :--- | :--- | :--- |
| **Quad Paula Scopes + Spektrum** | 4× Kanal-Oszilloskop + 32-Band-FFT + Stereo VU | Jeder Kanal (`CH0..CH3`) mit Live-Note, `AUDxPER`-Hex, Instrument-Pointer und Volume-Balken; **Klick = Mute**, **Doppelklick = Solo** |
| **Stereo CRT & Lissajous XY** | Phosphor-Stereo-Wellenform + Goniometer | Zeigt Mono/Stereo-Breite und Phasenlage in Echtzeit |
| **Piano & Matrix** | 4-Oktaven Piano-Roll (`C-1..B-4`) + Channel Waterfall Matrix | Farbige Markierung aktiver Paula-Kanäle auf der Klaviatur + zeitlicher Notenverlauf plus **BPM-, dBFS- & `CLIP`-HUD** |
| **🎨 Amiga FX (10)** | 10 audioreaktive Amiga-Retro- & Wave-Visualisierungen | Live-Canvas-Demo-Engine ([js/amiga-fx.js](js/amiga-fx.js)) mit Vor/Zurück (`V`), Auto-Cycle alle 10s & HiDPI-Skalierung |
| **Paula 8364 & 68k Monitor** | Live Hardware-Register-Inspektor | `DMACON`, `ADKCON` (AM/FM-Bits), `CIA-A Timer`, `TICKS`, `PATTERN POS`, `SONG END`, `AUDxLCH/LEN/PER/VOL/Peak` |

<details>
<summary><strong>Alle 10 Amiga FX Wave-Visualisierungen (inkl. authentischem 1984 3D Boing Ball)</strong></summary>

1. **`1. Boing` — Amiga Boing Ball + Bass Wave Floor:** Authentischer 1984er-Demoszene-Look auf violettem Perspektivgitter mit diagonal rotierendem, rot-weiß kariertem 3D-Sphären-Ball (neigungs-/spinanimiert), echtem Schatten und bassreaktivem Wave-Boden.
2. **`2. Copper` — Copper Rasterbars + Sine Wave:** Klassische horizontale Amiga-Copper-Rasterbalken gekoppelt mit reaktiven Sinus-Wellenlinien.
3. **`3. Scroller` — Amiga Sine-Scroller & Starfield:** 3D-Sternenfeld mit klassischem Wellen-Textscroller und aktuellem Tracktitel.
4. **`4. Halo` — 360° Polar Paula Wave Halo:** Radiales 360°-Frequenz- & Wellenform-Spektrum um ein pulsierendes Zentrum.
5. **`5. Horizon` — Amiga Vector Horizon & Wave Mountains:** Retro-Synthwave-Perspektivhorizont mit Parallax-Wellen-Gebirgszügen.
6. **`6. Vector 3D` — 3D Vector Cube + Quad Wave Trails:** Rotierender 3D-Drahtgitterwürfel mit 4-Kanal-Paula-Spuren.
7. **`7. Plasma` — Chunky Amiga OCS Plasma + Dual Scope:** Schneller OCS-Pixel-Plasma-Effekt gepaart mit Stereo-Oszilloskopen.
8. **`8. Ridges` — 3D Perspective Wave Ridges:** Räumliches Joy-Division-/Waterfall-Frequenzrelief im Amiga-Vektorstil.
9. **`9. NeonMirror` — Symmetrical Neon Wave Mirror + Sparks:** Gespiegelte High-Contrast-Laserwelle mit energieabhängigem Partikelflug.
10. **`10. Tunnel` — Demoscene Hyperspace Wave Tunnel:** Endloser Vektortunnel aus verzerrten Audiowellenringen.

</details>

---

### Die 7 Workstation-Inspektor-Tabs

1. **Instrumente:** Alle Soft-Synth-Stimmen (M0–M6) samt animierter Wellenform-Karten und alle externen 8-Bit-PCM-Samples (`OK`, `.x Fallback`, `Fehlt`) mit **▶ Audition**-Vorhörfunktion.
2. **Tracker & Editor:** Dekodiert SunTronic-Patterns in klassische 4-Kanal-Tracker-Notation (Row-Follow, Pattern-Navigation, Edit-Mode, **Undo/Redo** (`Ctrl+Z`/`Ctrl+Y`), Pattern-Transpose **`-1` / `+1`**, **▶ Live testen**, Download `.src`, **🎹 `.MID` Export** und **💾 Save** auf Server).
3. **68k Assembler:** Vollständiger Motorola-68000-Disassembler in **11 kommentierten Sektionen** (`Paula`-/$DFF0, `CIA-A`, `Branch/JSR`, `Exec/DOS` Schnellfilter, Suche, Kopieren & `.asm`-Download).
4. **Song-Info:** Historische Track-Story, Originalwerk-Infos, MD5-Duplikat- & Serienverlinkung, klickbare Subsong-Tabelle, Hunk-Tech-Specs sowie **durchsuchbare Persönliche Notizen & Tags**.
5. **Szene & Demos:** Prominente Hero-Sektion mit [marvin&tsm.png](marvin%26tsm.png) (klickbare HD-Lightbox), 4 Retro-Amiga-SVG-Grafiken (*Amiga 500*, *MOS 8364 Paula*, *MC68000P8*, *Boing & Checkmark*), *The Sunriders*-Chronik, Demo-Links & M0–M6-Referenz.
6. **🎛 Studio & UX:** Tempo-, Pitch- & Studio-Master-EQ/Reverb-Rack, 4-Kanal-Mixer & Stem-WAV-Export, Pan-Swap, Floppy-Click, Sleep-Timer, Cue-Marker, eigene Collections, Playlist- & Backup-Export (`.M3U` / `.JSON`), interaktives 25-Tasten-Jam-Keyboard, Queue und Spiel-Verlauf.
7. **📚 68k & Paula:** Bebilderte Architektur-Dokumentation mit allen 6 Hardware-Grafiken in HD-Lightbox, Kapitel-Schnellnavigation, SVG-Bus-/Chip-Diagrammen und **interaktivem Paula-Perioden- & Noten-Rechner mit Live-Testton**.

---

### Responsives Design & Maus-/Touch-Resizing

Durch CSS **Container Queries** (`@container`) sowie **`ResizeObserver`** skaliert jedes Panel nahtlos von 4K-Desktop-Monitors bis zu schmalen Smartphone-Displays ([js/layout-resizer.js](js/layout-resizer.js)):

- **5 interaktive Split-Resizer:** Breite zwischen *Playlist* und *Arbeitsbereich* (`#resizer-main`), Höhe von *Header* (`#resizer-top`), *LCD/Controls* (`#resizer-deck`), *Visualizer vs. Inspektor* (`#resizer-right`) und mobile Inspektorhöhe (`#resizer-info-bottom`).
- **Maus, Touch & Tastatur:** Dragging per Pointer/Touch mit Echtzeit-Clamp, Tastatur-Pfeilen auf den Separatoren und **Doppelklick** zum lokalen Reset — bzw. **⊞ Reset** im Header für kompletten Layout-Reset (inkl. `localStorage`-Persistenz).

---

### Die 20 Retro-Amiga-UX-Funktionen

1. **A–B Loop (`[A]`, `[B]`, `[✕]`):** Beliebige Song-Passagen mit visuellem Seek-Bar-Balken loopen.
2. **Tempo / CIA-Takt (`50%–200%`):** Song-Geschwindigkeit in Echtzeit drosseln oder verdoppeln (inkl. Persistenz).
3. **Live Pitch Transpose (`-12..+12` Halbtöne):** Tonhöhe unabhängig vom Tempo verschieben.
4. **Paula Stereo Pan-Swap:** Sofortiger Wechsel zwischen `L-R-R-L` und `R-L-L-R`.
5. **Amiga 500 `DF0:` Floppy-Seek-Klick:** Prozedural per Web Audio synthetisiertes Diskettenlaufwerk-Geräusch beim Trackwechsel (`DF0: AN/AUS`).
6. **Interaktives Live Jam-Keyboard (`C-1..C-3`):** 25 Klaviertasten für Maus & PC-Tastatur, bespielbar mit jedem Synth-Wave oder PCM-Sample des aktiven Tracks.
7. **Live Amiga Piano-Roll:** Echtzeit-4-Oktaven-Klaviatur über alle 4 Paula-Kanäle.
8. **Live Activity Waterfall Matrix + dBFS Peak & Clip-LED:** Zeitlicher Kanalverlauf plus kalibrierte dBFS-Aussteuerungsanzeige.
9. **Up-Next Warteschlange (`+Q`):** Beliebige Tracks per `+Q` in die Play-Queue einreihen.
10. **Spiel-Verlauf, Play-Counts & Sortierung `Meistgespielt`:** Lokale Zählung und chronologische Schnellauswahl.
11. **Durchsuchbare Persönliche Song-Notizen & Tags:** Direkt im `Song-Info`-Tab speichern (`✎`-Badge in der Playlist, voll indexiert in der Live-Suche).
12. **🎲 Zufalls-Fund (`R`):** Pickt gezielt ein noch ungespieltes Unique-Modul.
13. **Window Drag & Drop (`#drop-overlay`):** Ziehe `.src`-Dateien und `instr/`-Samples direkt ins Browserfenster, um sie sofort abzuspielen.
14. **URL Deep-Links (`#track=...&sub=...&t=...`) & Copy Link (`🔗`):** Punktgenaue Links zu Track, Subsong und Timestamp kopieren & teilen.
15. **Session-Restore (`▶ Fortsetzen`):** Merkt sich beim Neuladen automatisch den letzten Track samt exakter Position.
16. **Playlist-Export (`.M3U` & `.JSON`):** Erzeugt sofort abspielbare `.m3u`-Playlists sowie Metadaten-/Notiz-Exports.
17. **Sleep-Timer (`5 / 15 / 30 / 60 Min / Track-Ende`):** Countdown mit sanftem **5-Sekunden-Fade-Out**.
18. **Zen / Visualizer-Vollbild (`⛶`, `Shift+Z`):** Fokussierter Vollbild-Modus nur für die Visualisierer (`Esc` zum Beenden).
19. **Hardware MediaSession API:** Integration in Medien-Tasten von Windows/macOS/Linux sowie System-Widgets.
20. **Workbench Tastaturkürzel-Modal (`?`) & `1–4` Kanal-Hotkeys:** Übersicht aller Hotkeys sowie sofortiges Muten/Solo-Schalten.

---

### Die 20 Pro-Features auf Studio-, Tracker-, UX- & Server-Ebene

Implementiert über [js/pro-features.js](js/pro-features.js), [js/paula.js](js/paula.js), [js/suntronic-tracker.js](js/suntronic-tracker.js), [server.js](server.js) und [manifest.json](manifest.json):

1. **Master 3-Band-Parametrik-EQ (`Low`, `Mid`, `High` ±12 dB)** in der SUPER-HD-Worklet-Kette.
2. **5 One-Click Mastering-Presets:** *Studio*, *Flat*, *Club*, *Crisp*, *Warm*.
3. **Variabler Stereo Plate Reverb Mix (`0%–45%`)** statt fixem Anteil.
4. **Hardware-Mono-Check (`MONO`):** Sofortiges Prüfen auf Monokompatibilität & Phasenlöschungen.
5. **4-Kanal Individual-Mixer (`CH0–CH3` Fader `0%–150%`):** Präzise Stimmenbalance statt reinem Mute/Solo.
6. **4-Kanal Stem-WAV-Export:** Rendert wahlweise einzelne Paula-Kanäle isoliert als Studio-`.wav`.
7. **Live-Audio-Performance-Recording (`● REC`):** Schneidet Live-Mix, EQ/Solo-Jams direkt im Browser als `.webm` mit.
8. **Visualizer PNG-Snapshot (`📷`):** Exportiert den aktiven Visualizer-Frame sofort als PNG-Bild.
9. **Standard-MIDI-Datei Export (`🎹 .MID`):** Konvertiert dekodierte SunTronic-Patterns in 4-spurige `MThd`/`MTrk` MIDI-Files (`exportTrackerToMidi`).
10. **Tracker Edit-History mit Undo / Redo (`Ctrl+Z` / `Ctrl+Y`):** Tiefgehende Rückgängig-/Wiederherstellen-Historie beim Komponieren.
11. **Tracker Pattern-Transpose (`-1` / `+1` Halbton):** Sofortiges Transponieren ganzer Patterns im Editor.
12. **Command Palette / Schnellstart (`⌘` / `Ctrl+K`):** Universelle Fuzzy-Suche über alle 212 Module, Themes, Visualisierer und App-Aktionen.
13. **Echtzeit BPM-Schätzer (`BPM` im Peak-HUD):** Berechnet live aus CIA-Timer und Song-Speed das Tempo.
14. **Track Cue-Marker / Lesezeichen:** Benannte Zeitmarken pro Modul zum sekundengenauen Anspringen.
15. **Eigene Benutzer-Collections:** Beliebige kuratierte Mixtapes & Sammlungen anlegen, filtern und verwalten.
16. **Vollständiger JSON-Backup & Restore:** Exportiert/importiert Favoriten, Notizen, Cues, Collections, Play-Counts, Layout und DSP-Settings in einer Datei.
17. **Global Click-to-Zoom Lightbox:** Einheitliches Vollbild-Modal für `marvin&tsm.png` sowie alle Hardware-Bilder.
18. **68k Disassembler Quick-Filter:** 1-Klick-Chips für `$dff0` (*Paula*), `cia` (*CIA-A*), `jsr` (*Branch/JSR*) & `library` (*Exec/DOS*) + `.asm`-Download.
19. **PWA-Web-Manifest (`manifest.json`):** Ermöglicht App-Installation mit eigenem Theme-Color & Amiga-Boing-Icon.
20. **Gzip-Kompression, `ETag`/`304 Not Modified` & `/api/health` in `server.js`:** Schnellere Ladezeiten und direkter Server-Diagnose-Endpoint.

---

### Tastaturkürzel-Referenz

| Taste | Aktion | Taste | Aktion |
| :--- | :--- | :--- | :--- |
| `Space` | Play / Pause | `V` | **Amiga FX (10 Waves)** weiterschalten |
| `↑` / `↓` / `N` / `P` | Vorheriger / Nächster Track | `U` | **⚡ SUPER HD 48 kHz** umschalten |
| `←` / `→` | **Vorspulen / Zurückspulen (±5s)** | `L` | Amiga A500 3,3-kHz-**LED-Filter** |
| `1` – `4` | Kanal `CH0–CH3` **Mute** | `F` | Track als Favorit (`★`) markieren |
| `Shift + 1` – `4` | Kanal `CH0–CH3` **Solo** | `Shift + Z` | **Zen / Visualizer-Vollbild** |
| `A` / `B` | **A–B Loop** Start / Ende setzen | `Ctrl + K` | **Command Palette** öffnen |
| `R` | **🎲 Zufalls-Fund** (ungespielt) | `Ctrl + Z` / `Y` | **Tracker Undo / Redo** |
| `Z S X D C V G B H N J M ,` | **Live Jam-Keyboard** (`C-2..C-3`) | `?` / `Esc` | Hilfe öffnen / Modals & Zen schließen |

---

## Katalog- & Serien-Übersicht

Die integrierte Bibliothek in [js/catalog-data.js](js/catalog-data.js) ordnet sämtliche 212 Hunk-Dateien inklusive automatischer MD5-Duplikaterkennung, Instrument-Zählung und historischer Storys:

<details>
<summary><strong>Top-15-Serien & alle 4 Multi-Subsong-Suiten ausklappen</strong></summary>

### Top-Serien im Archiv

| Serie / Rubrik | Anzahl Module |
| :--- | :---: |
| **Suntronic Music Disks** | 42 |
| **Time-Serie** | 30 |
| **Sunriders Originals** | 29 |
| **Player & Demo Routines** | 17 |
| **Tank-Serie** | 10 |
| **Nebulus / Tower Toppler** | 8 |
| **Paradroid (C64/Amiga)** | 8 |
| **Sound-Demos** | 8 |
| **Kompo-Serie** | 6 |
| **C64 Classics Tribute** | 6 |
| **Orbital-Serie** | 6 |
| **Lucasfilm Games** (*Ballblazer* etc.) | 4 |
| **MIC-Serie** | 4 |
| **Ozark Softscape / C64** (*M.U.L.E.*) | 4 |
| **Bluesong-Serie** | 3 |

### Multi-Subsong-Suiten (37 Subsongs kombiniert)

| Datei | Titel | Subsongs | Variante |
| :--- | :--- | :---: | :--- |
| `nebulus-two.src` | *Nebulus II — Complete 12-Subsong Suite* | **12** | Hybrid PCM |
| `nebulusend.src` | *Nebulus — Ending & Complete Suite (12 Subsongs)* | **12** | Hybrid PCM |
| `paradroid.final` | *Paradroid — Final Edition (7 Subsongs)* | **7** | Hybrid PCM |
| `paradroid.4` | *Paradroid (6-Subsong Build .4)* | **6** | Hybrid PCM |

</details>

---

## Systemarchitektur & Dateistruktur

```mermaid
flowchart LR
  UI["UI, Themes & Resizer (index.html, layout-resizer.js)"] --> APP["SunTronicApp (js/app.js)"]
  UX["20 Retro UX + 20 Pro Features (ux-extras.js, pro-features.js)"] --> APP
  HW["68k & Paula Doku + Lightbox (hw-docs.js, assets/hw/*.jpg)"] --> UI
  APP -->|"Load Binary + PCM Map"| BRIDGE["AudioBridge (js/audio-bridge.js)"]
  BRIDGE -->|"Web Audio AudioWorklet"| WORKLET["PaulaWorkletProcessor (js/paula-worklet.js)"]
  WORKLET -->|"Tick Loop"| RT["SunTronicRuntime (js/suntronic-loader.js)"]
  RT <-->|"68k Instructions"| CPU["M68K CPU Emu (js/m68k.js)"]
  CPU -->|"Custom Chip Writes ($DFF0xx / $BFE4xx)"| PAULA["Paula 8364 + SUPER HD / EQ DSP (js/paula.js)"]
  PAULA -->|"48kHz Stereo Out"| WORKLET
  PAULA -->|"Telemetry"| VIZ["Visualizers & 10 Amiga FX (visualizers.js, amiga-fx.js)"]
  MODBUF["Amiga Hunk Binary (.src)"] --> DIS["68k Disassembler (js/m68k-disasm.js)"]
  MODBUF --> TRK["Tracker, MIDI & Re-Encoder (js/suntronic-tracker.js)"]
  BRIDGE -->|"WAV Render -> FFmpeg 320k"| SRV["Node Server + Gzip/ETag (server.js)"]
```

<details>
<summary><strong>Vollständige Projekt-Dateistruktur anzeigen</strong></summary>

| Pfad | Aufgabe |
| :--- | :--- |
| [index.html](index.html) | Haupt-Workstation (LCD + Porträt, Duo-Spotlight, Transport, 5 Visualisierer + 10 FX, 7 Tabs, Modals) |
| [styles.css](styles.css) | 4-Theme-System (`light` Default, `copper`, `wb13`, `wb31`), Container Queries, CRT-Scanlines, Zen & Lightbox |
| [manifest.json](manifest.json) | PWA-Manifest mit SVG-Boing-Ball-Icon und Theme-Metadaten |
| [server.js](server.js) | Null-Abhängigkeiten-HTTP-Server (`127.0.0.1:8088`), Gzip + ETag/304, `/api/health`, `/api/scan`, `/api/export-mp3`, `/api/save-module` |
| [start_player.bat](start_player.bat) | 1-Klick-Windows-Launcher (startet Node-Server + Browser) |
| [js/app.js](js/app.js) | Hauptcontroller: Playlist, Sort/Filter, Suche, Audio-Steuerung, Tracker- & Disassembler-Orchestrierung |
| [js/ux-extras.js](js/ux-extras.js) | Die 20 Retro-UX-Funktionen (Studio-Rack, Jam-Keyboard, Queue, History, Notizen, Sleep, Export, Links) |
| [js/pro-features.js](js/pro-features.js) | Pro-Studio-Erweiterungen (EQ/Presets/Reverb/Mono/Mixer, Stems, Live-REC, Snapshot, Cues, Collections, Command Palette, Backup) |
| [js/layout-resizer.js](js/layout-resizer.js) | Maus-/Touch-/Tastatur-Split-Resizer & `ResizeObserver` mit `localStorage`-Persistenz |
| [js/amiga-fx.js](js/amiga-fx.js) | Die 10 audioreaktiven Amiga Wave FX inkl. authentischem 1984 3D Boing Ball |
| [js/hw-docs.js](js/hw-docs.js) | Interaktive `68k & Paula`-Hardware-Doku, Perioden-Rechner, SVG-Diagramme & globale HD-Lightbox |
| [js/paula.js](js/paula.js) | MOS-8364-Paula-Synthese + SUPER-HD-48kHz-DSP + 3-Band-EQ/Reverb/Mono/Channel-Gains |
| [js/paula-worklet.js](js/paula-worklet.js) | AudioWorklet-Thread für latenzfreie Echtzeit-Wiedergabe und Telemetrie-Streaming |
| [js/audio-bridge.js](js/audio-bridge.js) | Bridge zwischen UI und AudioWorklet + Offline-Stereo-/Stem-WAV- & MP3-Rendering |
| [js/m68k.js](js/m68k.js) | Motorola-68000-CPU-Emulator (Big Endian, Supervisor/CCR, Hardware-Traps) |
| [js/suntronic-loader.js](js/suntronic-loader.js) | AmigaDOS-Hunk-Parser (`0x000003F3`) & Runtime mit Erkennung aller 6 Voice-Area-Varianten |
| [js/m68k-disasm.js](js/m68k-disasm.js) | 68k-Disassembler mit 11 kommentierten Sektionen für SunTronic-Binaries |
| [js/suntronic-tracker.js](js/suntronic-tracker.js) | Tracker-Dekoder, `exportTrackerToMidi` (`.MID`) und binärer Re-Encoder (`encodeEditedSunTronicModule`) |
| [js/visualizers.js](js/visualizers.js) | Quad-Scopes, 32-Band-Spektrum, Stereo CRT, Lissajous XY, Piano-Roll, Waterfall-Matrix & Register-Monitor |
| [js/catalog-data.js](js/catalog-data.js) | Vollständiger Metadaten-Katalog aller 212 Module, MD5s, Instrumente & Storys |
| [docs/68000-PAULA-ARCHITEKTUR.md](docs/68000-PAULA-ARCHITEKTUR.md) | Ausführliche Hardware-Referenz zu Amiga 500, MC68000 und MOS 8364 Paula |
| `assets/suntronic-logo.jpg` & `assets/ui/*.png` | Originales 1988er SunTronic Chrome-/Kupfer-Logo + Live-Workstation-Vorschau |
| `assets/hw/*.jpg` | 6 Hardware-Illustrationen (Amiga 500 Mainboard, MC68000, Silizium-Die, MOS 8364 Paula, Studio) |
| [marvin&tsm.png](marvin%26tsm.png) | Originales Schwarzweiß-Archivporträt von Marvin the Sunrider & T.S.M. |
| `scripts/build_catalog.py` | Analyseskript zur Extraktion von Hunks, Instrumenten, Längen & Duplikaten in `js/catalog-data.js` |
| `scripts/export_all_mp3.mjs` / `export_mp3_worker.mjs` | Paralleler Batch-Exporter für alle **245 Subsongs** als 44.1 kHz 320 kbps SUPER-HD-MP3s |
| `scripts/test_m68k.mjs` / `verify_m68k.py` | Bit-exakte CPU-Regressionstests gegen Unicorn Engine |
| `SUNTronicTunes-20261127T164806Z-1-001/` | Alle 212 originalen SunTronic-Amiga-Dateien + 160 Samples in `instr/` |

</details>

---

## Installation, Schnellstart, MP3-Export & Tests

### 1. Player starten (Windows 1-Klick oder Node.js)

```bash
# Option A (Windows): Doppelklick auf start_player.bat
start_player.bat

# Option B (Cross-Platform via Node.js >= 18):
node server.js
# -> Browser: http://127.0.0.1:8088  |  Server-Status: http://127.0.0.1:8088/api/health
```

> **Statischer Betrieb (z. B. GitHub Pages / beliebiger Webserver):** Das Frontend benötigt für Playback, Visualizer, Tracker, MIDI-Export und alle UX-/Pro-Features **keinen** Node-Backend-Prozess (`server.js` liefert lediglich FFmpeg-MP3-Encoding, `/api/save-module`, `/api/scan` und `/api/health`). Alternativ lassen sich Module + `instr/` per **ORDNER**-Button oder **Drag & Drop** lokal im Browser laden.

### 2. Einzel-Export (WAV / Stems / MIDI / MP3) & Batch-Export aller 245 Tracks

Für den MP3-Export wird **FFmpeg** (`ffmpeg` im `PATH`, mit `libmp3lame`) benötigt:

```bash
# Alle 245 Subsongs im SUPER HD Modus (44.1 kHz Stereo, 320 kbps CBR, ID3v2) in mp3/ rendern:
node scripts/export_all_mp3.mjs
```

> *Hinweis zum Git-Repository:* Der generierte `mp3/`-Ordner (für 245 MP3s) ist via [`.gitignore`](.gitignore) vom Git-Push ausgenommen, damit das Repository kompakt bleibt. Mit dem obigen Befehl lässt sich das komplette MP3-Archiv jederzeit lokal neu rendern.

### 3. Verifikation & Tests

```bash
# Bit-exakter 68000-CPU- & 212-Modul-Smoketest:
node scripts/test_m68k.mjs

# Katalog-Metadaten neu aus den Amiga-Binaries generieren (Python 3):
python scripts/build_catalog.py
```

---

## Preservation & Danksagungen

Dieses Projekt dient der **historischen Bewahrung der Amiga-500-Demoszene-Musik (1987–1992)** rund um **The Sunriders**, **T.S.M. (The Sound Machine / Felix Vincent Enzio Schmidt / Enzo Cage)**, **Holger Benl** und **Marvin the Sunrider**. Alle 212 originalen AmigaDOS-Hunk-Dateien und 160 Samples verbleiben unverändert im Archivverzeichnis.

> *Amiga forever — 4 channels of 8-bit DMA, 3.54 MHz of pure Motorola 68000 soul.* ⚡

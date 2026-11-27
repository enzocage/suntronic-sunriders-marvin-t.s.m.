# 🎹 SunTronic Amiga 500 Paula 8364 & Motorola 68000 Synth Workstation

[![Platform](https://img.shields.io/badge/Platform-Commodore%20Amiga%20500%20(OCS%2FECS)-0055AA?style=for-the-badge)](https://www.amiga.com)
[![CPU](https://img.shields.io/badge/CPU-Motorola%2068000%20Emu-FF7B1C?style=for-the-badge)](#technisches-deep-dive-68000-paula-8364--soft-synth)
[![Audio](https://img.shields.io/badge/Audio-MOS%208364%20Paula%20%2B%20SUPER%20HD%2048kHz-1D70B8?style=for-the-badge)](#super-hd-48-khz-studio-mastering-dsp-default-an)
[![Archive](https://img.shields.io/badge/Archive-212%20Modules%20%E2%80%A2%20245%20Subsongs-28A745?style=for-the-badge)](#katalog--serien-%C3%BCbersicht)
[![Themes](https://img.shields.io/badge/UI-Light%20(Default)%20%2F%20Copper%20%2F%20WB%201.3%20%2F%20WB%203.1-6F42C1?style=for-the-badge)](#visualisierer--inspektor-oberfl%C3%A4che)
[![Dependencies](https://img.shields.io/badge/Runtime%20Deps-Zero%20(Vanilla%20ESM%20%2B%20AudioWorklet)-334155?style=for-the-badge)](#systemarchitektur--dateistruktur)

> **Native Motorola-68000- & MOS-8364-„Paula“-Web-Workstation für das komplette SunTronic-Musikarchiv von *The Sunriders* (*T.S.M.*, *Holger Benl*, *Marvin the Sunrider* & *OKS Import Division*, 1987–1992).**
> 📚 **Bebilderte Hardware-Architektur-Doku (68000 & Paula 8364):** [docs/68000-PAULA-ARCHITEKTUR.md](docs/68000-PAULA-ARCHITEKTUR.md) (sowie direkt im App-Tab `📚 68k & Paula`).
> Spielt alle **212 originalen AmigaDOS-Hunk-Assembler-Module** (**245 Subsongs**, ca. **270,7 Minuten** / 4,5 Stunden Laufzeit) samt **160 externer 8-Bit-PCM-Samples** direkt im Browser — wahlweise im **SUPER HD 48 kHz Mastering-Modus (Default)** oder als originalgetreue **Amiga 500 Paula (3,54 MHz PAL / NTSC + A500-LED-Filter)** — inklusive **Live-68k-Disassembler**, **SunTronic-Tracker & Binary-Re-Encoder mit Edit/Save**, **4 Echtzeit-Visualisierern** und **20 Retro-Synthesizer-UX-Funktionen**.

<p align="center">
  <img src="./marvin%26tsm.png" alt="Marvin the Sunrider & T.S.M. (Felix Vincent Enzio Schmidt / Enzo Cage) — The Sunriders" width="420" /><br/>
  <em>Marvin the Sunrider &amp; T.S.M. (Felix Vincent Enzio Schmidt / Enzo Cage) — The Sunriders (Original-Archivfoto)</em>
</p>

---

## Inhaltsverzeichnis

1. [Projekt-Überblick & Kennzahlen](#projekt-%C3%BCberblick--kennzahlen)
2. [Demoszene-Chronik: The Sunriders, SunTronic, Marvin the Sunrider & T.S.M.](#demoszene-chronik-the-sunriders-suntronic-marvin-the-sunrider--tsm-19871992)
   - [Biografien & Credits](#biografien--credits)
   - [Demos, Intros, Cracktros & Musicdisks mit SunTronic-Musik (inkl. URLs)](#demos-intros-cracktros--musicdisks-mit-suntronic-musik-inkl-urls)
   - [Verwandte Amiga-HTML5-Restaurationen von Enzo Cage auf GitHub](#verwandte-amiga-html5-restaurationen-von-enzo-cage-auf-github)
3. [Technisches Deep-Dive: 68000, Paula 8364 & Soft-Synth](#technisches-deep-dive-68000-paula-8364--soft-synth)
   - [MOS 8364 „Paula“ Soundchip-Emulation](#mos-8364-paula-soundchip-emulation)
   - [Die 7 SunTronic Soft-Synth-Modi (M0–M6)](#die-7-suntronic-soft-synth-modi-m0m6)
   - [AmigaDOS-Hunk-Format & 68k-Replay-Varianten](#amigados-hunk-format--68k-replay-varianten)
   - [SUPER HD 48 kHz Studio-Mastering-DSP (Default AN)](#super-hd-48-khz-studio-mastering-dsp-default-an)
4. [Visualisierer & Inspektor-Oberfläche](#visualisierer--inspektor-oberfl%C3%A4che)
   - [Die 4 Echtzeit-Visualisierer](#die-4-echtzeit-visualisierer)
   - [Die 6 Workstation-Inspektor-Tabs](#die-6-workstation-inspektor-tabs)
   - [Die 20 Retro-Amiga-UX-Funktionen](#die-20-retro-amiga-ux-funktionen)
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
| **Repertoire** | **146** Sunriders Originals / Serien • **41** C64-/Game-Covers |
| **UI-Designs (Themes)** | **Light (Default)**, **Sunriders Copper**, **Workbench 1.3**, **Workbench 3.1** |
| **Abhängigkeiten zur Laufzeit** | **0** npm-Pakete — reines HTML5, CSS3, ES Modules & AudioWorklet |

---

## Demoszene-Chronik: The Sunriders, SunTronic, Marvin the Sunrider & T.S.M. (1987–1992)

### Biografien & Credits

**The Sunriders** waren eine zwischen ca. **1987 und 1990** international aktive Amiga-Demo-, Cracking- und Musikgruppe mit Mitgliedern in Deutschland, Schweden, Island und den Niederlanden, zeitweise auch organisiert als Untersektion bzw. Partner der **OKS Import Division** (*OKS = Olly, Kalle & Sam / OKS Import Division*). Aus dem deutschen Kern der Gruppe entstanden das **SunTronic-Soundsystem**, frühe OCS/ECS-Intros und Cracktros, mehrere *Suntronic Music Collections* und *Sounddisks* sowie Diskmags wie *The Golden Sun News*.

| Scener / Mitglied | Rolle | Historischer Beitrag & Links |
| :--- | :--- | :--- |
| **T.S.M.** (*The Sound Machine* / **Felix Vincent Enzio Schmidt** / **Enzo Cage**) | Komponist, Grafiker, Musiker | Schöpfer von über **200 SunTronic-Tracks** (darunter sowohl eigene Originals als auch kongeniale Amiga-Umsetzungen klassischer C64-SID-Soundtracks wie *Nebulus*, *Paradroid*, *Ballblazer*, *Delta*, *Sanxion* oder *M.U.L.E.*). Seine leichten Soft-Synth-Melodien verbreiteten sich über unzählige Amiga-Cracktros und Packdisks weltweit.<br>• [Demozoo: T.S.M.](https://demozoo.org/sceners/66034/) • [Janeway Exotica: TSM](https://janeway.exotica.org.uk/author.php?id=50086) • [Enzo Cage Archiv](https://www.enzocage.de/?page_id=1575) |
| **Holger Benl** | Engine-Coder (68000 Assembler) | Schulfreund von Felix Schmidt; programmierte **1988 auf einem Commodore Amiga 500** die komplette 68000-Assembler-Replay-Routine und den Echtzeit-Softsynth-Kern (Modi **M0–M6**) von SunTronic, sodass Musikstücke mit komplexen Filter- und PWM-Klängen in winzige **6–12 KB** Chip-RAM passten. |
| **Marvin the Sunrider** | Intro-Coder, Copper-Artist, Text-Autor | Deutsches Kernmitglied von **The Sunriders**. Bekannt für markante frühe Amiga-Copper-Color-Listen, Vektor-/Scroll-Intros und Szene-Scrollers, u. a. in *TSM Sample - Intro* (Aug 1988), *Released A New Intro Again* (1988) und der *Mega-Lomania Demo* (1989).<br>• [Demozoo: The Sunriders](https://demozoo.org/groups/53734/) • [Demozoo: Sunriders / OKS](https://demozoo.org/groups/54209/) |

---

### Demos, Intros, Cracktros & Musicdisks mit SunTronic-Musik (inkl. URLs)

Weil SunTronic-Dateien dank Echtzeit-Wellenform-Synthese oft nur **6–12 KB** statt hunderter Kilobyte an PCM-Samples benötigten, waren sie auf dem Amiga 500 ideal für **Bootblocks, Cracktros, Packdisks, Diskmags und Musicdisks**:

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

## Technisches Deep-Dive: 68000, Paula 8364 & Soft-Synth

### MOS 8364 „Paula“ Soundchip-Emulation

Die Emulation bildet Hardware-CPU, Speicherbus und Soundchip zyklus- bzw. samplegenau ab:

- **Motorola 68000 CPU (`js/m68k.js`):** Eigene Big-Endian-68k-CPU-Implementierung mit vollständiger Supervisor-/User-Registerbank (`D0–D7`, `A0–A7`, `PC`, `SR/CCR`), Hardware-Traps für Memory-Mapped I/O (`$DFF000–$DFF1FF` Paula/Custom-Chips, `$BFE001–$BFEFFF` CIA-A) und **20/20 bit-exakter Verifikation** gegen *Unicorn M68000* ([scripts/test_m68k.mjs](scripts/test_m68k.mjs)).
- **4× 8-Bit-DMA-Kanäle (`L-R-R-L`):**
  - Kanal `0` & `3` → **Links**, Kanal `1` & `2` → **Rechts** (oder via Live-**Pan-Swap** umschaltbar auf `R-L-L-R`).
  - Hardware-Periodenregister `AUDxPER` (`>= 113`) mit Umschaltung zwischen **PAL** (`3.546895 MHz`, `50 Hz`) und **NTSC** (`3.579545 MHz`, `60 Hz`).
  - **CIA-A Timer (`$BFE401/$BFE501`):** Dynamische Interrupt-Frequenz für variable Song-Tempi, Arpeggios und Synth-Updates.
  - **`ADKCON` (`$DFF09E`):** Unterstützung für Hardware-Amplitudenmodulation (**AM**) und Frequenzmodulation (**FM**) benachbarter Paula-Kanäle.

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

Die Loader-/Disassembler-/Tracker-Suite ([suntronic-loader.js](js/suntronic-loader.js), [m68k-disasm.js](js/m68k-disasm.js), [suntronic-tracker.js](js/suntronic-tracker.js)) unterstützt alle im Archiv vorkommenden Hunk-Layouts:

- **Magic Header `0x000003F3`** → Parsing von `HUNK_HEADER`, `HUNK_CODE` (`Hunk 0`), `HUNK_DATA` (`Hunk 1`), `HUNK_RELOC32` und `HUNK_END` direkt in einen virtuellen Amiga-Speicherraum (`Hunk 0 @ 0x010000`, `Hunk 1 @ 0x020000`).
- **3 Replay-Code-Varianten & 6 Voice-Area-Offsets:** Automatische Erkennung der Player-Offsets (`0xbec`, `0xbee`, `0xc0a` sowie `varB`) für sicheres Live-Tracking von Pattern-Position, Row, Instrumenten-Pointer und Binary-Re-Encoding beim Editieren & Speichern.

---

### SUPER HD 48 kHz Studio-Mastering-DSP (Default AN)

Der klassische Amiga 500 schneidet Höhen hart durch den fixen Analog-Tiefpass (~4,5 kHz) sowie optional den **3,3 kHz LED-Filter** ab. Der standardmäßig aktive **⚡ SUPER HD**-Modus ([js/paula.js](js/paula.js)) hebt alle Tonquellen über eine 6-stufige Floating-Point-DSP-Kette auf modernes Studio-Niveau — mit klickfreiem **25-ms-Crossfade** beim Umschalten:

1. **4-Punkt Catmull-Rom Cubic Spline Resampling:** Eliminiert Treppchen-/Aliasing-Artefakte niedriger Paula-Perioden.
2. **350 Hz Volume Ramp & Micro De-Click:** Glättet harte 8-Bit-DMA-Lautstärkesprünge ohne Knackser.
3. **22 Hz DC-Blocker & < 140 Hz Mono-Bass-Kohärenz:** Zentriert den Subbass aus dem harten `L-R-R-L`-Panning für druckvolle Club-/Kopfhörer-Wiedergabe.
4. **Harmonic Air Exciter (> 3,2 kHz) & 3-Band Mastering EQ:** Verleiht alten 8-Bit-Samples und Soft-Synths frische Präsenz und Brillanz.
5. **13 % Studio Stereo Plate Reverb (4× Comb + 2× Allpass):** Natürliche Stereo-Tiefe ohne Verwaschen der Transienten.
6. **Transparent Soft-Knee Bus Limiter:** Verhindert hartes Digital-Clipping bei maximalem Headroom.

---

## Visualisierer & Inspektor-Oberfläche

### Die 4 Echtzeit-Visualisierer

| Tab | Visualisierung | Details |
| :--- | :--- | :--- |
| **Quad Paula Scopes + Spektrum** | 4× Kanal-Oszilloskop + 32-Band-FFT + Stereo VU | Jeder Kanal (`CH0..CH3`) mit Live-Note, `AUDxPER`-Hex, Instrument-Pointer und Volume-Balken; **Klick = Mute**, **Doppelklick = Solo** |
| **Stereo CRT & Lissajous XY** | Phosphor-Stereo-Wellenform + Goniometer | Zeigt Mono/Stereo-Breite und Phasenlage in Echtzeit |
| **Piano & Matrix** | 4-Oktaven Piano-Roll (`C-1..B-4`) + Channel Waterfall Matrix | Farbige Markierung aktiver Paula-Kanäle auf der Klaviatur + zeitlicher Notenverlauf plus dauerhaftes **dBFS Peak Meter & `CLIP`-LED** |
| **Paula 8364 & 68k Monitor** | Live Hardware-Register-Inspektor | `DMACON`, `ADKCON` (AM/FM-Bits), `CIA-A Timer`, `TICKS`, `PATTERN POS`, `SONG END`, `AUDxLCH/LEN/PER/VOL/Peak` |

### Die 6 Workstation-Inspektor-Tabs

1. **Instrumente:** Alle Soft-Synth-Stimmen (M0–M6) samt animierter Echtzeit-Wellenform-Karten und alle externen 8-Bit-PCM-Samples (`OK`, `.x Fallback`, `Fehlt`) mit **▶ Audition**-Vorhörfunktion.
2. **Tracker & Editor:** Dekodiert SunTronic-Patterns in klassische 4-Kanal-Tracker-Notation (Row-Follow, Pattern-Navigation, Live-Edit-Mode für Note/Instrument/Effekt, **▶ Live testen**, Download `.src` und direktes **💾 Save** über den Node-Server).
3. **68k Assembler:** Vollständiger Motorola-68000-Disassembler in **11 kommentierten Sektionen** (Init, Subsong, Interrupt, M0–M6 Synth-Routinen, Paula Hardware-Writes `$DFF0xx`) mit Sektionensprüngen, Suche und Zwischenablage-Export.
4. **Song-Info:** Historische Track-Story, Originalwerk-Infos, MD5-Duplikat- & Serienverlinkung, klickbare Subsong-Tabelle, Hunk-Tech-Specs sowie **durchsuchbare Persönliche Notizen & Tags**.
5. **Szene & Demos:** Integriertes Demoszene-Dossier zu *The Sunriders*, *T.S.M.*, *Marvin the Sunrider*, *Holger Benl*, Produktionen und den 7 Synth-Modi.
6. **🎛 Studio & UX:** Tempo- & Pitch-Rack, Pan-Swap, Floppy-Click, Sleep-Timer, Playlist-Export (`.M3U` / `.JSON`), interaktives 25-Tasten-Jam-Keyboard, Up-Next-Warteschlange und Spiel-Verlauf.

---

### Die 20 Retro-Amiga-UX-Funktionen

1. **A–B Loop (`[A]`, `[B]`, `[✕]`):** Beliebige Song-Passagen mit visuellem Seek-Bar-Balken loopen.
2. **Tempo / CIA-Takt (`50%–200%`):** Song-Geschwindigkeit in Echtzeit drosseln oder verdoppeln (inkl. Persistenz).
3. **Live Pitch Transpose (`-12..+12` Halbtöne):** Tonhöhe unabhängig vom Tempo verschieben.
4. **Paula Stereo Pan-Swap:** Sofortiger Wechsel zwischen `L-R-R-L` und `R-L-L-R`.
5. **Amiga 500 `DF0:` Floppy-Seek-Klick:** Prozedural per Web Audio synthetisiertes Diskettenlaufwerk-Geräusch beim Trackwechsel (`DF0: AN/AUS`).
6. **Interaktives Live Jam-Keyboard (`C-1..C-3`):** 25 Klaviertasten für Maus & PC-Tastatur, bespielbar mit jedem Synth-Wave oder PCM-Sample des aktiven Tracks.
7. **Visualizer #4: Live Amiga Piano-Roll:** Echtzeit-4-Oktaven-Klaviatur über alle 4 Paula-Kanäle.
8. **Live Activity Waterfall Matrix + dBFS Peak & Clip-LED:** Zeitlicher Kanalverlauf plus kalibrierte dBFS-Aussteuerungsanzeige.
9. **Up-Next Warteschlange (`+Q`):** Beliebige Tracks per `+Q` in die Play-Queue einreihen.
10. **Spiel-Verlauf, Play-Counts & Sortierung `Meistgespielt`:** Lokale Zählung und chronologische Schnellauswahl.
11. **Durchsuchbare Persönliche Song-Notizen & Tags:** Direkt im `Song-Info`-Tab speichern (`✎`-Badge in der Playlist, voll indexiert in der Live-Suche).
12. **🎲 Zufalls-Fund (`R`):** Pickt gezielt ein noch ungespieltes Unique-Modul.
13. **Window Drag & Drop (`#drop-overlay`):** Ziehe `.src`-Dateien und `instr/`-Samples direkt ins Browserfenster, um sie sofort abzuspielen.
14. **URL Deep-Links (`#track=...&sub=...&t=...`) & Copy Link (`🔗`):** Punktgenaue Links zu Track, Subsong und Timestamp kopieren & teilen.
15. **Session-Restore (`▶ Fortsetzen`):** Merkt sich beim Neuladen automatisch den letzten Track samt exakter Position.
16. **Playlist-Export (`.M3U` & `.JSON`):** Erzeugt sofort abspielbare `.m3u`-Playlists (mit korrekten `mp3/`-Pfaden) sowie Metadaten-/Notiz-Exports.
17. **Sleep-Timer (`5 / 15 / 30 / 60 Min / Track-Ende`):** Countdown mit sanftem **5-Sekunden-Fade-Out**.
18. **Zen / Visualizer-Vollbild (`⛶`, `Shift+Z`):** Fokussierter Vollbild-Modus nur für die Visualisierer (`Esc` zum Beenden).
19. **Hardware MediaSession API:** Integration in Medien-Tasten von Windows/macOS/Linux sowie System-Widgets.
20. **Workbench Tastaturkürzel-Modal (`?`) & `1–4` Kanal-Hotkeys:** Übersicht aller Hotkeys sowie sofortiges Muten/Solo-Schalten.

---

### Tastaturkürzel-Referenz

| Taste | Aktion | Taste | Aktion |
| :--- | :--- | :--- | :--- |
| `Space` | Play / Pause | `U` | **⚡ SUPER HD 48 kHz** umschalten |
| `↑` / `↓` / `N` / `P` | Vorheriger / Nächster Track | `L` | Amiga A500 3,3-kHz-**LED-Filter** |
| `←` / `→` | **Vorspulen / Zurückspulen (±5s)** | `F` | Track als Favorit (`★`) markieren |
| `1` – `4` | Kanal `CH0–CH3` **Mute** | `Shift + Z` | **Zen / Visualizer-Vollbild** |
| `Shift + 1` – `4` | Kanal `CH0–CH3` **Solo** | `Z S X D C V G B H N J M ,` | **Live Jam-Keyboard** (`C-2..C-3`) |
| `A` / `B` | **A–B Loop** Start / Ende setzen | `?` | Workbench Tastaturkürzel-Modal |
| `R` | **🎲 Zufalls-Fund** (ungespielt) | `Esc` | Modal bzw. Zen-Modus schließen |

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
  UI["UI & Themes (Light / Copper / WB 1.3 / WB 3.1)"] --> APP["SunTronicApp (js/app.js)"]
  UX["20 Retro UX Features (js/ux-extras.js)"] --> APP
  APP -->|"Load Binary + PCM Map"| BRIDGE["AudioBridge (js/audio-bridge.js)"]
  BRIDGE -->|"Web Audio AudioWorklet"| WORKLET["PaulaWorkletProcessor (js/paula-worklet.js)"]
  WORKLET -->|"Tick Loop"| RT["SunTronicRuntime (js/suntronic-loader.js)"]
  RT <-->|"68k Instructions"| CPU["M68K CPU Emu (js/m68k.js)"]
  CPU -->|"Custom Chip Writes ($DFF0xx / $BFE4xx)"| PAULA["Paula 8364 + SUPER HD DSP (js/paula.js)"]
  PAULA -->|"48kHz Stereo Out"| WORKLET
  PAULA -->|"Telemetry (Waves, FFT, dBFS, Ch0-3)"| VIZ["4 Visualizers (js/visualizers.js)"]
  MODBUF["Amiga Hunk Binary (.src)"] --> DIS["68k Disassembler (js/m68k-disasm.js)"]
  MODBUF --> TRK["Tracker & Binary Re-Encoder (js/suntronic-tracker.js)"]
  BRIDGE -->|"WAV Render -> FFmpeg 320k"| SRV["Node HTTP Server (server.js)"]
```

<details>
<summary><strong>Vollständige Projekt-Dateistruktur anzeigen</strong></summary>

| Pfad | Aufgabe |
| :--- | :--- |
| [index.html](index.html) | Haupt-Workstation (Transport, Seek + A–B Loop, 4 Visualisierer, 6 Inspektor-Tabs, Modals) |
| [styles.css](styles.css) | 4-Theme-Designsystem (`light` Default, `copper`, `wb13`, `wb31`), CRT-Scanlines, Responsive & Zen-Layout |
| [server.js](server.js) | Null-Abhängigkeiten-HTTP-Server (`127.0.0.1:8088`), `/api/scan`, `/api/export-mp3` (FFmpeg) & `/api/save-module` |
| [start_player.bat](start_player.bat) | 1-Klick-Windows-Launcher (startet Node-Server + Browser) |
| [js/app.js](js/app.js) | Hauptcontroller: Playlist, Sort/Filter, Suche, Audio-Steuerung, Tracker- & Disassembler-Orchestrierung |
| [js/ux-extras.js](js/ux-extras.js) | Modul für die 20 Retro-UX-Funktionen (Studio-Rack, Jam-Keyboard, Queue, History, Notizen, Sleep, Export, Links) |
| [js/paula.js](js/paula.js) | MOS-8364-Paula-Synthese + SUPER-HD-48kHz-DSP + Speed/Pitch/PanSwap/A-B-Loop/Peak-dBFS |
| [js/paula-worklet.js](js/paula-worklet.js) | AudioWorklet-Thread für latenzfreie Echtzeit-Wiedergabe und Telemetrie-Streaming |
| [js/audio-bridge.js](js/audio-bridge.js) | Bridge zwischen UI und AudioWorklet + Offline-WAV-/MP3-Rendering |
| [js/m68k.js](js/m68k.js) | Motorola-68000-CPU-Emulator (Big Endian, Supervisor/CCR, Hardware-Traps) |
| [js/suntronic-loader.js](js/suntronic-loader.js) | AmigaDOS-Hunk-Parser (`0x000003F3`) & Runtime mit Erkennung aller 6 Voice-Area-Varianten |
| [js/m68k-disasm.js](js/m68k-disasm.js) | 68k-Disassembler mit 11 kommentierten Sektionen für SunTronic-Binaries |
| [js/suntronic-tracker.js](js/suntronic-tracker.js) | Dekoder und binärer Re-Encoder (`encodeEditedSunTronicModule`) für Live-Pattern-Edits |
| [js/visualizers.js](js/visualizers.js) | Quad-Scopes, 32-Band-Spektrum, Stereo CRT, Lissajous XY, Piano-Roll, Waterfall-Matrix & Register-Monitor |
| [js/catalog-data.js](js/catalog-data.js) | Vollständiger Metadaten-Katalog aller 212 Module, MD5s, Instrumente & Storys |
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
# -> Danach im Browser öffnen: http://127.0.0.1:8088
```

> **Statischer Betrieb (z. B. GitHub Pages / beliebiger Webserver):** Das Frontend benötigt für Playback, Visualizer, Tracker, Editor-Download und alle 20 UX-Features **keinen** Node-Backend-Prozess (`server.js` ist lediglich für serverseitiges MP3-Encoding via FFmpeg, `/api/save-module` und `/api/scan` zuständig). Alternativ lassen sich Module + `instr/` per **ORDNER**-Button oder **Drag & Drop** lokal im Browser laden.

### 2. Einzel-Export (WAV / MP3) & Batch-Export aller 245 Tracks

Für MP3-Export wird **FFmpeg** (`ffmpeg` im `PATH`, mit `libmp3lame`) benötigt:

```bash
# Alle 245 Subsongs im SUPER HD Modus (44.1 kHz Stereo, 320 kbps CBR, ID3v2) in mp3/ rendern:
node scripts/export_all_mp3.mjs
```

> *Hinweis zum Git-Repository:* Der generierte `mp3/`-Ordner (ca. 646 MB für 245 MP3s) ist via [`.gitignore`](.gitignore) bewusst vom Git-Push ausgenommen, damit das Repository kompakt (~5 MB) bleibt. Mit dem obigen Befehl lässt sich das komplette MP3-Archiv jederzeit lokal neu rendern.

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

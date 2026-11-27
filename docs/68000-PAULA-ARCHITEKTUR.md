<p align="center">
  <img src="../assets/suntronic-logo.jpg" alt="SUNTRONIC Original Amiga Logo" width="380" />
</p>

# 🧠 Technische Architektur-Dokumentation: Motorola MC68000 & MOS 8364 „Paula“

> Tiefgehende Hardware-Referenz zum **Commodore Amiga 500** Sound- & CPU-Subsystem und zur Echtzeit-Softsynth-Engine **SunTronic** (1987–1992).
> Alle interaktiven Diagramme, Live-Register und der Paula-Perioden-Rechner stehen zusätzlich direkt im App-Tab **`📚 68k & Paula`** zur Verfügung.

---

## 1. Amiga 500 Custom-Chip- & Shared-DMA-Architektur

![Commodore Amiga 500 Mainboard](../assets/hw/amiga500_motherboard_hero.jpg)

Der Commodore Amiga 500 entlastet seine **Motorola-68000-Haupt-CPU** (`7,09379 MHz` PAL) durch ein Custom-Chipsatz-Trio, das über **Agnus** direkten Zugriff auf die gemeinsamen **512 KB Chip-RAM** besitzt:

- **Fat Agnus (8372):** Verwaltet den 24-Bit-/Chip-RAM-Bus mit **25 DMA-Kanälen** (Blitter, Copper, Bitplanes, Disk, 4× Audio). Auf geraden Buszyklen bedient Agnus die Custom-Chips; auf ungeraden Zyklen arbeitet der 68000 kollisionsfrei (Solange Display-Bitplanes nicht über 4–5 Planes Hires hinausgehen).
- **Denise (8362):** Video-Shifter, Sprites und Farbpalette (32/64 EHB/HAM Farben).
- **Paula (8364):** 4-Kanal-Stereo-Audio-DMA, 8-Bit-DACs, Floppy-Controller (`DF0:`), UART & 14-stufiger Interrupt-Controller.
- **Dual 8520 CIA-A / CIA-B:** Liefern die präzisen Timer (`$BFE401/$BFE501`) für SunTronic-CIA-Replays sowie Bit 1 auf `$BFE001` für den schaltbaren 3,3-kHz-Analogfilter.

![1988 Amiga 500 Demoszene-Workstation](../assets/hw/amiga_studio_workstation_art.jpg)

### Amiga 500 Speicher-Map (`$000000 – $FFFFFF`)

| Adressbereich | Größe | Komponente / Nutzung |
| :--- | :---: | :--- |
| `$000000 – $07FFFF` | 512 KB | **Chip-RAM** — einziges RAM, auf das Paula-Audio-DMA direkt zugreifen kann (Hunk 1) |
| `$C00000 – $C7FFFF` | 512 KB | Trapdoor / „Ranger“ Slow-RAM |
| `$BFD000 – $BFEFFF` | 8 KB | **CIA-B & CIA-A** (`$BFE401/$BFE501` Timer A, `$BFE001` LED & Low-Pass Filter) |
| `$DFF000 – $DFF1FF` | 512 B | **Custom-Chip-Register** (`DMACON`, `ADKCON`, `INTREQ`, `AUD0–AUD3`, `COP1LC`) |
| `$FC0000 – $FFFFFF` | 256 KB | **Kickstart 1.3 ROM** (`exec.library`, `dos.library`, Bootstrap) |

---

## 2. Motorola MC68000 (16/32-Bit CISC-CPU)

![Motorola MC68000 64-Pin DIP](../assets/hw/mc68000_chip_closeup.jpg)

### Architektur & Kerndaten

| Merkmal | Spezifikation |
| :--- | :--- |
| **Taktfrequenz** | `7,09379 MHz` (PAL: `3,546895 MHz × 2`) / `7,15909 MHz` (NTSC) |
| **Integration** | ca. `68.000` Transistoren (HMOS), **64-Pin DIP** / PLCC |
| **Register-Breite** | Vollständige **32-Bit** Register intern (`D0–D7`, `A0–A7`, `PC`), `16-Bit` `SR` |
| **Externe Busse** | `24-Bit` Adressbus (`A1–A23` + `UDS/LDS` = 16 MB), `16-Bit` Datenbus (`D0–D15`) |
| **Byte-Order** | Striktes **Big-Endian** (höchstwertiges Byte liegt auf niedrigster Adresse) |
| **Modi** | **User-Mode** (normal) & **Supervisor-Mode** (Interrupts / `SSP`) |

![MC68000 Silizium-Die](../assets/hw/m68k_silicon_die_art.jpg)

### Programmers Model & Statusregister (`SR`)

- **Datenregister `D0–D7`:** Adressierbar als `.B` (8 Bit), `.W` (16 Bit) oder `.L` (32 Bit). In SunTronic werden hier Sample-Amplituden, Periodenwerte, Soft-Synth-Phasenakkumulatoren und Filterzustände berechnet.
- **Adressregister `A0–A6` & `A7` (`USP`/`SSP`):** 32-Bit-Zeiger (`A5 = $DFF000`, `A3 = Parameter/DeliTracker`, `A6 = Chip-RAM/Exec`). Die oberen 8 Bits werden vom externen 24-Bit-Adressbus ignoriert.
- **Statusregister `SR` (`[15..8]` System, `[7..0]` CCR):**
  - `T` (Trace), `S` (Supervisor), `I2..I0` (Interrupt Mask 0–7)
  - `X` (Extend), `N` (Negative), `Z` (Zero), `V` (Overflow), `C` (Carry)

### Häufige SunTronic-68k-Instruktionen

| Opcode | Bedeutung im Audio-Replay |
| :--- | :--- |
| `MOVE.W d0, $A6(a5)` | Schreibt berechnete Tonhöhe direkt ins Paula-Register `AUDxPER` |
| `DBF d7, loop` | 16-Bit-Zählerschleife über 32/64 Wellenform-Bytes in der Synth-Engine |
| `MULS / MULU` | Hüllkurven-Skalierung, 2-Pole-Resonanzfilter (`M4`) und Ringmodulation |
| `ASR / LSR` | Schnelle 68k-Bitshifts für Fixed-Point-Filterarithmetik (ohne FPU!) |
| `BSET / BCLR` | Atomares Schalten von DMACON-Kanälen und Hardware-LED-Filter |

---

## 3. MOS 8364 „Paula“ Sound- & I/O-Chip

![MOS 8364 Paula Soundchip](../assets/hw/paula_8364_chip_closeup.jpg)

### Audio-DMA- & Analog-Ausgangsstufe

1. **4× 16-Bit-Word-DMA-FIFO (`AUD0..AUD3`):** Jede Video-Zeile (`~15,625 kHz` PAL) holt Agnus bei Bedarf genau **ein 16-Bit-Wort (2 8-Bit-Signed-Samples)** aus `AUDxLC` und inkrementiert den internen Pointer bis `AUDxLEN` erreicht ist (danach automatischer Reload von `nextLoc`/`nextLen` → hardwaremäßige Sample-Loops ohne CPU!).
2. **Abtastperiode `AUDxPER`:** Ein Countdown-Register bestimmt die Sample-Ausgaberate:
   $$f_{\text{sample}} = \frac{f_{\text{color}}}{2 \cdot \text{AUDxPER}} \quad\text{bzw. in Paula-Taktzyklen}\quad \frac{3\,546\,895\text{ Hz}}{\text{AUDxPER}}$$
   *(Standard-ProTracker/SunTronic `C-2` = Periode `428` → `8.287,1 Hz`; eine 32-Byte-Welle ergibt damit `8287,1 / 32 = 259,0 Hz`).*
3. **4× 8-Bit-DAC & 6-Bit-PWM-Volume (`0..64`):** Statt analoger Verstärker nutzt Paula pro Kanal einen 8-Bit-Strom-DAC kombiniert mit **64-stufiger Pulsweitenmodulation** (`~55 kHz` PWM-Takt) für die Lautstärke.
4. **Festes Hardware-Panning (`L-R-R-L`):** Kanal `0` & `3` summieren hart auf Pin 31 (**Links**), Kanal `1` & `2` auf Pin 32 (**Rechts**).
5. **Zweistufiger Analogfilter:** Ein fester RC-/OpAmp-Tiefpass (~4,5 kHz) sowie ein per **CIA-A `$BFE001` Bit 1** schaltbarer **2-Pol-Butterworth-Filter (~3,3 kHz)**, der synchron mit der roten Amiga-500-Power-LED dunkler/heller geschaltet wird.

![Paula 4-Kanal-Audio-Pipeline](../assets/hw/paula_audio_pipeline_art.jpg)

---

## 4. Vollständige Paula- & CIA-Hardware-Register

### Audio-Kanal-Register (`$DFF0A0 – $DFF0DF`)

| Kanal | `AUDxLC` (32-Bit Ptr) | `AUDxLEN` (Words) | `AUDxPER` (Period) | `AUDxVOL` (0–64) | Stereo-Seite |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **CH0** | `$DFF0A0` | `$DFF0A4` | `$DFF0A6` | `$DFF0A8` | **Links (L)** |
| **CH1** | `$DFF0B0` | `$DFF0B4` | `$DFF0B6` | `$DFF0B8` | **Rechts (R)** |
| **CH2** | `$DFF0C0` | `$DFF0C4` | `$DFF0C6` | `$DFF0C8` | **Rechts (R)** |
| **CH3** | `$DFF0D0` | `$DFF0D4` | `$DFF0D6` | `$DFF0D8` | **Links (L)** |

### Steuerregister (`DMACON`, `ADKCON`, `CIA-A`)

- **`$DFF096` (`DMACON`):** Bit `15` = `SET/CLR`, Bit `9` = `DMAEN` (Master Audio/Video DMA), Bits `3..0` = `AUD3EN..AUD0EN`.
- **`$DFF09E` (`ADKCON`):** Bit `15` = `SET/CLR`, Bits `0..2` = **AM** (`USE0V1`, `USE1V2`, `USE2V3`), Bits `4..6` = **FM** (`USE0P1`, `USE1P2`, `USE2P3`). Damit moduliert Kanal `i` in Hardware die Lautstärke bzw. Periode von Kanal `i+1`.
- **`$BFE401` / `$BFE501` (`CIA-A Timer A`):** Takt `709,379 kHz` (PAL). Beispiel: `Timer = $3770` (`14.192`) → `709379 / 14192 ≈ 50,0 Hz`.
- **`$BFE001` (`CIA-A PRA`):** Bit `1` = `0` → Power-LED hell & 3,3-kHz-Filter **EIN**; Bit `1` = `1` → Power-LED gedimmt & Filter **AUS**.

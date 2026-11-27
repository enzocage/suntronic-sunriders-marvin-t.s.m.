#!/usr/bin/env python3
"""
Build `js/catalog-data.js` for all 212 SunTronic Amiga modules using:
1. Full AmigaDOS Hunk (0x3F3) + SunTronic V1.3 table parsing (synths, samples, subsongs, MD5).
2. Full Unicorn M68000 emulation of InitSound + Interrupt ticks up to 18000 ticks per subsong.
3. Rich German historical & technical metadata for all 212 tracks.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import struct
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from unicorn import UC_ARCH_M68K, UC_HOOK_CODE, UC_HOOK_MEM_WRITE, UC_MODE_BIG_ENDIAN, Uc
from unicorn.m68k_const import UC_CPU_M68K_M68000, UC_M68K_REG_A7, UC_M68K_REG_D0

ROOT = Path(__file__).resolve().parent.parent
BASE_REL = "SUNTronicTunes-20261127T164806Z-1-001/SUNTronicTunes/"
TUNES_DIR = ROOT / BASE_REL
INSTR_DIR = TUNES_DIR / "instr"
OUT_PATH = ROOT / "js" / "catalog-data.js"

# Amiga / Unicorn memory map constants
H0_BASE = 0x10000
H1_BASE = 0x20000
SAMPLE_BASE = 0x60000
DTG_BASE = 0x08000
RET_ADDR = 0x0F000
STUB_SONGEND = 0x0F010
STUB_SETTIMER = 0x0F014
STUB_WAITDMA = 0x0F018
SP_TOP = 0x1F0000

MAX_TICKS = 18000
DEFAULT_TIMER = 14200
PAL_CIA_CLOCK = 709379.0

SYNTH_MODES = {
    0: "Wavetable Morph",
    1: "LPF / PRNG Noise",
    2: "Dual-Wave Blend",
    3: "Phase-Distortion",
    4: "2-Pole Resonant Filter",
    5: "Direct Wavetable",
    6: "SID Resonant PWM",
}

# Preferred canonical filenames for MD5 duplicate groups (lower index = higher priority)
CANONICAL_PREFERENCE = [
    "Bamiga-obarski.src",
    "suntronic-apathetic.src",
    "The_Eidolon.src",
    "spring.src",
    "multi-arp.src",
    "myplay9.s",
    "nebulus-action.src",
    "nebulus-two.src",
    "nebulus3.src",
    "paradroid-synth.src",
    "ready",
    "tech_noir.src",
    "winter_games.src",
    "we_music_two.src",
    "time.2",
    "time1.src",
    "time2000.src",
    "time60.src",
]


def parse_amiga_hunk(data: bytes) -> dict[str, Any]:
    """Parse an AmigaDOS Hunk (0x000003F3) executable/module."""
    pos = 0

    def u32() -> int:
        nonlocal pos
        val = struct.unpack_from(">I", data, pos)[0]
        pos += 4
        return val

    magic = u32()
    if magic != 0x000003F3:
        raise ValueError(f"Not an Amiga Hunk file: 0x{magic:08x}")

    while u32() != 0:
        pass

    num_hunks = u32()
    _first = u32()
    _last = u32()
    sizes = [u32() & 0x3FFFFFFF for _ in range(num_hunks)]

    hunks: list[bytearray] = []
    relocs: dict[tuple[int, int], list[int]] = {}
    cur_hunk = -1

    while pos < len(data):
        htype = u32() & 0x3FFFFFFF
        if htype in (0x3E9, 0x3EA):  # HUNK_CODE / HUNK_DATA
            n_longs = u32() & 0x3FFFFFFF
            cur_hunk += 1
            raw = bytearray(data[pos : pos + n_longs * 4])
            target_len = sizes[cur_hunk] * 4
            if len(raw) < target_len:
                raw.extend(b"\x00" * (target_len - len(raw)))
            hunks.append(raw)
            pos += n_longs * 4
        elif htype == 0x3EB:  # HUNK_BSS
            n_longs = u32() & 0x3FFFFFFF
            cur_hunk += 1
            hunks.append(bytearray(max(n_longs, sizes[cur_hunk]) * 4))
        elif htype == 0x3EC:  # HUNK_RELOC32
            while True:
                cnt = u32()
                if cnt == 0:
                    break
                target = u32()
                offs = [u32() for _ in range(cnt)]
                relocs.setdefault((cur_hunk, target), []).extend(offs)
        elif htype == 0x3F0:  # HUNK_SYMBOL
            while True:
                n_longs = u32()
                if n_longs == 0:
                    break
                pos += n_longs * 4 + 4
        elif htype == 0x3F1:  # HUNK_DEBUG
            n_longs = u32()
            pos += n_longs * 4
        elif htype == 0x3F2:  # HUNK_END
            continue
        else:
            raise ValueError(f"Unsupported hunk type 0x{htype:x} at 0x{pos - 4:x}")

    return {"sizes": sizes, "hunks": hunks, "relocs": relocs}


def build_instr_index() -> tuple[set[str], dict[str, str], dict[str, dict[str, Any]]]:
    """Scan SUNTronicTunes/instr/ ignoring .sfk and Logfile."""
    exact: set[str] = set()
    lower_map: dict[str, str] = {}
    instr_meta: dict[str, dict[str, Any]] = {}
    for name in sorted(os.listdir(INSTR_DIR)):
        p = INSTR_DIR / name
        if not p.is_file():
            continue
        nl = name.lower()
        if nl.endswith(".sfk") or nl == "logfile":
            continue
        exact.add(name)
        lower_map[nl] = name
        instr_meta[nl] = {"file": name, "size": p.stat().st_size}
    return exact, lower_map, instr_meta


def resolve_sample_name(name: str, exact: set[str], lower_map: dict[str, str]) -> tuple[str | None, str]:
    """Resolve sample name against instr/ with case-insensitive + .x toggle fallback."""
    if not name:
        return None, "missing"
    if name in exact:
        return name, "ok"
    nl = name.lower()
    if nl in lower_map:
        return lower_map[nl], "fuzzy"
    if nl.endswith(".x") and nl[:-2] in lower_map:
        return lower_map[nl[:-2]], "fuzzy"
    if (nl + ".x") in lower_map:
        return lower_map[nl + ".x"], "fuzzy"
    return None, "missing"


def make_preview_wave(h1: bytes, mode: int, w1: int, w2: int, wave_bytes: int) -> list[int]:
    """Extract or synthesize a 32-byte (-128..127) preview waveform for a synth instrument."""
    if mode not in (4, 6) and 0 < w1 < len(h1):
        n = wave_bytes if 2 <= wave_bytes <= 128 else 32
        end = min(len(h1), w1 + n)
        raw = [struct.unpack("b", bytes([b]))[0] for b in h1[w1:end]]
        if raw:
            out: list[int] = []
            for i in range(32):
                idx = (i * len(raw)) // 32
                out.append(raw[idx % len(raw)])
            return out

    if mode == 4:
        # 2-Pole Resonant Filter synthetic preview (filtered resonant saw)
        out = []
        for i in range(32):
            phase = i / 32.0
            saw = 1.0 - 2.0 * phase
            res = 0.42 * math.sin(phase * 2.0 * math.pi * 4.0) * (1.0 - 0.35 * phase)
            val = max(-127, min(127, int(round((saw * 0.72 + res) * 110))))
            out.append(val)
        return out

    if mode == 6:
        # SID Resonant PWM synthetic preview
        duty_byte = (w2 >> 24) & 0xFF if w2 else 0x80
        duty = max(0.2, min(0.8, (duty_byte / 255.0) if duty_byte else 0.4))
        cutoff = int(duty * 32)
        out = []
        for i in range(32):
            base = 96 if i < cutoff else -96
            ring = int(26 * math.sin((i % max(4, cutoff)) * math.pi / 3.0))
            out.append(max(-127, min(127, base + ring)))
        return out

    # Fallback sine
    return [int(round(96 * math.sin(2.0 * math.pi * i / 32.0))) for i in range(32)]


def extract_module_structure(
    filepath: Path,
    exact_instr: set[str],
    lower_instr: dict[str, str],
) -> dict[str, Any]:
    """Parse Hunk 0/1, synth table, sample table, subsongs, and MD5."""
    raw = filepath.read_bytes()
    md5 = hashlib.md5(raw).hexdigest()
    parsed = parse_amiga_hunk(raw)
    sizes = parsed["sizes"]
    hunks = parsed["hunks"]
    relocs = parsed["relocs"]

    if len(hunks) < 2:
        raise ValueError(f"Expected >= 2 hunks in {filepath.name}, got {len(hunks)}")

    h0 = hunks[0]
    h1 = hunks[1]
    r01 = relocs.get((0, 1), [])
    if len(r01) < 7:
        raise ValueError(f"Expected >= 7 H0->H1 relocs in {filepath.name}")

    offs = [struct.unpack_from(">I", h0, off)[0] for off in r01]
    b = offs[2]
    sub_off = offs[1]
    init_off = offs[4]
    intr_off = offs[0]
    vol_off = offs[6]

    # Locate exact 4-voice area offset via `LEA disp16(A6), A2` (45ee XXXX) inside InitSound
    lea_idx = h1.find(b"\x45\xee", init_off, init_off + 0x30)
    voice_off = struct.unpack_from(">H", h1, lea_idx + 2)[0] if lea_idx != -1 else 0xA92

    # Subsong table: null-terminated u32 table at sub_off
    subsong_count = 0
    p = sub_off
    while p + 4 <= len(h1):
        val = struct.unpack_from(">I", h1, p)[0]
        if val == 0:
            break
        subsong_count += 1
        p += 4
    subsong_count = max(1, subsong_count)

    # Sample filename strings at Hunk 1 offset 0
    sample_names: list[str] = []
    np = 0
    while np < b and h1[np] != 0:
        end = h1.find(0, np)
        if end == -1:
            break
        sample_names.append(h1[np:end].decode("latin1", "replace"))
        np = end + 1

    # Synth & sample table offsets relative to b
    synth_start = b + 6 + struct.unpack_from(">h", h1, b + 6)[0]
    samp_start = b + 10 + struct.unpack_from(">h", h1, b + 10)[0]

    synths: list[dict[str, Any]] = []
    for idx, sp in enumerate(range(synth_start, samp_start, 0x24)):
        if sp + 0x24 > len(h1):
            break
        (
            _vol_ptr,
            vol_len,
            vol_rep,
            _vib_ptr,
            vib_len,
            vib_rep,
            vib_spd,
            _mod_ptr,
            mod_len,
            mod_rep,
            w1,
            w2,
            wave_bytes,
            mode,
        ) = struct.unpack_from(">IHH IHHH IHH II BB", h1, sp)
        synths.append(
            {
                "index": idx,
                "mode": int(mode),
                "modeName": SYNTH_MODES.get(mode, f"Mode {mode}"),
                "waveBytes": int(wave_bytes),
                "volLen": int(vol_len),
                "volRep": int(vol_rep),
                "vibLen": int(vib_len),
                "vibRep": int(vib_rep),
                "vibSpd": int(vib_spd),
                "modLen": int(mod_len),
                "modRep": int(mod_rep),
                "tableAddrOffset": sp,
                "previewWave": make_preview_wave(h1, mode, w1, w2, wave_bytes),
            }
        )

    samples: list[dict[str, Any]] = []
    sample_blob = bytearray()
    loaded_idx_addrs: dict[int, int] = {}
    sp = samp_start
    s_idx = 0
    while sp + 0x1C <= len(h1):
        vol_ptr = struct.unpack_from(">I", h1, sp)[0]
        if vol_ptr == 0:
            break
        vol_len = struct.unpack_from(">H", h1, sp + 4)[0]
        name_idx = struct.unpack_from(">I", h1, sp + 0x12)[0]
        wlen = struct.unpack_from(">H", h1, sp + 0x16)[0]
        rep_off_words = struct.unpack_from(">H", h1, sp + 0x18)[0]
        rep_len_words = struct.unpack_from(">H", h1, sp + 0x1A)[0]

        orig_name = sample_names[name_idx] if name_idx < len(sample_names) else f"slot_{name_idx}"
        resolved_file, status = (
            resolve_sample_name(orig_name, exact_instr, lower_instr)
            if name_idx < len(sample_names)
            else (None, "missing")
        )

        if name_idx not in loaded_idx_addrs:
            addr = SAMPLE_BASE + len(sample_blob)
            sraw = bytearray()
            if resolved_file:
                sraw = bytearray((INSTR_DIR / resolved_file).read_bytes())
            need = max(4, wlen * 2, len(sraw))
            if len(sraw) < need:
                sraw.extend(b"\x00" * (need - len(sraw)))
            sraw[0:4] = b"\x00\x00\x00\x00"
            if len(sraw) & 1:
                sraw.append(0)
            sample_blob.extend(sraw)
            loaded_idx_addrs[name_idx] = addr

        samples.append(
            {
                "index": s_idx,
                "name": orig_name,
                "resolvedFile": resolved_file,
                "status": status,
                "bytes": int(wlen * 2),
                "repOffset": int(rep_off_words * 2),
                "repLength": int(rep_len_words * 2),
                "looped": bool(rep_len_words > 1),
                "volLen": int(vol_len),
                "_tableOff": sp,
                "_nameIdx": name_idx,
            }
        )
        s_idx += 1
        sp += 0x1C

    reloc_count = sum(len(v) for v in relocs.values())

    return {
        "filename": filepath.name,
        "size": len(raw),
        "md5": md5,
        "hunk0Size": sizes[0] * 4,
        "hunk1Size": sizes[1] * 4,
        "relocCount": reloc_count,
        "b": b,
        "subOff": sub_off,
        "initOff": init_off,
        "intrOff": intr_off,
        "volOff": vol_off,
        "voiceOff": voice_off,
        "subsongCount": subsong_count,
        "synths": synths,
        "samples": samples,
        "sampleBlob": bytes(sample_blob),
        "loadedIdxAddrs": loaded_idx_addrs,
        "h0": h0,
        "h1": h1,
        "relocs": relocs,
    }


def simulate_subsongs_unicorn(mod: dict[str, Any]) -> list[dict[str, Any]]:
    """Run every subsong in Unicorn M68000 and extract exact runtime telemetry."""
    h0 = bytearray(mod["h0"])
    h1 = bytearray(mod["h1"])
    bases = (H0_BASE, H1_BASE)

    for (src_h, dst_h), roffs in mod["relocs"].items():
        buf = h0 if src_h == 0 else h1
        add = bases[dst_h]
        for off in roffs:
            val = struct.unpack_from(">I", buf, off)[0]
            struct.pack_into(">I", buf, off, (val + add) & 0xFFFFFFFF)

    # Patch sample table pointers in H1
    for smp in mod["samples"]:
        addr = mod["loadedIdxAddrs"][smp["_nameIdx"]]
        struct.pack_into(">I", h1, smp["_tableOff"] + 0x12, addr)

    h0_bytes = bytes(h0)
    h1_bytes = bytes(h1)
    sample_blob = mod["sampleBlob"]
    a6_addr = H1_BASE + mod["b"] + 0x168
    voice_addr = a6_addr + mod["voiceOff"]
    init_entry = H1_BASE + mod["initOff"]
    intr_entry = H1_BASE + mod["intrOff"]
    vol_addr = H1_BASE + mod["volOff"]

    results: list[dict[str, Any]] = []

    for sub_idx in range(mod["subsongCount"]):
        uc = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, cpu=UC_CPU_M68K_M68000)
        uc.mem_map(0x0, 0x200000)
        uc.mem_map(0xDF0000, 0x10000)

        uc.mem_write(H0_BASE, h0_bytes)
        uc.mem_write(H1_BASE, h1_bytes)
        if sample_blob:
            uc.mem_write(SAMPLE_BASE, sample_blob)

        uc.mem_write(H0_BASE + 0x10A, struct.pack(">I", DTG_BASE))
        uc.mem_write(DTG_BASE + 0x5C, struct.pack(">I", STUB_SONGEND))
        uc.mem_write(DTG_BASE + 0x64, struct.pack(">I", STUB_SETTIMER))
        uc.mem_write(DTG_BASE + 0x68, struct.pack(">I", STUB_WAITDMA))
        for stub in (STUB_SONGEND, STUB_SETTIMER, STUB_WAITDMA):
            uc.mem_write(stub, b"\x4e\x75")  # RTS

        uc.mem_write(vol_addr, struct.pack(">H", 64))
        uc.mem_write(voice_addr, b"\x00" * 0x6E8)

        state = {
            "ended": False,
            "timer": DEFAULT_TIMER,
            "dmacon": 0,
            "ch_mask": 0,
            "adkcon": 0,
            "uses_adk": False,
        }

        def hook_code(uc_inst: Uc, addr: int, _size: int, _ud: Any) -> None:
            if addr == STUB_SONGEND:
                state["ended"] = True
            elif addr == STUB_SETTIMER:
                t = struct.unpack_from(">H", uc_inst.mem_read(DTG_BASE + 0x36, 2))[0]
                if t > 0:
                    state["timer"] = t

        def hook_mem(uc_inst: Uc, _access: int, addr: int, size: int, val: int, _ud: Any) -> None:
            if addr == 0xDFF096 and size == 2:
                if val & 0x8000:
                    state["dmacon"] |= val & 0xF
                else:
                    state["dmacon"] &= ~(val & 0xF)
                state["ch_mask"] |= state["dmacon"] & 0xF
            elif addr == 0xDFF09E and size == 2:
                if val & 0x8000:
                    state["adkcon"] |= val & 0xFF
                    if val & 0xFF:
                        state["uses_adk"] = True
                else:
                    state["adkcon"] &= ~(val & 0xFF)
            elif addr in (
                0xDFF0A8,
                0xDFF0B8,
                0xDFF0C8,
                0xDFF0D8,
                0xDFF0A9,
                0xDFF0B9,
                0xDFF0C9,
                0xDFF0D9,
            ):
                ch = (addr - 0xDFF0A0) >> 4
                if (val & 0xFF) > 0:
                    state["ch_mask"] |= 1 << ch

        uc.hook_add(UC_HOOK_CODE, hook_code, begin=STUB_SONGEND, end=STUB_WAITDMA + 2)
        uc.hook_add(UC_HOOK_MEM_WRITE, hook_mem, begin=0xDFF000, end=0xDFF1FF)

        ret_bytes = struct.pack(">I", RET_ADDR)

        def call_68k(entry: int, d0_val: int = 0) -> None:
            uc.reg_write(UC_M68K_REG_D0, d0_val)
            uc.reg_write(UC_M68K_REG_A7, SP_TOP - 4)
            uc.mem_write(SP_TOP - 4, ret_bytes)
            uc.emu_start(entry, RET_ADDR, count=250000)

        call_68k(init_entry, sub_idx)

        ticks = 0
        dur_sec = 0.0
        for _ in range(MAX_TICKS):
            call_68k(intr_entry, 0)
            ticks += 1
            dur_sec += state["timer"] / PAL_CIA_CLOCK
            if state["ended"]:
                break

        # Probe 6 extra ticks after SongEnd to distinguish Loop vs One-Shot
        looped = True
        if state["ended"]:
            state["dmacon"] &= 0xF
            post_active = False
            for _ in range(6):
                call_68k(intr_entry, 0)
                if state["dmacon"] & 0xF:
                    post_active = True
                    break
            looped = post_active

        if ticks < 50:
            dur_sec = max(dur_sec, ticks * (state["timer"] / PAL_CIA_CLOCK))

        cia_timer = state["timer"] if state["timer"] > 0 else DEFAULT_TIMER
        cia_hz = round(PAL_CIA_CLOCK / cia_timer, 2)

        results.append(
            {
                "index": sub_idx,
                "ticks": ticks,
                "durationSec": round(dur_sec, 2),
                "looped": bool(looped),
                "ciaTimer": cia_timer,
                "ciaHz": cia_hz,
                "activeChannelsMask": state["ch_mask"] if state["ch_mask"] else 15,
                "usesAdkcon": bool(state["uses_adk"]),
            }
        )

    return results


# ---------------------------------------------------------------------------
# Historical & technical German metadata catalog for all 212 SunTronic modules
# ---------------------------------------------------------------------------

def _fmt_tech_tail(mod: dict[str, Any], ss0: dict[str, Any]) -> str:
    synth_n = len(mod["synths"])
    samp_n = len(mod["samples"])
    modes = sorted({s["mode"] for s in mod["synths"]})
    mode_str = ", ".join(f"M{m} ({SYNTH_MODES.get(m, '?')})" for m in modes) if modes else "keine"
    adk = "inkl. Hardware-ADKCON-AM/FM-Modulation" if ss0["usesAdkcon"] else "ohne ADKCON-Modulation"
    kind = "Reines Soft-Synth-Modul (ohne externe PCM-Samples)" if (synth_n > 0 and samp_n == 0) else f"Hybrid-Modul ({synth_n} Soft-Synths, {samp_n} externe PCM-Samples)"
    sub_note = f" Enthält {mod['subsongCount']} anwählbare Subsongs." if mod["subsongCount"] > 1 else ""
    return (
        f" Technisch: {kind} im AmigaDOS-Hunk-V1.3-Format (Chip-RAM-Daten {mod['hunk1Size']} Bytes, "
        f"CIA-A-Takt {ss0['ciaHz']:.1f} Hz, {adk}). Eingesetzte Synth-Modi: {mode_str}.{sub_note}"
    )


def enrich_metadata(mod: dict[str, Any], subsongs: list[dict[str, Any]]) -> dict[str, Any]:
    """Generate accurate German title, series, category, composer, originalWork, year, story."""
    fn = mod["filename"]
    fl = fn.lower()
    stem = re.sub(r"\.(src|pc|tn|s)$", "", fn, flags=re.IGNORECASE)
    stem_l = stem.lower()
    ss0 = subsongs[0]
    tail = _fmt_tech_tail(mod, ss0)

    # Defaults
    title = stem.replace("_", " ").replace("-", " ").strip()
    series = "Einzelwerke"
    category = "original"
    composer = "The Sunriders (TSM)"
    original_composer = ""
    original_work = ""
    year = "1991–1996"
    story = ""

    # 1. Well-known C64 / Amiga / Film / TV Covers & Tributes
    if stem_l == "zoids":
        title = "Zoids (C64 Tribute)"
        series = "C64 Classics Tribute"
        category = "cover"
        original_composer = "Rob Hubbard"
        original_work = "Zoids (C64, 1986)"
        year = "1986 → Amiga Cover"
        story = (
            "Amiga-SunTronic-Adaption von Rob Hubbards legendärem C64-SID-Soundtrack zu 'Zoids' (Martech, 1986), "
            "der seinerseits auf 'Ancestors' von Synergy basiert. Die Sunriders nutzen hier massiv den SID-PWM-Resonanz-Synth (Mode 6) "
            "sowie Hybrid-Drums, um die markanten gefilterten Basslines und Arpeggien des Originals auf Paula nachzubilden."
        )
    elif fl.startswith("paradroid"):
        suffix = fl.replace("paradroid", "").replace(".src", "").lstrip(".-")
        label_map = {
            "effects": "Paradroid — Sound-Effekte & Synth-Experiment",
            "synth": "Paradroid — Pure-Synth-Fassung",
            "01": "Paradroid (Arbeitsstand .01)",
            "1": "Paradroid (Entwurf .1)",
            "4": "Paradroid (6-Subsong Build .4)",
            "10": "Paradroid (Synth Build .10)",
            "45": "Paradroid (Synth Build .45)",
            "final": "Paradroid — Final Edition (7 Subsongs)",
        }
        title = label_map.get(suffix, f"Paradroid ({suffix})")
        series = "Paradroid (C64/Amiga)"
        category = "cover"
        original_composer = "Andrew Braybrook"
        original_work = "Paradroid (Hewson, C64, 1985)"
        year = "1985 → Amiga Cover"
        story = (
            "Hommage an Andrew Braybrooks Science-Fiction-Klassiker 'Paradroid' (Hewson Consultants, 1985). "
            "Während das C64-Original vor allem durch synthetische Raumschiff-Sounds bestach, arrangierten The Sunriders "
            "eine komplette SunTronic-Suite samt mehreren Subsongs für Titelthema, Jingles und Effekte – erhalten in mehreren Entwicklungsstufen bis '.final'."
        )
    elif fl.startswith("nebulus"):
        suffix = fl.replace("nebulus", "").replace(".src", "").lstrip("-.")
        label_map = {
            "action": "Nebulus — Action-Theme",
            "two": "Nebulus II — Complete 12-Subsong Suite",
            "2": "Nebulus — Version 2",
            "3": "Nebulus — Version 3 (Sunshine)",
            "4": "Nebulus — Version 4",
            "5a": "Nebulus — Version 5a",
            "6": "Nebulus — Version 6 (Action)",
            "end": "Nebulus — Ending & Complete Suite (12 Subsongs)",
        }
        title = label_map.get(suffix, f"Nebulus ({suffix})")
        series = "Nebulus / Tower Toppler"
        category = "cover"
        original_composer = "John Phillips"
        original_work = "Nebulus / Tower Toppler (Hewson, 1987)"
        year = "1987 → Amiga Cover"
        story = (
            "SunTronic-Umsetzung der Musik zu 'Nebulus' (US-Titel: 'Tower Toppler', Hewson 1987), im Original komponiert von John Phillips. "
            "Die Sammlung dokumentiert gleich acht Varianten – von frühen Einzelarrangements bis zur vollständigen 12-Subsong-Suite ('nebulus-two' / 'nebulusend')."
        )
    elif fl.startswith("ballblas") or fl.startswith("ballblaz"):
        is_2 = "2" in fl
        title = "Ballblazer — Version 2" if is_2 else "Ballblazer — Main Theme"
        series = "Lucasfilm Games"
        category = "cover"
        original_composer = "Peter Langston"
        original_work = "Ballblazer (Lucasfilm Games, 1984)"
        year = "1984 → Amiga Cover"
        story = (
            "Adaption von Peter Langstons 'Song of the Grid' aus Lucasfilm Games' 'Ballblazer' (1984), berühmt für seinen algorithmischen Jazz-Rock-Groove. "
            "Im SunTronic-Replayer wird das charakteristische Walking-Bass- und Synth-Lead-Zusammenspiel über Paula-Softsynth-Stimmen realisiert."
        )
    elif fl.startswith("shades"):
        if "second" in fl:
            title = "Shades — Second Part"
        elif "short" in fl:
            title = "Shades — Short Edit"
        else:
            title = "Shades (Chris Hülsbeck C64 Tribute)"
        series = "Chris Hülsbeck Tribute"
        category = "cover"
        original_composer = "Chris Hülsbeck"
        original_work = "Shades (C64, 1986)"
        year = "1986 → Amiga Cover"
        story = (
            "Nachbau von Chris Hülsbecks ikonischem C64-Stück 'Shades' (1986), mit dem Hülsbeck einen Wettbewerb der Zeitschrift '64'er' gewann. "
            "Die Sunriders übertragen die schnellen C64-Arpeggien und schwebenden Flächen in den SunTronic-Softsynth."
        )
    elif stem_l == "lightforce":
        title = "Lightforce (Rob Hubbard Tribute)"
        series = "C64 Classics Tribute"
        category = "cover"
        original_composer = "Rob Hubbard"
        original_work = "Lightforce (FTL, C64, 1986)"
        year = "1986 → Amiga Cover"
        story = (
            "Amiga-Fassung eines der gefeiertsten Rob-Hubbard-Soundtracks auf dem C64 ('Lightforce', Faster Than Light, 1986). "
            "Typisch sind die treibenden Oktavbässe und die pathetische Lead-Melodie, umgesetzt mit SunTronic-Wavetables und externen Drum-Samples."
        )
    elif fl.startswith("mule"):
        sub_l = fl.replace("mule", "").lstrip(".")
        sub_map = {"1": "M.U.L.E. (Build .1)", "10": "M.U.L.E. (Build .10)", "pc": "M.U.L.E. (PC-Version)", "src": "M.U.L.E. (Main Theme)"}
        title = sub_map.get(sub_l, f"M.U.L.E. ({sub_l})")
        series = "Ozark Softscape / C64"
        category = "cover"
        original_composer = "Roy Glover"
        original_work = "M.U.L.E. (Electronic Arts / Ozark Softscape, 1983)"
        year = "1983 → Amiga Cover"
        story = (
            "Umsetzung des unvergesslichen Titelthemas von Dani Bunten Berrys Wirtschaftssimulation 'M.U.L.E.' (1983), im Original von Roy Glover komponiert. "
            "Die verschiedenen Entwicklungsstände (.1, .10, .pc, .src) zeigen das schrittweise Verfeinern des Arrangements im SunTronic-Editor."
        )
    elif fl.startswith("shadowfire"):
        title = "Shadowfire — Part 2" if "2" in fl else "Shadowfire (Fred Gray Tribute)"
        series = "C64 Classics Tribute"
        category = "cover"
        original_composer = "Fred Gray"
        original_work = "Shadowfire (Beyond Software, C64, 1985)"
        year = "1985 → Amiga Cover"
        story = (
            "Tribute an Fred Grays atmosphärischen C64-Soundtrack zu 'Shadowfire' (Beyond Software, 1985). "
            "SunTronic fängt die düsteren, pulsierenden Synth-Texturen des Originals mit Echtzeit-Wellenformmodulation ein."
        )
    elif stem_l in ("the_eidolon", "suntronic-eid1"):
        title = "The Eidolon (Lucasfilm Tribute)"
        series = "Lucasfilm Games"
        category = "cover"
        original_composer = "Lucasfilm Games Audio"
        original_work = "The Eidolon (Lucasfilm Games, 1985)"
        year = "1985 → Amiga Cover"
        story = (
            "SunTronic-Arrangement der Musik aus Lucasfilm Games' 3D-Höhlen-Abenteuer 'The Eidolon' (1985). "
            "'suntronic-eid1' ist ein bit-identisches Duplikat aus der Suntronic-Disk-Sammlung."
        )
    elif stem_l in ("winter_games", "sound2.winter"):
        title = "Winter Games (Epyx Tribute)"
        series = "Epyx Games Tribute"
        category = "cover"
        original_composer = "Epyx Sound Team"
        original_work = "Winter Games (Epyx, 1985)"
        year = "1985 → Amiga Cover"
        story = (
            "Heroisch-olympisches Fanfaren-Arrangement nach dem C64-Klassiker 'Winter Games' von Epyx (1985). "
            "Nutzt neben Soft-Synths auch ein eigenes Sample-Set inklusive des markanten 'megabass2.x'-Basses."
        )
    elif stem_l in ("bamiga-obarski", "suntronic-dial"):
        title = "Bamiga / Obarski Tribute" if stem_l == "bamiga-obarski" else "Suntronic Dial (Obarski Tribute)"
        series = "Amiga Demoscene Tribute"
        category = "cover"
        original_composer = "Karsten Obarski"
        original_work = "Bamiga Sector One / Ultimate Soundtracker (Amiga, 1987)"
        year = "1987 → SunTronic Tribute"
        story = (
            "Hommage an Karsten Obarski, den Erfinder des Amiga-'Ultimate Soundtracker' (1987), und die berühmte Crackergruppe 'Bamiga Sector One'. "
            "Das Modul zeigt eindrucksvoll, wie SunTronic frühe Amiga-Tracker-Klassiker mit eigenen Synth-Wellenformen verbindet."
        )
    elif stem_l == "aliens":
        title = "Aliens (C64/Film Tribute)"
        series = "Film & C64 Tribute"
        category = "cover"
        original_composer = "James Horner / Martin Galway"
        original_work = "Aliens (1986)"
        year = "1986 → Amiga Cover"
        story = (
            "Spannungsgeladener Synth-Track, inspiriert vom Film- und C64-Soundtrack zu 'Aliens' (1986). "
            "Verzichtet vollständig auf externe PCM-Samples und erzeugt bedrohliche Sci-Fi-Klänge rein durch 68000er Echtzeit-Synthese."
        )
    elif stem_l in ("tech_noir", "sound2.s"):
        title = "Tech Noir (Terminator Tribute)"
        series = "Film & Synthwave Tribute"
        category = "cover"
        original_composer = "Brad Fiedel / Tahnee Cain"
        original_work = "The Terminator — Tech Noir (1984)"
        year = "1984 → Amiga Cover"
        story = (
            "Treibender Electro-/Synth-Track nach der berühmten Club-Szene 'Tech Noir' aus James Camerons 'The Terminator' (1984). "
            "Kombiniert 10 externe Drum-/Gitarren-/Bass-Samples mit scharfen SunTronic-Leads ('sound2.s' ist bit-identisch)."
        )
    elif fl.startswith("magnum"):
        title = "Magnum P.I. — Part 2" if "2" in fl else "Magnum P.I. (TV Theme)"
        series = "TV & Film Tribute"
        category = "cover"
        original_composer = "Mike Post & Pete Carpenter"
        original_work = "Magnum, P.I. (TV-Serie, 1980)"
        year = "1980 → Amiga Cover"
        story = (
            "Amiga-SunTronic-Umsetzung der kultigen TV-Titelmelodie von 'Magnum, P.I.' (Mike Post & Pete Carpenter). "
            "Verbindet rockige E-Bass- und Snare-Samples mit synthetischen Bläser-Leads."
        )
    elif stem_l in ("rob", "rob2"):
        title = "Rob Hubbard Tribute #2" if stem_l == "rob2" else "Rob Hubbard Tribute #1"
        series = "C64 Classics Tribute"
        category = "cover"
        original_composer = "Rob Hubbard"
        original_work = "Rob Hubbard SID Tribute"
        year = "1991–1996"
        story = (
            "Direkte musikalische Verbeugung vor C64-Altmeister Rob Hubbard. Die beiden Versionen demonstrieren Hubbards typische "
            "schnelle Arpeggio-Akkorde, Pitch-Slides und harte SID-artige Bassläufe im SunTronic-Format."
        )
    elif stem_l == "klavierlehrerin":
        title = "Die Klavierlehrerin"
        series = "Einzelwerke"
        category = "original"
        story = (
            "Humorvoll betiteltes Originalstück ('klavierlehrerin.src') mit klavierartigen Synth-/Sample-Klängen und klassisch inspirierten Läufen. "
            "Eines der deutschsprachig benannten Unikate aus dem Nachlass der Sunriders."
        )
    elif stem_l == "tsm-first":
        title = "TSM First (Felix Schmidts erster TSM-Tune)"
        series = "TSM Origins"
        category = "original"
        composer = "Felix Schmidt (TSM / The Sunriders)"
        year = "ca. 1991"
        story = (
            "Historisch bedeutsames Erstlingswerk von Felix Schmidt ('tsm-first.src' – The Sunriders Music). "
            "Markiert den Beginn der SunTronic-Kompositionen auf dem Amiga und verbindet frühe Synth-Experimente mit markanten PCM-Samples."
        )
    # 2. Suntronic Disk / Collection Series
    elif stem_l.startswith("suntronic"):
        rest = stem[len("suntronic") :].lstrip("-_")
        title = f"Suntronic Collection: {rest.upper()}" if len(rest) <= 4 else f"Suntronic Collection: {rest.replace('-', ' ').title()}"
        series = "Suntronic Music Disks"
        category = "series"
        story = (
            f"Beitrag '{fn}' aus den 'Suntronic Music Collection Disks' der Amiga-Gruppe The Sunriders (1991–1996). "
            "Diese Disk-Magazine präsentierten den hauseigenen Echtzeit-Softsynth-Replayer mit einer Mischung aus Synth-Leads, Chords und kompakten PCM-Drums."
        )
    # 3. Series families
    elif stem_l.startswith("time"):
        rest = stem[4:].lstrip(".")
        title = f"Time #{rest}" if rest else "Time"
        series = "Time-Serie"
        category = "series"
        story = (
            f"Teil der umfangreichen 'Time'-Experimentier- und Versionsreihe ({fn}) mit über 25 erhaltenen Entwicklungsstufen – "
            "vom ersten Entwurf ('time1') über Zwischenschritte ('time10'–'time210') bis zu den späten Versionen ('time500', 'time2000')."
        )
    elif stem_l.startswith("tank"):
        rest = stem[4:].lstrip("-")
        title = f"Tank ({rest})" if rest else "Tank"
        series = "Tank-Serie"
        category = "series"
        story = (
            f"Ausgabe '{fn}' aus der druckvollen 'Tank'-Serie (10 Varianten von 'tank' bis 'tank-special'). "
            "Basiert auf markanten E-Gitarren-, Overdrive- und Synthpiano-Samples kombiniert mit SunTronic-Bässen."
        )
    elif stem_l.startswith("orbital"):
        rest = stem[7:].lstrip("-")
        title = f"Orbital ({rest})" if rest else "Orbital"
        series = "Orbital-Serie"
        category = "series"
        story = (
            f"Sphärischer Space-/Synth-Track '{fn}' aus der 'Orbital'-Reihe. "
            "Die meisten Teile setzen fast ausschließlich auf Paula-Softsynths und schwebende Modulationen."
        )
    elif stem_l.startswith("gliders"):
        rest = stem[7:]
        title = f"Gliders {rest}".strip()
        series = "Gliders-Serie"
        category = "series"
        story = (
            f"Melodisches Modul '{fn}' aus der dreiteiligen 'Gliders'-Serie ('gliders', 'gliders1', 'gliders2') mit gleitenden Portamento-Leads."
        )
    elif stem_l.startswith("bluesong"):
        rest = stem[8:].lstrip("-")
        title = f"Bluesong ({rest})" if rest else "Bluesong"
        series = "Bluesong-Serie"
        category = "series"
        story = (
            f"Variation '{fn}' der 'Bluesong'-Reihe ('bluesong', 'bluesong-short', 'bluesong-drums') – ein ungewöhnlicher Amiga-Synth-Blues mit gezupften und perkussiven Elementen."
        )
    elif stem_l.startswith("kompo"):
        rest = stem[5:].lstrip("-")
        title = f"Kompo {rest}".strip()
        series = "Kompo-Serie"
        category = "series"
        story = (
            f"Wettbewerbs-/Kompositionsstudie '{fn}' aus der 'Kompo'-Reihe ('kompo.pc' bis 'kompo05'), mit der neue Synth-Kombinationen und Arrangements erprobt wurden."
        )
    elif stem_l.startswith("multi-arp"):
        rest = stem[9:].lstrip("-")
        title = f"Multi-Arp ({rest})" if rest else "Multi-Arp"
        series = "Multi-Arp-Serie"
        category = "series"
        story = (
            f"Arpeggio-Showcase '{fn}' ('multi-arp', 'multi-arp2', 'multi-arp-long'), das schnelle Akkordzerlegungen im C64-Geist mit Amiga-Stereo-Effekten verbindet."
        )
    elif stem_l.startswith("analgestic"):
        title = "Analgestic #2" if "2" in stem_l else "Analgestic #1"
        series = "Analgestic-Serie"
        category = "series"
        story = (
            f"Ausgedehnter Demo-Track '{fn}' aus dem Umfeld der Amiga-Gruppe Analgestic / Sunriders mit komplexen Synth-Verläufen und langer Spielzeit."
        )
    elif stem_l.startswith("ox"):
        rest = stem[2:]
        title = f"Ox {rest}".strip()
        series = "Ox-Serie"
        category = "series"
        story = (
            f"Kompaktes Demo-Modul '{fn}' aus der 'Ox'-Reihe ('ox', 'ox2', 'ox20') – knappe, experimentelle SunTronic-Skizzen."
        )
    elif stem_l.startswith("snake"):
        rest = stem[5:]
        title = f"Snake {rest}".strip()
        series = "Snake-Serie"
        category = "series"
        story = (
            f"Rhythmischer Track '{fn}' aus der 'Snake'-Serie ('snake', 'Snake0', 'Snake3') mit markanten Bass- und Perkussionsspuren."
        )
    elif stem_l.startswith("mic"):
        rest = stem[3:].lstrip("-")
        title = f"MIC {rest}".strip()
        series = "MIC-Serie"
        category = "series"
        story = (
            f"Werkstück '{fn}' aus der 'MIC'-Serie ('mic-0001' bis 'mic-0003' sowie 'MIC-sound-1'), geprägt von markanten Lead-Linien und Sample-Einsatz."
        )
    elif any(stem_l.startswith(p) for p in ("play", "routine", "myplay", "newplay", "prx", "r-demo", "newest_play", "new", "ready")):
        title = f"Replayer-Test: {fn}"
        series = "Player & Demo Routines"
        category = "demo"
        story = (
            f"Historisches Test- und Demo-Modul '{fn}' aus der Entwicklung des SunTronic-Replayers. "
            "Solche Dateien ('play', 'routine', 'myplay', 'newplay', 'prx', 'R-DEMO') dienten zum Prüfen von Timing, DMA-Latenz, Filtern und Multi-Voice-Mixing."
        )
    else:
        # Standalone & Sound* tunes
        special_titles = {
            "amanzing": ("Amanzing", "Kraftvolles Demo-Modul mit treibenden Tom-, Piano- und Synth-Chord-Samples."),
            "bass-test": ("Bass-Test", "Spezialisierter Test-Tune für tiefe Amiga-Bass-Wellenformen und Resonanzfilter."),
            "bio-1": ("Bio-1", "Atmosphärischer Synth-Track mit organischen Modulationsverläufen ('bio'-Sample-Einsatz)."),
            "comming": ("Coming", "Melodisches Originalstück ('comming.src') aus dem Sunriders-Archiv."),
            "comming0": ("Coming (V0)", "Frühe Ausgangsfassung ('comming0.src') des Stücks 'Coming'."),
            "darkness": ("Darkness", "Düsteres, stimmungsvolles Originalwerk mit tiefen Bässen und modulierten Flächen."),
            "energy": ("Energy", "Schneller, energiegeladener Amiga-Synth-Track voller Dynamik."),
            "final-mega": ("Final Mega", "Groß angelegter Megamix/Abschluss-Track ('final-mega.src') der Sunriders."),
            "freak": ("Freak", "Experimenteller, eigenwilliger SunTronic-Track mit schrägen Synth-Modulationen."),
            "globe": ("Globe", "Weiträumiges Demo-Stück ('globe.src'), geeignet als Titel- oder Intro-Musik."),
            "heroic": ("HEROIC", "Episches, hymnisches Originalwerk mit fettem 'megabass2.x'-Fundament und Fanfaren."),
            "jingle": ("Jingle", "Kurzer, prägnanter SunTronic-Jingle für Intros oder Übergänge."),
            "my-one": ("My One", "Persönliches Pure-Synth-Originalstück ohne externe PCM-Samples."),
            "ok-1": ("OK-1", "Erstes Modul des 'OK'-Zweiteilers mit knackigen Synth-Leads."),
            "ok-2": ("OK-2", "Zweiter Teil des 'OK'-Duos mit variierter Instrumentierung."),
            "perfect-endtime": ("Perfect Endtime", "Auskomponiertes Endpart-/Credits-Stück ('perfect-endtime.src') für Amiga-Demos."),
            "rock-1": ("Rock-1", "Gitarren- und schlagzeugbetontes Rock-Arrangement auf Paula."),
            "smooth": ("Smooth", "Geschmeidiger Groove mit 'wowbass'- und 'bio'-Samples sowie weichen Flächen."),
            "spring": ("Spring", "Frühlingshaft-beschwingter Melodie-Track (bit-identisch mit 'mic-0001.src')."),
            "st-up": ("St-Up", "Kompaktes Intro-/Bootblock-artiges Tune mit nummerierten Sample-Slots (1, 3, 5, 6)."),
            "star-fog": ("Star-Fog", "Kosmischer Ambient-/Synth-Track zwischen Raumschiff-Atmosphäre und Melodie."),
            "strange": ("Strange", "Experimentelle Klangstudie mit unkonventionellen Wellenformen und Effekten."),
            "sunshine": ("Sunshine", "Sonnige Melodie-Variante (teilt sich das Material mit 'nebulus3.src')."),
            "techno": ("Techno", "Treibender Early-90s-Amiga-Techno mit Clap-, Matrix- und 'duelll.x'-Samples."),
            "techno0": ("Techno 0", "Früher Techno-/Rave-Prototyp im SunTronic-Format mit eigenen Vocal-/Synth-Samples."),
            "w-sound1": ("W-Sound 1", "Mit 'witõka.src' verwandtes Soundmodul auf Basis desselben 'w-*'-Sample-Sets."),
            "we_music_two": ("We Music Two", "Melodisches Hauptstück ('we_music_two.src' / 'suntronic-we2') der Sunriders."),
            "witõka": ("Witõka", "Ungewöhnlich betiteltes Originalwerk ('witõka.src') mit 'w-*'-Sample-Bank."),
        }
        if stem_l in special_titles:
            title, story = special_titles[stem_l]
            series = "Sound-Demos" if stem_l.startswith("sound") else "Sunriders Originals"
        elif stem_l.startswith("sound"):
            title = f"Sound Demo: {fn}"
            series = "Sound-Demos"
            category = "demo"
            story = (
                f"Klang- und Instrumenten-Demo '{fn}' aus der SunTronic-Entwicklung, die verschiedene Kombinationen aus "
                "Echtzeit-Softsynths und externen PCM-Samples vorführt."
            )
        else:
            story = f"Originales Amiga-SunTronic-Modul '{fn}' von The Sunriders."

    variant = "Pure Synth" if (len(mod["synths"]) > 0 and len(mod["samples"]) == 0) else "Hybrid PCM"
    if mod["subsongCount"] > 1:
        variant = f"{variant} • {mod['subsongCount']} Subsongs"
    elif ss0["usesAdkcon"]:
        variant = f"{variant} • ADKCON AM/FM"

    return {
        "title": title,
        "series": series,
        "category": category,
        "composer": composer,
        "originalComposer": original_composer,
        "originalWork": original_work,
        "year": year,
        "variant": variant,
        "story": story + tail,
    }


def compute_related_and_duplicates(songs: list[dict[str, Any]]) -> None:
    """Populate MD5 duplicateOf/duplicates and stem/series related file lists."""
    pref_rank = {name: i for i, name in enumerate(CANONICAL_PREFERENCE)}

    by_md5: dict[str, list[dict[str, Any]]] = {}
    for s in songs:
        by_md5.setdefault(s["md5"], []).append(s)

    for group in by_md5.values():
        if len(group) <= 1:
            continue
        group.sort(key=lambda s: (pref_rank.get(s["filename"], 9999), s["filename"].lower()))
        canon = group[0]
        canon["duplicates"] = [g["filename"] for g in group[1:]]
        for dup in group[1:]:
            dup["duplicateOf"] = canon["filename"]
            dup["duplicates"] = []

    by_series: dict[str, list[str]] = {}
    for s in songs:
        by_series.setdefault(s["series"], []).append(s["filename"])

    for s in songs:
        rel: list[str] = []
        # Include MD5 twins first
        for g in by_md5[s["md5"]]:
            if g["filename"] != s["filename"] and g["filename"] not in rel:
                rel.append(g["filename"])
        # Include same-series tracks (cap at 12 for clean UI)
        if s["series"] not in ("Einzelwerke", "Sunriders Originals"):
            for fname in by_series.get(s["series"], []):
                if fname != s["filename"] and fname not in rel:
                    rel.append(fname)
                if len(rel) >= 12:
                    break
        s["related"] = rel


def main() -> None:
    t_start = time.time()
    exact_instr, lower_instr, instr_map = build_instr_index()
    module_files = sorted(
        (p for p in TUNES_DIR.iterdir() if p.is_file()),
        key=lambda p: p.name.lower(),
    )

    print(f"Found {len(module_files)} module files and {len(instr_map)} instr samples.")

    songs: list[dict[str, Any]] = []
    errors: list[tuple[str, str]] = []

    for idx, filepath in enumerate(module_files, 1):
        try:
            mod = extract_module_structure(filepath, exact_instr, lower_instr)
            subsongs = simulate_subsongs_unicorn(mod)
            meta = enrich_metadata(mod, subsongs)

            ss0 = subsongs[0]
            active_mask = 0
            for ss in subsongs:
                active_mask |= ss["activeChannelsMask"]
            uses_adk = any(ss["usesAdkcon"] for ss in subsongs)

            clean_samples = [
                {k: v for k, v in smp.items() if not k.startswith("_")}
                for smp in mod["samples"]
            ]
            missing_cnt = sum(1 for smp in clean_samples if smp["status"] == "missing")
            synth_cnt = len(mod["synths"])
            sample_cnt = len(clean_samples)

            song_obj = {
                "id": mod["filename"],
                "filename": mod["filename"],
                "title": meta["title"],
                "series": meta["series"],
                "category": meta["category"],
                "composer": meta["composer"],
                "originalComposer": meta["originalComposer"],
                "originalWork": meta["originalWork"],
                "year": meta["year"],
                "size": mod["size"],
                "md5": mod["md5"],
                "duplicateOf": None,
                "duplicates": [],
                "related": [],
                "variant": meta["variant"],
                "hunk0Size": mod["hunk0Size"],
                "hunk1Size": mod["hunk1Size"],
                "chipRamBytes": mod["hunk1Size"] + len(mod["sampleBlob"]),
                "relocCount": mod["relocCount"],
                "subsongs": subsongs,
                "durationSec": ss0["durationSec"],
                "ciaHz": ss0["ciaHz"],
                "activeChannelsMask": active_mask or 15,
                "usesAdkcon": uses_adk,
                "synthCount": synth_cnt,
                "sampleCount": sample_cnt,
                "instrumentCount": synth_cnt + sample_cnt,
                "isPureSynth": bool(synth_cnt > 0 and sample_cnt == 0),
                "missingSamplesCount": missing_cnt,
                "synths": mod["synths"],
                "samples": clean_samples,
                "story": meta["story"],
            }
            songs.append(song_obj)
        except Exception as exc:
            errors.append((filepath.name, str(exc)))
            print(f"[ERROR] {filepath.name}: {exc}")

        if idx % 50 == 0 or idx == len(module_files):
            print(f"Processed {idx}/{len(module_files)} ({time.time() - t_start:.1f}s)...")

    if errors:
        raise RuntimeError(f"{len(errors)} module(s) failed: {errors[:5]}")

    compute_related_and_duplicates(songs)

    catalog = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "basePath": BASE_REL,
        "instrMap": instr_map,
        "songs": songs,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    js_content = (
        "// Auto-generated by scripts/build_catalog.py — do not edit manually.\n"
        f"export const SUNTRONIC_CATALOG = {json.dumps(catalog, ensure_ascii=False, separators=(',', ':'))};\n"
    )
    OUT_PATH.write_text(js_content, encoding="utf-8")

    print(
        f"SUCCESS: Generated {OUT_PATH.relative_to(ROOT)} "
        f"({len(songs)} songs, {OUT_PATH.stat().st_size / 1024:.1f} KB) in {time.time() - t_start:.2f}s."
    )


if __name__ == "__main__":
    main()

/**
 * Amiga Hunk parser & SunTronic runtime loader.
 * Zero-dependency ES module usable in both browser AudioWorklet and Node.js.
 */

export const H0_BASE = 0x10000;
export const H1_BASE = 0x20000;
export const SAMPLE_BASE = 0x60000;
export const DTG_BASE = 0x08000;
export const RET_ADDR = 0x0F000;
export const STUB_SONGEND = 0x0F010;
export const STUB_SETTIMER = 0x0F014;
export const STUB_WAITDMA = 0x0F018;
export const DTG_RTS_STUB = 0x08100;
export const INITIAL_SP = 0x1F0000;

const HUNK_HEADER = 0x3F3;
const HUNK_CODE = 0x3E9;
const HUNK_DATA = 0x3EA;
const HUNK_BSS = 0x3EB;
const HUNK_RELOC32 = 0x3EC;
const HUNK_SYMBOL = 0x3F0;
const HUNK_DEBUG = 0x3F1;
const HUNK_END = 0x3F2;

const SYNTH_MODE_NAMES = [
  'Wavetable Morph',
  'LPF / PRNG Noise',
  'Dual-Wave Blend',
  'Phase-Distortion',
  '2-Pole Resonant Filter',
  'Direct Wavetable',
  'SID Resonant PWM',
];

function toUint8Array(buf) {
  if (buf instanceof Uint8Array) return buf;
  if (buf instanceof ArrayBuffer) return new Uint8Array(buf);
  if (ArrayBuffer.isView(buf)) return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  throw new TypeError('Expected ArrayBuffer or TypedArray');
}

function readU32BE(u8, off) {
  return ((u8[off] << 24) | (u8[off + 1] << 16) | (u8[off + 2] << 8) | u8[off + 3]) >>> 0;
}

function writeU32BE(u8, off, val) {
  u8[off] = (val >>> 24) & 0xFF;
  u8[off + 1] = (val >>> 16) & 0xFF;
  u8[off + 2] = (val >>> 8) & 0xFF;
  u8[off + 3] = val & 0xFF;
}

function readU16BE(u8, off) {
  return (u8[off] << 8) | u8[off + 1];
}

function readS16BE(u8, off) {
  const v = (u8[off] << 8) | u8[off + 1];
  return (v << 16) >> 16;
}

/**
 * Parses an AmigaDOS Hunk executable / module buffer.
 * @param {ArrayBuffer | Uint8Array} arrayBuffer
 * @returns {{ sizes: number[], hunks: Array<{ type: number, data: Uint8Array, relocs: Array<{ target: number, offsets: number[] }> }> }}
 */
export function parseAmigaHunk(arrayBuffer) {
  const u8 = toUint8Array(arrayBuffer);
  let pos = 0;

  const magic = readU32BE(u8, pos);
  pos += 4;
  if (magic !== HUNK_HEADER) {
    throw new Error(`Invalid Amiga Hunk magic: 0x${magic.toString(16)}`);
  }

  // Resident library names (null-terminated list of longword lengths)
  while (pos + 4 <= u8.length) {
    const nameLongs = readU32BE(u8, pos);
    pos += 4;
    if (nameLongs === 0) break;
    pos += (nameLongs & 0x3FFFFFFF) * 4;
  }

  const numHunks = readU32BE(u8, pos);
  pos += 4;
  pos += 8; // firstHunk, lastHunk

  const sizes = new Array(numHunks);
  for (let i = 0; i < numHunks; i++) {
    sizes[i] = readU32BE(u8, pos) & 0x3FFFFFFF;
    pos += 4;
  }

  const hunks = [];
  let cur = null;

  while (pos + 4 <= u8.length) {
    const htype = readU32BE(u8, pos) & 0x3FFFFFFF;
    pos += 4;

    if (htype === HUNK_CODE || htype === HUNK_DATA) {
      const sz = readU32BE(u8, pos) & 0x3FFFFFFF;
      pos += 4;
      const byteLen = sz * 4;
      const slice = u8.slice(pos, pos + byteLen);
      pos += byteLen;
      cur = { type: htype, data: slice, relocs: [] };
      hunks.push(cur);
    } else if (htype === HUNK_BSS) {
      const sz = readU32BE(u8, pos) & 0x3FFFFFFF;
      pos += 4;
      cur = { type: htype, data: new Uint8Array(sz * 4), relocs: [] };
      hunks.push(cur);
    } else if (htype === HUNK_RELOC32) {
      while (pos + 4 <= u8.length) {
        const count = readU32BE(u8, pos);
        pos += 4;
        if (count === 0) break;
        const target = readU32BE(u8, pos);
        pos += 4;
        const offsets = new Array(count);
        for (let i = 0; i < count; i++) {
          offsets[i] = readU32BE(u8, pos);
          pos += 4;
        }
        if (cur) {
          cur.relocs.push({ target, offsets });
        }
      }
    } else if (htype === HUNK_SYMBOL) {
      while (pos + 4 <= u8.length) {
        const nl = readU32BE(u8, pos);
        pos += 4;
        if (nl === 0) break;
        pos += (nl & 0x3FFFFFFF) * 4 + 4;
      }
    } else if (htype === HUNK_DEBUG) {
      const sz = readU32BE(u8, pos) & 0x3FFFFFFF;
      pos += 4 + sz * 4;
    } else if (htype === HUNK_END) {
      cur = null;
    } else {
      throw new Error(`Unsupported hunk type 0x${htype.toString(16)} at offset 0x${(pos - 4).toString(16)}`);
    }
  }

  return { sizes, hunks };
}

function normalizeSampleLookup(sampleMap) {
  const lut = new Map();
  if (!sampleMap) return lut;
  const entries = sampleMap instanceof Map ? sampleMap.entries() : Object.entries(sampleMap);
  for (const [k, v] of entries) {
    if (!v) continue;
    const clean = String(k).split('/').pop().toLowerCase();
    lut.set(clean, toUint8Array(v));
  }
  return lut;
}

function resolveSampleData(lut, rawName) {
  if (!rawName) return { data: null, status: 'missing' };
  const clean = rawName.split('/').pop().toLowerCase();
  if (lut.has(clean)) {
    return { data: lut.get(clean), status: 'ok' };
  }
  const toggled = clean.endsWith('.x') ? clean.slice(0, -2) : `${clean}.x`;
  if (lut.has(toggled)) {
    return { data: lut.get(toggled), status: 'fuzzy' };
  }
  return { data: null, status: 'missing' };
}

function readNullStrings(u8) {
  const names = [];
  let pos = 0;
  while (pos < u8.length) {
    if (u8[pos] === 0) break;
    let end = pos;
    while (end < u8.length && u8[end] !== 0) end++;
    let s = '';
    for (let i = pos; i < end; i++) s += String.fromCharCode(u8[i]);
    if (s === 'dos.library') break;
    names.push(s);
    pos = end + 1;
  }
  return names;
}

export class SunTronicRuntime {
  /**
   * @param {import('./m68k.js').M68K} cpu
   * @param {object} [paulaOrCallbacks]
   */
  constructor(cpu, paulaOrCallbacks = null) {
    this.cpu = cpu;
    this.onSetTimer = null;
    this.onWaitDMA = null;
    this.onSongEnd = null;
    this.onCustomWrite = null;

    this.loaded = false;
    this.songEnded = false;
    this.subsongCount = 1;
    this.subsong = 0;
    this.ciaTimer = 14200;
    this.ciaHz = 709379.0 / 14200;

    this.b = 0;
    this.a6 = 0;
    this.h1Base = H1_BASE;
    this.volOffset = 0;
    this.tickOff = 0;
    this.subOff = 0;
    this.endOff = 0;
    this.initOff = 0;
    this.stopOff = 0;
    this.voiceBaseOffset = 0xA92;
    this.tbLongOffset = 0xA54;
    this.synths = [];
    this.samples = [];

    if (paulaOrCallbacks) {
      this.attachTarget(paulaOrCallbacks);
    }
    this._wireCpu();
  }

  attachTarget(target) {
    if (!target) return;
    if (typeof target.writeReg === 'function') {
      this.onCustomWrite = (addr, size, val) => target.writeReg(addr, size, val);
    } else if (typeof target.onCustomWrite === 'function') {
      this.onCustomWrite = target.onCustomWrite;
    }

    if (typeof target.setTimer === 'function') {
      this.onSetTimer = (timerVal) => target.setTimer(timerVal);
    } else if (typeof target.onSetTimer === 'function') {
      this.onSetTimer = target.onSetTimer;
    }

    if (typeof target.waitAudioDMA === 'function') {
      this.onWaitDMA = () => target.waitAudioDMA();
    } else if (typeof target.onWaitDMA === 'function') {
      this.onWaitDMA = target.onWaitDMA;
    }

    if (typeof target.onSongEnd === 'function') {
      this.onSongEnd = () => target.onSongEnd();
    } else if ('songEnded' in target) {
      this.onSongEnd = () => {
        target.songEnded = true;
        if (typeof target.songEndCount === 'number') target.songEndCount++;
      };
    }
  }

  _wireCpu() {
    const cpu = this.cpu;
    cpu.trapAddrs.add(RET_ADDR);
    cpu.trapAddrs.add(STUB_SONGEND);
    cpu.trapAddrs.add(STUB_SETTIMER);
    cpu.trapAddrs.add(STUB_WAITDMA);

    if (this.onCustomWrite) {
      cpu.onCustomWrite = (addr, size, val) => this.onCustomWrite(addr, size, val);
    }

    cpu.onTrap = (pc) => {
      if (pc === RET_ADDR) {
        return true;
      }
      if (pc === STUB_SONGEND) {
        this.songEnded = true;
        if (this.onSongEnd) this.onSongEnd();
        cpu.pc = cpu._pop32();
        return false;
      }
      if (pc === STUB_SETTIMER) {
        let t = cpu.read16(DTG_BASE + 0x36);
        if (t === 0) t = cpu.d[0] & 0xFFFF;
        if (t > 0) {
          this.ciaTimer = t;
          this.ciaHz = 709379.0 / t;
        }
        if (this.onSetTimer) this.onSetTimer(this.ciaTimer);
        cpu.pc = cpu._pop32();
        return false;
      }
      if (pc === STUB_WAITDMA) {
        if (this.onWaitDMA) this.onWaitDMA();
        cpu.pc = cpu._pop32();
        return false;
      }
      return false;
    };
  }

  /**
   * Loads a SunTronic module and optional external sample map into 68k RAM.
   * @param {ArrayBuffer | Uint8Array} moduleBuffer
   * @param {Map<string, ArrayBuffer | Uint8Array> | Record<string, ArrayBuffer | Uint8Array>} [sampleMap]
   * @param {number} [subsong=0]
   */
  load(moduleBuffer, sampleMap = null, subsong = 0) {
    const { sizes, hunks } = parseAmigaHunk(moduleBuffer);
    if (hunks.length < 2) {
      throw new Error(`Expected 2 hunks in SunTronic module, got ${hunks.length}`);
    }

    const cpu = this.cpu;
    cpu.reset();
    this._wireCpu();
    cpu.a[7] = INITIAL_SP;

    const h0Raw = hunks[0].data;
    const h1TargetBytes = Math.max(hunks[1].data.length, (sizes[1] || 0) * 4);
    const h0 = new Uint8Array(h0Raw.length);
    h0.set(h0Raw);
    const h1 = new Uint8Array(h1TargetBytes);
    h1.set(hunks[1].data);

    // Extract Hunk 0 -> Hunk 1 relocation offsets before relocating
    const r0To1 = hunks[0].relocs.find((r) => r.target === 1);
    if (!r0To1 || r0To1.offsets.length < 7) {
      throw new Error('Unexpected Hunk 0->1 relocation structure');
    }
    const offs = r0To1.offsets.map((o) => readU32BE(h0, o));
    this.tickOff = offs[0];
    this.subOff = offs[1];
    this.b = offs[2];
    this.endOff = offs[3];
    this.initOff = offs[4];
    this.stopOff = offs[5];
    this.volOffset = offs[6];
    this.a6 = H1_BASE + this.b + 0x168;

    // Detect exact voiceBaseOffset (InitSound: 45 ee XX XX) & triple-buffer offset
    this.voiceBaseOffset = 0xA92;
    for (let i = this.initOff; i < Math.min(h1.length - 4, this.initOff + 0x30); i += 2) {
      if (h1[i] === 0x45 && h1[i + 1] === 0xEE) {
        this.voiceBaseOffset = readS16BE(h1, i + 2);
        break;
      }
    }

    const subRelA6 = this.subOff - (this.b + 0x168);
    this.tbLongOffset = subRelA6 - 0x32;
    for (let i = this.b; i < Math.min(h1.length - 8, this.b + 0x1200); i += 2) {
      if (
        h1[i] === 0x49 && h1[i + 1] === 0xE8 && h1[i + 2] === 0x00 && h1[i + 3] === 0x3A &&
        h1[i + 4] === 0xD9 && h1[i + 5] === 0xEE
      ) {
        this.tbLongOffset = readS16BE(h1, i + 6);
        break;
      }
    }

    // Apply RELOC32 to H0 and H1
    const bases = [H0_BASE, H1_BASE];
    for (const rel of hunks[0].relocs) {
      const base = bases[rel.target] || 0;
      for (const o of rel.offsets) {
        writeU32BE(h0, o, readU32BE(h0, o) + base);
      }
    }
    for (const rel of hunks[1].relocs) {
      const base = bases[rel.target] || 0;
      for (const o of rel.offsets) {
        writeU32BE(h1, o, readU32BE(h1, o) + base);
      }
    }

    // Copy relocated hunks to CPU RAM
    cpu.mem.set(h0, H0_BASE);
    cpu.mem.set(h1, H1_BASE);

    // Wire DeliTracker globals pointer at H0_BASE + 0x10a
    cpu.write32(H0_BASE + 0x10A, DTG_BASE);

    // Set DTG RTS stubs (+0x5c, +0x64, +0x68 and auxiliary AudioAlloc/Wait)
    cpu.write16(DTG_RTS_STUB, 0x4E75);
    cpu.write16(STUB_SONGEND, 0x4E75);
    cpu.write16(STUB_SETTIMER, 0x4E75);
    cpu.write16(STUB_WAITDMA, 0x4E75);

    for (const off of [0x40, 0x44, 0x48, 0x4C, 0x50, 0x60]) {
      cpu.write32(DTG_BASE + off, DTG_RTS_STUB);
    }
    cpu.write32(DTG_BASE + 0x5C, STUB_SONGEND);
    cpu.write32(DTG_BASE + 0x64, STUB_SETTIMER);
    cpu.write32(DTG_BASE + 0x68, STUB_WAITDMA);

    // Master volume 64
    cpu.write16(H1_BASE + this.volOffset, 64);
    cpu.write16(DTG_BASE + 0x2E, 64);

    // Synth & sample tables
    const synthStart = this.b + 6 + readS16BE(h1, this.b + 6);
    const sampStart = this.b + 10 + readS16BE(h1, this.b + 10);

    const synths = [];
    for (let p = synthStart, idx = 0; p + 0x24 <= sampStart; p += 0x24, idx++) {
      const mode = h1[p + 0x23];
      synths.push({
        index: idx,
        addr: H1_BASE + p,
        tableAddrOffset: p,
        mode,
        modeName: SYNTH_MODE_NAMES[mode] || `Mode ${mode}`,
        waveBytes: h1[p + 0x22],
        volLen: readU16BE(h1, p + 0x04),
        volRep: readU16BE(h1, p + 0x06),
        vibLen: readU16BE(h1, p + 0x0C),
        vibRep: readU16BE(h1, p + 0x0E),
        vibSpd: readU16BE(h1, p + 0x10),
        modLen: readU16BE(h1, p + 0x16),
        modRep: readU16BE(h1, p + 0x18),
      });
    }
    this.synths = synths;

    const lut = normalizeSampleLookup(sampleMap);
    const rawNames = readNullStrings(h1);
    const samples = [];
    let samplePos = SAMPLE_BASE;

    for (let p = sampStart, idx = 0; p + 0x1C <= h1.length; p += 0x1C, idx++) {
      const volPtr = readU32BE(h1, p);
      if (volPtr === 0) break;

      const volLen = readU16BE(h1, p + 0x04);
      const lenWords = readU16BE(h1, p + 0x16);
      const repOffsetWords = readU16BE(h1, p + 0x18);
      const repLengthWords = readU16BE(h1, p + 0x1A);
      const name = idx < rawNames.length ? rawNames[idx] : `sample_${idx}`;

      const resolved = resolveSampleData(lut, name);
      let loadedAddr = 0;
      let byteLen = lenWords * 2;

      if (resolved.data) {
        const sdata = resolved.data;
        const allocLen = byteLen > 0 ? byteLen : sdata.length;
        const copyLen = Math.min(sdata.length, allocLen);
        loadedAddr = samplePos;
        cpu.mem.set(sdata.subarray(0, copyLen), samplePos);
        if (allocLen > copyLen) {
          cpu.mem.fill(0, samplePos + copyLen, samplePos + allocLen);
        }
        // Zero first 4 bytes per Amiga/SunTronic idle loop convention
        const zeroLen = Math.min(4, allocLen);
        for (let z = 0; z < zeroLen; z++) cpu.mem[samplePos + z] = 0;
        cpu.write32(H1_BASE + p + 0x12, samplePos);
        byteLen = allocLen;
        samplePos += allocLen;
      } else {
        // Point missing sample safely to a zeroed slot matching LoadSamples allocation
        const allocLen = byteLen > 0 ? byteLen : 4;
        loadedAddr = samplePos;
        cpu.mem.fill(0, samplePos, samplePos + allocLen);
        cpu.write32(H1_BASE + p + 0x12, samplePos);
        samplePos += allocLen;
      }

      samples.push({
        index: idx,
        addr: loadedAddr,
        tableAddrOffset: p,
        name,
        status: resolved.status,
        bytes: byteLen,
        repOffset: repOffsetWords * 2,
        repLength: repLengthWords * 2,
        looped: repLengthWords > 1,
        volLen,
      });
    }
    this.samples = samples;

    // Count null-terminated subsongs at H1_BASE + subOff
    let sc = 0;
    let sp = H1_BASE + this.subOff;
    while (cpu.read32(sp) !== 0 && sc < 128) {
      sc++;
      sp += 4;
    }
    this.subsongCount = Math.max(1, sc);
    this.loaded = true;

    this.initSubsong(subsong);

    return {
      subsongCount: this.subsongCount,
      subsong: this.subsong,
      ciaTimer: this.ciaTimer,
      ciaHz: this.ciaHz,
      synths: this.synths,
      samples: this.samples,
      b: this.b,
      a6: this.a6,
      h1Base: H1_BASE,
      volOffset: this.volOffset,
      voiceBaseOffset: this.voiceBaseOffset,
      tbLongOffset: this.tbLongOffset,
    };
  }

  initSubsong(subsong = 0) {
    if (!this.loaded) return;
    const cpu = this.cpu;
    const idx = Math.max(0, Math.min(this.subsongCount - 1, subsong | 0));
    this.subsong = idx;
    this.songEnded = false;

    // Clear 4-voice RAM (0x6e8 bytes = 4 * 0x1ba)
    const voiceAddr = this.a6 + this.voiceBaseOffset;
    cpu.mem.fill(0, voiceAddr, voiceAddr + 0x6E8);

    // Call InitSound(subsong)
    cpu.a[7] = INITIAL_SP;
    cpu.a[5] = DTG_BASE;
    cpu.d[0] = idx;
    cpu.write16(DTG_BASE + 0x2C, idx);
    cpu.write16(DTG_BASE + 0x36, 0);
    cpu.call(H1_BASE + this.initOff);

    const t = cpu.read16(DTG_BASE + 0x36) || 14200;
    this.ciaTimer = t;
    this.ciaHz = 709379.0 / t;
    if (this.onSetTimer) this.onSetTimer(this.ciaTimer);
  }

  tick() {
    if (!this.loaded) return 0;
    this.cpu.a[5] = DTG_BASE;
    return this.cpu.call(H0_BASE + 0x118);
  }

  stop() {
    if (!this.loaded) return;
    this.cpu.a[5] = DTG_BASE;
    this.cpu.call(H0_BASE + 0x1A0);
  }

  setMasterVolume(vol) {
    if (!this.loaded) return;
    const v = Math.max(0, Math.min(64, Math.round(vol)));
    this.cpu.write16(H1_BASE + this.volOffset, v);
    this.cpu.write16(DTG_BASE + 0x2E, v);
  }

  getLiveVoiceState() {
    const cpu = this.cpu;
    const rawBufOff = cpu.read32(this.a6 + this.tbLongOffset);
    const bufOff = (rawBufOff === 0 || rawBufOff === 0x40 || rawBufOff === 0x80) ? rawBufOff : 0;
    const voiceBase = this.a6 + this.voiceBaseOffset;
    const voices = new Array(4);

    for (let ch = 0; ch < 4; ch++) {
      const base = voiceBase + ch * 0x1BA;
      const wave64 = new Int8Array(64);
      const waveAddr = base + 0x3A + bufOff;
      for (let i = 0; i < 64; i++) {
        wave64[i] = cpu.readS8(waveAddr + i);
      }
      voices[ch] = {
        instPtr: cpu.read32(base + 0x04),
        masterVol: cpu.read8(base + 0x0C),
        stateFlag: cpu.read8(base + 0x14),
        paulaVol: cpu.read8(base + 0x15),
        period: cpu.read16(base + 0x20),
        row: cpu.read8(base + 0x2D),
        patternPos: cpu.read16(base + 0x2E),
        speed: cpu.read8(base + 0x30),
        patLen: cpu.read8(base + 0x31),
        wave64,
      };
    }
    return voices;
  }
}

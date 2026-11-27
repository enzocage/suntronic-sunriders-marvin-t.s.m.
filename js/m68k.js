/**
 * Zero-dependency Motorola 68000 CPU emulator for Amiga SunTronic replay.
 * Usable in both browser AudioWorklet and Node.js ES modules.
 */

const RAM_SIZE = 2 * 1024 * 1024; // 2 MB big-endian RAM
const ADDR_MASK = 0xFFFFFF;
const CUSTOM_START = 0xDFF000;
const CUSTOM_END = 0xDFF1FF;

const FLAG_C = 1 << 0;
const FLAG_V = 1 << 1;
const FLAG_Z = 1 << 2;
const FLAG_N = 1 << 3;
const FLAG_X = 1 << 4;
const CCR_MASK = 0x1F;

export const RET_ADDR = 0x0F000;

export class M68K {
  constructor() {
    this.mem = new Uint8Array(RAM_SIZE);
    this.view = new DataView(this.mem.buffer);
    this.d = new Int32Array(8);
    this.a = new Uint32Array(8);
    this.pc = 0;
    this.sr = 0x2700;

    /** @type {((addr: number, size: number, val: number) => void) | null} */
    this.onCustomWrite = null;

    /** @type {Set<number>} */
    this.trapAddrs = new Set([RET_ADDR]);

    /** @type {((pc: number) => boolean | void) | null} */
    this.onTrap = null;

    this._stopRequested = false;
    this._eaKind = 0; // 0=Dn, 1=An, 2=Mem, 3=Imm
    this._eaAddr = 0;
    this._eaVal = 0;
  }

  reset() {
    this.mem.fill(0);
    this.d.fill(0);
    this.a.fill(0);
    this.pc = 0;
    this.sr = 0x2700;
    this._stopRequested = false;
  }

  read8(addr) {
    addr &= ADDR_MASK;
    return addr < RAM_SIZE ? this.mem[addr] : 0;
  }

  readS8(addr) {
    const v = this.read8(addr);
    return (v << 24) >> 24;
  }

  read16(addr) {
    addr &= ADDR_MASK;
    return addr <= RAM_SIZE - 2 ? this.view.getUint16(addr, false) : 0;
  }

  readS16(addr) {
    const v = this.read16(addr);
    return (v << 16) >> 16;
  }

  read32(addr) {
    addr &= ADDR_MASK;
    return addr <= RAM_SIZE - 4 ? this.view.getUint32(addr, false) : 0;
  }

  readS32(addr) {
    return this.read32(addr) | 0;
  }

  write8(addr, val) {
    addr &= ADDR_MASK;
    val &= 0xFF;
    if (addr >= CUSTOM_START && addr <= CUSTOM_END) {
      if (this.onCustomWrite) this.onCustomWrite(addr, 1, val);
      return;
    }
    if (addr < RAM_SIZE) {
      this.mem[addr] = val;
    }
  }

  write16(addr, val) {
    addr &= ADDR_MASK;
    val &= 0xFFFF;
    if (addr >= CUSTOM_START && addr <= CUSTOM_END) {
      if (this.onCustomWrite) this.onCustomWrite(addr, 2, val);
      return;
    }
    if (addr <= RAM_SIZE - 2) {
      this.view.setUint16(addr, val, false);
    }
  }

  write32(addr, val) {
    addr &= ADDR_MASK;
    val = val >>> 0;
    if (addr >= CUSTOM_START && addr <= CUSTOM_END) {
      if (this.onCustomWrite) this.onCustomWrite(addr, 4, val);
      return;
    }
    if (addr <= RAM_SIZE - 4) {
      this.view.setUint32(addr, val, false);
    }
  }

  _fetch16() {
    const v = this.read16(this.pc);
    this.pc = (this.pc + 2) >>> 0;
    return v;
  }

  _fetchS16() {
    const v = this._fetch16();
    return (v << 16) >> 16;
  }

  _fetch32() {
    const v = this.read32(this.pc);
    this.pc = (this.pc + 4) >>> 0;
    return v;
  }

  _push16(v) {
    const sp = (this.a[7] - 2) >>> 0;
    this.a[7] = sp;
    this.write16(sp, v);
  }

  _push32(v) {
    const sp = (this.a[7] - 4) >>> 0;
    this.a[7] = sp;
    this.write32(sp, v);
  }

  _pop16() {
    const sp = this.a[7];
    const v = this.read16(sp);
    this.a[7] = (sp + 2) >>> 0;
    return v;
  }

  _pop32() {
    const sp = this.a[7];
    const v = this.read32(sp);
    this.a[7] = (sp + 4) >>> 0;
    return v;
  }

  _readSize(addr, size) {
    if (size === 1) return this.read8(addr);
    if (size === 2) return this.read16(addr);
    return this.read32(addr);
  }

  _writeSize(addr, size, val) {
    if (size === 1) this.write8(addr, val);
    else if (size === 2) this.write16(addr, val);
    else this.write32(addr, val);
  }

  _calcIndex(ext) {
    const idxReg = (ext >> 12) & 7;
    const isAddr = (ext & 0x8000) !== 0;
    const isLong = (ext & 0x0800) !== 0;
    const raw = isAddr ? (this.a[idxReg] | 0) : this.d[idxReg];
    const idx = isLong ? raw : ((raw << 16) >> 16);
    const disp8 = (ext << 24) >> 24;
    return disp8 + idx;
  }

  /**
   * Resolves effective address once into _eaKind/_eaAddr/_eaVal.
   * _eaKind: 0 = Dn (_eaAddr = reg), 1 = An (_eaAddr = reg), 2 = Mem (_eaAddr = addr), 3 = Imm (_eaVal = val)
   */
  _resolveEA(mode, reg, size) {
    switch (mode) {
      case 0:
        this._eaKind = 0;
        this._eaAddr = reg;
        return;
      case 1:
        this._eaKind = 1;
        this._eaAddr = reg;
        return;
      case 2:
        this._eaKind = 2;
        this._eaAddr = this.a[reg] & ADDR_MASK;
        return;
      case 3: {
        const addr = this.a[reg] & ADDR_MASK;
        const step = (size === 1 && reg === 7) ? 2 : size;
        this.a[reg] = (this.a[reg] + step) >>> 0;
        this._eaKind = 2;
        this._eaAddr = addr;
        return;
      }
      case 4: {
        const step = (size === 1 && reg === 7) ? 2 : size;
        const addr = (this.a[reg] - step) >>> 0;
        this.a[reg] = addr;
        this._eaKind = 2;
        this._eaAddr = addr & ADDR_MASK;
        return;
      }
      case 5: {
        const disp = this._fetchS16();
        this._eaKind = 2;
        this._eaAddr = ((this.a[reg] + disp) >>> 0) & ADDR_MASK;
        return;
      }
      case 6: {
        const ext = this._fetch16();
        this._eaKind = 2;
        this._eaAddr = ((this.a[reg] + this._calcIndex(ext)) >>> 0) & ADDR_MASK;
        return;
      }
      case 7:
        switch (reg) {
          case 0:
            this._eaKind = 2;
            this._eaAddr = this._fetchS16() & ADDR_MASK;
            return;
          case 1:
            this._eaKind = 2;
            this._eaAddr = this._fetch32() & ADDR_MASK;
            return;
          case 2: {
            const pcBase = this.pc;
            const disp = this._fetchS16();
            this._eaKind = 2;
            this._eaAddr = ((pcBase + disp) >>> 0) & ADDR_MASK;
            return;
          }
          case 3: {
            const pcBase = this.pc;
            const ext = this._fetch16();
            this._eaKind = 2;
            this._eaAddr = ((pcBase + this._calcIndex(ext)) >>> 0) & ADDR_MASK;
            return;
          }
          case 4:
            this._eaKind = 3;
            if (size === 1) this._eaVal = this._fetch16() & 0xFF;
            else if (size === 2) this._eaVal = this._fetch16();
            else this._eaVal = this._fetch32();
            return;
        }
    }
    this._eaKind = 3;
    this._eaVal = 0;
  }

  _readResolved(size) {
    if (this._eaKind === 0) {
      const v = this.d[this._eaAddr];
      if (size === 1) return v & 0xFF;
      if (size === 2) return v & 0xFFFF;
      return v >>> 0;
    }
    if (this._eaKind === 1) {
      const v = this.a[this._eaAddr];
      if (size === 1) return v & 0xFF;
      if (size === 2) return v & 0xFFFF;
      return v >>> 0;
    }
    if (this._eaKind === 2) {
      return this._readSize(this._eaAddr, size);
    }
    return this._eaVal;
  }

  _writeResolved(size, val) {
    if (this._eaKind === 0) {
      const r = this._eaAddr;
      if (size === 1) {
        this.d[r] = (this.d[r] & 0xFFFFFF00) | (val & 0xFF);
      } else if (size === 2) {
        this.d[r] = (this.d[r] & 0xFFFF0000) | (val & 0xFFFF);
      } else {
        this.d[r] = val | 0;
      }
      return;
    }
    if (this._eaKind === 1) {
      this.a[this._eaAddr] = val >>> 0;
      return;
    }
    if (this._eaKind === 2) {
      this._writeSize(this._eaAddr, size, val);
    }
  }

  _readEA(mode, reg, size) {
    this._resolveEA(mode, reg, size);
    return this._readResolved(size);
  }

  _writeEA(mode, reg, size, val) {
    this._resolveEA(mode, reg, size);
    this._writeResolved(size, val);
  }

  _calcControlAddr(mode, reg) {
    switch (mode) {
      case 2: return this.a[reg] & ADDR_MASK;
      case 5: return ((this.a[reg] + this._fetchS16()) >>> 0) & ADDR_MASK;
      case 6: {
        const ext = this._fetch16();
        return ((this.a[reg] + this._calcIndex(ext)) >>> 0) & ADDR_MASK;
      }
      case 7:
        if (reg === 0) return this._fetchS16() & ADDR_MASK;
        if (reg === 1) return this._fetch32() & ADDR_MASK;
        if (reg === 2) {
          const pcBase = this.pc;
          return ((pcBase + this._fetchS16()) >>> 0) & ADDR_MASK;
        }
        if (reg === 3) {
          const pcBase = this.pc;
          const ext = this._fetch16();
          return ((pcBase + this._calcIndex(ext)) >>> 0) & ADDR_MASK;
        }
    }
    return 0;
  }

  _setNZVC(n, z, v, c) {
    this.sr = (this.sr & ~0x0F) | (n ? FLAG_N : 0) | (z ? FLAG_Z : 0) | (v ? FLAG_V : 0) | (c ? FLAG_C : 0);
  }

  _setXNZVC(x, n, z, v, c) {
    this.sr = (this.sr & ~CCR_MASK) | (x ? FLAG_X : 0) | (n ? FLAG_N : 0) | (z ? FLAG_Z : 0) | (v ? FLAG_V : 0) | (c ? FLAG_C : 0);
  }

  _setLogicFlags(val, size) {
    const mask = size === 1 ? 0xFF : size === 2 ? 0xFFFF : 0xFFFFFFFF;
    const msb = size === 1 ? 0x80 : size === 2 ? 0x8000 : 0x80000000;
    const u = (val & mask) >>> 0;
    this._setNZVC((u & msb) !== 0, u === 0, false, false);
  }

  _doAdd(dst, src, size, withX = false, setX = true) {
    const mask = size === 1 ? 0xFF : size === 2 ? 0xFFFF : 0xFFFFFFFF;
    const msb = size === 1 ? 0x80 : size === 2 ? 0x8000 : 0x80000000;
    const uDst = (dst & mask) >>> 0;
    const uSrc = (src & mask) >>> 0;
    const xIn = (withX && (this.sr & FLAG_X)) ? 1 : 0;
    const sum = uDst + uSrc + xIn;
    const res = (sum & mask) >>> 0;
    const carry = sum > (mask >>> 0);
    const overflow = (((~(uDst ^ uSrc)) & (uDst ^ res)) & msb) !== 0;
    const n = (res & msb) !== 0;
    const z = withX ? ((this.sr & FLAG_Z) !== 0 && res === 0) : (res === 0);
    if (setX) this._setXNZVC(carry, n, z, overflow, carry);
    else this._setNZVC(n, z, overflow, carry);
    return res;
  }

  _doSub(dst, src, size, withX = false, setX = true) {
    const mask = size === 1 ? 0xFF : size === 2 ? 0xFFFF : 0xFFFFFFFF;
    const msb = size === 1 ? 0x80 : size === 2 ? 0x8000 : 0x80000000;
    const uDst = (dst & mask) >>> 0;
    const uSrc = (src & mask) >>> 0;
    const xIn = (withX && (this.sr & FLAG_X)) ? 1 : 0;
    const diff = uDst - uSrc - xIn;
    const res = (diff & mask) >>> 0;
    const borrow = diff < 0;
    const overflow = (((uDst ^ uSrc) & (uDst ^ res)) & msb) !== 0;
    const n = (res & msb) !== 0;
    const z = withX ? ((this.sr & FLAG_Z) !== 0 && res === 0) : (res === 0);
    if (setX) this._setXNZVC(borrow, n, z, overflow, borrow);
    else this._setNZVC(n, z, overflow, borrow);
    return res;
  }

  _testCond(cc) {
    const sr = this.sr;
    const C = (sr & FLAG_C) !== 0;
    const V = (sr & FLAG_V) !== 0;
    const Z = (sr & FLAG_Z) !== 0;
    const N = (sr & FLAG_N) !== 0;
    switch (cc) {
      case 0: return true;
      case 1: return false;
      case 2: return !C && !Z;          // HI
      case 3: return C || Z;            // LS
      case 4: return !C;                // CC / HS
      case 5: return C;                 // CS / LO
      case 6: return !Z;                // NE
      case 7: return Z;                 // EQ
      case 8: return !V;                // VC
      case 9: return V;                 // VS
      case 10: return !N;               // PL
      case 11: return N;                // MI
      case 12: return N === V;          // GE
      case 13: return N !== V;          // LT
      case 14: return !Z && (N === V);  // GT
      case 15: return Z || (N !== V);   // LE
    }
    return false;
  }

  _doShift(val, size, type, dir, count) {
    const bits = size === 1 ? 8 : size === 2 ? 16 : 32;
    const mask = size === 1 ? 0xFF : size === 2 ? 0xFFFF : 0xFFFFFFFF;
    const msb = size === 1 ? 0x80 : size === 2 ? 0x8000 : 0x80000000;
    let res = (val & mask) >>> 0;
    let x = (this.sr & FLAG_X) !== 0;
    let c = false;
    let v = false;

    if (count === 0) {
      if (type === 2) c = x; // ROXL/ROXR sets C = X on count 0
      this._setNZVC((res & msb) !== 0, res === 0, false, c);
      return res;
    }

    if (dir === 1) {
      // Left: 0=ASL, 1=LSL, 2=ROXL, 3=ROL
      if (type === 0) {
        // ASL
        for (let i = 0; i < count; i++) {
          const prevMsb = (res & msb) !== 0;
          c = prevMsb;
          res = ((res << 1) & mask) >>> 0;
          if (((res & msb) !== 0) !== prevMsb) v = true;
        }
        x = c;
      } else if (type === 1) {
        // LSL
        if (count <= bits) {
          c = ((res >>> (bits - count)) & 1) !== 0;
          res = (count === 32) ? 0 : ((res << count) & mask) >>> 0;
        } else {
          c = false;
          res = 0;
        }
        x = c;
      } else if (type === 2) {
        // ROXL
        for (let i = 0; i < count; i++) {
          c = (res & msb) !== 0;
          res = (((res << 1) | (x ? 1 : 0)) & mask) >>> 0;
          x = c;
        }
      } else {
        // ROL
        const r = count % bits;
        if (r !== 0) {
          res = (((res << r) | (res >>> (bits - r))) & mask) >>> 0;
        }
        c = (res & 1) !== 0;
      }
    } else {
      // Right: 0=ASR, 1=LSR, 2=ROXR, 3=ROR
      if (type === 0) {
        // ASR
        const sign = (res & msb) !== 0;
        if (count <= bits) {
          c = ((res >>> (count - 1)) & 1) !== 0;
          const sVal = size === 1 ? ((res << 24) >> 24) : size === 2 ? ((res << 16) >> 16) : (res | 0);
          res = (count === 32) ? (sign ? (mask >>> 0) : 0) : ((sVal >> count) & mask) >>> 0;
        } else {
          c = sign;
          res = sign ? (mask >>> 0) : 0;
        }
        x = c;
      } else if (type === 1) {
        // LSR
        if (count <= bits) {
          c = ((res >>> (count - 1)) & 1) !== 0;
          res = (count === 32) ? 0 : ((res >>> count) & mask) >>> 0;
        } else {
          c = false;
          res = 0;
        }
        x = c;
      } else if (type === 2) {
        // ROXR
        for (let i = 0; i < count; i++) {
          c = (res & 1) !== 0;
          res = ((res >>> 1) | (x ? msb : 0)) >>> 0;
          x = c;
        }
      } else {
        // ROR
        const r = count % bits;
        if (r !== 0) {
          res = (((res >>> r) | (res << (bits - r))) & mask) >>> 0;
        }
        c = (res & msb) !== 0;
      }
    }

    this._setXNZVC(x, (res & msb) !== 0, res === 0, v, c);
    return res;
  }

  _doBitOp(opType, mode, reg, bitNum) {
    if (mode === 0) {
      const bit = bitNum & 31;
      const mask = 1 << bit;
      const v = this.d[reg];
      const zero = (v & mask) === 0;
      this.sr = zero ? (this.sr | FLAG_Z) : (this.sr & ~FLAG_Z);
      if (opType === 1) this.d[reg] = v ^ mask;
      else if (opType === 2) this.d[reg] = v & ~mask;
      else if (opType === 3) this.d[reg] = v | mask;
    } else {
      const bit = bitNum & 7;
      const mask = 1 << bit;
      this._resolveEA(mode, reg, 1);
      const v = this._readResolved(1);
      const zero = (v & mask) === 0;
      this.sr = zero ? (this.sr | FLAG_Z) : (this.sr & ~FLAG_Z);
      if (opType === 1) this._writeResolved(1, v ^ mask);
      else if (opType === 2) this._writeResolved(1, v & ~mask);
      else if (opType === 3) this._writeResolved(1, v | mask);
    }
  }

  _doMulDiv(isMul, isSigned, reg, mode, eaReg) {
    const raw = this._readEA(mode, eaReg, 2);
    if (isMul) {
      let res;
      if (isSigned) {
        const s1 = (this.d[reg] << 16) >> 16;
        const s2 = (raw << 16) >> 16;
        res = (Math.imul(s1, s2)) | 0;
      } else {
        const u1 = this.d[reg] & 0xFFFF;
        const u2 = raw & 0xFFFF;
        res = Math.imul(u1, u2) | 0;
      }
      this.d[reg] = res;
      this._setNZVC(res < 0, res === 0, false, false);
    } else {
      if (isSigned) {
        const divisor = (raw << 16) >> 16;
        if (divisor === 0) {
          this.sr = (this.sr & ~(FLAG_V | FLAG_C)) | FLAG_Z;
          return;
        }
        const dividend = this.d[reg] | 0;
        const q = Math.trunc(dividend / divisor);
        if (q < -32768 || q > 32767) {
          this.sr = (this.sr | FLAG_V) & ~FLAG_C;
          return;
        }
        const r = dividend % divisor;
        this.d[reg] = ((r & 0xFFFF) << 16) | (q & 0xFFFF);
        this._setNZVC((q & 0x8000) !== 0, (q & 0xFFFF) === 0, false, false);
      } else {
        const divisor = raw & 0xFFFF;
        if (divisor === 0) {
          this.sr = (this.sr & ~(FLAG_V | FLAG_C)) | FLAG_Z;
          return;
        }
        const dividend = this.d[reg] >>> 0;
        const q = Math.floor(dividend / divisor);
        if (q > 0xFFFF) {
          this.sr = (this.sr | FLAG_V) & ~FLAG_C;
          return;
        }
        const r = dividend % divisor;
        this.d[reg] = ((r & 0xFFFF) << 16) | (q & 0xFFFF);
        this._setNZVC((q & 0x8000) !== 0, q === 0, false, false);
      }
    }
  }

  _doMovem(op) {
    const dir = (op >> 10) & 1; // 0: reg->mem, 1: mem->reg
    const size = ((op >> 6) & 1) ? 4 : 2;
    const mode = (op >> 3) & 7;
    const reg = op & 7;
    const mask = this._fetch16();

    if (dir === 0) {
      if (mode === 4) {
        let addr = this.a[reg] >>> 0;
        for (let i = 0; i < 16; i++) {
          if (mask & (1 << i)) {
            const idx = 15 - i;
            const val = idx < 8 ? this.d[idx] : this.a[idx - 8];
            addr = (addr - size) >>> 0;
            this._writeSize(addr, size, val);
          }
        }
        this.a[reg] = addr;
      } else {
        let addr = this._calcControlAddr(mode, reg);
        for (let i = 0; i < 16; i++) {
          if (mask & (1 << i)) {
            const val = i < 8 ? this.d[i] : this.a[i - 8];
            this._writeSize(addr, size, val);
            addr = (addr + size) >>> 0;
          }
        }
      }
    } else {
      let addr = mode === 3 ? (this.a[reg] & ADDR_MASK) : this._calcControlAddr(mode, reg);
      for (let i = 0; i < 16; i++) {
        if (mask & (1 << i)) {
          const val = size === 2 ? this.readS16(addr) : this.readS32(addr);
          if (i < 8) this.d[i] = val;
          else this.a[i - 8] = val >>> 0;
          addr = (addr + size) >>> 0;
        }
      }
      if (mode === 3) {
        this.a[reg] = addr;
      }
    }
  }

  _doMovep(op) {
    const reg = (op >> 9) & 7;
    const opmode = (op >> 6) & 7;
    const areg = op & 7;
    const disp = this._fetchS16();
    let addr = ((this.a[areg] + disp) >>> 0) & ADDR_MASK;
    if (opmode === 4) {
      // mem -> Dn.W
      const b1 = this.read8(addr);
      const b0 = this.read8(addr + 2);
      this.d[reg] = (this.d[reg] & 0xFFFF0000) | (b1 << 8) | b0;
    } else if (opmode === 5) {
      // mem -> Dn.L
      const b3 = this.read8(addr);
      const b2 = this.read8(addr + 2);
      const b1 = this.read8(addr + 4);
      const b0 = this.read8(addr + 6);
      this.d[reg] = (b3 << 24) | (b2 << 16) | (b1 << 8) | b0;
    } else if (opmode === 6) {
      // Dn.W -> mem
      const v = this.d[reg];
      this.write8(addr, (v >>> 8) & 0xFF);
      this.write8(addr + 2, v & 0xFF);
    } else if (opmode === 7) {
      // Dn.L -> mem
      const v = this.d[reg];
      this.write8(addr, (v >>> 24) & 0xFF);
      this.write8(addr + 2, (v >>> 16) & 0xFF);
      this.write8(addr + 4, (v >>> 8) & 0xFF);
      this.write8(addr + 6, v & 0xFF);
    }
  }

  /**
   * Executes one instruction at current PC.
   */
  step() {
    const op = this._fetch16();
    const top = op >>> 12;

    switch (top) {
      case 0x0: {
        // Immediate / Bit / MOVEP
        if ((op & 0x0138) === 0x0108 && ((op >> 6) & 7) >= 4) {
          this._doMovep(op);
          return;
        }
        const mode = (op >> 3) & 7;
        const reg = op & 7;
        if (op & 0x0100) {
          const bitReg = (op >> 9) & 7;
          this._doBitOp((op >> 6) & 3, mode, reg, this.d[bitReg]);
          return;
        }
        const subop = (op >> 9) & 7;
        if (subop === 4) {
          const bitNum = this._fetch16();
          this._doBitOp((op >> 6) & 3, mode, reg, bitNum);
          return;
        }
        if (mode === 7 && reg === 4) {
          // Immediate to CCR or SR
          const szField = (op >> 6) & 3;
          const imm = this._fetch16();
          if (szField === 0) {
            const ccr = this.sr & CCR_MASK;
            let next = ccr;
            if (subop === 0) next = ccr | (imm & CCR_MASK);
            else if (subop === 1) next = ccr & (imm & CCR_MASK);
            else if (subop === 5) next = ccr ^ (imm & CCR_MASK);
            this.sr = (this.sr & ~CCR_MASK) | next;
          } else if (szField === 1) {
            if (subop === 0) this.sr = (this.sr | imm) & 0xFFFF;
            else if (subop === 1) this.sr = (this.sr & imm) & 0xFFFF;
            else if (subop === 5) this.sr = (this.sr ^ imm) & 0xFFFF;
          }
          return;
        }
        const sizeCode = (op >> 6) & 3;
        const size = sizeCode === 0 ? 1 : sizeCode === 1 ? 2 : 4;
        const imm = size === 1 ? (this._fetch16() & 0xFF) : size === 2 ? this._fetch16() : this._fetch32();
        this._resolveEA(mode, reg, size);
        const dst = this._readResolved(size);
        let res;
        if (subop === 0) {
          res = (dst | imm) >>> 0;
          this._writeResolved(size, res);
          this._setLogicFlags(res, size);
        } else if (subop === 1) {
          res = (dst & imm) >>> 0;
          this._writeResolved(size, res);
          this._setLogicFlags(res, size);
        } else if (subop === 2) {
          res = this._doSub(dst, imm, size, false, true);
          this._writeResolved(size, res);
        } else if (subop === 3) {
          res = this._doAdd(dst, imm, size, false, true);
          this._writeResolved(size, res);
        } else if (subop === 5) {
          res = (dst ^ imm) >>> 0;
          this._writeResolved(size, res);
          this._setLogicFlags(res, size);
        } else if (subop === 6) {
          this._doSub(dst, imm, size, false, false);
        }
        return;
      }

      case 0x1:
      case 0x2:
      case 0x3: {
        // MOVE / MOVEA
        const size = top === 1 ? 1 : top === 3 ? 2 : 4;
        const srcMode = (op >> 3) & 7;
        const srcReg = op & 7;
        const dstReg = (op >> 9) & 7;
        const dstMode = (op >> 6) & 7;
        const val = this._readEA(srcMode, srcReg, size);
        if (dstMode === 1) {
          // MOVEA does NOT touch CCR
          this.a[dstReg] = (size === 2 ? ((val << 16) >> 16) : val) >>> 0;
          return;
        }
        this._writeEA(dstMode, dstReg, size, val);
        this._setLogicFlags(val, size);
        return;
      }

      case 0x4: {
        // Misc / Control / MOVEM / LEA / PEA / CLR / TST / NEG / NOT / EXT / SWAP
        if ((op & 0xFFF8) === 0x4E70) {
          const fn = op & 7;
          if (fn === 1) return; // NOP
          if (fn === 2) { this.sr = this._fetch16(); this._stopRequested = true; return; } // STOP
          if (fn === 3) { this.sr = this._pop16(); this.pc = this._pop32(); return; } // RTE
          if (fn === 5) { this.pc = this._pop32(); return; } // RTS
          if (fn === 7) {
            const ccr = this._pop16() & CCR_MASK;
            this.sr = (this.sr & ~CCR_MASK) | ccr;
            this.pc = this._pop32();
            return;
          }
          return;
        }
        if ((op & 0xFFF0) === 0x4E40) return; // TRAP
        if ((op & 0xFFF8) === 0x4E50) {
          const r = op & 7;
          const disp = this._fetchS16();
          this._push32(this.a[r]);
          this.a[r] = this.a[7];
          this.a[7] = (this.a[7] + disp) >>> 0;
          return;
        }
        if ((op & 0xFFF8) === 0x4E58) {
          const r = op & 7;
          this.a[7] = this.a[r];
          this.a[r] = this._pop32();
          return;
        }
        if ((op & 0xFFF0) === 0x4E60) return; // MOVE USP
        if (op === 0x4AFC) { this._stopRequested = true; return; }

        const mode = (op >> 3) & 7;
        const reg = op & 7;

        if ((op & 0xFFC0) === 0x4E80) {
          // JSR
          const target = this._calcControlAddr(mode, reg);
          this._push32(this.pc);
          this.pc = target;
          return;
        }
        if ((op & 0xFFC0) === 0x4EC0) {
          // JMP
          this.pc = this._calcControlAddr(mode, reg);
          return;
        }
        if ((op & 0xF1C0) === 0x41C0) {
          // LEA
          this.a[(op >> 9) & 7] = this._calcControlAddr(mode, reg);
          return;
        }
        if ((op & 0xF1C0) === 0x4180) {
          // CHK.W
          const bound = (this._readEA(mode, reg, 2) << 16) >> 16;
          const val = (this.d[(op >> 9) & 7] << 16) >> 16;
          if (val < 0) this.sr = (this.sr | FLAG_N) & ~(FLAG_Z | FLAG_V | FLAG_C);
          else if (val > bound) this.sr = this.sr & ~(FLAG_N | FLAG_Z | FLAG_V | FLAG_C);
          return;
        }
        if ((op & 0xFFF8) === 0x4840) {
          // SWAP Dn
          const v = this.d[reg] >>> 0;
          const res = (((v & 0xFFFF) << 16) | (v >>> 16)) | 0;
          this.d[reg] = res;
          this._setNZVC(res < 0, res === 0, false, false);
          return;
        }
        if ((op & 0xFFC0) === 0x4840) {
          // PEA
          this._push32(this._calcControlAddr(mode, reg));
          return;
        }
        if ((op & 0xFFF8) === 0x4880) {
          // EXT.W
          const res = ((this.d[reg] & 0xFF) << 24) >> 24;
          this.d[reg] = (this.d[reg] & 0xFFFF0000) | (res & 0xFFFF);
          this._setNZVC((res & 0x8000) !== 0, (res & 0xFFFF) === 0, false, false);
          return;
        }
        if ((op & 0xFFF8) === 0x48C0) {
          // EXT.L
          const res = (this.d[reg] << 16) >> 16;
          this.d[reg] = res;
          this._setNZVC(res < 0, res === 0, false, false);
          return;
        }
        if ((op & 0xFB80) === 0x4880) {
          // MOVEM
          this._doMovem(op);
          return;
        }
        if ((op & 0xFFC0) === 0x40C0) {
          // MOVE from SR
          this._writeEA(mode, reg, 2, this.sr);
          return;
        }
        if ((op & 0xFFC0) === 0x44C0) {
          // MOVE to CCR
          const v = this._readEA(mode, reg, 2);
          this.sr = (this.sr & ~CCR_MASK) | (v & CCR_MASK);
          return;
        }
        if ((op & 0xFFC0) === 0x46C0) {
          // MOVE to SR
          this.sr = this._readEA(mode, reg, 2);
          return;
        }
        if ((op & 0xFFC0) === 0x4AC0) {
          // TAS
          this._resolveEA(mode, reg, 1);
          const v = this._readResolved(1);
          this._setNZVC((v & 0x80) !== 0, v === 0, false, false);
          this._writeResolved(1, v | 0x80);
          return;
        }
        const opHigh = (op >> 8) & 0xF;
        const sizeCode = (op >> 6) & 3;
        const size = sizeCode === 0 ? 1 : sizeCode === 1 ? 2 : 4;
        if (opHigh === 0xA) {
          // TST
          const v = this._readEA(mode, reg, size);
          this._setLogicFlags(v, size);
          return;
        }
        if (opHigh === 0x2) {
          // CLR
          this._writeEA(mode, reg, size, 0);
          this._setNZVC(false, true, false, false);
          return;
        }
        if (opHigh === 0x4) {
          // NEG
          this._resolveEA(mode, reg, size);
          const v = this._readResolved(size);
          const res = this._doSub(0, v, size, false, true);
          this._writeResolved(size, res);
          return;
        }
        if (opHigh === 0x0) {
          // NEGX
          this._resolveEA(mode, reg, size);
          const v = this._readResolved(size);
          const res = this._doSub(0, v, size, true, true);
          this._writeResolved(size, res);
          return;
        }
        if (opHigh === 0x6) {
          // NOT
          this._resolveEA(mode, reg, size);
          const v = this._readResolved(size);
          const res = (~v) >>> 0;
          this._writeResolved(size, res);
          this._setLogicFlags(res, size);
          return;
        }
        return;
      }

      case 0x5: {
        // ADDQ / SUBQ / Scc / DBcc
        const mode = (op >> 3) & 7;
        const reg = op & 7;
        const sizeCode = (op >> 6) & 3;
        if (sizeCode === 3) {
          const cc = (op >> 8) & 0xF;
          if (mode === 1) {
            // DBcc
            const basePC = this.pc;
            const disp = this._fetchS16();
            if (!this._testCond(cc)) {
              const cnt = ((this.d[reg] & 0xFFFF) - 1) & 0xFFFF;
              this.d[reg] = (this.d[reg] & 0xFFFF0000) | cnt;
              if (cnt !== 0xFFFF) {
                this.pc = (basePC + disp) >>> 0;
              }
            }
          } else {
            // Scc
            this._writeEA(mode, reg, 1, this._testCond(cc) ? 0xFF : 0x00);
          }
          return;
        }
        let imm = (op >> 9) & 7;
        if (imm === 0) imm = 8;
        const isSub = (op & 0x0100) !== 0;
        const size = sizeCode === 0 ? 1 : sizeCode === 1 ? 2 : 4;
        if (mode === 1) {
          // ADDQ / SUBQ to An: always 32-bit, NEVER touches CCR
          this.a[reg] = (isSub ? (this.a[reg] - imm) : (this.a[reg] + imm)) >>> 0;
          return;
        }
        this._resolveEA(mode, reg, size);
        const dst = this._readResolved(size);
        const res = isSub
          ? this._doSub(dst, imm, size, false, true)
          : this._doAdd(dst, imm, size, false, true);
        this._writeResolved(size, res);
        return;
      }

      case 0x6: {
        // BRA / BSR / Bcc
        const cc = (op >> 8) & 0xF;
        const basePC = this.pc;
        const disp8 = (op << 24) >> 24;
        const disp = disp8 === 0 ? this._fetchS16() : disp8;
        if (cc === 0) {
          this.pc = (basePC + disp) >>> 0;
        } else if (cc === 1) {
          this._push32(this.pc);
          this.pc = (basePC + disp) >>> 0;
        } else if (this._testCond(cc)) {
          this.pc = (basePC + disp) >>> 0;
        }
        return;
      }

      case 0x7: {
        // MOVEQ
        if ((op & 0x0100) === 0) {
          const val = (op << 24) >> 24;
          this.d[(op >> 9) & 7] = val;
          this._setNZVC(val < 0, val === 0, false, false);
        }
        return;
      }

      case 0x8: {
        // OR / DIVU.W / DIVS.W
        const reg = (op >> 9) & 7;
        const opmode = (op >> 6) & 7;
        const mode = (op >> 3) & 7;
        const eaReg = op & 7;
        if (opmode === 3) {
          this._doMulDiv(false, false, reg, mode, eaReg);
          return;
        }
        if (opmode === 7) {
          this._doMulDiv(false, true, reg, mode, eaReg);
          return;
        }
        const dir = opmode >> 2;
        const sc = opmode & 3;
        const size = sc === 0 ? 1 : sc === 1 ? 2 : 4;
        if (dir === 0) {
          const src = this._readEA(mode, eaReg, size);
          const res = (this.d[reg] | src) >>> 0;
          this._writeReg(reg, size, res);
          this._setLogicFlags(res, size);
        } else {
          this._resolveEA(mode, eaReg, size);
          const dst = this._readResolved(size);
          const res = (dst | this.d[reg]) >>> 0;
          this._writeResolved(size, res);
          this._setLogicFlags(res, size);
        }
        return;
      }

      case 0x9: {
        // SUB / SUBA / SUBX
        const reg = (op >> 9) & 7;
        const opmode = (op >> 6) & 7;
        const mode = (op >> 3) & 7;
        const eaReg = op & 7;
        if (opmode === 3 || opmode === 7) {
          const size = opmode === 3 ? 2 : 4;
          const src = this._readEA(mode, eaReg, size);
          const s32 = size === 2 ? ((src << 16) >> 16) : src;
          this.a[reg] = (this.a[reg] - s32) >>> 0;
          return;
        }
        if ((op & 0x0130) === 0x0100 && (mode === 0 || mode === 1)) {
          const sc = opmode & 3;
          const size = sc === 0 ? 1 : sc === 1 ? 2 : 4;
          if (mode === 0) {
            const res = this._doSub(this.d[reg], this.d[eaReg], size, true, true);
            this._writeReg(reg, size, res);
          } else {
            const src = this._readEA(4, eaReg, size);
            this._resolveEA(4, reg, size);
            const dst = this._readResolved(size);
            const res = this._doSub(dst, src, size, true, true);
            this._writeResolved(size, res);
          }
          return;
        }
        const dir = opmode >> 2;
        const sc = opmode & 3;
        const size = sc === 0 ? 1 : sc === 1 ? 2 : 4;
        if (dir === 0) {
          const src = this._readEA(mode, eaReg, size);
          const res = this._doSub(this.d[reg], src, size, false, true);
          this._writeReg(reg, size, res);
        } else {
          this._resolveEA(mode, eaReg, size);
          const dst = this._readResolved(size);
          const res = this._doSub(dst, this.d[reg], size, false, true);
          this._writeResolved(size, res);
        }
        return;
      }

      case 0xB: {
        // CMP / CMPA / CMPM / EOR
        const reg = (op >> 9) & 7;
        const opmode = (op >> 6) & 7;
        const mode = (op >> 3) & 7;
        const eaReg = op & 7;
        if (opmode === 3 || opmode === 7) {
          const size = opmode === 3 ? 2 : 4;
          const src = this._readEA(mode, eaReg, size);
          const s32 = size === 2 ? ((src << 16) >> 16) : src;
          this._doSub(this.a[reg], s32, 4, false, false);
          return;
        }
        if (opmode <= 2) {
          const size = opmode === 0 ? 1 : opmode === 1 ? 2 : 4;
          const src = this._readEA(mode, eaReg, size);
          this._doSub(this.d[reg], src, size, false, false);
          return;
        }
        if (mode === 1) {
          // CMPM (Ay)+, (Ax)+
          const sc = opmode & 3;
          const size = sc === 0 ? 1 : sc === 1 ? 2 : 4;
          const src = this._readEA(3, eaReg, size);
          const dst = this._readEA(3, reg, size);
          this._doSub(dst, src, size, false, false);
          return;
        }
        // EOR Dn, <ea>
        const sc = opmode & 3;
        const size = sc === 0 ? 1 : sc === 1 ? 2 : 4;
        this._resolveEA(mode, eaReg, size);
        const dst = this._readResolved(size);
        const res = (dst ^ this.d[reg]) >>> 0;
        this._writeResolved(size, res);
        this._setLogicFlags(res, size);
        return;
      }

      case 0xC: {
        // AND / MULU.W / MULS.W / EXG
        const reg = (op >> 9) & 7;
        const opmode = (op >> 6) & 7;
        const mode = (op >> 3) & 7;
        const eaReg = op & 7;
        if (opmode === 3) {
          this._doMulDiv(true, false, reg, mode, eaReg);
          return;
        }
        if (opmode === 7) {
          this._doMulDiv(true, true, reg, mode, eaReg);
          return;
        }
        if ((op & 0x01F8) === 0x0140) {
          const t = this.d[reg];
          this.d[reg] = this.d[eaReg];
          this.d[eaReg] = t;
          return;
        }
        if ((op & 0x01F8) === 0x0148) {
          const t = this.a[reg];
          this.a[reg] = this.a[eaReg];
          this.a[eaReg] = t;
          return;
        }
        if ((op & 0x01F8) === 0x0188) {
          const t = this.d[reg];
          this.d[reg] = this.a[eaReg] | 0;
          this.a[eaReg] = t >>> 0;
          return;
        }
        const dir = opmode >> 2;
        const sc = opmode & 3;
        const size = sc === 0 ? 1 : sc === 1 ? 2 : 4;
        if (dir === 0) {
          const src = this._readEA(mode, eaReg, size);
          const res = (this.d[reg] & src) >>> 0;
          this._writeReg(reg, size, res);
          this._setLogicFlags(res, size);
        } else {
          this._resolveEA(mode, eaReg, size);
          const dst = this._readResolved(size);
          const res = (dst & this.d[reg]) >>> 0;
          this._writeResolved(size, res);
          this._setLogicFlags(res, size);
        }
        return;
      }

      case 0xD: {
        // ADD / ADDA / ADDX
        const reg = (op >> 9) & 7;
        const opmode = (op >> 6) & 7;
        const mode = (op >> 3) & 7;
        const eaReg = op & 7;
        if (opmode === 3 || opmode === 7) {
          const size = opmode === 3 ? 2 : 4;
          const src = this._readEA(mode, eaReg, size);
          const s32 = size === 2 ? ((src << 16) >> 16) : src;
          this.a[reg] = (this.a[reg] + s32) >>> 0;
          return;
        }
        if ((op & 0x0130) === 0x0100 && (mode === 0 || mode === 1)) {
          const sc = opmode & 3;
          const size = sc === 0 ? 1 : sc === 1 ? 2 : 4;
          if (mode === 0) {
            const res = this._doAdd(this.d[reg], this.d[eaReg], size, true, true);
            this._writeReg(reg, size, res);
          } else {
            const src = this._readEA(4, eaReg, size);
            this._resolveEA(4, reg, size);
            const dst = this._readResolved(size);
            const res = this._doAdd(dst, src, size, true, true);
            this._writeResolved(size, res);
          }
          return;
        }
        const dir = opmode >> 2;
        const sc = opmode & 3;
        const size = sc === 0 ? 1 : sc === 1 ? 2 : 4;
        if (dir === 0) {
          const src = this._readEA(mode, eaReg, size);
          const res = this._doAdd(this.d[reg], src, size, false, true);
          this._writeReg(reg, size, res);
        } else {
          this._resolveEA(mode, eaReg, size);
          const dst = this._readResolved(size);
          const res = this._doAdd(dst, this.d[reg], size, false, true);
          this._writeResolved(size, res);
        }
        return;
      }

      case 0xE: {
        // Shifts & Rotates
        const sizeCode = (op >> 6) & 3;
        if (sizeCode === 3) {
          const type = (op >> 9) & 3;
          const dir = (op >> 8) & 1;
          const mode = (op >> 3) & 7;
          const reg = op & 7;
          this._resolveEA(mode, reg, 2);
          const v = this._readResolved(2);
          const res = this._doShift(v, 2, type, dir, 1);
          this._writeResolved(2, res);
          return;
        }
        const size = sizeCode === 0 ? 1 : sizeCode === 1 ? 2 : 4;
        const dir = (op >> 8) & 1;
        const type = (op >> 3) & 3;
        const ir = (op >> 5) & 1;
        const cntField = (op >> 9) & 7;
        const reg = op & 7;
        const count = ir ? (this.d[cntField] & 63) : (cntField === 0 ? 8 : cntField);
        const res = this._doShift(this.d[reg], size, type, dir, count);
        this._writeReg(reg, size, res);
        return;
      }
    }
  }

  _writeReg(reg, size, val) {
    if (size === 1) {
      this.d[reg] = (this.d[reg] & 0xFFFFFF00) | (val & 0xFF);
    } else if (size === 2) {
      this.d[reg] = (this.d[reg] & 0xFFFF0000) | (val & 0xFFFF);
    } else {
      this.d[reg] = val | 0;
    }
  }

  /**
   * Calls an M68K subroutine at entryAddr, pushing RET_ADDR on stack.
   * Stops at RET_ADDR or when onTrap returns true or maxInsns is reached.
   * @returns {number} Executed instruction count
   */
  call(entryAddr, maxInsns = 250000) {
    this._stopRequested = false;
    this._push32(RET_ADDR);
    this.pc = entryAddr >>> 0;
    let insns = 0;

    while (!this._stopRequested && insns < maxInsns) {
      const pc = this.pc;
      if (this.trapAddrs.has(pc)) {
        if (this.onTrap) {
          const stop = this.onTrap(pc);
          if (stop === true) break;
        }
        if (pc === RET_ADDR && this.pc === RET_ADDR) {
          break;
        }
        if (this.pc === pc) {
          // Default trap behavior if onTrap didn't advance PC: pop RTS
          this.pc = this._pop32();
        }
        continue;
      }
      this.step();
      insns++;
    }
    return insns;
  }
}

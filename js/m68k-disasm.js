import { parseAmigaHunk } from './suntronic-loader.js';

function readU16(u8, off) {
  return (u8[off] << 8) | u8[off + 1];
}

function readS16(u8, off) {
  const v = (u8[off] << 8) | u8[off + 1];
  return (v << 16) >> 16;
}

function readU32(u8, off) {
  return ((u8[off] << 24) | (u8[off + 1] << 16) | (u8[off + 2] << 8) | u8[off + 3]) >>> 0;
}

function hex(val, minDigits = 2) {
  const v = val >>> 0;
  return '$' + v.toString(16).toUpperCase().padStart(minDigits, '0');
}

function signedHex(val) {
  return val < 0 ? `-${hex(-val, 1)}` : hex(val, 1);
}

const COND_NAMES = ['t', 'f', 'hi', 'ls', 'cc', 'cs', 'ne', 'eq', 'vc', 'vs', 'pl', 'mi', 'ge', 'lt', 'gt', 'le'];
const SIZE_MAP = ['.b', '.w', '.l'];

function regMaskList(mask, reversed) {
  const regs = [];
  for (let i = 0; i < 16; i++) {
    const bit = reversed ? 15 - i : i;
    if (mask & (1 << bit)) {
      regs.push(i < 8 ? `d${i}` : `a${i - 8}`);
    }
  }
  return regs.join('/') || '#$0';
}

function annotateHardware(operands, pc) {
  const ops = operands.toLowerCase();
  if (ops.includes('$dff096')) return 'Paula DMACON (Audio DMA Control)';
  if (ops.includes('$dff09e')) return 'Paula ADKCON (AM/FM Modulation)';
  if (ops.includes('$dff0a0')) return 'Paula AUD0LCH (Channel 0 Location)';
  if (ops.includes('$dff0a4')) return 'Paula AUD0LEN (Channel 0 Length)';
  if (ops.includes('$dff0a6')) return 'Paula AUD0PER (Channel 0 Period)';
  if (ops.includes('$dff0a8') || ops.includes('$dff0a9')) return 'Paula AUD0VOL (Channel 0 Volume)';
  if (ops.includes('$dff0b0')) return 'Paula AUD1LCH (Channel 1 Location)';
  if (ops.includes('$dff0b8') || ops.includes('$dff0b9')) return 'Paula AUD1VOL (Channel 1 Volume)';
  if (ops.includes('$dff0c0')) return 'Paula AUD2LCH (Channel 2 Location)';
  if (ops.includes('$dff0d0')) return 'Paula AUD3LCH (Channel 3 Location)';
  if (ops.includes('$4.w')) return 'Amiga ExecBase';
  if (ops.includes('-$c6(a6)')) return 'exec.library / AllocMem()';
  if (ops.includes('-$d2(a6)')) return 'exec.library / FreeMem()';
  if (ops.includes('-$198(a6)')) return 'exec.library / OpenLibrary()';
  if (ops.includes('-$19e(a6)')) return 'exec.library / CloseLibrary()';
  if (ops.includes('-$1e(a6)')) return 'dos.library / Open()';
  if (ops.includes('-$24(a6)')) return 'dos.library / Close()';
  if (ops.includes('-$2a(a6)')) return 'dos.library / Read()';
  if (ops.includes('-$54(a6)')) return 'dos.library / Lock()';
  if (ops.includes('-$5a(a6)')) return 'dos.library / UnLock()';
  if (ops.includes('-$7e(a6)')) return 'dos.library / CurrentDir()';
  if (ops.includes('$5c(a3)')) return 'DeliTracker DTG_SongEnd()';
  if (ops.includes('$64(a3)')) return 'DeliTracker DTG_SetTimer()';
  if (ops.includes('$68(a3)')) return 'DeliTracker DTG_WaitAudioDMA()';
  if (ops.includes('$36(a3)')) return 'DeliTracker DTG_Timer (CIA-A)';
  if (ops.includes('$10a(pc)') || ops.includes('$10a.l')) return 'DTG_GlobalsPtr';
  return '';
}

function decodeEa(u8, posObj, mode, reg, sizeBytes) {
  const readExt16 = () => {
    const v = readU16(u8, posObj.pos);
    posObj.pos += 2;
    return v;
  };
  const readExtS16 = () => {
    const v = readS16(u8, posObj.pos);
    posObj.pos += 2;
    return v;
  };
  const readExt32 = () => {
    const v = readU32(u8, posObj.pos);
    posObj.pos += 4;
    return v;
  };

  switch (mode) {
    case 0: return `d${reg}`;
    case 1: return `a${reg}`;
    case 2: return `(a${reg})`;
    case 3: return `(a${reg})+`;
    case 4: return `-(a${reg})`;
    case 5: {
      const d = readExtS16();
      return `${signedHex(d)}(a${reg})`;
    }
    case 6: {
      const ext = readExt16();
      const idxIsA = (ext & 0x8000) !== 0;
      const idxReg = (ext >>> 12) & 7;
      const idxLong = (ext & 0x0800) !== 0;
      const disp = (ext << 24) >> 24;
      const idxStr = `${idxIsA ? 'a' : 'd'}${idxReg}.${idxLong ? 'l' : 'w'}`;
      return disp === 0 ? `(a${reg},${idxStr})` : `${signedHex(disp)}(a${reg},${idxStr})`;
    }
    case 7:
      switch (reg) {
        case 0: {
          const w = readExtS16();
          return `${hex(w & 0xffff, 1)}.w`;
        }
        case 1: {
          const l = readExt32();
          return `${hex(l, 1)}.l`;
        }
        case 2: {
          const basePc = posObj.pos;
          const d = readExtS16();
          return `${hex((basePc + d) >>> 0, 4)}(pc)`;
        }
        case 3: {
          const basePc = posObj.pos;
          const ext = readExt16();
          const idxIsA = (ext & 0x8000) !== 0;
          const idxReg = (ext >>> 12) & 7;
          const idxLong = (ext & 0x0800) !== 0;
          const disp = (ext << 24) >> 24;
          const idxStr = `${idxIsA ? 'a' : 'd'}${idxReg}.${idxLong ? 'l' : 'w'}`;
          return `${hex((basePc + disp) >>> 0, 4)}(pc,${idxStr})`;
        }
        case 4: {
          if (sizeBytes === 1) {
            const v = readExt16() & 0xff;
            return `#${hex(v, 1)}`;
          }
          if (sizeBytes === 4) {
            const v = readExt32();
            return `#${hex(v, 1)}`;
          }
          const v = readExt16();
          return `#${hex(v, 1)}`;
        }
        default:
          return '?';
      }
    default:
      return '?';
  }
}

function disasmOne(u8, startPos, endLimit) {
  if (startPos + 2 > endLimit) return null;
  const op = readU16(u8, startPos);
  const posObj = { pos: startPos + 2 };
  const hi4 = (op >>> 12) & 0xf;
  const x = (op >>> 9) & 7;
  const y = op & 7;
  const eaMode = (op >>> 3) & 7;
  const eaReg = op & 7;

  const finish = (mnemonic, operands = '') => {
    if (posObj.pos > endLimit) {
      return { size: 2, mnemonic: 'dc.w', operands: hex(op, 4), comment: '' };
    }
    return { size: posObj.pos - startPos, mnemonic, operands, comment: annotateHardware(operands, startPos) };
  };

  try {
    // Immediate / Bit / Static 0x0xxx
    if (hi4 === 0x0) {
      if ((op & 0x0100) !== 0) {
        if (eaMode === 1) {
          const sz = (op & 0x0040) ? '.l' : '.w';
          const disp = signedHex(readS16(u8, posObj.pos)); posObj.pos += 2;
          if ((op & 0x0080) === 0) return finish(`movep${sz}`, `${disp}(a${eaReg}), d${x}`);
          return finish(`movep${sz}`, `d${x}, ${disp}(a${eaReg})`);
        }
        const ops = ['btst', 'bchg', 'bclr', 'bset'][(op >>> 6) & 3];
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 1);
        return finish(ops, `d${x}, ${ea}`);
      }
      if (x === 4) {
        const ops = ['btst', 'bchg', 'bclr', 'bset'][(op >>> 6) & 3];
        const bit = readU16(u8, posObj.pos) & 0xff; posObj.pos += 2;
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 1);
        return finish(ops, `#${hex(bit, 1)}, ${ea}`);
      }
      const szIdx = (op >>> 6) & 3;
      if (szIdx < 3) {
        const immNames = ['ori', 'andi', 'subi', 'addi', null, 'eori', 'cmpi', null];
        const nm = immNames[x];
        if (nm) {
          const szB = szIdx === 0 ? 1 : szIdx === 1 ? 2 : 4;
          const imm = szB === 4 ? (posObj.pos += 4, readU32(u8, posObj.pos - 4)) : (posObj.pos += 2, readU16(u8, posObj.pos - 2) & (szB === 1 ? 0xff : 0xffff));
          if (eaMode === 7 && eaReg === 4 && (x === 0 || x === 1 || x === 5)) {
            return finish(`${nm}${SIZE_MAP[szIdx]}`, `#${hex(imm, 1)}, ${szB === 1 ? 'ccr' : 'sr'}`);
          }
          const ea = decodeEa(u8, posObj, eaMode, eaReg, szB);
          return finish(`${nm}${SIZE_MAP[szIdx]}`, `#${hex(imm, 1)}, ${ea}`);
        }
      }
    }

    // MOVE / MOVEA (0x1, 0x2, 0x3)
    if (hi4 === 1 || hi4 === 2 || hi4 === 3) {
      const szIdx = hi4 === 1 ? 0 : hi4 === 3 ? 1 : 2;
      const szB = szIdx === 0 ? 1 : szIdx === 1 ? 2 : 4;
      const dstMode = (op >>> 6) & 7;
      const dstReg = (op >>> 9) & 7;
      const src = decodeEa(u8, posObj, eaMode, eaReg, szB);
      const dst = decodeEa(u8, posObj, dstMode, dstReg, szB);
      return finish(dstMode === 1 ? `movea${SIZE_MAP[szIdx]}` : `move${SIZE_MAP[szIdx]}`, `${src}, ${dst}`);
    }

    // Misc 0x4xxx
    if (hi4 === 0x4) {
      if (op === 0x4e71) return finish('nop');
      if (op === 0x4e73) return finish('rte');
      if (op === 0x4e75) return finish('rts');
      if (op === 0x4e77) return finish('rtr');
      if ((op & 0xfff8) === 0x4840) return finish('swap', `d${y}`);
      if ((op & 0xffb8) === 0x4880 && eaMode === 0) {
        return finish((op & 0x0040) ? 'ext.l' : 'ext.w', `d${y}`);
      }
      if ((op & 0xf1c0) === 0x41c0) {
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 4);
        return finish('lea.l', `${ea}, a${x}`);
      }
      if ((op & 0xffc0) === 0x4840 && eaMode !== 0) {
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 4);
        return finish('pea.l', ea);
      }
      if ((op & 0xfb80) === 0x4880 && eaMode >= 2) {
        const dir = (op & 0x0400) !== 0;
        const sz = (op & 0x0040) ? '.l' : '.w';
        const mask = readU16(u8, posObj.pos); posObj.pos += 2;
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 4);
        const list = regMaskList(mask, !dir && eaMode === 4);
        return finish(`movem${sz}`, dir ? `${ea}, ${list}` : `${list}, ${ea}`);
      }
      if ((op & 0xffc0) === 0x4e80) {
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 4);
        return finish('jsr', ea);
      }
      if ((op & 0xffc0) === 0x4ec0) {
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 4);
        return finish('jmp', ea);
      }
      const sub = (op >>> 8) & 0xf;
      const szIdx = (op >>> 6) & 3;
      if (szIdx < 3 && [0, 2, 4, 6, 10].includes(sub)) {
        const names = { 0: 'negx', 2: 'clr', 4: 'neg', 6: 'not', 10: 'tst' };
        const szB = szIdx === 0 ? 1 : szIdx === 1 ? 2 : 4;
        const ea = decodeEa(u8, posObj, eaMode, eaReg, szB);
        return finish(`${names[sub]}${SIZE_MAP[szIdx]}`, ea);
      }
      if ((op & 0xffc0) === 0x46c0) {
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 2);
        return finish('move.w', `${ea}, sr`);
      }
      if ((op & 0xffc0) === 0x40c0) {
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 2);
        return finish('move.w', `sr, ${ea}`);
      }
    }

    // ADDQ / SUBQ / Scc / DBcc (0x5xxx)
    if (hi4 === 0x5) {
      const szIdx = (op >>> 6) & 3;
      if (szIdx === 3) {
        const cc = COND_NAMES[(op >>> 8) & 0xf];
        if (eaMode === 1) {
          const d = readS16(u8, posObj.pos); posObj.pos += 2;
          const tgt = (startPos + 2 + d) >>> 0;
          return finish(cc === 'f' ? 'dbra' : `db${cc}`, `d${eaReg}, ${hex(tgt, 4)}`);
        }
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 1);
        return finish(`s${cc}`, ea);
      }
      const imm = x === 0 ? 8 : x;
      const szB = szIdx === 0 ? 1 : szIdx === 1 ? 2 : 4;
      const ea = decodeEa(u8, posObj, eaMode, eaReg, szB);
      return finish(`${(op & 0x0100) ? 'subq' : 'addq'}${SIZE_MAP[szIdx]}`, `#${hex(imm, 1)}, ${ea}`);
    }

    // Bcc / BRA / BSR (0x6xxx)
    if (hi4 === 0x6) {
      const cond = (op >>> 8) & 0xf;
      const mn = cond === 0 ? 'bra' : cond === 1 ? 'bsr' : `b${COND_NAMES[cond]}`;
      let disp = (op << 24) >> 24;
      let suffix = '.b';
      if (disp === 0) {
        disp = readS16(u8, posObj.pos);
        posObj.pos += 2;
        suffix = '.w';
      }
      const tgt = (startPos + 2 + disp) >>> 0;
      return finish(`${mn}${suffix}`, hex(tgt, 4));
    }

    // MOVEQ (0x7xxx)
    if (hi4 === 0x7 && (op & 0x0100) === 0) {
      const val = op & 0xff;
      return finish('moveq', `#${hex(val, 1)}, d${x}`);
    }

    // OR / DIVU / DIVS (0x8xxx)
    if (hi4 === 0x8) {
      const opmode = (op >>> 6) & 7;
      if (opmode === 3 || opmode === 7) {
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 2);
        return finish(opmode === 3 ? 'divu.w' : 'divs.w', `${ea}, d${x}`);
      }
      const szIdx = opmode & 3;
      if (szIdx < 3) {
        const szB = szIdx === 0 ? 1 : szIdx === 1 ? 2 : 4;
        const ea = decodeEa(u8, posObj, eaMode, eaReg, szB);
        return finish(`or${SIZE_MAP[szIdx]}`, (opmode & 4) ? `d${x}, ${ea}` : `${ea}, d${x}`);
      }
    }

    // SUB / SUBA / SUBX (0x9xxx) & ADD / ADDA / ADDX (0xDxxx)
    if (hi4 === 0x9 || hi4 === 0xd) {
      const baseName = hi4 === 0x9 ? 'sub' : 'add';
      const opmode = (op >>> 6) & 7;
      if (opmode === 3 || opmode === 7) {
        const sz = opmode === 3 ? '.w' : '.l';
        const ea = decodeEa(u8, posObj, eaMode, eaReg, opmode === 3 ? 2 : 4);
        return finish(`${baseName}a${sz}`, `${ea}, a${x}`);
      }
      const szIdx = opmode & 3;
      const szB = szIdx === 0 ? 1 : szIdx === 1 ? 2 : 4;
      if ((op & 0x0130) === 0x0100 && eaMode < 2) {
        return finish(`${baseName}x${SIZE_MAP[szIdx]}`, eaMode === 0 ? `d${eaReg}, d${x}` : `-(a${eaReg}), -(a${x})`);
      }
      const ea = decodeEa(u8, posObj, eaMode, eaReg, szB);
      return finish(`${baseName}${SIZE_MAP[szIdx]}`, (opmode & 4) ? `d${x}, ${ea}` : `${ea}, d${x}`);
    }

    // CMP / CMPA / CMPM / EOR (0xBxxx)
    if (hi4 === 0xb) {
      const opmode = (op >>> 6) & 7;
      if (opmode === 3 || opmode === 7) {
        const sz = opmode === 3 ? '.w' : '.l';
        const ea = decodeEa(u8, posObj, eaMode, eaReg, opmode === 3 ? 2 : 4);
        return finish(`cmpa${sz}`, `${ea}, a${x}`);
      }
      const szIdx = opmode & 3;
      const szB = szIdx === 0 ? 1 : szIdx === 1 ? 2 : 4;
      if (opmode >= 4) {
        if (eaMode === 1) {
          return finish(`cmpm${SIZE_MAP[szIdx]}`, `(a${eaReg})+, (a${x})+`);
        }
        const ea = decodeEa(u8, posObj, eaMode, eaReg, szB);
        return finish(`eor${SIZE_MAP[szIdx]}`, `d${x}, ${ea}`);
      }
      const ea = decodeEa(u8, posObj, eaMode, eaReg, szB);
      return finish(`cmp${SIZE_MAP[szIdx]}`, `${ea}, d${x}`);
    }

    // AND / MULU / MULS / EXG (0xCxxx)
    if (hi4 === 0xc) {
      const opmode = (op >>> 6) & 7;
      if (opmode === 3 || opmode === 7) {
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 2);
        return finish(opmode === 3 ? 'mulu.w' : 'muls.w', `${ea}, d${x}`);
      }
      if ((op & 0x01f8) === 0x0140) return finish('exg', `d${x}, d${y}`);
      if ((op & 0x01f8) === 0x0148) return finish('exg', `a${x}, a${y}`);
      if ((op & 0x01f8) === 0x0188) return finish('exg', `d${x}, a${y}`);
      const szIdx = opmode & 3;
      if (szIdx < 3) {
        const szB = szIdx === 0 ? 1 : szIdx === 1 ? 2 : 4;
        const ea = decodeEa(u8, posObj, eaMode, eaReg, szB);
        return finish(`and${SIZE_MAP[szIdx]}`, (opmode & 4) ? `d${x}, ${ea}` : `${ea}, d${x}`);
      }
    }

    // Shifts / Rotates (0xExxx)
    if (hi4 === 0xe) {
      const szIdx = (op >>> 6) & 3;
      const dir = (op & 0x0100) ? 'l' : 'r';
      if (szIdx === 3) {
        const kind = ['as', 'ls', 'rox', 'ro'][(op >>> 9) & 3];
        const ea = decodeEa(u8, posObj, eaMode, eaReg, 2);
        return finish(`${kind}${dir}.w`, ea);
      }
      const kind = ['as', 'ls', 'rox', 'ro'][(op >>> 3) & 3];
      const cnt = (op & 0x0020) ? `d${x}` : `#${hex(x === 0 ? 8 : x, 1)}`;
      return finish(`${kind}${dir}${SIZE_MAP[szIdx]}`, `${cnt}, d${y}`);
    }
  } catch {
    // Fallback to dc.w
  }
  return { size: 2, mnemonic: 'dc.w', operands: hex(op, 4), comment: '' };
}

/**
 * Disassembles Hunk 0 DeliTracker wrapper & Hunk 1 SunTronic 68000 replay engine.
 * @param {ArrayBuffer | Uint8Array} moduleBuffer
 */
export function disassembleModule(moduleBuffer) {
  const { hunks } = parseAmigaHunk(moduleBuffer);
  if (hunks.length < 2) {
    throw new Error('Ungültiges SunTronic-Hunk-Modul');
  }

  const h0 = hunks[0].data;
  const h1 = hunks[1].data;
  const r0To1 = hunks[0].relocs.find((r) => r.target === 1);
  if (!r0To1 || r0To1.offsets.length < 7) {
    throw new Error('Fehlende Hunk-0->1-Relocations');
  }
  const offs = r0To1.offsets.map((o) => readU32(h0, o));
  const tickOff = offs[0];
  const subOff = offs[1];
  const b = offs[2];
  const freeOff = offs[3];
  const initOff = offs[4];
  const stopOff = offs[5];
  const volOff = offs[6];

  const lines = [];
  const sections = [];

  const addSection = (id, label) => {
    sections.push({ id, label, lineIndex: lines.length });
    lines.push({
      hunk: id === 'sec-h0' ? 0 : 1,
      addr: '',
      rel: '',
      hex: '',
      mnemonic: label,
      operands: '',
      comment: '',
      isLabel: true,
      sectionId: id,
    });
  };

  // 1. Hunk 0 DeliTracker Wrapper (0x118 .. end)
  addSection('sec-h0', 'HUNK 0 — DeliTracker V1.3 Entry Stubs');
  const h0Labels = {
    0x118: 'DTP_Interrupt (Tick Wrapper)',
    0x128: 'DTP_SubSongRange',
    0x132: 'DTP_InitPlayer',
    0x18e: 'DTP_InitSound',
    0x1a0: 'DTP_EndSound',
    0x1a8: 'DTP_Volume',
  };
  for (let pos = 0x118; pos < h0.length;) {
    if (h0Labels[pos]) {
      lines.push({ hunk: 0, addr: '', rel: '', hex: '', mnemonic: `${h0Labels[pos]}:`, operands: '', comment: '', isLabel: true });
    }
    if (pos >= 0x1b2) {
      const w = readU16(h0, pos);
      lines.push({ hunk: 0, addr: hex(pos, 4), rel: '', hex: hex(w, 4).slice(1), mnemonic: 'dc.w', operands: hex(w, 4), comment: 'End of Hunk 0', isLabel: false });
      pos += 2;
      continue;
    }
    const ins = disasmOne(h0, pos, h0.length);
    const bytesHex = Array.from(h0.subarray(pos, pos + ins.size), (v) => v.toString(16).padStart(2, '0')).join('');
    lines.push({
      hunk: 0,
      addr: hex(pos, 4),
      rel: '',
      hex: bytesHex,
      mnemonic: ins.mnemonic,
      operands: ins.operands,
      comment: ins.comment,
      isLabel: false,
    });
    pos += ins.size;
  }

  // 2. Hunk 1 SunTronic 68000 Engine (b .. subOff)
  const anchorList = [
    [b, 'sec-load', 'LoadSamples — Externe Samples in Chip-RAM laden'],
    [freeOff, 'sec-free', 'FreeSamples — Sample-Speicher freigeben'],
    [initOff, 'sec-init', 'InitSound — Subsong & 4 Stimmen initialisieren'],
    [stopOff, 'sec-stop', 'StopSound — DMA & Paula stummschalten'],
    [tickOff, 'sec-tick', 'PlayTick_CIA_IRQ — Haupt-Interrupt-Routine'],
    [b + 0x3b8, 'sec-paula', 'Paula_DMA_Update — Register $DFF0A0..$DFF0DF schreiben'],
    [b + 0x5b6, 'sec-parser', 'TrackByteParser — Noten, Instrumente & Effekte dekodieren'],
    [b + 0x5d8, 'sec-jmptbl', 'CommandJumpTable — 18 Effekt-Handler ($9C..$8B)'],
    [b + 0x872, 'sec-synth', 'SynthEngine_Modes_0_to_6 — Echtzeit-Softsynth (68000)'],
    [volOff, 'sec-vars', 'Engine-Variablen, Perioden-Tabelle & Subsongs'],
  ].sort((a, c) => a[0] - c[0]);
  let anchorIdx = 0;

  // Detect synth jump table end (starts at jmp (a3) followed by 7 words)
  let synthJumpTblStart = -1;
  for (let p = b + 0x8a0; p < Math.min(subOff, b + 0x920); p += 2) {
    if (readU16(h1, p) === 0x4ed3) {
      synthJumpTblStart = p + 2;
      break;
    }
  }

  const jmptblStart = b + 0x5d8;
  const jmptblEnd = b + 0x5fc;

  for (let pos = b; pos < subOff;) {
    while (anchorIdx < anchorList.length && pos >= anchorList[anchorIdx][0]) {
      addSection(anchorList[anchorIdx][1], anchorList[anchorIdx][2]);
      anchorIdx++;
    }

    // Handle Command Jump Table (36 bytes = 18 words) & Synth Jump Table (14 bytes = 7 words)
    if ((pos >= jmptblStart && pos < jmptblEnd) || (synthJumpTblStart > 0 && pos >= synthJumpTblStart && pos < synthJumpTblStart + 14)) {
      const w = readU16(h1, pos);
      let cmt = '';
      if (pos >= jmptblStart && pos < jmptblEnd) {
        const idx = (pos - jmptblStart) >> 1;
        const cmdByte = (0x9c - idx) & 0xff;
        cmt = `Effekt-Handler $${cmdByte.toString(16).toUpperCase()} -> rel +$${w.toString(16).toUpperCase()}`;
      } else {
        const modeIdx = (pos - synthJumpTblStart) >> 1;
        cmt = `Synth Mode M${modeIdx} Handler -> rel +$${w.toString(16).toUpperCase()}`;
      }
      lines.push({
        hunk: 1,
        addr: hex(pos, 4),
        rel: `+${hex(pos - b, 3).slice(1)}`,
        hex: hex(w, 4).slice(1),
        mnemonic: 'dc.w',
        operands: hex(w, 4),
        comment: cmt,
        isLabel: false,
      });
      pos += 2;
      continue;
    }

    // Period table & trailing data (after b + 0xb00 or if inside volOff..subOff)
    if (pos >= volOff) {
      const w = readU16(h1, pos);
      lines.push({
        hunk: 1,
        addr: hex(pos, 4),
        rel: `+${hex(pos - b, 3).slice(1)}`,
        hex: hex(w, 4).slice(1),
        mnemonic: 'dc.w',
        operands: hex(w, 4),
        comment: pos === volOff ? 'Master Volume Word (0..64)' : '',
        isLabel: false,
      });
      pos += 2;
      continue;
    }

    const ins = disasmOne(h1, pos, subOff);
    const bytesHex = Array.from(h1.subarray(pos, pos + ins.size), (v) => v.toString(16).padStart(2, '0')).join('');
    lines.push({
      hunk: 1,
      addr: hex(pos, 4),
      rel: `+${hex(pos - b, 3).slice(1)}`,
      hex: bytesHex,
      mnemonic: ins.mnemonic,
      operands: ins.operands,
      comment: ins.comment,
      isLabel: false,
    });
    pos += ins.size;
  }

  return { sections, lines, entryPoints: { b, subOff, volOff, initOff, stopOff, tickOff } };
}

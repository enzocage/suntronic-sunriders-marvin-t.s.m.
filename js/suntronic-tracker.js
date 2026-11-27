import { parseAmigaHunk } from './suntronic-loader.js';

const PITCH_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
export const NOTE_NAMES = Array.from({ length: 72 }, (_, i) => {
  const oct = Math.floor(i / 12) + 1;
  return `${PITCH_NAMES[i % 12]}${oct}`;
});

export const EFFECT_DEFS = {
  0x9c: { code: 'ARP', args: 1, desc: 'Arpeggio Tabelle' },
  0x9b: { code: 'PSL', args: 2, desc: 'Period Slide (i16)' },
  0x9a: { code: 'VSL', args: 1, desc: 'Volume Slide' },
  0x99: { code: 'VOL', args: 1, desc: 'Voice Volume (0..64)' },
  0x98: { code: 'SPD', args: 1, desc: 'Global Speed (Ticks)' },
  0x97: { code: 'RND', args: 2, desc: 'Noise PRNG Seed' },
  0x96: { code: 'RVE', args: 0, desc: 'Reset Vol-Envelope' },
  0x95: { code: 'RME', args: 0, desc: 'Reset Mod-Envelope' },
  0x94: { code: 'LEG', args: 1, desc: 'Legato / Note Slide' },
  0x93: { code: 'MFD', args: 2, desc: 'Master Fade' },
  0x92: { code: 'MVL', args: 1, desc: 'Master Volume' },
  0x91: { code: 'ADK', args: 1, desc: 'ADKCON AM/FM Mask' },
  0x90: { code: 'FIN', args: 1, desc: 'Finetune Offset' },
  0x8f: { code: 'CSP', args: 1, desc: 'Channel Speed' },
  0x8e: { code: 'CIA', args: 2, desc: 'CIA-A Timer Tempo' },
  0x8d: { code: 'CSL', args: 2, desc: 'CIA Timer Slide' },
  0x8c: { code: 'GPL', args: 1, desc: 'Global Pattern Rows' },
  0x8b: { code: 'CPL', args: 1, desc: 'Channel Pattern Rows' },
};

const SYNTH_MODE_NAMES = [
  'Wavetable Morph',
  'LPF / PRNG Noise',
  'Dual-Wave Blend',
  'Phase-Distortion',
  '2-Pole Resonant Filter',
  'Direct Wavetable',
  'SID Resonant PWM',
];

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

function writeU32(u8, off, val) {
  u8[off] = (val >>> 24) & 0xff;
  u8[off + 1] = (val >>> 16) & 0xff;
  u8[off + 2] = (val >>> 8) & 0xff;
  u8[off + 3] = val & 0xff;
}

function readNullStrings(u8) {
  const names = [];
  let pos = 0;
  while (pos < u8.length && u8[pos] !== 0) {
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

export function formatInstrumentCode(instByte) {
  if (!instByte) return '--';
  if (instByte & 0x40) {
    return `S${String(instByte & 0x3f).padStart(2, '0')}`;
  }
  return `P${String(Math.max(0, instByte - 1)).padStart(2, '0')}`;
}

export function formatEffectShort(eff) {
  if (!eff) return '...';
  const def = EFFECT_DEFS[eff.cmd];
  const code = def ? def.code : `E${eff.cmd.toString(16).toUpperCase()}`;
  if (!eff.argBytes || eff.argBytes.length === 0) return code;
  const hexArgs = eff.argBytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('');
  return `${code}${hexArgs}`;
}

function decodeTrack(h1, startOff, rowCount = 16) {
  const rows = [];
  let p = startOff;
  let detectedPatLen = rowCount;

  for (let r = 0; r < rowCount; r++) {
    let noteRaw = null;
    let instByte = null;
    const effects = [];
    let guard = 0;

    while (p < h1.length && guard++ < 32) {
      const b = h1[p++];
      if (b === 0) break;

      if (b >= 0xb8) {
        noteRaw = 0xff - b;
        // Optional immediate instrument byte following a note
        if (p < h1.length && h1[p] > 0 && h1[p] < 0x80) {
          instByte = h1[p++];
        }
      } else if (b > 0 && b < 0x80) {
        instByte = b;
      } else {
        const def = EFFECT_DEFS[b];
        const argLen = def ? def.args : 0;
        const argBytes = [];
        for (let k = 0; k < argLen && p < h1.length; k++) {
          argBytes.push(h1[p++]);
        }
        if ((b === 0x8c || b === 0x8b) && argBytes.length === 1 && argBytes[0] >= 1 && argBytes[0] <= 64) {
          detectedPatLen = argBytes[0];
        }
        effects.push({ cmd: b, argBytes });
      }
    }

    rows.push({ noteRaw, instByte, effects });
  }

  return {
    offset: startOff,
    origByteLen: Math.max(1, p - startOff),
    rows,
    dirty: false,
    detectedPatLen,
  };
}

function encodeTrackRows(rows) {
  const out = [];
  for (const row of rows) {
    if (Array.isArray(row.effects)) {
      for (const eff of row.effects) {
        out.push(eff.cmd & 0xff);
        const def = EFFECT_DEFS[eff.cmd];
        const need = def ? def.args : (eff.argBytes?.length || 0);
        for (let k = 0; k < need; k++) {
          out.push((eff.argBytes?.[k] ?? 0) & 0xff);
        }
      }
    }
    if (row.noteRaw !== null && row.noteRaw !== undefined && row.noteRaw >= 0 && row.noteRaw <= 71) {
      out.push((0xff - row.noteRaw) & 0xff);
      if (row.instByte && row.instByte > 0 && row.instByte < 0x80) {
        out.push(row.instByte & 0x7f);
      }
    } else if (row.instByte && row.instByte > 0 && row.instByte < 0x80) {
      out.push(row.instByte & 0x7f);
    }
    out.push(0x00);
  }
  return new Uint8Array(out);
}

/**
 * Decodes all pattern positions, 4-channel track rows, synths, and samples for a subsong.
 * @param {ArrayBuffer | Uint8Array} moduleBuffer
 * @param {number} [subsong=0]
 */
export function decodeSunTronicTracker(moduleBuffer, subsong = 0) {
  const { hunks } = parseAmigaHunk(moduleBuffer);
  if (hunks.length < 2) throw new Error('Ungültiges SunTronic-Modul');

  const h0 = hunks[0].data;
  const h1 = hunks[1].data;
  const r0To1 = hunks[0].relocs.find((r) => r.target === 1);
  if (!r0To1 || r0To1.offsets.length < 7) throw new Error('Ungültige Hunk-Relocations');

  const offs = r0To1.offsets.map((o) => readU32(h0, o));
  const subOff = offs[1];
  const b = offs[2];
  const a6 = b + 0x168;

  // Synths & samples metadata
  const synthStart = b + 6 + readS16(h1, b + 6);
  const sampStart = b + 10 + readS16(h1, b + 10);
  const synths = [];
  for (let p = synthStart, idx = 0; p + 0x24 <= sampStart; p += 0x24, idx++) {
    const mode = h1[p + 0x23];
    synths.push({
      index: idx,
      instByte: 0x40 | (idx & 0x3f),
      code: `S${String(idx).padStart(2, '0')}`,
      mode,
      modeName: SYNTH_MODE_NAMES[mode] || `Mode ${mode}`,
    });
  }

  const rawNames = readNullStrings(h1);
  const samples = [];
  for (let p = sampStart, idx = 0; p + 0x1c <= h1.length; p += 0x1c, idx++) {
    if (readU32(h1, p) === 0) break;
    samples.push({
      index: idx,
      instByte: idx + 1,
      code: `P${String(idx).padStart(2, '0')}`,
      name: rawNames[idx] || `sample_${idx}`,
    });
  }

  // Count subsongs
  const subPtrs = [];
  for (let sp = subOff; sp + 4 <= h1.length && subPtrs.length < 64; sp += 4) {
    const val = readU32(h1, sp);
    if (val === 0) break;
    subPtrs.push(a6 + val);
  }
  const safeSub = Math.max(0, Math.min(subPtrs.length - 1, subsong | 0));
  const patTableOff = subPtrs[safeSub] || (a6 + readU32(h1, subOff));

  const patterns = [];
  const tracks = {};
  let curRowsPerPat = 16;

  for (let idx = 0; idx < 256; idx++) {
    const p = patTableOff + idx * 20;
    if (p + 20 > h1.length) break;
    const first = readU32(h1, p);
    if (first === 0 || first >= 0x80000000) break;

    const ptrs = [
      readU32(h1, p),
      readU32(h1, p + 4),
      readU32(h1, p + 8),
      readU32(h1, p + 12),
    ];
    const trans = [
      (h1[p + 16] << 24) >> 24,
      (h1[p + 17] << 24) >> 24,
      (h1[p + 18] << 24) >> 24,
      (h1[p + 19] << 24) >> 24,
    ];

    for (let ch = 0; ch < 4; ch++) {
      const tp = ptrs[ch];
      if (!tracks[tp] && tp < h1.length) {
        const tr = decodeTrack(h1, tp, curRowsPerPat);
        tracks[tp] = tr;
      }
    }

    patterns.push({
      index: idx,
      tableOffset: p,
      ptrs,
      trans,
      origTrans: [...trans],
    });
  }

  return {
    subsong: safeSub,
    subsongCount: Math.max(1, subPtrs.length),
    patTableOff,
    patterns,
    tracks,
    synths,
    samples,
  };
}

/**
 * Re-encodes edited pattern transposes & tracks into a valid AmigaDOS Hunk binary.
 * In-place when encoded length <= original; appends cleanly to Hunk 1 when grown.
 * @param {ArrayBuffer | Uint8Array} originalBuffer
 * @param {ReturnType<typeof decodeSunTronicTracker>} trackerModel
 * @returns {ArrayBuffer}
 */
export function encodeEditedSunTronicModule(originalBuffer, trackerModel) {
  const src = originalBuffer instanceof Uint8Array
    ? originalBuffer
    : new Uint8Array(originalBuffer);

  // Locate Hunk 1 header size slot and Hunk 1 CODE/DATA payload in original binary
  let pos = 4; // skip 0x000003F3
  while (pos + 4 <= src.length) {
    const nl = readU32(src, pos);
    pos += 4;
    if (nl === 0) break;
    pos += (nl & 0x3fffffff) * 4;
  }
  const numHunks = readU32(src, pos);
  pos += 12; // num, first, last
  const headerSizeOffset = pos + 4; // slot for hunk 1
  const origHeaderSizeVal = readU32(src, headerSizeOffset);
  pos += numHunks * 4;

  let h1TypeOffset = -1;
  let h1DataStart = -1;
  let h1DataByteLen = 0;
  let h1AfterDataOffset = -1;
  let hunkIdx = 0;

  while (pos + 4 <= src.length) {
    const rawType = readU32(src, pos);
    const htype = rawType & 0x3fffffff;
    pos += 4;
    if (htype === 0x3e9 || htype === 0x3ea) {
      const sz = readU32(src, pos) & 0x3fffffff;
      if (hunkIdx === 1) {
        h1TypeOffset = pos - 4;
        h1DataStart = pos + 4;
        h1DataByteLen = sz * 4;
        h1AfterDataOffset = h1DataStart + h1DataByteLen;
        break;
      }
      pos += 4 + sz * 4;
    } else if (htype === 0x3eb) {
      pos += 4;
    } else if (htype === 0x3ec) {
      while (pos + 4 <= src.length) {
        const cnt = readU32(src, pos);
        pos += 4;
        if (cnt === 0) break;
        pos += 4 + cnt * 4;
      }
    } else if (htype === 0x3f2) {
      hunkIdx++;
    } else {
      break;
    }
  }

  if (h1DataStart < 0) {
    throw new Error('Hunk 1 konnte für Re-Encoding nicht lokalisiert werden');
  }

  const h1Mutable = new Uint8Array(h1DataByteLen);
  h1Mutable.set(src.subarray(h1DataStart, h1AfterDataOffset));

  // Patch pattern transpose bytes
  for (const pat of trackerModel.patterns) {
    for (let ch = 0; ch < 4; ch++) {
      h1Mutable[pat.tableOffset + 16 + ch] = pat.trans[ch] & 0xff;
    }
  }

  // Re-encode dirty tracks
  const appendedChunks = [];
  let appendByteCursor = h1DataByteLen;

  for (const key of Object.keys(trackerModel.tracks)) {
    const tr = trackerModel.tracks[key];
    if (!tr.dirty) continue;
    const encoded = encodeTrackRows(tr.rows);

    if (encoded.length <= tr.origByteLen) {
      h1Mutable.set(encoded, tr.offset);
      for (let z = encoded.length; z < tr.origByteLen; z++) {
        h1Mutable[tr.offset + z] = 0;
      }
    } else {
      const newOffset = appendByteCursor;
      const oldOffset = tr.offset;
      appendedChunks.push(encoded);
      appendByteCursor += encoded.length;

      // Update all pattern pointers referencing oldOffset
      for (const pat of trackerModel.patterns) {
        for (let ch = 0; ch < 4; ch++) {
          if (pat.ptrs[ch] === oldOffset) {
            pat.ptrs[ch] = newOffset;
            writeU32(h1Mutable, pat.tableOffset + ch * 4, newOffset);
          }
        }
      }
      tr.offset = newOffset;
      tr.origByteLen = encoded.length;
    }
    tr.dirty = false;
  }

  const padLen = (4 - (appendByteCursor % 4)) % 4;
  const newH1ByteLen = appendByteCursor + padLen;
  const newH1Longs = newH1ByteLen / 4;

  const prefix = src.slice(0, h1DataStart);
  const suffix = src.slice(h1AfterDataOffset);

  const outBuf = new Uint8Array(prefix.length + newH1ByteLen + suffix.length);
  outBuf.set(prefix, 0);

  // Update header hunk 1 size & hunk 1 CODE size
  writeU32(outBuf, headerSizeOffset, (origHeaderSizeVal & 0xc0000000) | newH1Longs);
  writeU32(outBuf, h1TypeOffset + 4, newH1Longs);

  let writePtr = prefix.length;
  outBuf.set(h1Mutable, writePtr);
  writePtr += h1Mutable.length;
  for (const chunk of appendedChunks) {
    outBuf.set(chunk, writePtr);
    writePtr += chunk.length;
  }
  writePtr += padLen;
  outBuf.set(suffix, writePtr);

  return outBuf.buffer;
}

function writeMidiVlq(val) {
  let v = Math.max(0, val | 0);
  const bytes = [v & 0x7f];
  v >>>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  return bytes;
}

function buildMidiTrackChunk(events) {
  const bytes = [];
  for (const ev of events) {
    bytes.push(...writeMidiVlq(ev.delta), ...ev.data);
  }
  const out = new Uint8Array(8 + bytes.length);
  out.set([0x4d, 0x54, 0x72, 0x6b], 0); // "MTrk"
  writeU32(out, 4, bytes.length);
  out.set(bytes, 8);
  return out;
}

export function exportTrackerToMidi(trackerModel, _title = 'SunTronic') {
  if (!trackerModel || !Array.isArray(trackerModel.patterns) || trackerModel.patterns.length === 0) {
    throw new Error('Kein Tracker-Pattern für MIDI-Export geladen.');
  }

  const ppq = 96;
  const ticksPerRow = 24; // 16th-note step grid at 120 BPM equivalent
  const channelTracks = [[], [], [], []];
  const lastTime = [0, 0, 0, 0];
  const activeNote = [-1, -1, -1, -1];
  let globalStep = 0;

  for (const pat of trackerModel.patterns) {
    const rowsPerPat = 16;
    for (let row = 0; row < rowsPerPat; row++) {
      const absTick = globalStep * ticksPerRow;
      for (let ch = 0; ch < 4; ch++) {
        const ptr = pat.ptrs[ch];
        const tr = trackerModel.tracks[ptr];
        const cell = tr?.rows?.[row];
        if (!cell || cell.noteRaw === undefined || cell.noteRaw === null || cell.noteRaw < 0) continue;

        const midiNote = Math.max(24, Math.min(108, cell.noteRaw + 24 + (pat.trans?.[ch] || 0)));
        const midiCh = ch & 0x0f;

        if (activeNote[ch] >= 0) {
          channelTracks[ch].push({
            delta: absTick - lastTime[ch],
            data: [0x80 | midiCh, activeNote[ch], 0],
          });
          lastTime[ch] = absTick;
        }
        channelTracks[ch].push({
          delta: absTick - lastTime[ch],
          data: [0x90 | midiCh, midiNote, 104],
        });
        lastTime[ch] = absTick;
        activeNote[ch] = midiNote;
      }
      globalStep++;
    }
  }

  const endTick = globalStep * ticksPerRow;
  for (let ch = 0; ch < 4; ch++) {
    if (activeNote[ch] >= 0) {
      channelTracks[ch].push({
        delta: Math.max(0, endTick - lastTime[ch]),
        data: [0x80 | ch, activeNote[ch], 0],
      });
    }
    channelTracks[ch].push({ delta: 0, data: [0xff, 0x2f, 0x00] });
  }

  // Tempo conductor track (500,000 us = 120 BPM)
  const tempoTrack = [
    { delta: 0, data: [0xff, 0x51, 0x03, 0x07, 0xa1, 0x20] },
    { delta: 0, data: [0xff, 0x2f, 0x00] },
  ];

  const chunks = [buildMidiTrackChunk(tempoTrack), ...channelTracks.map(buildMidiTrackChunk)];
  const totalTrackBytes = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(14 + totalTrackBytes);
  // MThd header: format 1, 5 tracks, 96 PPQ
  out.set([0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x01, 0x00, 0x05, (ppq >> 8) & 0xff, ppq & 0xff], 0);
  let pos = 14;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  return out;
}

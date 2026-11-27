import fs from 'node:fs';
import path from 'node:path';
import { M68K } from '../js/m68k.js';
import { SunTronicRuntime } from '../js/suntronic-loader.js';

const BASE = 'C:\\Users\\enzoc\\Desktop\\AI Code\\Suntronic\\SUNTronicTunes-20261127T164806Z-1-001\\SUNTronicTunes';
const INSTR_DIR = path.join(BASE, 'instr');
const TRACE_PATH = 'C:\\Users\\enzoc\\.gemini\\antigravity\\brain\\37aa19fa-c952-452d-b2ee-878941b49319\\scratch\\unicorn_traces.json';

const sampleMap = new Map();
for (const fn of fs.readdirSync(INSTR_DIR)) {
  if (fn.endsWith('.sfk') || fn === 'Logfile') continue;
  sampleMap.set(fn.toLowerCase(), new Uint8Array(fs.readFileSync(path.join(INSTR_DIR, fn))));
}

// 1. Differential trace check vs Unicorn on 20 diverse cases (300 ticks each)
const traces = JSON.parse(fs.readFileSync(TRACE_PATH, 'utf8'));
let diffFailures = 0;

for (const tc of traces) {
  const modBuf = fs.readFileSync(path.join(BASE, tc.file));
  const ab = modBuf.buffer.slice(modBuf.byteOffset, modBuf.byteOffset + modBuf.byteLength);
  const events = [];
  const cpu = new M68K();
  const callbacks = {
    writeReg(addr, size, val) {
      const mask = size === 4 ? 0xFFFFFFFF : (1 << (size * 8)) - 1;
      events.push(['W', addr >>> 0, size, (val & mask) >>> 0]);
    },
    setTimer(tv) {
      events.push(['SETTIMER', tv & 0xFFFF]);
    },
    waitAudioDMA() {
      events.push(['WAITDMA']);
    },
    onSongEnd() {
      events.push(['SONGEND']);
    },
  };
  const rt = new SunTronicRuntime(cpu, callbacks);
  rt.load(ab, sampleMap, tc.subsong);
  // Mark index right after InitSound's synthetic setTimer emission in load()
  const postInitLen = events.length;
  for (let t = 0; t < 300; t++) {
    rt.tick();
  }

  const ref = tc.events;
  const stripped = postInitLen > 0 && events[postInitLen - 1]?.[0] === 'SETTIMER'
    ? events.slice(0, postInitLen - 1).concat(events.slice(postInitLen))
    : events;
  const a = stripped;
  const sameLen = a.length === ref.length;
  let firstDiff = -1;
  const minL = Math.min(a.length, ref.length);
  for (let i = 0; i < minL; i++) {
    if (JSON.stringify(a[i]) !== JSON.stringify(ref[i])) {
      firstDiff = i;
      break;
    }
  }
  if (!sameLen || firstDiff !== -1) {
    diffFailures++;
    console.error(`MISMATCH ${tc.file} sub=${tc.subsong}: js=${a.length} ref=${ref.length} firstDiff=${firstDiff}`, firstDiff >= 0 ? { js: a[firstDiff], ref: ref[firstDiff] } : '');
  } else {
    console.log(`MATCH EXACT ${tc.file} sub=${tc.subsong}: ${ref.length} events`);
  }
}

// 2. Smoke test ALL 212 songs x 500 ticks
const files = fs.readdirSync(BASE).filter((f) => fs.statSync(path.join(BASE, f)).isFile()).sort();
let smokeFailures = 0;
for (const fn of files) {
  try {
    const modBuf = fs.readFileSync(path.join(BASE, fn));
    const ab = modBuf.buffer.slice(modBuf.byteOffset, modBuf.byteOffset + modBuf.byteLength);
    const cpu = new M68K();
    let maxInsnHit = false;
    const rt = new SunTronicRuntime(cpu, {
      writeReg() {},
      setTimer() {},
      waitAudioDMA() {},
      onSongEnd() {},
    });
    rt.load(ab, sampleMap, 0);
    for (let t = 0; t < 500; t++) {
      const res = rt.tick();
      if (res && res.haltedReason && res.haltedReason !== 'ret') {
        maxInsnHit = res.haltedReason;
        break;
      }
    }
    if (maxInsnHit) {
      smokeFailures++;
      console.error(`SMOKE FAIL ${fn}: haltedReason=${maxInsnHit}`);
    }
  } catch (err) {
    smokeFailures++;
    console.error(`SMOKE ERROR ${fn}:`, err.message);
  }
}

console.log(`\nSUMMARY: Differential failures=${diffFailures}/${traces.length}, Smoke failures=${smokeFailures}/${files.length}`);
if (diffFailures > 0 || smokeFailures > 0) process.exit(1);

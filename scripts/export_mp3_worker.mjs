import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { parentPort, workerData } from 'node:worker_threads';
import { M68K } from '../js/m68k.js';
import { SunTronicRuntime } from '../js/suntronic-loader.js';
import { PaulaEngine } from '../js/paula.js';

const { tunesDir, instrDir, outDir, tasks } = workerData;

// Load all external samples once per worker
const sampleMap = new Map();
for (const fn of fs.readdirSync(instrDir)) {
  if (fn.endsWith('.sfk') || fn === 'Logfile') continue;
  sampleMap.set(fn.toLowerCase(), new Uint8Array(fs.readFileSync(path.join(instrDir, fn))));
}

const SAMPLE_RATE = 44100;
const CHUNK_FRAMES = 4096;

function encodeTrackMp3(job) {
  return new Promise((resolve, reject) => {
    const outPath = path.join(outDir, job.outFile);
    const tmpPath = path.join(outDir, `.tmp_${process.pid}_${job.index}_${job.outFile}`);

    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 4096) {
      resolve({ status: 'skipped', outFile: job.outFile, bytes: fs.statSync(outPath).size });
      return;
    }

    const modBuf = fs.readFileSync(path.join(tunesDir, job.filename));
    const ab = modBuf.buffer.slice(modBuf.byteOffset, modBuf.byteOffset + modBuf.byteLength);

    const cpu = new M68K();
    const paula = new PaulaEngine(cpu, null, SAMPLE_RATE);
    const runtime = new SunTronicRuntime(cpu, paula);
    paula.runtime = runtime;

    paula.setVolume(0.85);
    paula.setStereo(0.75);
    paula.setClockMode('pal');
    paula.setSuperMode(true);
    paula.superMix = 1;

    runtime.load(ab, sampleMap, job.subsong);
    paula.ticks = 0;
    paula.tickAccum = 0;

    const totalFrames = Math.floor(SAMPLE_RATE * job.durationSec);
    const fadeSamples = job.looped && totalFrames > SAMPLE_RATE * 3 ? Math.floor(1.5 * SAMPLE_RATE) : 0;
    const fadeStart = totalFrames - fadeSamples;

    const ff = spawn('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel', 'error',
      '-f', 's16le',
      '-ar', String(SAMPLE_RATE),
      '-ac', '2',
      '-i', 'pipe:0',
      '-ar', String(SAMPLE_RATE),
      '-ac', '2',
      '-c:a', 'libmp3lame',
      '-b:a', '320k',
      '-id3v2_version', '3',
      '-metadata', `title=${job.title}`,
      '-metadata', `artist=${job.artist}`,
      '-metadata', `album=${job.album}`,
      '-metadata', `genre=Amiga Synth`,
      '-metadata', `track=${job.trackNum}`,
      '-metadata', `comment=${job.comment}`,
      '-f', 'mp3',
      tmpPath,
    ], { stdio: ['pipe', 'ignore', 'pipe'] });

    const errChunks = [];
    ff.stderr.on('data', (c) => errChunks.push(c));
    ff.on('error', (err) => {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
      reject(err);
    });
    ff.on('close', (code) => {
      if (code !== 0) {
        try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
        reject(new Error(`ffmpeg exit ${code}: ${Buffer.concat(errChunks).toString('utf8')}`));
        return;
      }
      fs.renameSync(tmpPath, outPath);
      const sz = fs.statSync(outPath).size;
      resolve({ status: 'ok', outFile: job.outFile, bytes: sz });
    });

    const chunkL = new Float32Array(CHUNK_FRAMES);
    const chunkR = new Float32Array(CHUNK_FRAMES);
    const pcmBuf = Buffer.allocUnsafe(CHUNK_FRAMES * 4);

    let frameOffset = 0;

    function pump() {
      let ok = true;
      while (frameOffset < totalFrames && ok) {
        const n = Math.min(CHUNK_FRAMES, totalFrames - frameOffset);
        paula.renderBlock(chunkL, chunkR, n, true);

        for (let i = 0; i < n; i++) {
          let l = chunkL[i];
          let r = chunkR[i];
          if (fadeSamples > 0 && frameOffset + i >= fadeStart) {
            const g = 1 - (frameOffset + i - fadeStart) / fadeSamples;
            l *= g;
            r *= g;
          }
          if (l > 1) l = 1; else if (l < -1) l = -1;
          if (r > 1) r = 1; else if (r < -1) r = -1;
          const il = l < 0 ? Math.round(l * 32768) : Math.round(l * 32767);
          const ir = r < 0 ? Math.round(r * 32768) : Math.round(r * 32767);
          pcmBuf.writeInt16LE(il, i * 4);
          pcmBuf.writeInt16LE(ir, i * 4 + 2);
        }

        frameOffset += n;
        const slice = n === CHUNK_FRAMES ? pcmBuf : pcmBuf.subarray(0, n * 4);
        ok = ff.stdin.write(slice);
      }

      if (frameOffset >= totalFrames) {
        ff.stdin.end();
      } else {
        ff.stdin.once('drain', pump);
      }
    }

    pump();
  });
}

(async () => {
  for (const job of tasks) {
    try {
      const res = await encodeTrackMp3(job);
      parentPort.postMessage({ ok: true, job: job.outFile, ...res });
    } catch (err) {
      parentPort.postMessage({ ok: false, job: job.outFile, error: err.message });
    }
  }
})();

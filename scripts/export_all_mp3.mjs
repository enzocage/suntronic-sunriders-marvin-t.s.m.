import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { SUNTRONIC_CATALOG } from '../js/catalog-data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TUNES_DIR = path.join(ROOT, 'SUNTronicTunes-20261127T164806Z-1-001', 'SUNTronicTunes');
const INSTR_DIR = path.join(TUNES_DIR, 'instr');
const OUT_DIR = path.join(ROOT, 'mp3');
const WORKER_PATH = path.join(__dirname, 'export_mp3_worker.mjs');

fs.mkdirSync(OUT_DIR, { recursive: true });

// Compute collision-free base names across all 212 songs
const songs = SUNTRONIC_CATALOG.songs;
const bareStemCounts = new Map();
for (const song of songs) {
  const bare = song.filename.replace(/\.src$/i, '').toLowerCase();
  bareStemCounts.set(bare, (bareStemCounts.get(bare) || 0) + 1);
}

const jobs = [];
let trackCounter = 1;
const usedOutNames = new Set();

for (const song of songs) {
  const bare = song.filename.replace(/\.src$/i, '');
  const hasCollision = (bareStemCounts.get(bare.toLowerCase()) || 0) > 1;
  let safeBase = hasCollision
    ? song.filename.replace(/\.src$/i, '_src').replace(/\./g, '_')
    : bare;
  // Windows-safe filename cleanup (keep readable chars incl. umlauts/tildes)
  safeBase = safeBase.replace(/[<>:"/\\|?*]/g, '_');

  const subsongs = Array.isArray(song.subsongs) && song.subsongs.length > 0
    ? song.subsongs
    : [{ index: 0, durationSec: song.durationSec || 60, looped: true }];

  for (const sub of subsongs) {
    const subTag = subsongs.length > 1 ? `_sub${String(sub.index + 1).padStart(2, '0')}` : '';
    let outFile = `${safeBase}${subTag}.mp3`;
    if (usedOutNames.has(outFile.toLowerCase())) {
      outFile = `${safeBase}${subTag}_${trackCounter}.mp3`;
    }
    usedOutNames.add(outFile.toLowerCase());

    const dur = Math.max(4, Math.min(380, Math.ceil(sub.durationSec || song.durationSec || 60)));
    jobs.push({
      index: trackCounter - 1,
      trackNum: trackCounter,
      filename: song.filename,
      outFile,
      subsong: sub.index || 0,
      durationSec: dur,
      looped: Boolean(sub.looped),
      title: subsongs.length > 1 ? `${song.title} (Subsong ${sub.index + 1})` : song.title,
      artist: song.composer || 'The Sunriders (TSM)',
      album: 'SunTronic Amiga Collection (SUPER HD 44.1kHz)',
      comment: `${song.filename} — ${song.series} — SUPER HD 44.1kHz 320k`,
    });
    trackCounter++;
  }
}

console.log(`Queued ${jobs.length} MP3 exports across ${songs.length} modules -> ${OUT_DIR}`);

const NUM_WORKERS = 6;
const buckets = Array.from({ length: NUM_WORKERS }, () => []);
jobs.forEach((job, i) => buckets[i % NUM_WORKERS].push(job));

const t0 = Date.now();
let completed = 0;
let failed = 0;
let totalBytes = 0;

await Promise.all(
  buckets
    .filter((b) => b.length > 0)
    .map(
      (tasks) =>
        new Promise((resolve, reject) => {
          const w = new Worker(WORKER_PATH, {
            workerData: {
              tunesDir: TUNES_DIR,
              instrDir: INSTR_DIR,
              outDir: OUT_DIR,
              tasks,
            },
          });
          w.on('message', (msg) => {
            completed++;
            if (msg.ok) {
              totalBytes += msg.bytes || 0;
              if (completed % 25 === 0 || completed === jobs.length) {
                const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
                console.log(`[${completed}/${jobs.length}] (${elapsed}s) latest=${msg.job} (${(totalBytes / 1048576).toFixed(1)} MB total)`);
              }
            } else {
              failed++;
              console.error(`FAILED ${msg.job}: ${msg.error}`);
            }
          });
          w.on('error', reject);
          w.on('exit', (code) => {
            if (code !== 0) reject(new Error(`Worker exited with code ${code}`));
            else resolve();
          });
        })
    )
);

const totalSec = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`\nEXPORT COMPLETE: ${completed - failed}/${jobs.length} MP3s written (${failed} failed), total ${(totalBytes / 1048576).toFixed(2)} MB in ${totalSec}s`);
if (failed > 0) process.exit(1);

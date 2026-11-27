/**
 * Zero-dependency static & scan HTTP server for SunTronic Amiga Paula Player.
 * Serves workspace files safely on 127.0.0.1:8088 and exposes GET /api/scan.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawn, spawnSync } = require('node:child_process');

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 8088;
const ROOT = path.resolve(__dirname);
const STARTED_AT = Date.now();
const FFMPEG_AVAILABLE = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;

const TUNES_REL = path.join('SUNTronicTunes-20261127T164806Z-1-001', 'SUNTronicTunes');
const TUNES_DIR = path.join(ROOT, TUNES_REL);
const INSTR_DIR = path.join(TUNES_DIR, 'instr');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
};

function isIgnoredEntry(name) {
  const lower = name.toLowerCase();
  return lower === 'logfile' || lower.endsWith('.sfk') || lower === 'thumbs.db' || lower === '.ds_store';
}

function scanDirectory(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (isIgnoredEntry(entry.name)) continue;
    results.push(entry.name);
  }
  results.sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
  return results;
}

function safeResolvePath(urlPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPathname);
  } catch {
    return null;
  }

  const relPath = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const resolved = path.resolve(ROOT, relPath);
  const rootPrefix = ROOT.endsWith(path.sep) ? ROOT : ROOT + path.sep;
  if (resolved !== ROOT && !resolved.startsWith(rootPrefix)) {
    return null;
  }
  return resolved;
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  if (req.method === 'POST' && reqUrl.pathname === '/api/export-mp3') {
    const title = reqUrl.searchParams.get('title') || 'SunTronic Track';
    const artist = reqUrl.searchParams.get('artist') || 'The Sunriders (TSM)';
    const album = reqUrl.searchParams.get('album') || 'SunTronic Amiga Collection';
    const comment = reqUrl.searchParams.get('comment') || 'Amiga 68000 / Paula 8364 Emulation';
    const rawName = reqUrl.searchParams.get('filename') || 'suntronic.mp3';
    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.mp3$/i, '') + '.mp3';
    const sampleRate = Math.max(22050, Math.min(96000, Number(reqUrl.searchParams.get('sampleRate')) || 44100));

    const ff = spawn('ffmpeg', [
      '-hide_banner',
      '-loglevel', 'error',
      '-f', 'wav',
      '-i', 'pipe:0',
      '-ar', String(sampleRate),
      '-ac', '2',
      '-c:a', 'libmp3lame',
      '-b:a', '320k',
      '-id3v2_version', '3',
      '-metadata', `title=${title}`,
      '-metadata', `artist=${artist}`,
      '-metadata', `album=${album}`,
      '-metadata', `comment=${comment}`,
      '-f', 'mp3',
      'pipe:1',
    ], { stdio: ['pipe', 'pipe', 'pipe'] });

    const outChunks = [];
    const errChunks = [];
    ff.stdout.on('data', (c) => outChunks.push(c));
    ff.stderr.on('data', (c) => errChunks.push(c));

    ff.on('error', (err) => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: `ffmpeg failed: ${err.message}` }));
      }
    });

    ff.on('close', (code) => {
      if (code !== 0) {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: Buffer.concat(errChunks).toString('utf8') || `ffmpeg exited ${code}` }));
        }
        return;
      }
      const mp3Buf = Buffer.concat(outChunks);
      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Content-Length': mp3Buf.length,
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'Cache-Control': 'no-cache',
      });
      res.end(mp3Buf);
    });

    req.on('error', () => {
      try { ff.kill(); } catch {}
    });
    req.pipe(ff.stdin);
    return;
  }

  if (req.method === 'POST' && reqUrl.pathname === '/api/save-module') {
    const rawName = (reqUrl.searchParams.get('filename') || '').trim();
    if (!rawName || rawName.length > 120 || /[\\/:*?"<>|]/.test(rawName) || rawName.includes('..')) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid filename' }));
      return;
    }

    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 2 * 1024 * 1024) {
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Module too large' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const buf = Buffer.concat(chunks);
        if (buf.length < 32 || buf.readUInt32BE(0) !== 0x000003f3) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Not a valid Amiga Hunk (0x000003F3) binary' }));
          return;
        }
        const dest = path.resolve(TUNES_DIR, rawName);
        if (!dest.startsWith(TUNES_DIR + path.sep)) {
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Forbidden path' }));
          return;
        }
        fs.writeFileSync(dest, buf);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, filename: rawName, bytes: buf.length }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  if (reqUrl.pathname === '/api/health') {
    const files = scanDirectory(TUNES_DIR);
    const instr = scanDirectory(INSTR_DIR);
    const body = JSON.stringify({
      ok: true,
      uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000),
      modulesCount: files.length,
      instrCount: instr.length,
      ffmpegAvailable: FFMPEG_AVAILABLE,
    });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }

  if (reqUrl.pathname === '/api/scan') {
    try {
      const files = scanDirectory(TUNES_DIR);
      const instr = scanDirectory(INSTR_DIR);
      const body = JSON.stringify({
        basePath: TUNES_REL.replace(/\\/g, '/'),
        files,
        instr,
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  const filePath = safeResolvePath(reqUrl.pathname);
  if (!filePath) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
      res.end();
      return;
    }

    const acceptGzip = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
    const compressible = ['.html', '.css', '.js', '.mjs', '.json', '.svg'].includes(ext);

    if (acceptGzip && compressible && stat.size > 1024 && req.method !== 'HEAD') {
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Encoding': 'gzip',
        Vary: 'Accept-Encoding',
        ETag: etag,
        'Cache-Control': 'no-cache',
      });
      const gz = zlib.createGzip({ level: 6 });
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end();
      });
      stream.pipe(gz).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      ETag: etag,
      'Cache-Control': 'no-cache',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end();
    });
    stream.pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`SunTronic Amiga Paula Player server listening on http://${HOST}:${PORT}`);
});

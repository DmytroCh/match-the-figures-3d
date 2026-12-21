import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function compareCodeUnits(a, b) {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function normalizeAndValidateEntryName(rawName) {
  const normalized = String(rawName).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.endsWith('/')) {
    throw new Error(`Invalid ZIP entry name: "${String(rawName)}"`);
  }
  const segments = normalized.split('/');
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') {
      throw new Error(`Invalid ZIP entry path (traversal or empty segment): "${String(rawName)}"`);
    }
  }
  return normalized;
}

export function isMainEntry(argv1, modulePath, platform = process.platform) {
  if (!argv1) {
    return false;
  }
  const resolver = platform === 'win32' ? path.win32 : path.posix;
  const resolvedArg = resolver.resolve(argv1);
  const resolvedMod = resolver.resolve(modulePath);
  if (platform === 'win32') {
    return resolvedArg.toLowerCase() === resolvedMod.toLowerCase();
  }
  return resolvedArg === resolvedMod;
}

/**
 * Minimal standard ZIP (DEFLATE, UTF-8, POSIX forward-slash paths) writer
 * using only Node built-ins so Windows builds never emit backslash entry paths.
 */
export function createZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  const seenNames = new Set();
  let offset = 0;

  // Fixed DOS timestamp (2026-01-01 00:00:00) keeps output deterministic.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const entry of entries) {
    const name = normalizeAndValidateEntryName(entry.name);
    if (seenNames.has(name)) {
      throw new Error(`Duplicate ZIP entry name: "${name}"`);
    }
    seenNames.add(name);

    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const compressed = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = compressed.length < raw.length;
    const payload = useDeflate ? compressed : raw;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(0x0314, 4); // Unix / ZIP 2.0
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function collectFiles(rootDir, currentDir = rootDir) {
  const results = [];
  const items = fs.readdirSync(currentDir, { withFileTypes: true });
  items.sort((a, b) => compareCodeUnits(a.name, b.name));

  for (const item of items) {
    const absPath = path.join(currentDir, item.name);
    if (item.isDirectory()) {
      results.push(...collectFiles(rootDir, absPath));
    } else if (item.isFile()) {
      const relPosix = path.relative(rootDir, absPath).split(path.sep).join('/');
      results.push({ name: relPosix, absPath });
    }
  }
  return results;
}

export function packItchDist({
  distDir = path.join(process.cwd(), 'dist'),
  outputPath = path.join(process.cwd(), 'release', 'match-the-figures-3d-itch.zip'),
} = {}) {
  const indexHtml = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexHtml)) {
    throw new Error(`Missing ${indexHtml}. Run "npm run build" first.`);
  }

  const files = collectFiles(distDir);
  if (!files.some((f) => f.name === 'index.html')) {
    throw new Error('ZIP root must contain index.html.');
  }

  const entries = files.map((file) => ({
    name: file.name,
    data: fs.readFileSync(file.absPath),
  }));

  const zipBuffer = createZipBuffer(entries);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, zipBuffer);

  return {
    outputPath,
    entryNames: entries.map((e) => e.name),
    sizeBytes: zipBuffer.length,
  };
}

if (isMainEntry(process.argv[1], fileURLToPath(import.meta.url))) {
  const result = packItchDist();
  const kb = (result.sizeBytes / 1024).toFixed(2);
  console.log(`itch.io HTML5 package updated: ${path.relative(process.cwd(), result.outputPath)}`);
  console.log(`  - Files (${result.entryNames.length}): ${result.entryNames.join(', ')}`);
  console.log(`  - Archive size: ${kb} kB`);
}

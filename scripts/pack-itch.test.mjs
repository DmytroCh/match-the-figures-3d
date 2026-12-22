import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createZipBuffer, isMainEntry, packItchDist } from './pack-itch.mjs';

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function parseZipFull(zipBuf) {
  // Locate End of Central Directory (EOCD: 0x06054b50)
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65557); i -= 1) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  expect(eocdOffset).toBeGreaterThanOrEqual(0);

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const centralDirSize = zipBuf.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  expect(centralDirOffset + centralDirSize).toBe(eocdOffset);

  const entries = [];
  let cdCursor = centralDirOffset;

  for (let i = 0; i < totalEntries; i += 1) {
    expect(zipBuf.readUInt32LE(cdCursor)).toBe(0x02014b50);
    const cdMethod = zipBuf.readUInt16LE(cdCursor + 10);
    const cdCrc = zipBuf.readUInt32LE(cdCursor + 16);
    const cdCompSize = zipBuf.readUInt32LE(cdCursor + 20);
    const cdUncompSize = zipBuf.readUInt32LE(cdCursor + 24);
    const cdNameLen = zipBuf.readUInt16LE(cdCursor + 28);
    const cdExtraLen = zipBuf.readUInt16LE(cdCursor + 30);
    const cdCommentLen = zipBuf.readUInt16LE(cdCursor + 32);
    const localOffset = zipBuf.readUInt32LE(cdCursor + 42);
    const cdName = zipBuf
      .subarray(cdCursor + 46, cdCursor + 46 + cdNameLen)
      .toString('utf8');
    cdCursor += 46 + cdNameLen + cdExtraLen + cdCommentLen;

    // Cross-verify corresponding Local File Header (0x04034b50)
    expect(zipBuf.readUInt32LE(localOffset)).toBe(0x04034b50);
    const lfMethod = zipBuf.readUInt16LE(localOffset + 8);
    const lfCrc = zipBuf.readUInt32LE(localOffset + 14);
    const lfCompSize = zipBuf.readUInt32LE(localOffset + 18);
    const lfUncompSize = zipBuf.readUInt32LE(localOffset + 22);
    const lfNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const lfExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const lfName = zipBuf
      .subarray(localOffset + 30, localOffset + 30 + lfNameLen)
      .toString('utf8');

    expect(lfName).toBe(cdName);
    expect(lfMethod).toBe(cdMethod);
    expect(lfCrc).toBe(cdCrc);
    expect(lfCompSize).toBe(cdCompSize);
    expect(lfUncompSize).toBe(cdUncompSize);

    const dataStart = localOffset + 30 + lfNameLen + lfExtraLen;
    const payload = zipBuf.subarray(dataStart, dataStart + lfCompSize);
    const data = lfMethod === 8 ? zlib.inflateRawSync(payload) : payload;
    expect(data.length).toBe(cdUncompSize);
    expect(crc32(data)).toBe(cdCrc);

    entries.push({ name: cdName, data });
  }

  expect(cdCursor).toBe(eocdOffset);
  return entries;
}

describe('packItchDist & createZipBuffer', () => {
  it('packs dist/ with valid Central Directory, EOCD, CRC-32, POSIX slashes, and clean overwrite', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mtf3d-itch-'));
    try {
      const distDir = path.join(tmp, 'dist');
      const assetsDir = path.join(distDir, 'assets');
      const outZip = path.join(tmp, 'release', 'game.zip');

      fs.mkdirSync(assetsDir, { recursive: true });
      fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>v1</title>');
      fs.writeFileSync(path.join(assetsDir, 'B.js'), 'console.log("B");');
      fs.writeFileSync(path.join(assetsDir, 'a.js'), 'console.log("a");');

      const first = packItchDist({ distDir, outputPath: outZip });
      // Deterministic code-unit ordering puts uppercase 'B.js' before lowercase 'a.js' regardless of locale
      expect(first.entryNames).toEqual(['assets/B.js', 'assets/a.js', 'index.html']);
      expect(first.entryNames.every((name) => !name.includes('\\'))).toBe(true);

      // Update a file and re-pack to confirm clean overwrite
      fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>v2</title>');
      packItchDist({ distDir, outputPath: outZip });

      const parsed = parseZipFull(fs.readFileSync(outZip));
      expect(parsed.map((e) => e.name)).toEqual(['assets/B.js', 'assets/a.js', 'index.html']);
      expect(parsed.find((e) => e.name === 'index.html')?.data.toString('utf8')).toContain('v2');
      expect(parsed.find((e) => e.name === 'assets/a.js')?.data.toString('utf8')).toBe(
        'console.log("a");',
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects empty, duplicate, and Zip-Slip traversal entry paths in createZipBuffer', () => {
    expect(() =>
      createZipBuffer([{ name: '../escape.txt', data: Buffer.from('bad') }]),
    ).toThrow(/Invalid ZIP entry/);
    expect(() =>
      createZipBuffer([{ name: 'assets/../../evil.js', data: Buffer.from('bad') }]),
    ).toThrow(/Invalid ZIP entry/);
    expect(() =>
      createZipBuffer([{ name: '', data: Buffer.from('bad') }]),
    ).toThrow(/Invalid ZIP entry/);
    expect(() =>
      createZipBuffer([
        { name: 'index.html', data: Buffer.from('1') },
        { name: 'index.html', data: Buffer.from('2') },
      ]),
    ).toThrow(/Duplicate ZIP entry/);
  });

  it('matches CLI entrypoint case-insensitively on Windows drive letters', () => {
    expect(
      isMainEntry(
        'c:\\project\\scripts\\pack-itch.mjs',
        'C:\\project\\scripts\\pack-itch.mjs',
        'win32',
      ),
    ).toBe(true);
    expect(
      isMainEntry('/tmp/Pack-Itch.mjs', '/tmp/pack-itch.mjs', 'linux'),
    ).toBe(false);
  });

  it('throws when dist/index.html is missing', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mtf3d-itch-missing-'));
    try {
      expect(() =>
        packItchDist({ distDir: tmp, outputPath: path.join(tmp, 'out.zip') }),
      ).toThrow(/Missing .*index\.html/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

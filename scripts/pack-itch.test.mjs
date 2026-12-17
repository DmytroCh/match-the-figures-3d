import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { packItchDist } from './pack-itch.mjs';

function parseZipEntries(zipBuf) {
  const entries = [];
  let offset = 0;

  while (offset + 4 <= zipBuf.length && zipBuf.readUInt32LE(offset) === 0x04034b50) {
    const method = zipBuf.readUInt16LE(offset + 8);
    const compressedSize = zipBuf.readUInt32LE(offset + 18);
    const nameLen = zipBuf.readUInt16LE(offset + 26);
    const extraLen = zipBuf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = zipBuf.subarray(nameStart, nameStart + nameLen).toString('utf8');
    const payload = zipBuf.subarray(dataStart, dataStart + compressedSize);
    const data = method === 8 ? zlib.inflateRawSync(payload) : payload;
    entries.push({ name, data });
    offset = dataStart + compressedSize;
  }

  return entries;
}

describe('packItchDist', () => {
  it('packs dist/ with index.html at zip root using POSIX forward slashes and overwrites updates', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mtf3d-itch-'));
    try {
      const distDir = path.join(tmp, 'dist');
      const assetsDir = path.join(distDir, 'assets');
      const outZip = path.join(tmp, 'release', 'game.zip');

      fs.mkdirSync(assetsDir, { recursive: true });
      fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>v1</title>');
      fs.writeFileSync(path.join(assetsDir, 'app.js'), 'console.log("hello itch");');

      const first = packItchDist({ distDir, outputPath: outZip });
      expect(first.entryNames).toEqual(['assets/app.js', 'index.html']);
      expect(first.entryNames.every((name) => !name.includes('\\'))).toBe(true);

      // Update a file and re-pack to confirm clean overwrite
      fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>v2</title>');
      packItchDist({ distDir, outputPath: outZip });

      const parsed = parseZipEntries(fs.readFileSync(outZip));
      expect(parsed.map((e) => e.name)).toEqual(['assets/app.js', 'index.html']);
      expect(parsed.find((e) => e.name === 'index.html')?.data.toString('utf8')).toContain('v2');
      expect(parsed.find((e) => e.name === 'assets/app.js')?.data.toString('utf8')).toBe(
        'console.log("hello itch");',
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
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

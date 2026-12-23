import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isMainEntry,
  resolvePlatformRelease,
  writeGitHubOutput,
} from './resolve-platform-release.mjs';

describe('resolvePlatformRelease', () => {
  it('extracts version from valid itch-v* and future platform-v* release tags', () => {
    expect(
      resolvePlatformRelease({
        platform: 'itch',
        eventName: 'push',
        refType: 'tag',
        refName: 'itch-v0.1.0',
      }),
    ).toEqual({ platform: 'itch', version: '0.1.0', source: 'tag' });

    expect(
      resolvePlatformRelease({
        platform: 'itch',
        eventName: 'push',
        refType: 'tag',
        refName: 'itch-v1.2.3-rc.1',
      }),
    ).toEqual({ platform: 'itch', version: '1.2.3-rc.1', source: 'tag' });

    expect(
      resolvePlatformRelease({
        platform: 'vewd',
        eventName: 'push',
        refType: 'tag',
        refName: 'vewd-v0.2.0',
      }),
    ).toEqual({ platform: 'vewd', version: '0.2.0', source: 'tag' });

    expect(
      resolvePlatformRelease({
        platform: 'crazygames',
        eventName: 'push',
        refType: 'tag',
        refName: 'crazygames-v0.1.0',
      }),
    ).toEqual({ platform: 'crazygames', version: '0.1.0', source: 'tag' });

    expect(
      resolvePlatformRelease({
        platform: 'itch',
        eventName: 'push',
        refType: 'tag',
        refName: 'itch-v0.1.0-beta-1',
      }),
    ).toEqual({ platform: 'itch', version: '0.1.0-beta-1', source: 'tag' });
  });

  it('resolves manual workflow_dispatch with explicit version or pkgVersion+sha fallback', () => {
    expect(
      resolvePlatformRelease({
        platform: 'itch',
        eventName: 'workflow_dispatch',
        refType: 'branch',
        refName: 'main',
        inputVersion: ' 0.1.1 ',
        pkgVersion: '0.1.0',
        shortSha: 'abc1234',
      }),
    ).toEqual({ platform: 'itch', version: '0.1.1', source: 'manual-input' });

    expect(
      resolvePlatformRelease({
        platform: 'itch',
        eventName: 'workflow_dispatch',
        refType: 'branch',
        refName: 'main',
        inputVersion: '0.1.0-manual-4085d4d',
        pkgVersion: '0.1.0',
        shortSha: '4085d4d',
      }),
    ).toEqual({ platform: 'itch', version: '0.1.0-manual-4085d4d', source: 'manual-input' });

    expect(
      resolvePlatformRelease({
        platform: 'itch',
        eventName: 'workflow_dispatch',
        refType: 'branch',
        refName: 'main',
        inputVersion: '',
        pkgVersion: '0.1.0',
        shortSha: '4085d4d',
      }),
    ).toEqual({ platform: 'itch', version: '0.1.0-manual-4085d4d', source: 'manual-fallback' });
  });

  it('rejects malformed tags, mismatched platforms, non-tag pushes, and shell-injection inputs', () => {
    for (const badTag of [
      'itch-v',
      'itch-v0.1',
      'itch-v0.1.0..1',
      'itch-v0.1.0--1',
      'itch-v0.1.0-a-',
      'itch-v0.1.0-',
      'itch-v0.1.0;rm',
      'vewd-v0.1.0',
    ]) {
      expect(() =>
        resolvePlatformRelease({
          platform: 'itch',
          eventName: 'push',
          refType: 'tag',
          refName: badTag,
        }),
      ).toThrow(/Invalid itch release tag/);
    }

    for (const badInput of ['0.1.0; rm -rf /', 'v0.1.0', '0.1.0\nfoo=bar', '0.1.0..2', '0.1']) {
      expect(() =>
        resolvePlatformRelease({
          platform: 'itch',
          eventName: 'workflow_dispatch',
          refType: 'branch',
          refName: 'main',
          inputVersion: badInput,
          pkgVersion: '0.1.0',
          shortSha: 'abc1234',
        }),
      ).toThrow(/Invalid manual version/);
    }

    expect(() =>
      resolvePlatformRelease({
        platform: 'itch',
        eventName: 'push',
        refType: 'branch',
        refName: 'main',
      }),
    ).toThrow(/Expected a git tag push/);

    expect(() =>
      resolvePlatformRelease({
        platform: 'Bad_Platform',
        eventName: 'push',
        refType: 'tag',
        refName: 'Bad_Platform-v0.1.0',
      }),
    ).toThrow(/Invalid platform/);
  });

  it('writes single-line GITHUB_OUTPUT entries and rejects newline/CR injection', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mtf3d-release-'));
    try {
      const outFile = path.join(tmp, 'github_output');
      writeGitHubOutput(outFile, { version: '0.1.0' });
      expect(fs.readFileSync(outFile, 'utf8')).toBe('version=0.1.0\n');

      expect(() => writeGitHubOutput(outFile, { version: '0.1.0\nevil=1' })).toThrow(
        /Invalid GITHUB_OUTPUT/,
      );
      expect(() => writeGitHubOutput(outFile, { version: '0.1.0\r' })).toThrow(
        /Invalid GITHUB_OUTPUT/,
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('matches CLI entrypoint case-insensitively on win32 and strictly on linux', () => {
    expect(
      isMainEntry(
        'c:\\repo\\scripts\\resolve-platform-release.mjs',
        'C:\\repo\\scripts\\resolve-platform-release.mjs',
        'win32',
      ),
    ).toBe(true);
    expect(
      isMainEntry('/tmp/Resolve-Platform-Release.mjs', '/tmp/resolve-platform-release.mjs', 'linux'),
    ).toBe(false);
  });
});

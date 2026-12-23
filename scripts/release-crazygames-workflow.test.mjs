import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKFLOW_PATH = path.resolve(
  process.cwd(),
  '.github',
  'workflows',
  'release-crazygames.yml',
);

describe('.github/workflows/release-crazygames.yml', () => {
  it('exists and defines tag trigger crazygames-v*, manual dispatch, least-privilege permissions, and non-canceling concurrency', () => {
    const raw = fs.readFileSync(WORKFLOW_PATH, 'utf8');
    expect(raw).toMatch(/tags:\s*\['crazygames-v\*'\]/);
    expect(raw).toMatch(/workflow_dispatch:/);
    expect(raw).toMatch(/permissions:\s*\r?\n\s+contents:\s*read/);
    expect(raw).not.toMatch(/(contents|pages|id-token|deployments|packages):\s*write/);
    expect(raw).toMatch(/group:\s*'release-crazygames'/);
    expect(raw).toMatch(/cancel-in-progress:\s*false/);
  });

  it('verifies main ancestry, resolves crazygames release version, runs verify:crazygames, and uploads versioned dist-crazygames artifact', () => {
    const raw = fs.readFileSync(WORKFLOW_PATH, 'utf8');
    expect(raw).toContain('fetch-depth: 0');
    expect(raw).toContain('git merge-base --is-ancestor HEAD refs/remotes/origin/main');
    expect(raw).toContain(
      'node scripts/resolve-platform-release.mjs --platform crazygames',
    );
    expect(raw).toContain('npm run verify:crazygames');
    expect(raw).toContain('test -f dist-crazygames/index.html');
    expect(raw).toContain('actions/upload-artifact@v4');
    expect(raw).toContain(
      'name: match-the-figures-3d-crazygames-${{ steps.release.outputs.version }}',
    );
    expect(raw).toContain('path: dist-crazygames');
  });

  it('uses only official actions/* and never interpolates untrusted inputs directly inside run scripts', () => {
    const raw = fs.readFileSync(WORKFLOW_PATH, 'utf8');
    const usesLines = [...raw.matchAll(/uses:\s*([^\s]+)/g)].map((m) => m[1]);
    expect(usesLines.length).toBeGreaterThanOrEqual(3);
    expect(usesLines.every((action) => action.startsWith('actions/'))).toBe(true);
    expect(raw).toContain('INPUT_VERSION: ${{ inputs.version }}');
    expect(raw).toContain('RELEASE_VERSION: ${{ steps.release.outputs.version }}');

    // Verify no single-line unquoted run: scalar contains ": " (invalid YAML mapping syntax)
    // and no GitHub Actions expression (${{ ... }}) is interpolated inside any run: script
    const lines = raw.split(/\r?\n/);
    let runIndent = -1;
    for (const line of lines) {
      const indent = line.match(/^(\s*)/)[1].length;
      const trimmed = line.trim();
      if (runIndent >= 0) {
        if (trimmed && indent <= runIndent) {
          runIndent = -1;
        } else if (trimmed) {
          expect(line).not.toContain('${{');
        }
      }
      if (/^\s*run:\s*/.test(line)) {
        const inlineCmd = line.replace(/^\s*run:\s*/, '').trim();
        if (inlineCmd === '|' || inlineCmd === '>') {
          runIndent = indent;
        } else {
          expect(inlineCmd).not.toContain('${{');
          expect(inlineCmd).not.toContain(': ');
        }
      }
    }
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKFLOW_PATH = path.resolve(process.cwd(), '.github', 'workflows', 'deploy-itch.yml');

describe('.github/workflows/deploy-itch.yml', () => {
  it('exists and defines tag trigger itch-v*, manual dispatch, least-privilege permissions, and non-canceling concurrency', () => {
    const raw = fs.readFileSync(WORKFLOW_PATH, 'utf8');
    expect(raw).toMatch(/tags:\s*\['itch-v\*'\]/);
    expect(raw).toMatch(/workflow_dispatch:/);
    expect(raw).toMatch(/permissions:\s*\r?\n\s+contents:\s*read/);
    expect(raw).not.toMatch(/(pages|id-token|deployments|packages):\s*write/);
    expect(raw).toMatch(/group:\s*'deploy-itch'/);
    expect(raw).toMatch(/cancel-in-progress:\s*false/);
  });

  it('keeps BUTLER_API_KEY and itch-io environment strictly isolated to the deploy job', () => {
    const raw = fs.readFileSync(WORKFLOW_PATH, 'utf8');
    const [buildSection, deploySection] = raw.split(/\r?\n {2}deploy:\r?\n/);
    expect(buildSection).toBeDefined();
    expect(deploySection).toBeDefined();

    // Build job: no secrets, no itch-io environment, checks main ancestry, runs verify + pack-itch
    expect(buildSection).not.toContain('BUTLER_API_KEY');
    expect(buildSection).not.toContain('itch-io');
    expect(buildSection).toContain('fetch-depth: 0');
    expect(buildSection).toContain('git merge-base --is-ancestor HEAD refs/remotes/origin/main');
    expect(buildSection).toContain('node scripts/resolve-platform-release.mjs --platform itch');
    expect(buildSection).toContain('npm run verify');
    expect(buildSection).toContain('node scripts/pack-itch.mjs');
    expect(buildSection).toContain('actions/upload-artifact@v4');

    // Deploy job: isolated environment, secret guard, root index.html check, official broth butler push
    expect(deploySection).toContain('needs: build');
    expect(deploySection).toMatch(/name:\s*itch-io/);
    expect(deploySection).toContain('url: https://dmytroch.itch.io/match-the-figures-3d');
    expect(deploySection).toContain('actions/download-artifact@v4');
    expect(deploySection).toContain('test -f /tmp/itch-dist/index.html');
    expect(deploySection).toContain('BUTLER_API_KEY: ${{ secrets.BUTLER_API_KEY }}');
    expect(deploySection).toContain('[ -z "${BUTLER_API_KEY:-}" ]');
    expect(deploySection).toContain(
      'https://broth.itch.zone/butler/linux-amd64/LATEST/archive/default',
    );
    expect(deploySection).toContain(
      'butler push --userversion "$RELEASE_VERSION" /tmp/itch-dist dmytroch/match-the-figures-3d:html5',
    );
  });

  it('uses only official actions/* and never interpolates untrusted inputs directly inside run scripts', () => {
    const raw = fs.readFileSync(WORKFLOW_PATH, 'utf8');
    const usesLines = [...raw.matchAll(/uses:\s*([^\s]+)/g)].map((m) => m[1]);
    expect(usesLines.length).toBeGreaterThanOrEqual(4);
    expect(usesLines.every((action) => action.startsWith('actions/'))).toBe(true);
    expect(raw).toContain('INPUT_VERSION: ${{ inputs.version }}');
    expect(raw).toContain('RELEASE_VERSION: ${{ needs.build.outputs.version }}');

    // Verify no GitHub Actions expression (${{ ... }}) is interpolated inside any run: script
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
        }
      }
    }
  });
});

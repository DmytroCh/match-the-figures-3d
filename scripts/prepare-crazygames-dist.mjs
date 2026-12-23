import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CRAZYGAMES_EXCLUDED_PUBLIC_FILES = [
  'buymeacoffee-badge.png',
  'buymeacoffee-qr.jpg',
];

/**
 * Strips non-CrazyGames donation artwork from `dist-crazygames/` after
 * `vite build --mode crazygames` copies `public/` static files.
 */
export function stripCrazyGamesExcludedFiles(
  distDir = path.join(process.cwd(), 'dist-crazygames'),
) {
  const removed = [];
  for (const fileName of CRAZYGAMES_EXCLUDED_PUBLIC_FILES) {
    const targetPath = path.join(distDir, fileName);
    if (fs.existsSync(targetPath)) {
      fs.rmSync(targetPath, { force: true });
      removed.push(fileName);
    }
  }
  return removed;
}

function isMainModule() {
  if (!process.argv[1]) {
    return false;
  }
  const argPath = path.resolve(process.argv[1]);
  const modPath = path.resolve(fileURLToPath(import.meta.url));
  return process.platform === 'win32'
    ? argPath.toLowerCase() === modPath.toLowerCase()
    : argPath === modPath;
}

if (isMainModule()) {
  const removed = stripCrazyGamesExcludedFiles();
  console.log(
    removed.length > 0
      ? `Cleaned CrazyGames build folder (removed: ${removed.join(', ')})`
      : 'Cleaned CrazyGames build folder (no excluded files found)',
  );
}

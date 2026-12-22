import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLATFORM_RE = /^[a-z][a-z0-9-]*$/;
const VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+(?:[-.][0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?$/;
const SHORT_SHA_RE = /^[0-9a-f]{7,40}$/i;
const OUTPUT_KEY_RE = /^[A-Za-z_][A-Za-z0-9_-]*$/;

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

export function resolvePlatformRelease({
  platform,
  eventName,
  refType = '',
  refName = '',
  inputVersion = '',
  pkgVersion = '',
  shortSha = '',
}) {
  const normalizedPlatform = String(platform ?? '');
  if (!PLATFORM_RE.test(normalizedPlatform)) {
    throw new Error(`Invalid platform identifier: "${normalizedPlatform}"`);
  }

  if (eventName === 'push') {
    if (refType !== 'tag') {
      throw new Error(`Expected a git tag push for ${normalizedPlatform}, got refType="${String(refType)}"`);
    }
    const prefix = `${normalizedPlatform}-v`;
    const tagName = String(refName ?? '');
    if (!tagName.startsWith(prefix)) {
      throw new Error(`Invalid ${normalizedPlatform} release tag "${tagName}" (expected "${prefix}X.Y.Z")`);
    }
    const version = tagName.slice(prefix.length);
    if (!VERSION_RE.test(version)) {
      throw new Error(`Invalid ${normalizedPlatform} release tag "${tagName}" (invalid version "${version}")`);
    }
    return { platform: normalizedPlatform, version, source: 'tag' };
  }

  if (eventName === 'workflow_dispatch') {
    const trimmedInput = String(inputVersion ?? '').trim();
    if (trimmedInput.length > 0) {
      if (!VERSION_RE.test(trimmedInput)) {
        throw new Error(`Invalid manual version "${trimmedInput}" (expected "X.Y.Z" or "X.Y.Z-prerelease")`);
      }
      return { platform: normalizedPlatform, version: trimmedInput, source: 'manual-input' };
    }

    const baseVersion = String(pkgVersion ?? '').trim();
    if (!VERSION_RE.test(baseVersion)) {
      throw new Error(`Invalid package.json version "${baseVersion}" for manual fallback`);
    }
    const sha = String(shortSha ?? '').trim();
    if (!SHORT_SHA_RE.test(sha)) {
      throw new Error(`Invalid commit SHA "${sha}" for manual fallback`);
    }
    return {
      platform: normalizedPlatform,
      version: `${baseVersion}-manual-${sha.slice(0, 7).toLowerCase()}`,
      source: 'manual-fallback',
    };
  }

  throw new Error(`Unsupported GitHub Actions event "${String(eventName)}" for ${normalizedPlatform} release`);
}

export function writeGitHubOutput(outputPath, values) {
  const lines = [];
  for (const [key, rawValue] of Object.entries(values)) {
    const value = String(rawValue ?? '');
    if (!OUTPUT_KEY_RE.test(key)) {
      throw new Error(`Invalid GITHUB_OUTPUT key: "${key}"`);
    }
    if (value.includes('\n') || value.includes('\r')) {
      throw new Error(`Invalid GITHUB_OUTPUT value for "${key}": must be single-line`);
    }
    lines.push(`${key}=${value}\n`);
  }
  fs.appendFileSync(outputPath, lines.join(''), 'utf8');
}

function parsePlatformArg(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--platform' && i + 1 < argv.length) {
      return argv[i + 1];
    }
  }
  throw new Error('Missing required argument: --platform <name>');
}

if (isMainEntry(process.argv[1], fileURLToPath(import.meta.url))) {
  const platform = parsePlatformArg(process.argv.slice(2));
  const pkgPath = path.resolve(process.cwd(), 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

  const resolved = resolvePlatformRelease({
    platform,
    eventName: process.env.GITHUB_EVENT_NAME,
    refType: process.env.GITHUB_REF_TYPE,
    refName: process.env.GITHUB_REF_NAME,
    inputVersion: process.env.INPUT_VERSION,
    pkgVersion: pkg.version,
    shortSha: process.env.GITHUB_SHA,
  });

  if (process.env.GITHUB_OUTPUT) {
    writeGitHubOutput(process.env.GITHUB_OUTPUT, { version: resolved.version });
  }
  console.log(`Resolved ${resolved.platform} release version: ${resolved.version} (${resolved.source})`);
}

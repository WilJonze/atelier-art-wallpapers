import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const projectRoot = process.cwd();
const bundledPath = path.join(projectRoot, 'node_modules/expo/bundledNativeModules.json');

if (!fs.existsSync(bundledPath)) {
  console.error('Could not find node_modules/expo/bundledNativeModules.json');
  process.exit(1);
}

const bundled = JSON.parse(fs.readFileSync(bundledPath, 'utf8'));

function parseSemver(raw) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(raw.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function compareSemver(a, b) {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}

function satisfiesRange(installedRaw, rangeRaw) {
  const range = String(rangeRaw).trim();
  if (range === '*' || range === 'latest') return true;

  const installed = parseSemver(installedRaw);
  if (!installed) return false;

  if (range.startsWith('~')) {
    const base = parseSemver(range.slice(1));
    if (!base) return false;
    return (
      installed.major === base.major &&
      installed.minor === base.minor &&
      installed.patch >= base.patch
    );
  }

  if (range.startsWith('^')) {
    const base = parseSemver(range.slice(1));
    if (!base) return false;
    if (compareSemver(installed, base) < 0) return false;
    if (base.major > 0) return installed.major === base.major;
    if (base.minor > 0) return installed.major === 0 && installed.minor === base.minor;
    return installed.major === 0 && installed.minor === 0 && installed.patch === base.patch;
  }

  if (range.startsWith('>=')) {
    const base = parseSemver(range.slice(2));
    return base ? compareSemver(installed, base) >= 0 : false;
  }

  const exact = parseSemver(range);
  if (!exact) return installedRaw === range;
  return compareSemver(installed, exact) === 0;
}

const mismatches = [];
let checkedPackages = 0;

for (const [pkg, expectedRange] of Object.entries(bundled)) {
  const pkgJsonPath = path.join(projectRoot, 'node_modules', pkg, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) continue;

  checkedPackages += 1;
  const installedVersion = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8')).version;
  if (!satisfiesRange(installedVersion, expectedRange)) {
    mismatches.push({ pkg, installedVersion, expectedRange });
  }
}

if (mismatches.length > 0) {
  console.error(
    `✖ found ${mismatches.length} installed native package(s) out of sync with Expo bundledNativeModules.json:`
  );
  for (const { pkg, installedVersion, expectedRange } of mismatches) {
    console.error(
      `  ${pkg}: installed ${installedVersion}, expected ${expectedRange} (run \`npx expo install ${pkg}\`)`
    );
  }
  process.exit(1);
}

console.log(
  `✔ all ${checkedPackages} installed Expo native packages match bundledNativeModules.json`
);

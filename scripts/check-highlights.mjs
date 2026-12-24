import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const curatedPath = path.join(
  process.cwd(),
  'src/packages/catalog/lib/curated.ts'
);
const source = fs.readFileSync(curatedPath, 'utf8');

const entryRegex =
  /id:\s*'([^']+)'[\s\S]*?imageUrl:\s*'([^']+)'[\s\S]*?thumbnailUrl:\s*'([^']+)'/g;

const entries = [...source.matchAll(entryRegex)].map((match) => ({
  id: match[1],
  imageUrl: match[2],
  thumbnailUrl: match[3],
}));

if (entries.length === 0) {
  console.error('✖ No Curated Highlights found in src/packages/catalog/lib/curated.ts');
  process.exit(1);
}

async function checkUrl(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(url, {
      method: 'GET',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    await response.body?.cancel();
    return { ok: response.ok, status: response.status };
  } catch (error) {
    return {
      ok: false,
      status: error instanceof Error ? error.message : 'fetch failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

let failures = 0;

for (const entry of entries) {
  const [highRes, thumb] = await Promise.all([
    checkUrl(entry.imageUrl),
    checkUrl(entry.thumbnailUrl),
  ]);
  const passed = highRes.ok && thumb.ok;
  const icon = passed ? '✔' : '✖';
  console.log(
    `${icon} ${entry.id.padEnd(12)} imageUrl=${highRes.status}  thumbnailUrl=${thumb.status}`
  );
  if (!passed) {
    failures += 1;
  }
}

if (failures > 0) {
  console.error(`\n✖ ${failures} Curated Highlight(s) failed live URL verification.`);
  process.exit(1);
}

console.log(`\n✔ All ${entries.length} Curated Highlights returned HTTP 200.`);

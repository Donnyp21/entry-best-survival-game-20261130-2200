// Emberfall Vale — the hand-in program (Node 22, standard library only).
// It copies game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored make.fun
// library. Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for
// /output:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, lstatSync, mkdirSync, openSync, closeSync, readSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the
// bytes; the others refuse an entry the scorer would refuse — more than 4
// screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of
// game files in all, or a path under game/ over 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`dossier written: ${join(out, 'dossier.json')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  for (const line of refusals(out)) console.error(`  ${line}`);
  process.exitCode = 1;
}

// Every refusal buildDossier could make of this output, one line each, so a
// local run names the problem instead of stopping at the first one.
function refusals(dir: string): string[] {
  const found: string[] = [];
  const gameDir = join(dir, 'game');
  const shotsDir = join(dir, 'screenshots');

  const entries: { path: string; bytes: number; dir: boolean }[] = [];
  const walk = (base: string, rel: string) => {
    let listing;
    try {
      listing = readdirSync(rel === '' ? base : join(base, rel), { withFileTypes: true });
    } catch {
      found.push(`dossier: game/${rel === '' ? '' : rel + '/'} cannot be read`);
      return;
    }
    for (const e of listing) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      if (Buffer.byteLength(path) > GAME_PATH_MAX_BYTES) {
        found.push(`dossier cap: game/${path} is a path of ${Buffer.byteLength(path)} bytes (max ${GAME_PATH_MAX_BYTES})`);
      }
      const full = join(base, path);
      const st = lstatSync(full);
      if (st.isDirectory()) { entries.push({ path, bytes: 0, dir: true }); walk(base, path); }
      else if (st.isFile()) entries.push({ path, bytes: st.size, dir: false });
      else found.push(`dossier: game/${path} is a symbolic link or special file`);
    }
  };
  if (!existsSync(gameDir)) found.push('dossier: game/ is missing');
  else {
    walk(gameDir, '');
    if (entries.length > caps.game_max_files) {
      found.push(`dossier cap: game/ has ${entries.length} files and directories (max ${caps.game_max_files})`);
    }
    const total = entries.reduce((sum, e) => sum + e.bytes, 0);
    if (total > caps.game_max_bytes) found.push(`dossier cap: game/ comes to ${total} bytes (max ${caps.game_max_bytes})`);
    const index = entries.find((e) => e.path === 'index.html');
    if (!index) found.push('dossier: game/index.html is missing');
    else if (index.bytes > INDEX_HTML_MAX_BYTES) {
      found.push(`dossier cap: game/index.html is ${index.bytes} bytes (max ${INDEX_HTML_MAX_BYTES})`);
    }
  }

  if (!existsSync(shotsDir)) found.push('dossier: screenshots/ is missing');
  else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image');
    if (shots.length > Math.min(caps.screenshots.max, DOSSIER_MAX_IMAGES)) {
      found.push(`dossier cap: screenshots/ has ${shots.length} files (max ${caps.screenshots.max})`);
    }
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      }
      const full = join(shotsDir, name);
      const bytes = lstatSync(full).size;
      if (bytes > Math.min(caps.screenshots.max_bytes, DOSSIER_MAX_BYTES)) {
        found.push(`dossier cap: screenshots/${name} is ${bytes} bytes (max ${caps.screenshots.max_bytes})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(full, 'r');
      try { readSync(fd, head, 0, 8, 0); } finally { closeSync(fd); }
      if (!head.equals(pngMagic) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
      }
    }
  }
  return found;
}

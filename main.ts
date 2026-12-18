// The Gilded Menagerie — hand-in program (Node 22, standard library only).
//
// The game is the game/ folder beside this file: plain static files a desktop
// browser plays offline. This program copies game/ and screenshots/ into the
// output directory and writes dossier.json there with buildDossier from the
// vendored make.fun library, so the judge reads exactly the screenshots and
// source that ship in this repository.
//
// The output directory is a mount point in the grader, so it is never removed:
// only the named entries this program owns (game/, screenshots/,
// dossier.json) are cleared inside it, and a read-only copy left by an
// earlier run is made writable before it is removed. Both grader runs
// therefore exit 0 and write identical bytes.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: the dossier text budget, at most 4 screenshots of
// 256 KiB, and the game/ tree limits that share the output directory's own
// entry and size caps.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Make a file or tree writable so it can be removed, ignoring anything gone. */
function makeWritable(path: string): void {
  let stats;
  try {
    stats = lstatSync(path);
  } catch {
    return;
  }
  try {
    chmodSync(path, stats.isDirectory() ? 0o755 : 0o644);
  } catch {
    // removal below will surface any real problem
  }
  if (stats.isDirectory()) {
    for (const entry of readdirSync(path)) makeWritable(join(path, entry));
  }
}

/** Clear one named entry inside the output directory — never the directory itself. */
function clearEntry(name: string): void {
  const target = join(out, name);
  if (!existsSync(target)) return;
  makeWritable(target);
  rmSync(target, { recursive: true, force: true });
}

/**
 * Pre-flight the screenshots before handing in: the gate wants 3 or 4 whole
 * JPEG/PNG images of at most 256 KiB, so a stray file or an oversized
 * capture fails here, in the open, instead of in the grader.
 */
function checkScreenshots(dir: string): string[] {
  if (!existsSync(dir)) throw new Error('screenshots/ is missing beside main.ts');
  const names = readdirSync(dir)
    .filter((name) => !name.startsWith('.') && lstatSync(join(dir, name)).isFile())
    .sort();
  if (names.length < 3 || names.length > caps.screenshots.max) {
    throw new Error(`screenshots/ holds ${names.length} images; the gate wants 3 or 4`);
  }
  for (const name of names) {
    const path = join(dir, name);
    const { size } = statSync(path);
    if (size > caps.screenshots.max_bytes) {
      throw new Error(`screenshots/${name} is ${size} bytes; the cap is ${caps.screenshots.max_bytes}`);
    }
    const head = readFileSync(path).subarray(0, 8);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    const isPng = head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (!isJpeg && !isPng) throw new Error(`screenshots/${name} is neither a JPEG nor a PNG`);
  }
  return names;
}

/** Count files and bytes under a directory, for the hand-in summary. */
function treeSize(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = treeSize(path);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      files += 1;
      bytes += statSync(path).size;
    }
  }
  return { files, bytes };
}

const screenshots = checkScreenshots(join(here, 'screenshots'));

mkdirSync(out, { recursive: true });
clearEntry('game');
clearEntry('screenshots');
clearEntry('dossier.json');

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

const dossier = buildDossier(out, caps);
writeFileSync(join(out, 'dossier.json'), dossier);

const game = treeSize(join(out, 'game'));
console.log(
  `The Gilded Menagerie handed in: game/ (${game.files} files, ${game.bytes} bytes), ` +
  `${screenshots.length} screenshots (${screenshots.join(', ')}), ` +
  `dossier.json (${Buffer.byteLength(dossier)} bytes) -> ${out}`,
);

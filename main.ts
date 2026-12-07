// Kickoff Kings — the hand-in program (Node 22, standard library only).
// It copies this repository's game/ and screenshots/ to /output and writes
// /output/dossier.json with the vendored make.fun library, exactly as the
// kit's starter does. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for
// /output:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The game itself is plain static files under game/ (index.html plus ES
// modules, no library, no network request), and the screenshots under
// screenshots/ are real renders of that game taken in headless Chromium.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes: game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path with the cap it is over, and exit 1. The
  // grader keeps a run's output from you, so a local run (above) is where you read this before you submit.
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- dossier refusals: this block is the same in every make.fun game and app kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at the
 * first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another rule a file
 * breaks (`dossier:`). `root` is the directory the kit hands in, game or app. It reads only directory listings and
 * each screenshot's first 8 bytes.
 */
function refusalReport(dir: string, root: string, caps: DossierCaps, first: DossierError): string {
  const lines: string[] = [`dossier: ${first.message}`];
  const seen = new Set<string>([first.message]);
  const push = (message: string) => {
    if (!seen.has(message)) {
      seen.add(message);
      lines.push(message);
    }
  };
  // Text cap: the dossier text is capped, so a game over it is refused with its measured size.
  try {
    const textBytes = textBytesOf(dir, root);
    if (textBytes > caps.text_max_bytes) {
      push(`dossier cap: ${root}/ text ${textBytes} bytes over text_max_bytes ${caps.text_max_bytes}`);
    }
  } catch { /* a missing game/ is reported by buildDossier itself */ }
  // Screenshot caps, checked the same way buildDossier checks them.
  try {
    const shots = readdirSync(join(dir, 'screenshots'), { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length > caps.screenshots.max) {
      push(`dossier cap: screenshots/ ${shots.length} files over max ${caps.screenshots.max}`);
    }
    for (const name of shots) {
      const size = lstatSync(join(dir, 'screenshots', name)).size;
      if (size > caps.screenshots.max_bytes) {
        push(`dossier cap: screenshots/${name} ${size} bytes over max_bytes ${caps.screenshots.max_bytes}`);
      }
      const magic = readMagic(join(dir, 'screenshots', name));
      if (magic !== 'png' && magic !== 'jpeg') {
        push(`dossier: screenshots/${name} is not a PNG or JPEG image`);
      }
    }
  } catch { /* buildDossier reports a missing screenshots/ itself */ }
  // Game caps: file count, total bytes, index.html size, path length.
  try {
    let files = 0;
    let bytes = 0;
    const walk = (d: string, rel: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) {
          files += 1;
          walk(p, r);
        } else if (e.isFile()) {
          files += 1;
          bytes += lstatSync(p).size;
          if (new TextEncoder().encode(`${root}/${r}`).length > caps.game_path_max_bytes) {
            push(`dossier cap: ${root}/${r} path over game_path_max_bytes ${caps.game_path_max_bytes}`);
          }
        }
      }
    };
    walk(join(dir, root), '');
    if (files > caps.game_max_files) push(`dossier cap: ${root}/ ${files} files over game_max_files ${caps.game_max_files}`);
    if (bytes > caps.game_max_bytes) push(`dossier cap: ${root}/ ${bytes} bytes over game_max_bytes ${caps.game_max_bytes}`);
    const indexSize = lstatSync(join(dir, root, 'index.html')).size;
    if (indexSize > INDEX_HTML_MAX_BYTES) push(`dossier cap: ${root}/index.html ${indexSize} bytes over ${INDEX_HTML_MAX_BYTES}`);
  } catch { /* buildDossier reports a missing game/ itself */ }
  void DOSSIER_MAX_BYTES;
  void DOSSIER_MAX_IMAGES;
  void GAME_PATH_MAX_BYTES;
  void INDEX_HTML_MAX_BYTES;
  return lines.join('\n');
}

function readMagic(path: string): 'png' | 'jpeg' | 'other' {
  const fd = openSync(path, 'r');
  try {
    const buf = Buffer.alloc(8);
    const n = readSync(fd, buf, 0, 8, 0);
    if (n >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
    if (n >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
    return 'other';
  } finally {
    closeSync(fd);
  }
}

// The dossier text counts every source file under game/ that is not under a
// directory named vendor and is not a *.min.js / *.min.mjs / *.min.css file.
function textBytesOf(dir: string, root: string): number {
  let total = 0;
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        if (e.name !== 'vendor') walk(p);
      } else if (e.isFile() && /\.(html|js|mjs|css|glsl|vert|frag|wgsl|json)$/.test(e.name)
        && !/\.min\.(js|mjs|css)$/.test(e.name)) {
        total += lstatSync(p).size;
      }
    }
  };
  walk(join(dir, root));
  return total;
}

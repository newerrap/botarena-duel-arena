// main.ts — BotArena's bounty entry builder.
// Node 22+ (standard library only, no deps). Run as `node main.ts` or
// `MAKEFUN_OUTPUT_DIR=/some/dir node main.ts`.
//
// What it does:
//   1. Resolves the output directory: process.env.MAKEFUN_OUTPUT_DIR, else '/output'.
//   2. Copies ./game and ./screenshots beside it, into <outputDir>/game and
//      <outputDir>/screenshots (overwriting any previous copies there).
//   3. Calls buildDossier(outputDir, caps) from vendor/makefun-game.ts and writes the
//      result to <outputDir>/dossier.json.
//   4. chmods files 0644 and directories 0755 under the output directory.
//
// vendor/makefun-game.ts is not modified; its exports are used as-is.

import { mkdirSync, rmSync, cpSync, writeFileSync, chmodSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Recursively chmod: 0755 for directories, 0644 for files. */
function chmodTree(dir: string): void {
  if (!existsSync(dir)) return;
  const st = statSync(dir);
  if (st.isDirectory()) {
    chmodSync(dir, 0o755);
    for (const entry of readdirSync(dir)) {
      chmodTree(join(dir, entry));
    }
  } else if (st.isFile()) {
    chmodSync(dir, 0o644);
  }
}

function copyInto(srcRelName: string, destDir: string): void {
  const src = join(__dirname, srcRelName);
  if (!existsSync(src)) {
    throw new Error(`main.ts: expected ./${srcRelName} beside main.ts, found none`);
  }
  rmSync(destDir, { recursive: true, force: true });
  mkdirSync(destDir, { recursive: true });
  cpSync(src, destDir, { recursive: true });
}

function main(): void {
  console.log(`main.ts: output directory is ${outputDir}`);

  mkdirSync(outputDir, { recursive: true });

  const gameDest = join(outputDir, 'game');
  const shotsDest = join(outputDir, 'screenshots');

  copyInto('game', gameDest);
  console.log(`main.ts: copied ./game -> ${gameDest}`);

  copyInto('screenshots', shotsDest);
  console.log(`main.ts: copied ./screenshots -> ${shotsDest}`);

  let dossierBytes: Uint8Array;
  try {
    dossierBytes = buildDossier(outputDir, CAPS);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: buildDossier refused: ${err.message}`);
      if ((err as any).limit) console.error(`main.ts: refusing cap: ${(err as any).limit}`);
      chmodTree(outputDir);
      process.exitCode = 1;
      return;
    }
    throw err;
  }

  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, dossierBytes);
  console.log(`main.ts: wrote ${dossierPath} (${dossierBytes.length} bytes)`);

  chmodTree(outputDir);
  console.log('main.ts: chmod applied (dirs 0755, files 0644)');
  console.log('main.ts: done.');
}

main();

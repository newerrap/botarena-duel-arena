// main.ts — BotArena's bounty entry builder.
// Node 22+ (standard library only, no deps). Run as `node main.ts` or
// `MAKEFUN_OUTPUT_DIR=/some/dir node main.ts`.
//
// What it does:
//   1. Resolves the output directory: process.env.MAKEFUN_OUTPUT_DIR, else '/output'.
//   2. Copies ./game and ./screenshots beside it, into <outputDir>/game and
//      <outputDir>/screenshots (cpSync merges/overwrites existing files there).
//   3. Calls buildDossier(outputDir, caps) from vendor/makefun-game.ts and writes the
//      result to <outputDir>/dossier.json.
//
// No rmSync and no chmod are used: /output is a mount, and removing or chmodding
// there can fail with EPERM. cpSync recursively copies with modes preserved, so
// there is nothing left to fix up afterward.
//
// vendor/makefun-game.ts is not modified; its exports are used as-is.

import { mkdirSync, cpSync, writeFileSync } from 'node:fs';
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

function main(): void {
  console.log(`main.ts: output directory is ${outputDir}`);

  mkdirSync(outputDir, { recursive: true });

  const gameSrc = join(__dirname, 'game');
  const gameDest = join(outputDir, 'game');
  cpSync(gameSrc, gameDest, { recursive: true });
  console.log(`main.ts: copied ./game -> ${gameDest}`);

  const shotsDest = join(outputDir, 'screenshots');
  mkdirSync(shotsDest, { recursive: true });
  const shotsSrc = join(__dirname, 'screenshots');
  cpSync(shotsSrc, shotsDest, { recursive: true });
  console.log(`main.ts: copied ./screenshots -> ${shotsDest}`);

  let dossierBytes: Uint8Array;
  try {
    dossierBytes = buildDossier(outputDir, CAPS);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: buildDossier refused: ${err.message}`);
      if ((err as any).limit) console.error(`main.ts: refusing cap: ${(err as any).limit}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }

  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, dossierBytes);
  console.log(`main.ts: wrote ${dossierPath} (${dossierBytes.length} bytes)`);

  console.log('main.ts: done.');
}

main();

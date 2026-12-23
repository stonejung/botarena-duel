// BotArena entry packager (Node 22, standard library only).
// Copies the static app in game/ and the four screenshots in screenshots/ to the
// output directory (MAKEFUN_OUTPUT_DIR, else /output), then writes dossier.json
// with the vendored make.fun game library, unchanged, so the gate rebuilds the
// exact same bytes. The app itself is plain HTML/CSS/ES modules: serve game/
// with any static HTTP server and open index.html — no build step, no network.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";

const repoRoot = fileURLToPath(new URL(".", import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntryTree(name: string): void {
  const source = join(repoRoot, name);
  if (!existsSync(source)) {
    throw new Error(`BotArena entry is missing ${name}/ beside main.ts`);
  }
  cpSync(source, join(outputDir, name), { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
copyEntryTree("game");
copyEntryTree("screenshots");
console.log(`BotArena: copied game/ and screenshots/ to ${outputDir}`);

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, "dossier.json"), dossier);
  console.log(`BotArena dossier written to ${join(outputDir, "dossier.json")}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`BotArena dossier refused: ${err.message}`);
    console.error("Check game/ file count and size, and that screenshots/ holds 3-4 images, each at most 256 KiB.");
    process.exitCode = 1;
  } else {
    throw err;
  }
}

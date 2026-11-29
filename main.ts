// Token launch radar: entrypoint.
//
// Reads the sealed snapshot, builds the ranked board, writes the dashboard's
// data, copies the dashboard and screenshots, and writes the dossier with
// the kit's vendored library. Standard library only, no network, and fully
// deterministic: two runs over the same snapshot write the same bytes.
//
//   node main.ts --input <snapshot.json>
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
//
// In the grader the input is /input/snapshot.json and the output is
// /output; both are the defaults when the flags are left out.

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-board.ts";
import { buildBoard, checkBoard } from "./lib/model.ts";
import type { SnapFile } from "./lib/model.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

function flagValue(argv: string[], name: string): string | null {
  const index = argv.indexOf(name);
  if (index === -1 || index + 1 >= argv.length) return null;
  return argv[index + 1];
}

function fail(message: string): never {
  console.error(`token radar: ${message}`);
  process.exit(1);
}

function main(): void {
  const argv = process.argv.slice(2);
  const inputPath = resolve(flagValue(argv, "--input") ?? "/input/snapshot.json");
  const outDir = resolve(
    process.env.MAKEFUN_OUTPUT_DIR ?? flagValue(argv, "--output") ?? "/output",
  );
  if (!existsSync(inputPath)) fail(`snapshot not found: ${inputPath}`);

  const snapshot = JSON.parse(readFileSync(inputPath, "utf8")) as SnapFile;
  if (!Array.isArray(snapshot.protocols) || !Array.isArray(snapshot.watchlist)) {
    fail("snapshot is missing its protocols or watchlist arrays");
  }

  const built = buildBoard(snapshot);
  const problems = checkBoard(built.rows, snapshot.watchlist);
  if (problems.length > 0) {
    fail(`board failed its own checks:\n- ${problems.slice(0, 10).join("\n- ")}`);
  }

  mkdirSync(outDir, { recursive: true });
  mkdirSync(join(outDir, "dashboard"), { recursive: true });
  mkdirSync(join(outDir, "screenshots"), { recursive: true });

  // The board: the gate reads rows, and the dashboard reads the same file's
  // shape from data.js. Extra keys are allowed, so the model breakdown and
  // the live-token list travel with it.
  const boardDoc = {
    as_of: built.meta.as_of,
    floor_usd: built.meta.floor_usd,
    counts: {
      protocols: built.meta.total_protocols,
      watchlist: built.meta.watchlist_count,
      rows: built.meta.rankable_count,
      live: built.meta.live_count,
    },
    rows: built.rows,
  };
  writeFileSync(join(outDir, "board.json"), JSON.stringify(boardDoc, null, 2) + "\n", "utf8");

  // The dashboard's data, as a script the page loads. It carries the same
  // rows, the live-token list, and the counts the header shows. The page
  // recomputes each row's implied value from the snapshot figures it
  // carries, and says whether it matches the board.
  const dataDoc = {
    meta: built.meta,
    rows: built.rows,
    live: built.live,
  };
  const dataJs =
    "window.TOKEN_RADAR = " + JSON.stringify(dataDoc) + ";\n";
  writeFileSync(join(outDir, "data.js"), dataJs, "utf8");

  // The dashboard and its screenshots, copied as they stand.
  cpSync(join(HERE, "dashboard"), join(outDir, "dashboard"), { recursive: true });
  cpSync(join(HERE, "screenshots"), join(outDir, "screenshots"), { recursive: true });

  // The dossier, byte for byte what the vendored library writes from the
  // dashboard and screenshots in this output directory.
  const dossier = buildDossier(outDir, { text_max_bytes: 65536 });
  writeFileSync(join(outDir, "dossier.json"), dossier);

  console.log(
    `token radar: ${built.meta.total_protocols} protocols, ` +
      `${built.meta.watchlist_count} on the watchlist, ` +
      `${built.meta.rankable_count} rows scored (${built.meta.live_count} live set aside)`,
  );
  console.log(
    `token radar: wrote ${join(outDir, "board.json")}, ${join(outDir, "data.js")}, ` +
      `${join(outDir, "dashboard")}, ${join(outDir, "screenshots")} and ${join(outDir, "dossier.json")}`,
  );
}

main();

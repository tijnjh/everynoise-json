// Mirrors data/ into data-min/ with every json file minified. Only writes files that changed and
// removes ones whose source is gone, so it's cheap to run after small changes (the hourly job does).
//
// data/artist-mappings is left out: noisedex reads it from data/ on main, since it changes hourly.

import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const dataDir = path.join(root, "data");
const minifiedDataDir = path.join(root, "data-min");
const skipped = new Set([path.join(dataDir, "artist-mappings")]);
const concurrency = 64;

let written = 0;
let unchanged = 0;
let removed = 0;

async function readdirOrEmpty(directory: string) {
  return readdir(directory, { withFileTypes: true }).catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  });
}

async function mirror(source: string, destination: string) {
  await mkdir(destination, { recursive: true });
  const entries = (await readdirOrEmpty(source)).filter(
    (entry) => !skipped.has(path.join(source, entry.name)),
  );
  const names = new Set(entries.map((entry) => entry.name));

  // whatever is in data-min but no longer in data
  for (const existing of await readdirOrEmpty(destination)) {
    if (names.has(existing.name)) continue;
    await rm(path.join(destination, existing.name), { recursive: true, force: true });
    removed++;
  }

  const files = entries.filter((entry) => entry.isFile());
  for (let i = 0; i < files.length; i += concurrency) {
    await Promise.all(
      files.slice(i, i + concurrency).map(async ({ name }) => {
        const contents = await readFile(path.join(source, name));
        const output = name.endsWith(".json")
          ? Buffer.from(JSON.stringify(JSON.parse(contents.toString("utf8"))) + "\n")
          : contents;
        const target = path.join(destination, name);
        const current = await readFile(target).catch(() => undefined);
        if (current?.equals(output)) {
          unchanged++;
          return;
        }
        await writeFile(target, output);
        written++;
      }),
    );
  }

  for (const entry of entries) {
    if (entry.isDirectory()) await mirror(path.join(source, entry.name), path.join(destination, entry.name));
  }
}

await mirror(dataDir, minifiedDataDir);
console.log(
  `data-min: wrote ${written} files, ${unchanged} already up to date, removed ${removed} stale entries`,
);

// Gives every artist on the saved genre pages both ids: `spotifyId` (what everynoise uses, this
// replaces the old `id` field) and `itunesId`, from data/artist-mappings/per-genre/<slug>.json.
// `itunesId` is null when itunes had no match or the artist hasn't been looked up yet.
//
// No requests. Rerun after `pnpm map:artists` to pick up new matches. Files are only written when
// they change.

import { readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const genresDir = path.join(root, "data/genres");
const perGenreDir = path.join(root, "data/artist-mappings/per-genre");

interface PageArtist {
  id?: string;
  spotifyId?: string;
  itunesId?: number | null;
  [key: string]: unknown;
}

const files = (await readdir(genresDir)).filter((file) => file.endsWith(".json")).sort();
let updated = 0;
let artists = 0;
let matched = 0;

for (const file of files) {
  const destination = path.join(genresDir, file);
  const original = await readFile(destination, "utf8");
  const page = JSON.parse(original) as { artists?: PageArtist[] };

  const mappings: Record<string, number> = JSON.parse(
    await readFile(path.join(perGenreDir, file), "utf8").catch((error) => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "{}";
      throw error;
    }),
  );

  page.artists = (page.artists ?? []).map(({ id, spotifyId, itunesId: _, ...artist }) => {
    const spotify = spotifyId ?? id;
    const itunesId = (spotify && mappings[spotify]) || null;
    artists++;
    if (itunesId) matched++;
    return { ...artist, spotifyId: spotify, itunesId };
  });

  const contents = JSON.stringify(page, null, 2);
  if (contents === original) continue;
  await writeFile(`${destination}.tmp`, contents);
  await rename(`${destination}.tmp`, destination);
  updated++;
}

console.log(
  `Updated ${updated} of ${files.length} genre pages; ${matched} of ${artists} artist entries have an itunes id`,
);

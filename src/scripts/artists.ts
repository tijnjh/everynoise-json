// Builds data/artists/<spotify id>.json from the saved genre pages. No requests.
//
// Each artist file is the artist as it appears on the first genre page it's on (in genres.json
// order), including `spotifyId` and `itunesId` once `pnpm map:genre-pages` has run, plus
// `genres`: every genre the artist is in, as the full homepage genre object from genres.json
// (name, color, preview, ...), so it can be shown as a genre chip without another fetch.
//
// Rebuilt from scratch every run, so it's safe to rerun. Files are only written when they change.

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import genres from "../../data/genres.json" with { type: "json" };
import { genreNameToSlug } from "../utils.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const genresDir = path.join(root, "data/genres");
const artistsDir = path.join(root, "data/artists");

type HomepageGenre = (typeof genres)[number];
interface PageArtist {
  spotifyId?: string;
  /** Older genre pages, before `pnpm map:genre-pages` ran on them. */
  id?: string;
  [key: string]: unknown;
}

const artists = new Map<string, { artist: PageArtist; genres: HomepageGenre[] }>();
let missingPages = 0;

for (const genre of genres) {
  const slug = genreNameToSlug(genre.genreName);
  let page: { artists?: PageArtist[] };
  try {
    page = JSON.parse(await readFile(path.join(genresDir, `${slug}.json`), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    missingPages++;
    continue;
  }

  for (const artist of page.artists ?? []) {
    const id = artist.spotifyId ?? artist.id;
    if (!id || !/^[a-zA-Z0-9]{22}$/.test(id)) continue;
    const entry = artists.get(id) ?? { artist, genres: [] };
    if (!entry.genres.includes(genre)) entry.genres.push(genre);
    artists.set(id, entry);
  }
}

console.log(
  `Read ${genres.length - missingPages} genre pages (${missingPages} missing), found ${artists.size} artists`,
);

await mkdir(artistsDir, { recursive: true });
let written = 0;
let unchanged = 0;

const entries = [...artists];
const concurrency = 64;
for (let i = 0; i < entries.length; i += concurrency) {
  await Promise.all(
    entries.slice(i, i + concurrency).map(async ([id, { artist, genres }]) => {
      const file = path.join(artistsDir, `${id}.json`);
      const contents = JSON.stringify({ ...artist, genres }, null, 2);
      if ((await readFile(file, "utf8").catch(() => undefined)) === contents) {
        unchanged++;
        return;
      }
      await writeFile(`${file}.tmp`, contents);
      await rename(`${file}.tmp`, file);
      if (++written % 10_000 === 0) console.log(`${written} artist files written...`);
    }),
  );
}

console.log(`Wrote ${written} artist files, ${unchanged} already up to date`);

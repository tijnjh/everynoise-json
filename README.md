# everynoise-json

[Every Noise at Once](https://everynoise.com) as JSON: every genre, every genre page, every artist on them, and a mapping from those artists to iTunes.

- `data/` is pretty-printed, edit and diff this one.
- `data-min/` is a minified copy of `data/`, this is what gets served (through jsDelivr, pinned to a commit).

## Data

| Path | What |
| --- | --- |
| `data/genres.json` | Every genre on the everynoise homepage: name, map position, color, font size, preview track, link. |
| `data/genres/<slug>.json` | One genre page: the homepage fields above, plus `artists` (each with `spotifyId` and `itunesId`), `links` and `relatedGenres`. |
| `data/artists/<spotifyId>.json` | One artist: as they appear on their first genre page (`spotifyId`, `itunesId`, color, preview, ...), plus `genres`, every genre they're in as a full homepage genre object (same shape as the entries in `genres.json`). |
| `data/artist-mappings/` | Spotify artist id to iTunes artist id, see [its README](data/artist-mappings/README.md). Updated hourly by an automated job. |

A slug is the genre name lowercased with everything except `a-z0-9` removed (`genreNameToSlug` in `src/utils.ts`), so `"21st century classical"` is `21stcenturyclassical`.

`itunesId` is `null` both when iTunes had no artist with that exact name and when the artist hasn't been looked up yet.

## Scripts

Run them in this order. Each step only reads what the steps before it wrote, so after changing something you only have to run from that step on. All of them can be stopped and rerun.

| # | Command | Reads | Writes | Requests |
| --- | --- | --- | --- | --- |
| 1 | `pnpm pregenerate:genres` | everynoise.com | `data/genres.json` | 1 |
| 2 | `pnpm pregenerate:genre-pages` | `data/genres.json`, everynoise.com | `data/genres/*.json` | one per genre, skips pages already saved (`--force` to refetch) |
| 3 | `pnpm backfill:genre-pages` | `data/genres.json`, `data/genres/` | `data/genres/*.json` (adds the homepage fields) | none |
| 4 | `pnpm map:artists` | `data/genres/`, iTunes search | `data/artist-mappings/` | one per artist not looked up yet, ~20 a minute, days for all of them. Runs hourly on its own already. |
| 5 | `pnpm map:genre-pages` | `data/genres/`, `data/artist-mappings/per-genre/` | `data/genres/*.json` (`id` becomes `spotifyId`, adds `itunesId`) | none |
| 6 | `pnpm build:artists` | `data/genres.json`, `data/genres/` | `data/artists/*.json` | none |
| 7 | `pnpm minify` | `data/` | `data-min/` (deleted and recreated) | none |

The usual cases:

- **Pick up new iTunes matches** (step 4 keeps adding them): `pnpm map:genre-pages && pnpm build:artists && pnpm minify`.
- **Refresh everything from everynoise**: all of them, 1 to 7 (step 4 can be skipped, the hourly job does it).

Steps 6 and 7 each rewrite about 480k files, so they take a few minutes.

### Committing

The automated job pushes to `main` every hour, but only ever touches `data/artist-mappings/`. To stay out of its way:

- `git pull` (or `git fetch && git merge --ff-only origin/main`) before running steps 5 to 7, so they use the newest mappings.
- `pnpm minify` also copies the mappings into `data-min/artist-mappings/`. Nothing reads those (noisedex reads `data/artist-mappings/` from `main` directly) and they'd go stale within the hour, so that folder is gitignored.
- Pull again right before pushing. Since you don't touch `data/artist-mappings/`, the automated commits never conflict with yours.

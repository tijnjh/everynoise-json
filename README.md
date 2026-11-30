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
| `data/artist-mappings/` | Spotify artist id to iTunes artist id, see [its README](data/artist-mappings/README.md). Not copied to `data-min/`, noisedex reads it from `main` directly. |

A slug is the genre name lowercased with everything except `a-z0-9` removed (`genreNameToSlug` in `src/utils.ts`), so `"21st century classical"` is `21stcenturyclassical`.

`itunesId` is `null` both when iTunes had no artist with that exact name and when the artist hasn't been looked up yet.

## Scripts

Run them in this order. Each step only reads what the steps before it wrote, so after changing something you only have to run from that step on. All of them can be stopped and rerun.

| # | Command | Reads | Writes | Requests |
| --- | --- | --- | --- | --- |
| 1 | `pnpm pregenerate:genres` | everynoise.com | `data/genres.json` | 1 |
| 2 | `pnpm pregenerate:genre-pages` | `data/genres.json`, everynoise.com | `data/genres/*.json` | one per genre, skips pages already saved (`--force` to refetch) |
| 3 | `pnpm backfill:genre-pages` | `data/genres.json`, `data/genres/` | `data/genres/*.json` (adds the homepage fields) | none |
| 4 | `pnpm map:artists` | `data/genres/`, iTunes search | `data/artist-mappings/` | one per artist not looked up yet, ~20 a minute, days for all of them. Runs nonstop on the VPS, see below. |
| 5 | `pnpm map:genre-pages` | `data/genres/`, `data/artist-mappings/per-genre/` | `data/genres/*.json` (`id` becomes `spotifyId`, adds `itunesId`) | none |
| 6 | `pnpm build:artists` | `data/genres.json`, `data/genres/` | `data/artists/*.json` | none |
| 7 | `pnpm minify` | `data/` | `data-min/` (only changed files) | none |

Steps 5 to 7 only write files that changed, so after an hour of new matches they take about 30 seconds together. Refreshing everything from everynoise means running all of them, 1 to 7.

### The hourly job

A VPS runs step 4 nonstop (`everynoise-shard.service`, shard 2/2). Every hour `everynoise-commit.timer` runs `/usr/local/bin/everynoise-commit`, which:

1. stops the lookups and resets the checkout to GitHub's `main` (so it always runs the latest scripts from this repo),
2. runs `map:artists --build`, then steps 5, 6 and 7,
3. commits `data/artist-mappings/`, `data/genres/`, `data/artists/` and `data-min/` as `[AUTOMATED] Artist mappings: …`, pushes (3 tries), and starts the lookups again.

So new iTunes matches show up in the genre pages and artist files within the hour, and you never have to run 5 to 7 just for those.

### Committing by hand

The hourly job pushes to `main` on the hour. To stay out of its way:

- `git pull` before you start, and again right before pushing.
- A big push (anything rewriting all artist files) can take over ten minutes. If it gets rejected because the job pushed in the meantime, `git pull --rebase` and push again. It only conflicts if you changed files the job also regenerates; then rerun steps 5 to 7 after the rebase instead of resolving by hand.

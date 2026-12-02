# build_selector

Grades J's build ideas and picks tonight's build: pass/fail gates, a lane per idea (money, use, career, platform) that doubles its key factors, then a 0-100 weighted score. Taste and effort are J's own ratings and only break ties.

## Run
```
node scripts/sync_builds.mjs  # refresh data/built.json from Agentic Builds
node scripts/build.mjs        # writes dist/index.html (self-contained, no network)
```
Edit rules in `config/selector.config.json` and the backlog in `data/ideas.json`. Weights can also be tuned live on the page (saved in the browser only).

## Test
```
node --test
```

## Deployed
- Day snapshot: `2026-12-01 - Build Selector` (frozen; never edited)

## Ship a sprint day
Set `project` in `sprint.config.json`, then freeze the day's page:
```
node scripts/snapshot.mjs <page.html>            # private
node scripts/snapshot.mjs <page.html> --public   # opts in to the public sprint site
```
Commit `snapshots/` to `main` (via PR). The index's nightly refresh logs the day automatically; public pages still have to pass its UAT and secret scan.

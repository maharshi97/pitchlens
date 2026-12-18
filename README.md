# PitchLens

Position-aware player comparison for Europe's top five leagues (Premier League, La Liga, Serie A, Bundesliga, Ligue 1).
Pick a position and role, compare up to 10 players on percentile radars and a sortable heatmap, and learn which metrics matter for each position.

The project doubles as a DevSecOps reference: a quota-aware data pipeline, two hardened container images, and CI/CD with security gates, all on free tiers.

## Architecture

```
 ┌──────────── Ingestion: private, scheduled (GitHub Actions cron, daily 00:30 UTC) ────────────┐
 │  API key: GitHub encrypted secret → env var only                                             │
 │                                                                                              │
 │  fetch.js ── rate limiter (≤10/min, ≤98/day) ──► API-Football (free plan)                    │
 │     │  checkpoint = files already saved, so every run resumes where the last stopped          │
 │     ▼                                                                                        │
 │  data/raw  (Actions cache, not git) ──► build.js (dedupe, aggregate) ──► site/players.json   │
 └───────────────────────────────────────────────────────────────────────────────┬──────────────┘
                                                                                 │
 ┌──────────── Serving: public, no secrets ──────────────────────────────────────▼──────────────┐
 │  GitHub Pages (static)      and/or     ghcr.io/…/pitchlens-web (nginx, non-root, port 8080)  │
 │  Visitors never call the API: traffic does not consume quota and the key never reaches them. │
 └──────────────────────────────────────────────────────────────────────────────────────────────┘
```

## Data source and its limits

[API-Football](https://www.api-football.com) free plan: 100 requests/day, about 10/minute, seasons 2022-23 to 2024-25, max 3 pages (60 players) per query.

| Constraint | How the pipeline handles it |
|---|---|
| 100 requests/day | Resumable loader runs daily and stops at 98, keeping a reserve |
| 3-page cap per query | Loads club by club; clubs listing 60+ players are topped up from the squad list (latest season) |
| Stats copied under a player's later club | `build.js` detects the copy (same rating and minutes, empty substitutes fields) and drops it; covered by unit tests |
| Only 4 broad positions (GK/DEF/MID/ATT) | Comparisons use 4 groups with role templates inside each |

A full load of 5 leagues × 3 seasons is about 650 requests, roughly a week on the free plan. Finished seasons never change, so they are fetched once.

## Run locally

Needs Node 24. Put your key in `.env` (git-ignored):

```
API_FOOTBALL_KEY=...
API_FOOTBALL_URL=v3.football.api-sports.io
```

```bash
npm test                 # unit tests
npm run fetch            # spend today's quota (resumable)
npm run build            # data/raw -> site/players.json
```

With Docker:

```bash
docker compose up -d web                              # http://localhost:8080
docker compose run --rm pipeline pipeline/fetch.js    # load data inside the container
docker compose run --rm pipeline                      # rebuild players.json
```

## CI/CD

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | every push and PR | unit tests → secret scan → SAST → Dockerfile lint and config scan → build both images → vulnerability scan and SBOM → on `main`: push to GHCR, sign, attest provenance |
| `data.yml` | daily cron, manual, push to `site/` or `pipeline/` | restore raw cache → fetch within quota → save cache → test → build `players.json` → deploy to GitHub Pages |
| Dependabot | weekly | PRs to bump GitHub Actions and Docker base images |

## DevSecOps controls

| Layer | Control | Tool |
|---|---|---|
| Secrets | Key only in local `.env` (git-ignored) and GitHub encrypted secrets; never in code, images, logs or the browser | `.gitignore`, `.dockerignore`, GitHub Secrets |
| Secrets | Whole git history scanned on every push | gitleaks |
| Code | Static analysis with the extended security query pack | CodeQL |
| Pipeline | Least-privilege `permissions:` per job; workflow inputs passed through env and validated (no script injection); one loader at a time via `concurrency` | GitHub Actions |
| Containers | Multi-stage build, non-root users, no secrets baked in, read-only root filesystem, all Linux capabilities dropped, `no-new-privileges` | Docker, compose |
| Containers | Dockerfile lint; misconfiguration scan; vulnerability scan that fails the build on fixable HIGH/CRITICAL CVEs | hadolint, Trivy |
| Supply chain | SBOM for every image; keyless signature; SLSA build provenance | Syft, cosign (Sigstore), GitHub attestations |
| Supply chain | Automated updates for actions and base images | Dependabot |
| Web | CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` | nginx |

Verify a published image:

```bash
cosign verify ghcr.io/maharshi97/pitchlens-web:latest \
  --certificate-identity-regexp 'https://github.com/maharshi97/pitchlens/.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
gh attestation verify oci://ghcr.io/maharshi97/pitchlens-web:latest --owner maharshi97
```

Next hardening steps: pin actions to commit SHAs, pin base images by digest, branch protection requiring CI to pass.

## Project layout

```
site/        static site (index.html, app.js, data.js); players.json is generated
pipeline/    fetch.js (loader), build.js (transform), build.test.js
deploy/      nginx.conf
.github/     ci.yml, data.yml, dependabot.yml
Dockerfile   targets: pipeline, web
compose.yaml local run with hardened settings
```

## Status

The comparison UI runs on real data from `site/players.json`, using metric templates for the four position groups the API provides (GK, DEF, MID, ATT). The position guide also covers modern metrics (xG, progressive passes, pressures) that need event data; tags show which are available today.

Data: API-Football. This is a personal, non-commercial project.

# SolveFirst

A student uploads a lecturer's slide deck as a PDF. With no prompting, SolveFirst finds the
example problems already in the slides and shows each one **problem first**: what is given,
what is asked, the concept used, and numbered solution steps with reasons. Every step links to
the PDF page it came from. Steps the slides do not support are labeled **AI-derived**.

**Live demo:** _not deployed yet. The address will be added here after deployment (see
"Deploy to Render" below)._

Built by Team Four Horsemen (Telkom University) for STACK 2026, Case 1: Smarter Campus and Learning.
- **Milestone 1:** the backend (FastAPI + Gemini + TiDB).
- **Milestone 2:** the web app (React + Vite + TypeScript in `frontend/`).
- **Milestone 3:** stored demo samples, and deployment to Render.

## How it works

```
POST /documents                       store the PDF and the text of every page (PyMuPDF) in TiDB
POST /documents/{id}/process          send the PDF + page text to Gemini, get problems as JSON,
                                      check every quote against the page text, store in TiDB
GET  /documents/{id}/problems         read the stored problems and steps back from TiDB
GET  /documents/{id}/pages/{n}/image  one PDF page as a PNG image (shown beside each step)
GET  /samples                         the demo samples, and whether each one is ready
POST /samples/{file}/open             open a sample: stores and processes it first if needed
GET  /health                          "is the server up?" for the hosting platform
GET  /me                              the signed-in user, read from the Supabase access token
```

`{id}` is a document's random public id (22 characters, e.g. `wuMCj3RFl3zoaQVjrnPqSg`), not a
counting number. Nobody can list other people's uploads by trying 1, 2, 3, and the only list the
API offers is `/samples`.

The web app in `frontend/` only talks to these endpoints. It never calls Gemini or TiDB directly.

**Each step shows the full working.** Gemini returns, per step:
- `text`: what the step does
- `formula`: LaTeX
- `work`: the substitution and calculation in LaTeX, one line per item
- `result`: the value, with units
- `reason`
- `page_number` and `source_quote`

Each problem also gets a `final_answer`. Text fields write inline math as `$...$`. The web app
renders all math with KaTeX, and lists each problem's formulas once under **Formulas used**
(collected from its steps), before the working.

The prompt requires a formula, working and result for every step that computes something. Leaving
them empty is allowed only for steps that compute nothing, and every problem with a calculation
must have at least one formula. Decks processed before worked calculations were added have no
formulas; run **Find problems again** on them.

**Two separate labels per step:**
- `ai_derived` comes from Gemini: neither the step nor its result is shown in the slides. The
  app shows a yellow **AI-derived** label. An AI-derived step still cites its source: its
  `page_number` and `source_quote` point to the slide that explains the rule, formula or method
  it applies (for example the page with the algorithm), not to the problem's page. When the
  quote check finds that quote, the step shows it ("Source, page 4: …") and its button reads
  **Method on page 4**. Only if no slide explains the method does it point to the problem's page
  with no quote. Decks processed before this rule need **Find problems again**.
- `quote_verified` is our own check: was `source_quote` found in the text PyMuPDF extracted from
  that page? When it is false (and the step is not AI-derived), the app shows a subtle "Page
  reference not auto-verified" note. This usually means the slide's formula is an image or an
  equation object whose text PyMuPDF cannot read.

**The quote check** (`app/quote_check.py`) tries four ways, strictest first:
1. Exact text, ignoring case, spacing, curly quotes and ligatures.
2. Fuzzy text for long quotes (a typo is allowed).
3. Compact math: both sides without spaces and the notation that PDF text loses (fraction bars,
   `^`, braces, LaTeX commands), with symbols unified (`>=`/`≥`, all minus signs, `Δ`, `π`).
4. Numbers: the quote's numbers (at least 2) appear on the page in the same order.

**Cache:** each document is sent to Gemini only once. Processing again returns the stored
result with `"cached": true`. Uploading the exact same file again returns the existing
document (`"already_uploaded": true`), so it is not processed twice.

**Running a deck again:** to redo a processed deck on purpose, for example after switching
`GEMINI_MODEL` to a stronger model, use **Find problems again** on the problem list page, or call
`POST /documents/{id}/process?force=true`. The new result replaces the old one, and if Gemini
fails, the old result stays untouched.

**Backup model:** the main model is set by `GEMINI_MODEL` (we use `gemini-3.5-flash`). If Gemini
answers 503/500 (overloaded) or 429 (daily quota used up), the app sends the same deck once to
`GEMINI_FALLBACK_MODEL` (we use `gemini-3.5-flash-lite`) with `GEMINI_FALLBACK_THINKING_LEVEL`
(we use `high`). It does not switch after a timeout or a rejected API key. The problem list
shows "Found with …", so students can see when the backup was used, and running the deck again
later (once the main model is available) gives the main-model result. The backup is faster but
less accurate, so it is for availability, not the default. Leaving `GEMINI_FALLBACK_MODEL` empty
turns it off. See "Which model" below for the measured difference.

| File | What it does |
|---|---|
| `app/main.py` | The endpoints, CORS, and the error handlers |
| `app/config.py` | Reads `.env` once (secrets are never printed) |
| `app/database.py` | TiDB connection (SSL for TiDB Cloud, same setup as `test_tidb.py`) |
| `app/pdf_store.py` | Keeps the uploaded PDFs in the S3 bucket, with `uploads/` as a disk cache |
| `compose.dev.yml` | Local TiDB and RustFS (S3) for development, all on Alpine images |
| `compose.prod.yml` | Production backend: the API, a TiDB cluster (PD, TiKV, TiDB) and RustFS, all on Alpine images |
| `compose.prod.build.yml` | Optional: builds the production images on the server instead of pulling them |
| `scripts/setup-prod-env.sh` | Makes `.env.production` for `compose.prod.yml` and generates its passwords |
| `.github/workflows/docker-images.yml` | Builds the production images and pushes them to GitHub Container Registry |
| `app/models.py` | The four tables: `documents`, `pages`, `problems`, `steps` |
| `app/schemas.py` | JSON shapes: what Gemini must return, and what our API returns |
| `app/pdf_text.py` | Checks the file is a real PDF, extracts text per page, renders a page as an image |
| `app/gemini.py` | The fixed instruction and the single Gemini call |
| `app/quote_check.py` | Verifies each step's quote against its page |
| `frontend/src/api.ts` | Every call from the web app to the backend, with plain-English errors |
| `frontend/src/pages/` | The three screens: upload, problem list, solution view |
| `frontend/src/components/` | Shared pieces: page frame, error box, slide panel, math (KaTeX) |
| `frontend/src/styles.css` | All styling (phone first, two columns on laptops) |

## Setup on Windows (PowerShell + Miniforge)

1. Create and activate a conda environment, then install the dependencies:

   ```powershell
   conda create -y -n solvefirst python=3.12
   conda activate solvefirst
   pip install -r requirements.txt
   ```

2. Create your `.env` from the template and fill in your own values:

   ```powershell
   Copy-Item .env.example .env
   ```

   - `GEMINI_API_KEY`: from Google AI Studio. `GEMINI_MODEL`: a model name from the Gemini
     models list (the code never hardcodes it).
   - `TIDB_*` and `S3_*`: the template has the values for the local services from
     `compose.dev.yml` (see "Local TiDB and S3 in Docker" below). For TiDB Cloud, use the
     values from its **Connect** dialog and remove `TIDB_SSL=false`. For AWS S3, leave
     `S3_ENDPOINT_URL` empty.
   - `TIDB_CA_PATH` (optional): leave it empty, and the backend uses the certificates from the
     `certifi` package, which include ISRG Root X1, the one TiDB Cloud uses. To use a file
     instead, download <https://letsencrypt.org/certs/isrgrootx1.pem> into a `certs` folder and
     set `TIDB_CA_PATH=certs/isrgrootx1.pem`.

   `.env` and `certs/` are in `.gitignore`. Never commit them.

3. Optional: check both connections with the smoke tests:

   ```powershell
   python test_tidb.py
   python test_gemini.py
   ```

## Local TiDB and S3 in Docker

`compose.dev.yml` starts two services for development. Both run on Alpine Linux:

| Service | Address | What it is |
|---|---|---|
| `tidb` | `127.0.0.1:4000` (MySQL protocol) | TiDB v8.5.8 in one process (`unistore`). PingCAP publishes TiDB only on Rocky Linux, so `docker/tidb/Dockerfile` copies `tidb-server` into Alpine. |
| `rustfs` | `http://localhost:9000` (S3 API), `http://localhost:9001` (web console) | RustFS, an S3-compatible file store. It creates the bucket `solvefirst` at startup. |

1. Start the services. The first start builds the TiDB image:

   ```powershell
   docker compose -f compose.dev.yml up -d --build --wait
   ```

   With moon: `moon run backend:services-up`. `moon run dev` and `moon run backend:api` also
   start them first.

2. Use the `TIDB_*` and `S3_*` values from `.env.example` in your `.env`.

3. Stop the services with `docker compose -f compose.dev.yml down`. The data stays in Docker
   volumes.

Warning: `docker compose -f compose.dev.yml down -v` deletes the local database and all uploaded
PDFs.

The login values (`solvefirst` / `solvefirst`, `solvefirst` / `solvefirst-dev-secret`) are for
development only. `docker/tidb/init.sql` creates the database and its user on the first start.

## Self-host the backend with Docker Compose

`compose.prod.yml` runs the whole backend on one server. Every image runs on Alpine Linux:

| Service | What it is |
|---|---|
| `api` | The FastAPI backend (`docker/backend/Dockerfile`). The only service with a published port. |
| `pd`, `tikv`, `tidb` | A TiDB v8.5.8 cluster with one node of each (`docker/tidb-cluster/Dockerfile`). |
| `rustfs` | RustFS, the S3 bucket for the uploaded PDFs. |

TiDB and RustFS are on an internal Docker network. They have no published port and no route to
the internet.

The server pulls prebuilt images. It does not build anything. The workflow
`.github/workflows/docker-images.yml` builds the images, tests that they start, and pushes them
to GitHub Container Registry:

| Image | Tags | Pushed when |
|---|---|---|
| `ghcr.io/reynadi531/solvefirst-api` | `latest`, `sha-<commit>` | a push to `main` changes `app/`, `requirements.txt` or a Dockerfile |
| `ghcr.io/reynadi531/solvefirst-api` | `1.2.3`, `1.2` | a tag `v1.2.3` is pushed |
| `ghcr.io/reynadi531/solvefirst-{pd,tikv,tidb}` | `v8.5.8`, `v8.5.8-sha-<commit>` | the same events |

Pull requests build and test the images but push nothing. To start the workflow by hand, use
**Actions -> Docker images -> Run workflow**.

Before the first deployment:

1. Let the workflow run once on `main`, so that the images exist.
2. GitHub makes a new package private. Make each of the four packages public in
   **Packages -> package settings -> Change visibility**. If you keep them private, run
   `docker login ghcr.io` on the server with a token that has the `read:packages` scope.

Then set up the server:

1. Make the settings file. The script asks for the Gemini key, the web app address and the other
   values. It generates the TiDB and RustFS passwords:

   ```bash
   scripts/setup-prod-env.sh
   ```

   Run it again to change a value. It keeps the passwords in the existing file. For CI, use
   `--non-interactive` and give the values as environment variables.

2. Pull the images and start the stack:

   ```bash
   docker compose -f compose.prod.yml --env-file .env.production pull
   docker compose -f compose.prod.yml --env-file .env.production up -d --wait
   ```

   To update, run the same two commands again. To use a release, set `API_IMAGE_TAG` (for
   example `1.2.3`) with the setup script. `TIDB_IMAGE_TAG` is the TiDB version. Change it only
   when you upgrade TiDB.

3. Put a reverse proxy with TLS (for example Caddy or nginx) in front of
   `127.0.0.1:8000`. Build the web app with `VITE_API_URL` set to the public API address.

Warning: `docker compose -f compose.prod.yml --env-file .env.production down -v` deletes the
database and all uploaded PDFs. Back up the volumes `pd-data`, `tikv-data` and `rustfs-data`.

Warning: TiDB sets its passwords only on the first start of a new cluster. Do not change
`TIDB_ROOT_PASSWORD` or `TIDB_APP_PASSWORD` in `.env.production` after that. Change them in TiDB
with `ALTER USER` first.

Notes:

- PingCAP publishes images only on Rocky Linux. The Dockerfile copies each binary into Alpine.
  PD and TiDB run on musl with `gcompat`. TiKV needs glibc functions that `gcompat` does not
  have, so it runs with the glibc libraries from the official image, in `/opt/glibc`.
- `pymupdf` has no Alpine wheel. The API image installs `pymupdf-lite` at the same version. It
  is the same core library, without the `pymupdf4llm` and layout extras that the app does not
  use. This wheel exists only for x86-64, so the API image does not build on ARM.
- The cluster has one TiKV store, so it keeps one copy of the data and has no high
  availability.
- To build the images on the server instead of pulling them, add `-f compose.prod.build.yml`
  to the `build` and `up` commands.
- The TiDB version comes from `ARG TIDB_VERSION` in `docker/tidb-cluster/Dockerfile`. When you
  change it, also change the default of `TIDB_IMAGE_TAG` in `compose.prod.yml` and
  `scripts/setup-prod-env.sh`.

## Run locally

From this folder, with the `solvefirst` environment active:

```powershell
uvicorn app.main:app --reload --reload-include .env
```

The tables are created automatically the first time the server starts. Then open
<http://127.0.0.1:8000/docs> (opening <http://127.0.0.1:8000> redirects there).

## Run the app (backend + frontend) on Windows

You need **two terminals**: one for the backend, one for the web app.

1. Install Bun once (skip if `bun --version` already works). Vite also needs Node.js, so keep
   Node LTS installed:

   ```powershell
   winget install OpenJS.NodeJS.LTS
   powershell -c "irm bun.sh/install.ps1 | iex"
   ```

2. **Terminal 1, the backend**, from the project folder:

   ```powershell
   conda activate solvefirst
   uvicorn app.main:app --reload --reload-include .env
   ```

3. **Terminal 2, the web app**, from the project folder:

   ```powershell
   cd frontend
   bun install
   bun run dev
   ```

   `bun install` is needed only the first time, and after someone changes `frontend/package.json`.

4. Open <http://localhost:5173> in your browser.

**Demo walkthrough:**
1. Choose a slide PDF and click **Find example problems**. A new deck can take 1–3 minutes.
   A deck that was already processed comes back instantly from the database.
2. Click **See the problems**. You see every example problem with the page it comes from.
3. Open a problem: Given, Asked, Concept, Formulas used, then the numbered steps with their reasons.
4. On a laptop, the question's slide is always shown beside the explanation (top of the slide
   column), so it stays in view while you scroll the steps. Click **Page N** on any step to show
   that step's slide below the question's slide; **Hide** / **Show** (or clicking **Page N**
   again) folds it away or brings it back. On a phone, the slides open inside the page instead:
   the question's slide under the title (tap **Show**), and a step's slide right under that step
   when you tap its **Page N** button. Steps labeled **AI-derived** are not shown in
   the slides and should be checked. They quote the slide their method comes from, and their
   **Method on page N** button opens that slide.
5. The problem list shows which Gemini model found the problems. **Find problems again** runs
   the deck again with the current `GEMINI_MODEL` (asks first, because it uses Gemini quota).

**Good to know:**
- The web app runs on port 5173, and the backend only accepts browser requests from that address
  (CORS). If you need another address, set `FRONTEND_ORIGINS` in `.env` (comma-separated), for
  example `FRONTEND_ORIGINS=http://localhost:5173,http://localhost:3000`.
- If the backend is not at `http://127.0.0.1:8000`, copy `frontend/.env.example` to
  `frontend/.env.local` and change `VITE_API_URL`.
- Check the frontend code with `bun run build` (includes the TypeScript check) and `bun run lint`.

## Sign in with Google (Supabase)

Students can sign in with Google, or continue as a guest. Supabase handles only the accounts.
Slides, problems and steps stay in TiDB.

How the backend knows the user:
1. The web app signs in through Supabase (`signInWithOAuth`, PKCE). Google sends the browser
   back to `/auth/callback`, and the Supabase client stores the session in the browser.
2. Every API call sends `Authorization: Bearer <access token>` (see `frontend/src/api.ts`).
   Guests send no header.
3. The backend checks the token in `app/auth.py` with the project's public keys from
   `SUPABASE_URL/auth/v1/.well-known/jwks.json`. It makes no Supabase call per request.
4. An endpoint gets the user with `Depends(optional_user)` (a guest is `None`) or
   `Depends(require_user)` (a guest gets 401). A bad or expired token always gets 401.
5. `POST /documents` stores the uploader's Supabase user id in `documents.uploaded_by`.
   `GET /me` returns the user that the backend reads from the token.

Set it up:
1. In Supabase: **Authentication → Sign In / Providers → Google**. Turn it on and paste the
   Google OAuth client id and secret. In Google Cloud, add the callback URL that Supabase shows
   as an authorized redirect URI.
2. In Supabase: **Authentication → URL Configuration**. Add `http://localhost:5173/auth/callback`
   and the deployed web app's `/auth/callback` address to **Redirect URLs**.
3. Backend `.env`: `SUPABASE_URL=https://<project ref>.supabase.co`. Add `SUPABASE_JWT_SECRET`
   only if the project still signs tokens with the legacy HS256 secret.
4. `frontend/.env.local`: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.

Without these values the app still runs. The Google button is then disabled, and guests work as
before.

## Task runner (moon)

[moon](https://moonrepo.dev/docs/install) runs tasks for both parts from the repo root. Two
projects: `backend` (the repo root, FastAPI) and `frontend` (`frontend/`, React). moon installs
Bun 1.4.3 and Node 24.16.0 for the frontend by itself (Node is the same version as `render.yaml`). It does **not** manage
Python: backend tasks use `./.venv` when it exists (`moon run backend:install` creates it), and
otherwise `python` from your PATH (for example the Miniforge `solvefirst` environment).

```
moon run backend:install    # creates .venv and installs requirements.txt
moon run dev                # everything: TiDB + RustFS, then the API (8000) and the web app (5173)
moon run backend:services-up    # local TiDB and RustFS (S3) in Docker, waits until healthy
moon run backend:services-down  # stops them; the data stays in Docker volumes
moon run backend:api        # starts the services, then uvicorn on port 8000 (restarts on .py and .env changes)
moon run backend:test       # pytest
moon run frontend:dev       # Vite on port 5173 (run `bun install` in frontend/ once)
moon run frontend:lint
moon run frontend:build     # tsc + vite build, cached
moon run :test              # a task name with ":" runs it in every project that has it
```

`moon run dev` runs `backend:dev`, because `.moon/workspace.yml` sets `backend` as the default
project. Stop everything with Ctrl+C. The Docker services keep running: stop them with
`moon run services-down`. To run the API and the web app in two terminals, use
`moon run backend:api` and `moon run frontend:dev`.

## Demo samples

Samples are decks whose results are stored. They appear under **Sample decks** in the web app,
open instantly without calling Gemini, and can't be processed again. That keeps the demo
working even when Gemini is out of quota or overloaded.

The sample PDFs are in `frontend/public/sample-decks/`. The web app serves them, so a visitor
can download the slides. At every start, the backend stores each PDF in that folder like an
upload (S3 bucket and TiDB), finds its problems with Gemini once, and marks it as a sample. This
runs in the background, so the API answers requests meanwhile. The file's SHA-256 fingerprint
finds a stored deck again, so later starts call Gemini only for new files. If Gemini fails, the
next start tries that deck again.

A visitor does not have to wait for that. A click on a sample that is not ready calls
`POST /samples/{file}/open`, which stores and processes that deck at once. The card shows
**Preparing the guide** with a timer, then the guide opens. If Gemini fails, the card shows the
error and **Try again**. Every later click opens the stored result without an AI call.

To add a sample, put its PDF in the folder. Then add a card for it to `SAMPLE_CARDS` in
`frontend/src/useSampleDecks.ts`. To replace a sample, replace its PDF: the new file has a new
fingerprint, so it is processed again.

Settings (optional):

- `SAMPLE_DECKS_DIR`: the folder with the sample PDFs. The default is `frontend/public/sample-decks`.
  The API Docker image contains the same folder at the same path.
- `SEED_SAMPLE_DECKS=false`: do not store or process the sample decks at startup.

To store and process the samples now and wait for the result, run from the project folder:

```powershell
python -m app.samples seed
```

Show all decks, or mark another processed deck as a sample by hand:

```powershell
python -m app.samples list
```

```powershell
python -m app.samples add <document id>
```

```powershell
python -m app.samples remove <document id>
```

`<document id>` is the id in the web address (`/documents/<document id>`). A sample is stored in
the TiDB that `.env` points to: with the local TiDB it stays local, with the deployed TiDB it
appears on the live site too.

Samples are **read-only**: `process?force=true` on a sample answers 409, and the web app hides
**Find problems again** for them, so nobody can spend quota on them or overwrite them during the
demo.

Sample slides are publicly visible on the live site. Only use decks you have permission to show.

## Deploy to Render

Both parts run on Render's free plan, defined in [`render.yaml`](render.yaml):
- `solvefirst-api`: the FastAPI backend, a free web service.
- `solvefirst-web`: the React app, a free static site.

| Option | Cost | Good | Bad |
|---|---|---|---|
| **Render free (used)** | $0 | one account, one file, deploys from GitHub | sleeps after 15 min idle, then about 1 minute to wake up; slow CPU |
| Railway Hobby | about $10/month | always on, persistent disk | needs a card, costs money |

**Before deploying:**
1. Rotate the Gemini API key and the TiDB password if they were ever committed. Put the new
   values in your local `.env` and in Render, never in the repo.
2. Push the code to GitHub (private repos work).

**Steps:**
1. In Render: **New → Blueprint**, connect GitHub, and pick this repository.
2. Render reads `render.yaml` and asks for each value marked `sync: false`:

   | Variable | Service | Value |
   |---|---|---|
   | `GEMINI_API_KEY`, `GEMINI_MODEL` | api | as in your `.env` |
   | `GEMINI_FALLBACK_MODEL`, `GEMINI_FALLBACK_THINKING_LEVEL` | api | as in your `.env` (e.g. `gemini-3.5-flash-lite`, `high`) |
   | `TIDB_HOST`, `TIDB_PORT`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_DATABASE` | api | from the TiDB Cloud **Connect** dialog |
   | `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION` | api | your production bucket and its access key |
   | `S3_ENDPOINT_URL` | api | empty for AWS S3; the S3 address of any other S3-compatible service |
   | `FRONTEND_ORIGINS` | api | the web app's address, e.g. `https://solvefirst-web.onrender.com` |
   | `VITE_API_URL` | web | the backend's address, e.g. `https://solvefirst-api.onrender.com` |
   | `SUPABASE_URL` | api | the Supabase project address, e.g. `https://abcd1234.supabase.co` |
   | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | web | the same address, and the publishable key |

   `TIDB_CA_PATH` is not needed: the backend uses `certifi`. `MAX_UPLOAD_MB` is set to 20.
   `GEMINI_THINKING_LEVEL` is optional: add it in the **Environment** tab only when
   `GEMINI_MODEL` itself is a lite model (see "Which model").
3. If you didn't know the two addresses yet, fill them in once both services exist
   (**Environment** tab of each service), then redeploy the web app, because `VITE_API_URL`
   is baked in when the app is built.
4. Open the web app's address and try a sample.

**On demo day:** the free backend sleeps after 15 minutes without visitors, and the first request
then takes about a minute. Open the site (or the backend's `/health`) 2–3 minutes before you present.

## Deploy the web app to Cloudflare Pages

Cloudflare Pages can serve the React app instead of the Render static site. The backend stays on
Render (or any other host).

**Steps:**
1. In the Cloudflare dashboard: **Workers & Pages → Create → Pages → Connect to Git**, and pick
   this repository.
2. Set the build settings:

   | Setting | Value |
   |---|---|
   | Framework preset | None |
   | Root directory | `frontend` |
   | Build command | `bun install --frozen-lockfile && bun run build` |
   | Build output directory | `dist` |

3. Under **Environment variables**, add these for Production (and Preview, if you use it):

   | Variable | Value |
   |---|---|
   | `BUN_VERSION` | `1.4.3` (the same version as `.moon/toolchains.yml`) |
   | `VITE_API_URL` | the backend's address, e.g. `https://solvefirst-api.onrender.com` |
   | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | the Supabase address and publishable key |

   Node comes from `frontend/.node-version`. The build stops with an error if `VITE_API_URL`
   is missing, because the app would otherwise call `http://127.0.0.1:8000`.
4. Deploy. Then add the Pages address (e.g. `https://solvefirst.pages.dev`) to the backend's
   `FRONTEND_ORIGINS`, separated by a comma from the other addresses.
5. In Supabase, add `https://<your Pages address>/auth/callback` to **Redirect URLs**.

Notes:
- Pages sends every unknown address (e.g. `/documents/abc`) to `index.html`, so refreshing a
  page works. Do not add a top-level `404.html`: it turns this off.
- `frontend/public/_headers` lets browsers cache the hashed files in `/assets/` for a year and
  adds basic security headers.
- `VITE_*` values are baked in at build time. After you change one, deploy again.
- Preview deployments get their own address (`<hash>.<project>.pages.dev`). The backend allows
  only the exact addresses in `FRONTEND_ORIGINS`, so a preview can't call the API unless you
  add its address.

## Test each endpoint in /docs

1. **POST /documents** → *Try it out* → choose a slide PDF under `file` → *Execute*.
   Note the `document_id` in the response. `pages_with_text` should be close to `page_count`;
   if it is 0 the PDF is a scan and quotes cannot be verified.
2. **GET /documents/{document_id}/problems** with that id → returns **409** "Not processed yet".
   That is expected before step 3.
3. **POST /documents/{document_id}/process** → *Execute*. This calls Gemini and can take
   30–120 seconds. The response has `"cached": false` and a list of `problems`, each with
   numbered `steps` that include `page_number`, `source_quote`, `ai_derived` and `quote_verified`.
   If the deck has no example problems, `problems` is `[]` and `message` says so.
4. Run **POST /documents/{document_id}/process** again → instant, `"cached": true`, no Gemini call.
   Set `force` to `true` to call Gemini again and replace the stored result.
5. **GET /documents/{document_id}/problems** → the same JSON, read from TiDB.

### See the rows in TiDB

In the TiDB Cloud console, open **SQL Editor** for your cluster and run the first query. Then
replace `1` in the others with the internal `id` of your deck (the number, not the `public_id`):

```sql
SELECT id, public_id, is_sample, filename, page_count, status, model_name, processed_at FROM documents;
SELECT page_number, LEFT(text, 80) AS text_start FROM pages WHERE document_id = 1;
SELECT id, position, title, concept FROM problems WHERE document_id = 1;
SELECT s.problem_id, s.step_number, s.page_number, s.ai_derived, s.quote_verified, LEFT(s.text, 60) AS step
FROM steps s JOIN problems p ON p.id = s.problem_id
WHERE p.document_id = 1
ORDER BY s.problem_id, s.step_number;
```

## Errors

| Situation | HTTP status | Message |
|---|---|---|
| Not a PDF, or wrong file extension | 415 | Only PDF files are supported. |
| File larger than `MAX_UPLOAD_MB` (default 30; 20 on Render) | 413 | File is larger than 30 MB. (answered before the file is read) |
| Password-protected, damaged or empty PDF | 400 | This PDF could not be opened … |
| Unknown document id | 404 | Document not found. |
| Problems requested before processing | 409 | Not processed yet. Call POST …/process first. |
| Re-processing (`force=true`) a demo sample | 409 | Samples are stored results and can't be re-processed. |
| The PDF is missing both in the S3 bucket and in `uploads/` | 410 | Upload the file again. |
| Gemini quota or rate limit (backup model too, if set) | 429 | Gemini quota exceeded, with Google's limit and wait time, e.g. "Limit: 20 requests per day on Free Tier. Try again in 15h6m4s." |
| Gemini overloaded (Google-side 500/503; backup model too, if set) | 503 | Gemini is overloaded right now … |
| Gemini took longer than `GEMINI_TIMEOUT_SECONDS` (default 180) | 504 | Gemini took too long to respond. |
| Gemini rejected the API key, or sent an answer that does not match the schema | 502 | … |
| TiDB unreachable or login rejected | 503 | Database is unreachable … |
| S3 bucket unreachable, missing, or login rejected | 503 | File storage is unreachable … |

If Gemini fails, the document stays `uploaded` and you can simply run `/process` again.

**Free tier limit:** Gemini's free tier allows only a small number of requests per model per
day (20 at the time of writing). The limit resets at midnight US Pacific time (15:00 WIB).
To save quota, the app retries a failed Gemini call at most once, and only when Google is
overloaded (500/503) or slow, never on 429. Processing a deck again that is already processed
is free: it is served from TiDB.

**Which model:** we use `gemini-3.5-flash`. When Google is busy it can be slow or overloaded
(503), so `gemini-3.5-flash-lite` with thinking level `high` is the backup. Results on the
19-page Arithmetic Coding deck (8 example problems):

| Model | Problems found | Steps with a formula | Time | Answers |
|---|---|---|---|---|
| `gemini-3.5-flash` | 8 | 31 of 31 | 87 s | all correct |
| `gemini-3.5-flash-lite`, thinking `high` | 8 | 27 of 46 | 31 s | 4 wrong (3 compression ratios, 1 binary code) |
| `gemini-3.5-flash-lite`, default thinking | 8 | 4 of 13 | 8 s | vague, few numbers |
| `gemini-3.1-flash-lite` | 2 | 2 of 8 | 12 s | too few problems |

**Automatic backup:** with these lines in `.env`, a deck goes to the backup model by itself
when `GEMINI_MODEL` is overloaded (500/503) or out of quota (429):

```
GEMINI_FALLBACK_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_THINKING_LEVEL=high
```

- The backup is tried once per deck. A timeout does not switch models, because the student has
  already waited `GEMINI_TIMEOUT_SECONDS` by then.
- The problem list shows which model found the problems ("Found with gemini-3.5-flash-lite"), and
  the server log says when the backup was used. Run the deck again later with **Find problems
  again** for the more accurate 3.5-flash result.
- Each model has its own free-tier daily quota, so the backup also helps when 3.5-flash's quota
  runs out.
- Leave `GEMINI_FALLBACK_MODEL` empty to turn the backup off.

Lite models skip most formulas at their default thinking level, so always use thinking level
`high` with them: `GEMINI_FALLBACK_THINKING_LEVEL` for the backup, or `GEMINI_THINKING_LEVEL`
if `GEMINI_MODEL` itself is a lite model.

## Unit tests

```powershell
pytest
```

Runs the offline tests for the quote check, the PDF helpers, the PDF storage, the Gemini schema
and options (thinking level, backup model), public ids and the upload size limit. Nothing connects
to Gemini, TiDB or S3 (the tests use an in-memory bucket), but some tests import the app, so
`GEMINI_API_KEY`, `GEMINI_MODEL`, the `TIDB_*` variables (`TIDB_HOST`, `TIDB_PORT`, `TIDB_USER`,
`TIDB_PASSWORD`, `TIDB_DATABASE`) and the `S3_*` variables (`S3_BUCKET`, `S3_ACCESS_KEY_ID`,
`S3_SECRET_ACCESS_KEY`) must exist, in `.env` or as environment variables. Dummy values are fine;
`TIDB_PORT` must be a number.

## AI assistance

- **Google Gemini** runs inside the product: it reads the uploaded PDF and returns the example problems and solution steps as structured JSON.
- **Claude Code (Anthropic)** assisted the implementation of the team's planned milestones; the team reviewed, ran and tested the code.
- **Claude (Anthropic)** helped draft the competition proposal.

## Decisions worth explaining

- **Gemini Interactions API** (`client.interactions.create`): Google's docs recommend it for new
  projects. The model name always comes from `GEMINI_MODEL`.
- **We send both the PDF and its extracted text.** The PDF lets Gemini see equations and diagrams;
  the text, marked `=== PAGE n ===`, makes Gemini copy quotes from the exact text the quote
  check uses, and use PDF page numbers rather than slide numbers printed on the slides.
- **Structured output:** the Pydantic class `ExtractionResult` in `app/schemas.py` is turned into
  the JSON schema Gemini must follow, and the same class parses the answer.
- **`store=False`:** requests ask Gemini not to store the interaction; the Gemini API free-tier data terms still apply.
- **Plain `def` endpoints:** PyMuPDF, PyMySQL and Gemini are blocking libraries; FastAPI runs
  plain `def` endpoints in a thread pool, so the code stays simple.
- **Known limitation:** slides whose formulas are pictures have no text for PyMuPDF to read, so
  quotes from them cannot be verified. Those steps show "Page reference not auto-verified": they
  are not called AI-derived, but the student is told to check the slide. Old results (processed
  before this rule) keep their old labels until you click **Find problems again**.
- **KaTeX without a wrapper:** `frontend/src/components/Math.tsx` calls KaTeX directly. Broken
  LaTeX shows as red text instead of crashing the page. KaTeX escapes its input and blocks links
  and HTML, so inserting its output is safe.
- **Internal ids can jump (1, then 30001).** TiDB gives each of its servers a block of ids to
  hand out, so ids are unique and increasing but not consecutive. That is normal TiDB behavior.
  Web addresses never show these numbers; they use the random `public_id`.
- **PDFs are stored in an S3 bucket, not only on disk.** Free hosting servers wipe their disk on
  every restart and sleep. Each PDF is one object, `pdfs/<sha256>.pdf`, so identical uploads
  share one file. `uploads/` is only a cache: if a file is missing, `app/pdf_store.py` downloads
  it again. Locally the bucket is RustFS from `compose.dev.yml`.
- **Old PDFs move to the bucket by themselves.** Earlier versions kept each PDF in the TiDB
  table `document_files`, in pieces of 2 MB. At startup the backend copies every PDF that is not
  yet in the bucket from that table (or from `uploads/`). It never deletes the old rows: drop
  `document_files` yourself once every PDF is in the bucket.
- **Uploads are not publicly listable.** Documents are reachable only through their random
  22-character id, there is no list of uploads (only `/samples`), and no folder is served as
  static files.
- **The upload size limit is checked twice.** A small middleware answers 413 from the declared
  size before the file is read, and the endpoint checks the real size again after reading.
- **No certificate file on the server.** When `TIDB_CA_PATH` is empty, the TiDB connection uses
  `certifi`'s certificates, which include the one TiDB Cloud uses.
- **Secrets only in the hosting platform.** On Render there is no `.env`. Every value is set in
  the dashboard (`sync: false` in `render.yaml`).

# SolveFirst

SolveFirst helps students learn from their lecturer's slides. A student uploads a slide deck as a
PDF, PPTX or PPT file. SolveFirst finds the example problems that are already in the slides and shows each one
**problem first**: what is given, what is asked, the concept, the formulas used, numbered steps and
a final answer. Every step links to the slide page that it comes from. Steps that the slides do not
show are labeled **AI-derived**.

- **Web app:** <https://solvefirst.my.id>
- **API:** <https://api.solvefirst.my.id> (health check: <https://api.solvefirst.my.id/health>)

Built by **Team Four Horsemen** (Telkom University, Computer Engineering) for **GDGoC ITB STACK
2026**, Case 1: Smarter Campus and Learning.

| Member | Role |
|---|---|
| Muhammad Nararya Effendy | Team lead |
| Reynadi | Member |
| Khalil | Member |
| Mahardika | Member |

## Features

- **Example problems from the slides.** SolveFirst lists only the problems that are in the deck,
  exercises included. It never puts a new problem in this list.
- **Full worked solution.** Each problem shows Given, Asked, Concept, **Formulas used**, numbered
  steps and a final answer. Each step has a formula, the working line by line, a result and a
  reason. KaTeX renders the math.
- **Slide beside each step.** Each step has a page button that opens its slide. On a laptop, the
  slide opens in a panel beside the solution. On a phone, it opens under the step.
- **Checked source quotes.** Each step carries a short quote from its page. The backend checks the
  quote against the text of that page (see [Trust and verification](#trust-and-verification)).
- **AI-derived steps are labeled.** A step that the slides do not show points to the slide that
  explains its method: its button reads **Method on page N**, and it shows the quote from that page.
- **Optional AI practice examples.** The upload dialog has an **Add AI practice examples** switch.
  When it is on, the model also writes up to 8 new practice problems, each based on one slide. These
  problems are **AI-generated, not from the slides**. They carry an **AI-made** label, and all of
  their steps are AI-derived.
- **Model choice and backup model.** The upload dialog shows the models from `GET /models`: the
  default Gemini model, the backup Gemini model (when `GEMINI_FALLBACK_MODEL` is set), and the
  models of each OpenAI-compatible endpoint in `OPENAI_COMPAT_PROVIDERS`. With the default model,
  the backend tries `GEMINI_MODEL` first. If Gemini answers 500/503 (overloaded) or 429 (quota used
  up), it sends the same deck once to `GEMINI_FALLBACK_MODEL`. The other models run alone. The
  problem list shows **Found with …** with the model name.
- **Find problems again.** This button processes a deck again and replaces the stored result. If
  Gemini fails, the old result stays.
- **Shared processing timer.** Processing takes 1–3 minutes. The backend saves when it starts, so
  every tab and a reloaded page show the same timer. A second request for the same deck gets 409.
- **Google sign-in or guest use.** Students sign in with Google through Supabase, or continue as a
  guest. Everyone can open the **Dashboard** and the **Sample decks** page. Signed-in students also
  keep a list of their uploads in **My study guides** (with search and delete), and the dashboard
  shows their newest guides. **Guest uploads are deleted after 7 days.**
- **Delete your own study guides** (`DELETE /me/documents/{id}`).
- **Duplicate upload detection.** The backend names each file by its SHA-256 hash. An identical
  upload reuses the stored document and its result, so Gemini does not process it twice.
- **PDF, PPTX and PPT uploads.** A PowerPoint file goes to [Gotenberg](https://gotenberg.dev)
  (LibreOffice behind an HTTP API), which converts it to PDF. From then on, the deck is a PDF like
  any other: one slide is one page. Without `GOTENBERG_URL`, the server accepts PDF only.
- **Upload limits.** The same limits apply to every format (see [Upload limits](#upload-limits)).
  The upload dialog shows them before a student chooses a file, and checks the format and the
  size in the browser. The backend checks every limit again.
- **Demo samples.** Stored results that open with no AI call. Nobody can process them again.

## How it works

1. **Upload** (`POST /documents`). The backend checks the format and the size of the file. It
   sends a PPTX or PPT file to Gotenberg, which converts it to PDF. Then it checks that the PDF
   is real and extracts the text of each page with PyMuPDF. It stores the PDF in an
   S3-compatible bucket as `pdfs/<sha256>.pdf`, and the page text in TiDB. `<sha256>` is the
   fingerprint of the uploaded file, so the same PowerPoint file is converted only once.
2. **Process** (`POST /documents/{id}/process`). The backend sends the PDF and the page text to
   Gemini with a fixed instruction. Each page of the text starts with `=== PAGE n ===`. Gemini must
   answer with JSON that matches a Pydantic schema (`app/schemas.py`). The call uses `store=False`.
3. **Check and save.** The backend checks each step's quote against the text of its page. Then it
   saves the problems and steps in TiDB. A processed deck is answered from TiDB, not from Gemini.
4. **Read** (`GET /documents/{id}/problems`). The web app shows the solution and loads each slide
   as a PNG image from the backend.

`{id}` is a random public id of 22 characters, not a counting number. The model names always come
from the environment (`GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `OPENAI_COMPAT_*`). The code does
not contain them.

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| `GET` | `/health` | anyone | Returns `{"status": "ok"}`. Does not use the database. |
| `GET` | `/me` | signed-in user | Returns the user from the Supabase access token. |
| `GET` | `/me/documents` | signed-in user | Lists the user's study guides, newest first. |
| `DELETE` | `/me/documents/{id}` | signed-in user | Removes a deck from the user's study guides (see [Privacy](#privacy-and-data-storage)). |
| `GET` | `/models` | anyone | Lists the models a student can choose, the default first. |
| `GET` | `/samples` | anyone | Lists the demo samples, and whether each one is ready. |
| `POST` | `/samples/{file}/open` | anyone | Opens a sample deck. Stores and processes it first if it is not ready. |
| `GET` | `/upload-limits` | anyone | Returns the accepted formats, `max_upload_mb` and `max_pages`. |
| `POST` | `/documents` | anyone (guest or signed in) | Uploads a PDF, PPTX or PPT file. |
| `POST` | `/documents/{id}/process` | anyone with the id | Finds the problems. Options: `force=true` (process again), `model=<id from GET /models>` (`default`, `lite` or `<provider>:<model>`), `ai_examples=true`. |
| `GET` | `/documents/{id}/problems` | anyone with the id | Returns the stored problems and steps. |
| `GET` | `/documents/{id}/pages/{n}/image` | anyone with the id | Returns one page as a PNG image. |

Open `/docs` on the backend for the interactive API documentation. `GET /` redirects there.

## Upload limits

| Limit | Default | Setting | Applies to |
|---|---|---|---|
| Formats | PDF, PPTX, PPT | `GOTENBERG_URL` | PPTX and PPT need Gotenberg. Without it, PDF only. |
| File size | 30 MB | `MAX_UPLOAD_MB` | Every format. Also the PDF that Gotenberg makes from a PPTX or PPT file, because Gemini reads that PDF. |
| Length | 150 pages | `MAX_PAGES` | The pages of a PDF, or the slides of a PPTX or PPT file. |
| Conversion time | 120 s | `CONVERSION_TIMEOUT_SECONDS` | One PPTX or PPT conversion. |

The backend refuses an upload that breaks a limit, with a message that names the limit:

| Problem | Answer |
|---|---|
| A format that is not in the list | 415 |
| A file larger than `MAX_UPLOAD_MB` | 413, before the file is read when the request says its size |
| A `.pptx` or `.ppt` file whose content is not that format | 415, before the file goes to Gotenberg |
| A password-protected or damaged PowerPoint file | 400 |
| More pages or slides than `MAX_PAGES` | 413 |
| Gotenberg is busy (more than 10 waiting files) or unreachable | 503 |
| A conversion that takes too long | 504 |

## Trust and verification

SolveFirst keeps two separate facts for each step:

- **`ai_derived`** comes from Gemini. It means that neither the step nor its result is in the
  slides. The web app shows **AI-derived · not shown in the slides**. An AI-derived step cites the
  slide that explains its rule or method, and the web app shows that quote as *Based on page N*.
- **`quote_verified`** comes from our own check in `app/quote_check.py`. It means that the step's
  quote was found in the text of its page. When the check fails for a step that is not
  AI-derived, the web app shows **Page reference not auto-verified**.

The quote check tries four ways, from strictest to loosest:

1. Exact text, with case, spacing, curly quotes and dashes ignored.
2. Fuzzy text, for quotes of 20 characters or more (a score of 90 out of 100 allows a typo).
3. Compact math: both sides without spaces and without the notation that PDF text loses
   (fraction bars, `^`, braces, LaTeX commands).
4. Numbers: at least two numbers from the quote appear on the page in the same order.

**What verification means:** a verified quote means that the page reference was found on that
page. It does **not** mean that the step or the answer is mathematically correct. Students should
check AI-derived steps and AI practice examples against their notes or with their lecturer.

## Privacy and data storage

| Data | Where it is stored |
|---|---|
| Uploaded PDFs | The S3-compatible bucket (`pdfs/<sha256>.pdf`). The backend also keeps a disk cache in `uploads/`. |
| Uploaded PPTX and PPT files | Only the PDF made from the file is stored, as above. Gotenberg does not store the files that it converts. |
| Page text, problems, steps | TiDB. |
| Accounts | Supabase handles the Google sign-in. TiDB stores only the Supabase user id with a deck, not the email address or name. |

**Who can see a deck:** the API has no list of uploads. The only lists are `/samples` (the demo
samples) and `/me/documents` (a signed-in user's own decks). The problems and slide images of a
deck do not need a sign-in: anyone who has the random 22-character link can open them. Browsers
can keep a slide image for one day (`Cache-Control: public, max-age=86400`).

**How long a deck is kept:**

- **Guest uploads are kept for 7 days.** Seven days after its last upload, the backend deletes
  the document, its pages, problems and steps, and the PDF in the bucket. The upload dialog
  tells a guest this before they choose a file. The study guide page shows the date and time
  of the deletion. A new guest upload of the same file starts the 7 days again. An expired deck
  answers 404 at once. A background thread deletes the expired decks at startup and then every
  hour (`app/retention.py`).
- A signed-in upload does not expire. When a signed-in user uploads a file that a guest uploaded
  before, the deck goes into that user's list and stays.
- A signed-in user deletes a deck from **My study guides** (`DELETE /me/documents/{id}`). This
  removes the deck from that user's list. Identical files share one stored document. When no
  other account has the deck in its list, the backend also deletes the document, its pages,
  problems and steps, and the PDF in the bucket.
- Demo samples always stay.

**Gemini:** the backend sends the PDF and its page text to the Gemini API. The requests use
`store=False`, which asks Gemini not to store the interaction. The Gemini API terms for your plan
still apply.

**OpenAI-compatible endpoints:** when a student chooses one of these models, the backend sends the
PDF and its page text to that endpoint. With `OPENAI_COMPAT_<NAME>_SEND_PDF=false` it sends only
the page text. The terms of that provider apply.

**Logs:** the backend logs the Supabase user id and the internal document number for an upload, a
processing or a deletion. It does not log file contents, tokens or keys.

## Tech stack and project structure

- **Frontend:** React, Vite, TypeScript, TanStack Router, Tailwind CSS, KaTeX, Supabase JS. Bun
  installs the packages, and moon runs the tasks.
- **Backend:** Python 3.12, FastAPI, PyMuPDF, SQLAlchemy, boto3, PyJWT.
- **PowerPoint to PDF:** Gotenberg 9 (`gotenberg/gotenberg:9.16.0-libreoffice`, LibreOffice only).
- **AI:** Google Gemini through the Interactions API, and optional OpenAI-compatible endpoints
  through Chat Completions (OpenAI Python SDK). The model names come from the environment.
- **Data:** TiDB (MySQL protocol) and an S3-compatible bucket (RustFS in Docker, or AWS S3).
- **Production:** Docker Compose on one server. Every image is Alpine, except Gotenberg: it has
  no Alpine image, so it runs on Debian.

| Path | What it holds |
|---|---|
| `app/main.py` | The endpoints, CORS and the error handlers |
| `app/config.py` | Reads the settings from the environment or `.env` |
| `app/auth.py` | Checks the Supabase access token |
| `app/ai.py` | The models a student can choose, and the call to the chosen model |
| `app/prompt.py` | The fixed instruction that every model gets |
| `app/gemini.py` | The Gemini call and the backup model |
| `app/openai_compat.py` | The call to an OpenAI-compatible endpoint |
| `app/quote_check.py` | The four-step quote check |
| `app/pdf_text.py` | Checks the PDF, extracts the text, renders a page as PNG |
| `app/slides.py` | The upload formats and limits, and the PPTX and PPT conversion with Gotenberg |
| `app/pdf_store.py` | Saves and loads the PDFs in the S3 bucket |
| `app/models.py`, `app/schemas.py` | The database tables and the JSON shapes |
| `app/samples.py` | Stores and processes the sample decks, and the command that marks demo samples |
| `app/retention.py` | Deletes guest uploads 7 days after their last upload |
| `app/processing.py` | Saves the model's answer as problems and steps, and tracks a running processing |
| `frontend/src/routes/` | The pages: landing, sign-in, dashboard, study guides, sample decks, problem list, worked solution |
| `frontend/src/components/` | The upload dialog, the slide panel, the math, the shared layouts |
| `frontend/src/api.ts` | Every call from the web app to the backend |
| `frontend/src/useUploadLimits.ts` | The upload formats and limits that the upload dialog shows and checks |
| `frontend/src/processingJobs.ts` | The processing timer shared across tabs |
| `frontend/src/sampleJobs.ts` | The sample decks that are being prepared in this tab |
| `frontend/public/sample-decks/` | The sample deck PDFs |
| `tests/` | The backend tests (pytest) |
| `compose.dev.yml` | Local TiDB, RustFS and Gotenberg for development |
| `compose.gotenberg.yml` | Gotenberg with Caddy (HTTPS) and basic auth, for a separate server |
| `compose.prod.remote-gotenberg.yml` | Adds to `compose.prod.yml`: use that separate Gotenberg server |
| `compose.prod.yml`, `compose.prod.build.yml` | The production stack, and an optional local image build |
| `docker/` | The Dockerfiles and the TiDB and RustFS configuration |
| `scripts/setup-prod-env.sh` | Makes the production settings file |
| `.github/workflows/docker-images.yml` | Builds and pushes the production images |
| `render.yaml` | A Render Blueprint (see [Other deploy options](#other-deploy-options)) |
| `moon.yml`, `frontend/moon.yml`, `.moon/` | The moon tasks |
| `test_gemini.py`, `test_tidb.py` | Smoke tests that call Gemini and TiDB for real |

## Run locally

You need Python 3.12, Docker, [Bun](https://bun.sh) 1.4.3 and Node.js 24.16.0
(`frontend/.node-version`).

### Windows (PowerShell)

1. Create the Python environment (Miniforge or Anaconda):

   ```powershell
   conda create -y -n solvefirst python=3.12
   conda activate solvefirst
   pip install -r requirements.txt
   ```

2. Make your settings file. Then set `GEMINI_API_KEY` and `GEMINI_MODEL` in `.env`:

   ```powershell
   Copy-Item .env.example .env
   ```

   The other values in `.env.example` already match the local services from step 3.

3. Start the local TiDB, RustFS and Gotenberg (the first start builds the TiDB image):

   ```powershell
   docker compose -f compose.dev.yml up -d --build --wait
   ```

4. Start the backend in the first terminal:

   ```powershell
   uvicorn app.main:app --reload --reload-include .env
   ```

5. Start the web app in a second terminal:

   ```powershell
   cd frontend
   bun install
   bun run dev
   ```

6. Open <http://localhost:5173>. The backend is at <http://127.0.0.1:8000/docs>.

Warning: `docker compose -f compose.dev.yml down -v` deletes the local database and all uploaded
PDFs. Use `down` without `-v` to keep the data.

### macOS and Linux

With [moon](https://moonrepo.dev/docs/install), run these commands from the repository root:

```bash
moon run backend:install   # makes .venv and installs requirements.txt
cp .env.example .env       # then set GEMINI_API_KEY and GEMINI_MODEL
(cd frontend && bun install)
moon run dev               # starts TiDB, RustFS and Gotenberg, then the API (8000) and the web app (5173)
```

### Settings

Use placeholders like the ones below. Never commit `.env` or real values.

| Variable | Required | Value |
|---|---|---|
| `GEMINI_API_KEY` | yes | `<your-gemini-key>` from Google AI Studio |
| `GEMINI_MODEL` | yes | `<gemini-model-name>` |
| `GEMINI_FALLBACK_MODEL` | no | `<backup-model-name>`. Empty = no backup model. |
| `GEMINI_THINKING_LEVEL`, `GEMINI_FALLBACK_THINKING_LEVEL` | no | `minimal`, `low`, `medium`, `high` or `xhigh`. Lite models need `high` to write out the formulas. |
| `GEMINI_TIMEOUT_SECONDS` | no | Default `180` |
| `OPENAI_COMPAT_PROVIDERS` | no | Names of OpenAI-compatible endpoints, comma-separated, e.g. `openrouter,ollama`. Empty = Gemini only. |
| `OPENAI_COMPAT_<NAME>_BASE_URL` | for each name | `<base-url>`, e.g. `https://openrouter.ai/api/v1` or `http://localhost:11434/v1`. `<NAME>` is the name in capitals, with `-` as `_`. |
| `OPENAI_COMPAT_<NAME>_MODELS` | for each name | `<model-a>,<model-b>`. Each model is a choice in the upload dialog. |
| `OPENAI_COMPAT_<NAME>_API_KEY` | no | `<api-key>`. Empty for a local server that needs no key. |
| `OPENAI_COMPAT_<NAME>_LABEL` | no | The provider name that the student sees. Default: the name. |
| `OPENAI_COMPAT_<NAME>_SEND_PDF` | no | Default `true`: the model gets the PDF and its page text. Set `false` for models that cannot read PDF files; they get only the page text. |
| `OPENAI_COMPAT_<NAME>_JSON_MODE` | no | `json_schema` (default) or `json_object`. Use `json_object` when the server refuses JSON schemas. |
| `OPENAI_COMPAT_<NAME>_REASONING_EFFORT` | no | Sent as `reasoning_effort`, e.g. `high`. Empty = the model's default. |
| `OPENAI_COMPAT_TIMEOUT_SECONDS` | no | Default `180`. Applies to every OpenAI-compatible endpoint. |
| `TIDB_HOST`, `TIDB_PORT`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_DATABASE` | yes | `<tidb-host>`, `4000`, `<tidb-user>`, `<tidb-password>`, `<database>` |
| `TIDB_SSL` | no | Default `true`. Set `false` for the local TiDB from `compose.dev.yml`. |
| `TIDB_CA_PATH` | no | Empty = the certificates from the `certifi` package |
| `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | yes | `<bucket>`, `<access-key-id>`, `<secret-access-key>` |
| `S3_ENDPOINT_URL`, `S3_REGION` | no | Empty endpoint = AWS S3. Default region `us-east-1`. |
| `SUPABASE_URL` | no | `https://<project-ref>.supabase.co`. Empty = sign-in off, guests still work. |
| `SUPABASE_JWT_SECRET` | no | Only for Supabase projects that sign tokens with the legacy HS256 secret |
| `FRONTEND_ORIGINS` | no | Web app addresses for CORS. Default `http://localhost:5173,http://127.0.0.1:5173`. |
| `GOTENBERG_URL` | no | `http://localhost:3000` for the Gotenberg from `compose.dev.yml`. Empty = PDF uploads only. |
| `GOTENBERG_USERNAME`, `GOTENBERG_PASSWORD` | no | Basic auth for a Gotenberg on another server (`compose.gotenberg.yml`). Set both or neither. |
| `MAX_UPLOAD_MB` | no | Default `30`. The same for PDF, PPTX and PPT. |
| `MAX_PAGES` | no | Default `150`. Pages of a PDF, or slides of a PPTX or PPT file. |
| `CONVERSION_TIMEOUT_SECONDS` | no | Default `120`. Keep Gotenberg's `--api-timeout` shorter. |

The web app reads `frontend/.env.local` (see `frontend/.env.example`): `VITE_API_URL` (default
`http://127.0.0.1:8000`), `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. A production
build stops with an error when `VITE_API_URL` is not set.

To use Google sign-in, turn on the Google provider in Supabase. Then add
`http://localhost:5173/auth/callback` and the address of your deployed web app followed by
`/auth/callback` to **Redirect URLs**.

## Self-host production

The live API runs with `compose.prod.yml` on one server: the API, a TiDB cluster (PD, TiKV, TiDB),
RustFS and Gotenberg. Only the API has a published port. TiDB, RustFS and Gotenberg are on an
internal network without a route to the internet.
`.github/workflows/docker-images.yml` builds the images and pushes them to GitHub Container
Registry, so the server only pulls them.

1. Make the settings file. [`scripts/setup-prod-env.sh`](scripts/setup-prod-env.sh) asks for the
   values and generates the TiDB and RustFS passwords:

   ```bash
   scripts/setup-prod-env.sh
   ```

2. Pull the images and start the stack:

   ```bash
   docker compose -f compose.prod.yml --env-file .env.production pull
   docker compose -f compose.prod.yml --env-file .env.production up -d --wait
   ```

   To offer models from OpenAI-compatible endpoints, put the `OPENAI_COMPAT_*` variables in
   `.env.openai-compat` next to `compose.prod.yml` before you start the stack. The API container
   reads this file only. Without the file, the API offers only the Gemini models.

3. Put a reverse proxy with TLS (for example Caddy) in front of `127.0.0.1:8000`.

4. Build the web app with `bun run build` in `frontend/`, with `VITE_API_URL` set to the public
   API address. Serve `frontend/dist` from any static host. `frontend/public/_headers` holds the
   cache and security headers for Cloudflare Pages.

Warning: `down -v` deletes the database and all uploaded PDFs. Back up the volumes `pd-data`,
`tikv-data` and `rustfs-data`.

Warning: TiDB sets its passwords only on the first start of a new cluster. Do not change them in
`.env.production` afterwards. Change them in TiDB with `ALTER USER` first.

### Gotenberg on another server

LibreOffice uses much memory and CPU. To keep it off the API server, run
[`compose.gotenberg.yml`](compose.gotenberg.yml) on a second server. Caddy in front of Gotenberg
gets a Let's Encrypt certificate, and Gotenberg asks for basic auth.

1. On the Gotenberg server, copy `compose.gotenberg.yml`, make `.env.gotenberg` and start the
   stack. The comments at the top of the file give the commands.
2. On the API server, run `scripts/setup-prod-env.sh` again. Give the Gotenberg address
   (`https://<domain>`), username and password.
3. On the API server, add `compose.prod.remote-gotenberg.yml` to every command:

   ```bash
   docker compose -f compose.prod.yml -f compose.prod.remote-gotenberg.yml --env-file .env.production up -d --wait --remove-orphans
   ```

   `--remove-orphans` stops the local Gotenberg container.

### Other deploy options

[`render.yaml`](render.yaml) is a Render Blueprint for the backend (Python web service) and the web
app (static site). Render asks for each secret in its dashboard. Use a hosted TiDB and an S3
bucket with it, because the free Render server does not keep its disk. The Render server cannot
run LibreOffice: for PPTX and PPT uploads, set `GOTENBERG_URL` to a Gotenberg server that you run
elsewhere. Without it, the Render API accepts PDF only.

## Demo samples

Samples are decks whose results are stored. They appear under **Sample decks** in the web app,
open instantly without calling Gemini, and nobody can process them again (the API answers
409). That keeps the demo working even when Gemini is out of quota or overloaded.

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
python -m app.samples add <document id>
python -m app.samples remove <document id>
```

`<document id>` is the id in the web address (`/documents/<document id>`). A sample is stored in
the TiDB that `.env` points to. Sample slides are public, so use only decks that you may show.

## Tests

The tests do not connect to Gemini, TiDB or S3: they use an in-memory database and bucket. But
the app reads its settings when it starts, so the required variables must exist. Dummy values
are sufficient. `TIDB_PORT` must be a number.

PowerShell:

```powershell
$env:GEMINI_API_KEY="dummy"; $env:GEMINI_MODEL="dummy"
$env:TIDB_HOST="127.0.0.1"; $env:TIDB_PORT="4000"; $env:TIDB_USER="dummy"; $env:TIDB_PASSWORD="dummy"; $env:TIDB_DATABASE="dummy"
$env:S3_BUCKET="dummy"; $env:S3_ACCESS_KEY_ID="dummy"; $env:S3_SECRET_ACCESS_KEY="dummy"
pytest
```

Bash:

```bash
GEMINI_API_KEY=dummy GEMINI_MODEL=dummy TIDB_HOST=127.0.0.1 TIDB_PORT=4000 TIDB_USER=dummy \
TIDB_PASSWORD=dummy TIDB_DATABASE=dummy S3_BUCKET=dummy S3_ACCESS_KEY_ID=dummy \
S3_SECRET_ACCESS_KEY=dummy pytest
```

A `.env` with these variables also works. For the web app, run `bun run lint` and `bun run build`.

## Known limitations

- **A verified quote is not a correct answer.** The quote check finds the page reference only.
  The number check (level 4) is loose: a page with the same numbers in the same order passes.
- **Formulas that are images cannot be checked.** PyMuPDF reads no text from them, so their steps
  show **Page reference not auto-verified**.
- **The backup model is less accurate.** On a 19-page Arithmetic Coding deck with 8 example
  problems, the main model gave correct answers for all 8. Flash-Lite with thinking level `high`
  found all 8, but gave 4 wrong values in 3 of them.
- **AI practice examples are not from the slides.** Gemini writes them, and nobody checks them.
- **Gemini quota.** The Gemini free tier allows a small number of requests per model each day.
  When the quota is used up, processing fails until it resets.
- **One server, no high availability.** The production TiDB cluster has one node of each part and
  keeps one copy of the data.
- **x86-64 only.** The API image uses the `pymupdf-lite` wheel, which exists only for x86-64.
- **A converted PowerPoint file can look different.** LibreOffice draws the slides, not
  PowerPoint. Fonts that LibreOffice does not have are replaced, and animations, videos and
  images linked from the internet are not shown. When a slide looks wrong, export the deck as
  a PDF from PowerPoint and upload that PDF.

## AI assistance

- **Google Gemini** runs inside the product. It reads the uploaded PDF and returns the example
  problems and solution steps as structured JSON.
- **Claude Code (Anthropic)** assisted the implementation of the team's planned milestones. The
  team reviewed, ran and tested the code.
- **Claude (Anthropic)** helped draft the competition proposal.

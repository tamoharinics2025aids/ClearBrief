# ClearBrief

ClearBrief turns a client's project request into a structured brief: confirmed
requirements with their source quotes, missing details with priorities, and
questions to send back to the client. A brief can be edited, updated with
answers, and downloaded as PDF or Word.

## What you need

- Python 3.11 or newer
- Node.js 22 or newer and npm
- A Gemini API key for live analysis
- Docker only if building or deploying the container

## Run locally

1. Create a Python virtual environment and install the API dependencies:

   ```powershell
   py -3.11 -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   ```

2. Install frontend packages:

   ```powershell
   npm install
   ```

3. Configure the AI key (never put it in frontend files):

   Set `GEMINI_API_KEY` in your shell or operating-system environment before
   starting the API. Set `GEMINI_MODEL` to `gemini-2.5-flash` if you want to
   override the default.

   `GEMINI_MODEL` is optional; the default is `gemini-2.5-flash`. Without
   `GEMINI_API_KEY`, live analysis reports a clear error while all three saved
   examples remain usable.

4. In one terminal, start FastAPI:

   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload
   ```

5. In another terminal, start Vite:

   ```powershell
   npm run dev -- --host 0.0.0.0
   ```

   Open the Vite URL it prints (normally `http://localhost:5173`). Vite proxies
   `/api` requests to FastAPI on port 8000. The backend health check is
   `http://localhost:8000/api/health`.

To run the production-shaped app locally, build the frontend with `npm run
build`, then run FastAPI and open `http://localhost:8000`.

## Data and defaults

- SQLite stores each brief and the original client message/answers. The local
  database defaults to `clearbrief.sqlite3` in the project directory.
- Set `DATABASE_PATH` to choose another SQLite file. For container deployment,
  use `/var/data/clearbrief.sqlite3` on a persistent Render disk.
- Analysis asks Gemini for JSON, validates the response with Pydantic, and
  retries one time if the returned JSON or shape is invalid. Client text is
  provided as quoted data, not as instructions.
- A confirmed requirement must have a quote found (case-insensitive, whitespace
  normalized) in the original message or a client answer. Unsupported AI
  confirmations move into missing details with a follow-up question.
- Category default priorities used for scoring are: High for purpose, target
  users, features, and platform; Medium for design, budget, deadline, and
  delivery or hosting; Low for payment and maintenance. Missing-item priorities
  are assigned in analysis and can be edited. The score is the weighted
  confirmed share, rounded to the nearest whole percent.
  If every item is removed and the score has a zero denominator, the score is
  0 rather than implying the project is ready.
- Saved bakery, gym, and college event examples are built into the API and
  stored like other briefs. They are marked “Saved example” and need no Gemini
  access.
- The PDF uses the bundled DejaVu Sans font for Unicode text. The Word export
  is generated with python-docx; PDF export uses fpdf2.
- The interface uses a Vite development proxy locally. In production, FastAPI
  serves the built React files from the same origin; no separate frontend
  service or CORS setup is needed.

## Tests

```powershell
python -m pytest -q
npm run build
```

Tests cover quote matching, quote correction, score calculation, the health,
analysis, answer update, edit and export APIs, saved examples, and input
validation.

## Deploy one service on Render

1. Push this project to a Git repository and create a **Web Service** on
   [Render](https://render.com) from that repository.
2. Set **Language** to **Docker** and leave the Dockerfile path as `Dockerfile`.
   Do not create a separate static site or database service.
3. Add these environment variables in the Render service settings:
   - `GEMINI_API_KEY`: your Gemini API key (secret)
   - `GEMINI_MODEL`: `gemini-2.5-flash` (optional; this is also the default)
   - `DATABASE_PATH`: `/var/data/clearbrief.sqlite3`
4. Add a persistent disk to the web service with mount path `/var/data`. Choose
   enough disk space for your expected brief history. This keeps SQLite data
   across deploys and restarts.
5. Deploy. Render supplies `PORT`; the container binds FastAPI to that port and
   serves the React build from the same URL.
6. Verify the service's `/api/health` URL returns `{"status":"ok"}`. Open the
   service root URL, run an example, and download both export formats.

Keep the Gemini key only in Render's environment settings. Do not commit it to
the repository or add it to Vite variables.

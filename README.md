# Oneura

Oneura is a synthetic mind with an outer voice, a private thought, and a sleep cycle. The Android app lives in `app/`. An older mock browser page lives in `web/` and is still served by `python simple_server.py` on port 8000. This folder adds a portable web app with sign-in and a diary stored per person.

The new pieces are:

- `webapp/` — the React app (Voice, Inner, Dreams, Trace, Tune).
- `server/` — a small Node server. It serves the built app and makes every model call.
- `supabase/migrations/` — tables for the diary, in their own schema named `oneura`.

The model key stays on the server. The browser only receives the public Supabase URL and the public anon (or publishable) key.

## What you need

Copy `.env.example` to `.env` in the repo root and fill it in. None of these belong in git.

| Name | Where it is used | What to put |
| --- | --- | --- |
| `SUPABASE_URL` | Browser and server | The project URL, like `https://xxxx.supabase.co`. |
| `SUPABASE_ANON_KEY` | Browser and server | The anon key, or the newer publishable key. Not the service-role key. |
| `DATABASE_URL` | Server only | Session pooler or direct Postgres URL (port **5432**). Not the transaction pooler on 6543. |
| `SUPABASE_JWT_SECRET` | Server only | Leave blank for a project that signs tokens with ES256 or RS256. Set the JWT secret only if the project still uses the old HS256 shared secret. |
| `AI_PROVIDER` | Server only | `gemini` (the default) or `openai`. |
| `GEMINI_API_KEY` | Server only | A Google AI Studio key. |
| `GEMINI_MODEL` | Server only | Defaults to `gemini-2.5-flash`. |
| `OPENAI_BASE_URL` | Server only | For `AI_PROVIDER=openai`. Ollama on the same machine is `http://127.0.0.1:11434/v1`. |
| `OPENAI_API_KEY` | Server only | Blank is fine for a local Ollama. |
| `OPENAI_MODEL` | Server only | The model name that endpoint expects. |
| `PORT` | Server | Defaults to 8080, so it can run beside the old mock server on 8000. |
| `RATE_LIMIT_MAX` and `RATE_LIMIT_WINDOW_SEC` | Server | How many model calls one signed-in person can make. The count lives in memory, so run one server process. |

`ONEURA_PREVIEW=1` draws the tabs with sample text and leaves every mind control disabled. It never calls the model. Leave it at `0` for normal use.

## Run it on this machine

You need Node 20 or newer.

```bash
npm install --prefix server
npm install --prefix webapp
npm run build
npm start
```

Open `http://127.0.0.1:8080`.

For UI work, run the server in one terminal (`npm start`) and the Vite dev server in another (`npm run dev --prefix webapp`), then open `http://127.0.0.1:5173`. Vite forwards the API to port 8080.

`npm test` runs the server tests. They do not call Gemini and they do not touch a hosted database.

## Sign-in and the diary

Email magic link is the main sign-in. Password sign-in and a one-time code are on the same screen. A magic link has to open in the same browser.

Nothing is sent to the model until someone is signed in. The server checks the Supabase access token on every model call, including `/think`, `/reflect`, and `/dream`.

The diary (messages, the private thought, reflections, dreams, the trace, the context script, and the Thought toggle) is stored for that user. On the first sign-in, if this browser still has the old `oneura-mind` localStorage diary, Oneura offers to import it. Importing the same diary again does not duplicate rows. Clear memory asks first, then deletes only that user's messages, reflections, dreams, and traces. The context script stays.

`subscription_status` is an empty column on the profile for a later paid plan. The app does not set it, and the database does not let a signed-in user set it.

## Apply the database migration

Do this yourself, in the Supabase project you already share with EchoMind. The file is `supabase/migrations/20261201120000_create_oneura_schema.sql`.

1. Open the SQL editor for that project.
2. Paste the whole file and run it once.

It only creates the schema `oneura`, plus tables, indexes, row-level policies, and grants inside that schema. Each diary table has a foreign key to `auth.users`, so deleting a user removes their Oneura rows. It does not alter, drop, or read EchoMind's tables, and it does not change `auth.users` itself.

You do **not** add `oneura` to the Data API exposed schemas. The browser never queries these tables. The Node server connects with `DATABASE_URL`, then runs each request as the signed-in user (`SET ROLE authenticated`), so row-level security still applies. The anon key cannot see the diary.

If a later tool reports that the schema is missing from the API, leave it that way. Exposing it is not required and would put the tables on the public API.

## Auth URLs to configure

In the Supabase dashboard, open **Authentication → URL configuration**.

- Set **Site URL** to the origin people actually use, for example `https://oneura.example.com` or `http://127.0.0.1:8080` while you are trying it locally.
- Add these **redirect URLs** (the `/**` matters):
  - `http://127.0.0.1:8080/**`
  - `http://localhost:8080/**`
  - `http://127.0.0.1:5173/**`
  - `http://localhost:5173/**`
  - `https://your-real-host/**`

Email sign-in is on by default. If password sign-up says to confirm the address, that is the "Confirm email" setting. The magic link does not need a custom email template. If you would rather type a code than click a link, edit the magic-link template so it shows `{{ .Token }}`, then use "I have a code" on the sign-in screen.

## Deploy with Docker

The image builds the web app and starts the same Node server. Pass the env vars in. Do not bake `.env` into the image.

```bash
docker build -t oneura .
docker run --rm -p 8080:8080 --env-file .env oneura
```

On a Raspberry Pi or any other Linux box, the same two commands are enough. Node 22 is inside the image, so the host only needs Docker. To run without Docker, install Node 20+ and use `npm run build` then `npm start` as above.

The server listens on `0.0.0.0` and `PORT` (8080 unless you change it). Put Caddy, nginx, or the host's firewall in front if you want HTTPS. Supabase still has to be reachable from that machine, and so does Gemini unless you point `AI_PROVIDER` at a local Ollama.

## Android server brain

`POST /think`, `POST /reflect`, and `POST /dream` speak the same JSON as `simple_server.py`, and they require `Authorization: Bearer` with a Supabase access token.

- `/think` with `{ "prompt": "..." }` returns `{ "reply", "innerMonologue" }`.
- `/reflect` with `{ "origin": "manual" }` returns `{ "insight", "insightType", "strategy" }`. Any other origin returns `{ "insight", "insightType" }`.
- `/dream` with `{ "sleepStage": "LIGHT" | "DEEP" | "REM" }` returns `{ "sleepStage", "narrative", "memoryConsolidationSummary", "insight", "personalityInsightEvolved" }`.

Replies are also saved to that user's diary, so the phone and the website share one memory. The old mock server on port 8000 is unchanged and still does not need a token.

## Tests

```bash
npm test
npm run build
```

`server/test/rls.test.js` applies the migration to a throwaway local Postgres if `ONEURA_TEST_DATABASE_URL` is set (or if `postgres://oneura_test:oneura_test@127.0.0.1:5432/oneura_test` answers). It skips otherwise. It never connects to the hosted project.

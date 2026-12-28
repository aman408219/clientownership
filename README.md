<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/65a29070-bdc2-4302-8e22-f092fbe3ba79

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Vercel

### Demo (current)

`vercel.json` runs `npm run build:demo`. The API code runs inside the browser and saves to
`localStorage`, so no server or database is needed. Each browser has its own separate data, and
GoHighLevel is not connected.

The accounts are created on the first visit, all with the password `123456789`: `admin`,
`agent.priya`, `agent.rohan`, `broker.vikram`, `broker.ananya` and `broker.kabir`. They are defined
in `src/demo/backend.ts`.

### Live, with shared data

1. Set `buildCommand` in `vercel.json` to `npm run build && node scripts/build-vercel.mjs` and
   remove `outputDirectory`.
2. Connect a Postgres database (for example Neon, under **Storage**) so that `DATABASE_URL` is set.
3. Add the environment variable `ADMIN_PASSWORD` and sign in with login ID `admin`. Without it, the
   first person to open the site can claim the admin account.
4. For GoHighLevel, add the `GHL_*` variables from `.env.example`.

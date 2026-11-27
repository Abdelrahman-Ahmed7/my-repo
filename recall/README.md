# Recall — Phase 1

## Supabase
1. Create a project. In SQL Editor run `supabase-schema.sql`.
2. Authentication → URL Configuration: add your Cloudflare Pages URL as Site URL.
3. Settings → API: copy the Project URL and the anon public key.

## Cloudflare Pages
1. Push this folder to GitHub, then Workers & Pages → Create → Pages → Connect to Git.
2. Build command: `npm run build` — Output directory: `dist`
3. Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `NODE_VERSION=20`
4. Deploy. (Or: `npm run build && npx wrangler pages deploy dist`)

Local: copy `.env.example` to `.env`, then `npm install && npm run dev`.

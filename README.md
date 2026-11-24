# RecruitOS

RecruitOS is a recruitment-agency workspace for CRM, hiring delivery, documents, billing, collections, vendors and reporting.

## Run locally

1. Install Node.js 22 or later.
2. Run `npm install`.
3. Start the API with `npm run api`.
4. In a second terminal, start the web app with `npm run dev`.
5. Open `http://127.0.0.1:5173/`.

The local API binds to `127.0.0.1:4174`; Vite proxies `/api` requests to it. Stop both processes to shut the app down.

## Current online deployment boundary

- Cloudflare Worker `recruitos` serves the frontend assets and SPA routes.
- The Worker proxies `/api` and `/api/*` to an upstream API.
- The current production Worker source still has a Render API origin fallback (`https://recruitos-api.onrender.com`). Therefore, the project has **not** completed its Render-to-Cloudflare backend migration.
- The RecruitOS Supabase project is active and has an initial database foundation, but the full tenant registry, durable session and vendor portal schema remains under review/staging validation.
- PR #4 (Cloudflare proxy fix) is merged. PR #3 (tenant isolation foundation) remains open/draft and must not be treated as production-ready.

Do not infer production readiness from the Cloudflare frontend being available. Backend runtime migration, schema reconciliation, tenant authorization/RLS validation, private-file storage, backup/restore and end-to-end release checks remain required.

## Local data and documents

The local API stores workspace records, encrypted document files and the local document key in `data/`. This folder is excluded from Git. Back up and restore the whole `data/` folder while the API is stopped; losing the local document key makes encrypted files unreadable. Owner JSON exports are portable backups and contain document contents in readable form, so store them privately. Never commit real candidate resumes, client agreements, credentials or workspace exports.

## Project references

- Product requirements: `docs/RecruitOS-PRD-v1.0.txt`
- UI blueprint: `docs/RecruitOS-UI-UX-Blueprint.md`
- Data blueprint: `docs/RecruitOS-Database-Schema.md`
- Delivery status: `docs/RecruitOS-Implementation-Roadmap.md`
- Online launch checklist: `docs/Online-Launch-Checklist.md`
- Cloudflare proxy and Render migration status: `docs/cloudflare-api-proxy-recovery.md`

## Checks

- `npm test` runs API and Worker tests.
- `npm run build` creates the production front-end build in `dist/`.
- `npm run lint` runs Oxlint.

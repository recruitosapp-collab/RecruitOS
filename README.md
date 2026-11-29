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

- Production is served by the Cloudflare Worker `recruitos`; `main` is the sole Production branch.
- The Worker handles native API route families first. The remaining Node-parity routes retain a guarded legacy fallback only when an explicit HTTPS `RECRUITOS_API_ORIGIN` and exact `RECRUITOS_API_ORIGIN_ALLOWED_HOST` are configured.
- The Worker no longer has a hard-coded Render API origin. Preview rejects Render-hosted API origins and disables legacy fallback in its checked-in configuration.
- Render service `recruitos-api` remains active as standby until Preview, data/auth parity and rollback gates pass. It is not the default Worker origin.
- The clean integration branch is `codex/recruitos-clean-consolidation-20261129`; it is not Production and has no release PR yet.
- The RecruitOS Supabase migrations and Worker modules are under isolated Preview/PostgreSQL validation. Do not infer production readiness from source-level coverage alone.

Do not infer production readiness from the Cloudflare frontend being available. Nineteen Node method/path combinations still need native Worker parity, and authentication, tenant isolation, private-file storage, billing, imports/exports, full frontend E2E and rollback remain release gates.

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

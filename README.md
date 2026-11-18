# RecruitOS

RecruitOS is a local recruitment-agency workspace for CRM, hiring delivery, documents, billing, collections, vendors and reporting.

## Run on Windows

1. Install Node.js 22 or later.
2. Open this folder in VS Code and run `npm install` once.
3. Start the API in one terminal with `npm run api`.
4. Start the web app in a second terminal with `npm run dev`.
5. Open `http://127.0.0.1:5173/`.
6. On first launch, the workspace owner creates the first admin account. Keep the password private and store it in a password manager.

The API binds to `127.0.0.1:4174`. The Vite development server proxies app requests to that local API. Stop both terminals to shut the app down.

## Local data and documents

The API stores workspace records in `data/` (users, roles, workspace records and document metadata/files). This folder is excluded from Git. Back it up while the API is stopped; restore the folder before starting the API. Do not commit real candidate resumes, client agreements, credentials or workspace exports.

## Project notes

- Product requirements: `docs/RecruitOS-PRD-v1.0.txt`
- UI blueprint: `docs/RecruitOS-UI-UX-Blueprint.md`
- Data blueprint: `docs/RecruitOS-Database-Schema.md`
- Delivery status and remaining work: `docs/RecruitOS-Implementation-Roadmap.md`

## Current deployment boundary

This build is for local development and a single local workspace. It is not production-hardened or multi-agency hosted: records use local JSON storage, sessions are held in API memory, and there is no private cloud file store, database migration, durable audit log, backup automation, or configured AI provider. Do not expose the development server to the public internet. Paid services, external integrations and production deployment require a separate approved implementation.

## Existing project checks

- `npm run build` creates a production front-end build in `dist/`.
- `npm run lint` runs the configured Oxlint checks.

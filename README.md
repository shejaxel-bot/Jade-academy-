# Jaxe Academy

**Uburezi Buzira Inenge** — the Jaxe Academy public website and school-management API.

This repository contains the public school website, role-based school portals, an Express API, and the authenticated Digital Library.

## Project structure

- `index.html` — public homepage and shared portal sign-in.
- `pages/` — school information, academic sections, events, contact and Digital Library pages.
- `admin-dashboard.html` — administrator workspace.
- `student-dashboard.html`, `parent-dashboard.html`, `teacher-dashboard.html` — authenticated role dashboards.
- `server.js`, `index.js`, and controller files — Express API and route handlers.
- `database.sql` — authoritative schema for the current API. `database/schema.sql` is legacy reference only. `database/migrations/` contains additive migrations.
- `pages/library-assets/` — Digital Library frontend assets.
- `pages/portal-assets/` — shared role dashboard styles and scripts.

## Requirements

- Node.js 20 or newer.
- npm.
- A MySQL-compatible database. The project has been configured for TiDB Cloud.
- A valid database account and application secrets supplied through environment variables.

## Local setup

1. Clone the repository and enter its directory.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env`.
4. Set the database connection values and a strong JWT secret in `.env`.
5. Start the API:

   ```bash
   npm start
   ```

The API listens on port `5000` by default. The `/health` endpoint reports whether the API process is responding. Startup waits for a successful database connection.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `PORT` | API port; defaults to `5000`. |
| `NODE_ENV` | Runtime environment. Use `production` when deployed. |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL/TiDB connection. |
| `DB_SSL` | Set `true` when the database provider requires TLS. |
| `JWT_SECRET` | Secret used to sign and verify access tokens. Use at least 32 random characters. |
| `JWT_EXPIRES_IN` | Token lifetime; defaults to `7d`. |
| `CLIENT_URL` | Comma-separated allowed frontend origins for CORS. |
| `TRUST_PROXY` | Set `true` only behind a trusted reverse proxy. |
| `LIBRARY_UPLOAD_DIR` | Private, persistent Digital Library file storage directory. |

Never commit `.env`, database passwords, JWT secrets, private uploads, or real student data.

## Frontend and API configuration

The HTML pages are static files; `server.js` starts the API and does not expose the repository root as a public static directory.

- During local development, serve the website with a local static server and run the API on port `5000`.
- The shared `api-config.js` selects localhost for local development, derives the forwarded API hostname for standard GitHub Codespaces port previews, and uses same-origin requests for a combined frontend/API deployment.
- If the website and API are deployed on different hosts, set `window.JAXE_API_URL` to the API origin before loading `api-config.js`.
- Configure the API's `CLIENT_URL` to the exact frontend origin(s). Do not use a wildcard origin with credentials.
- The frontend and API must use HTTPS in production.

## Database setup

Use the existing `jaxe_academy` database and the verified application schema. Do not run the old reference schema over a populated production database.

The Digital Library migration is additive:

```sql
database/migrations/001_create_library_resources.sql
```

It creates `library_resources` and references the existing `users(id)` primary key. Review the target database before applying migrations. Do not drop or recreate existing school tables to install the Library.

## Digital Library storage

Library metadata is stored in the database. Uploaded files are stored outside the public website directory and downloaded through authenticated API routes.

For production, configure `LIBRARY_UPLOAD_DIR` to a persistent private volume or replace local disk storage with a private object-storage service. Do not rely on an ephemeral deployment filesystem for school resources. The current upload limit is 25 MB per file.

## Authentication and roles

The API uses bearer JWTs and checks that accounts remain active. Role-specific routes enforce permissions for administrators, teachers, parents and students.

- Students can view their own profile, grades, attendance and fee statement.
- Parents can view only student profiles linked through `students.parent_id`.
- Teachers can access classes and subjects assigned to them; homeroom attendance permissions are checked separately.
- Administrators manage users, classes, teachers, fees, attendance, grades and Library publishing.

Create the first administrator using the reviewed script:

```bash
npm run create-admin
```

Run it only in a trusted environment with the correct database connection. Follow its prompts and keep the generated credentials private.

## Verification

Run the automated checks before merging or deploying:

```bash
npm run check:syntax
npm test
```

GitHub Actions runs backend syntax checks and automated tests on pull requests to `main`.

## Known deployment tasks

Before public launch:

1. Set production database, TLS, JWT, CORS and API-origin environment variables.
2. Configure persistent private Library file storage.
3. Serve the static frontend from a proper static host or a dedicated public web root. Do not expose the repository root through Express static middleware.
4. Confirm the school's authoritative phone numbers and email address; the current page content includes legacy contact details that should be verified before publication.
5. Test real student, parent, teacher and administrator accounts, Library downloads, and the contact form on the deployed HTTPS domains.
6. Confirm backups, monitoring, and recovery procedures for the school database and uploaded files.

## Security note

Do not use real student or parent records in development tests. Use test accounts and non-sensitive sample data. Review role permissions and backup procedures before production use.


## Student admissions

The admissions workflow is an additive feature built on the current API schema:

1. Parents and guardians submit an application at `pages/admissions.html`.
2. Administrators review applications at `admin-admissions.html` (also linked from the Admin dashboard).
3. Approval creates the student account and student profile in one database transaction and links a parent account.
4. Administrators can also register a student directly from the Admissions workspace.
5. New accounts remain inactive until a one-time password setup link is completed. Setup links expire after 72 hours and can be used once. The student signs in with the generated `STU-...` user code and chosen password; the same login is used for the Student Portal and Digital Library.

### Admissions migration and account setup

Review and apply `database/migrations/002_create_admissions.sql` once to the same TiDB/MySQL database used by the API. It creates only `admission_applications` and `account_setup_tokens`; it does not recreate or alter existing school tables.

The current repository does not configure an email delivery provider. The admin workspace therefore displays each new account's one-time setup link after approval/registration. Share that link with the intended parent/student through a trusted private channel. If a link is lost or expires, administrators can issue a replacement for an inactive student/parent account from the Admissions workspace; the previous unused link is invalidated. Do not post setup links in public messages or commit them. Configure an email provider before automating delivery.

Run `npm run check:syntax` and `npm test` before deployment. Do not run migrations against the live school database until the SQL has been reviewed and a backup is available.

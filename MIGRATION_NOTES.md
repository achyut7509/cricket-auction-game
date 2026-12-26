# Migration notes and verification status

## What was changed

- Removed Base44 SDK and Vite plugin dependencies from `package.json` and lockfile.
- Removed the Base44 project configuration folder, virtual document scripts, Base44-specific Vite wiring, and Base44-managed error reporting.
- Replaced Base44 entity storage calls with a D1-backed compatibility repository. The original auction, room, bidding, match simulation, CSV validation/import, dashboard, and route business logic files remain in the project.
- Created SQLite/D1 tables for all 15 original entity collections, plus local users and sessions.
- Replaced platform authentication UI with local email/password registration and login. Passwords are PBKDF2-SHA-256 hashed; sessions are stored as token hashes.
- Added local D1 initialization and Cloudflare deployment instructions.

## Functionality that needs an external provider or data export

- Base44-hosted email OTP, MFA, social login, consent flows, and password-reset emails were platform services. They are not faked in this migration. The self-hosted edition uses email/password; configure an independent email/OAuth provider before re-enabling those flows.
- The Base44 AI gateway was removed. The project does not call a paid AI gateway. No AI replacement is configured in this package.
- The ZIP contained application source and entity definitions, not an export of the live Base44 database. Player/stat CSV imports can be used to seed data. Existing hosted auction rooms, bids, match deliveries, and history require export/import from the old instance if they must be retained.
- Cloudflare free-tier quotas apply to production D1/Workers. The plan is not unlimited; test expected concurrent bidders and spectators before an event.

## Verification

- SQLite migration SQL was executed against an in-memory SQLite database successfully; it creates 17 tables (15 entity tables plus users and sessions).
- JavaScript syntax checks passed for the new database/auth modules and retained server-function modules.
- A full Vite production build could not be run in this environment: npm dependency installation timed out, leaving Vite unavailable. Run `npm install` with Node.js 22.19+ and then `npm run build` on your machine before deployment.

## First administrator

After registering the first account, promote it using the SQL command in README.md. This is intentionally an explicit operator action rather than granting administrator rights to every first visitor in production.


## Host player management extension

- Added a dedicated Host-only player management server-function module with role checks on every read/write operation.
- Added CSV and XLSX import for the exact 21-column host player format. Empty optional statistics are stored as `NULL`; Player Name and non-negative Base Price are mandatory.
- Added row preview/validation, duplicate handling, all-field add/edit, CSV export, selected-player export, bulk base-price updates, and soft archive operations.
- Added import/edit audit entries in `ImportHistory`.
- Updated the Host credentials to `host@123` / `host@123456` and the post-login destination to `/admin/players`.
- Auction room creation now uses Host-managed master players as fallback candidates when no tournament-specific record exists. Existing tournament/year records take precedence. The master Base Price is snapshotted into newly created auction pools; changing it later does not mutate existing room pools.
- The application stores player records as JSON documents in D1, so these new master fields do not require a destructive SQL migration.

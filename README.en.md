# GKS

[Türkçe](README.md) | **English**

GKS is an independent, personal full-stack portfolio project that brings together personnel, door access, shifts, leave and attendance/overtime workflows. The physical device layer is represented by synthetic access records; the application is not a commercial access control product.

V2.1 is live. Read-only demo: **https://gksdemo.com** (sign in with "Demoyu İncele"; data is synthetic, write operations are disabled). Use the local setup below for full administration.

It uses a React/Vite frontend, an Express API, PostgreSQL and Socket.IO. Its core technical topics are attendance and night-shift calculation, audit consistency through transactions, role checks, preservation of historical records, and reproducible synthetic data.

The user interface, API messages, database identifiers and the linked documents are in Turkish.

## License

GKS is offered under **PolyForm Internal Use 1.0.0 + an additional personal learning permission**. Students and individuals may use and modify it for private, non-commercial learning; internal use within a company is also allowed. Distributing, selling or offering the original or modified software as a service to third parties is not permitted. See the [binding terms](LICENSE), the [standard license text](docs/licenses/PolyForm-Internal-Use-1.0.0.md) and the [Turkish explanation](docs/lisans-kullanimi.md). Third-party dependencies have their own licenses.

## Demo screenshots

Taken from the local demo; every company, person, door and movement record is fictional. The reference day is 30 October 2026.

![Home page, light theme](docs/images/v2-ana-sayfa-acik.png)

![Period attendance report: October 2026, all personnel, light theme](docs/images/v2-donemsel-puantaj-acik.png)

![Facility Design: two-floor demo factory plan, dark theme](docs/images/v2-tesis-tasarimi-koyu.png)

![Live Simulation: a Saturday morning shift in a personal sandbox, dark theme](docs/images/v2-canli-simulasyon-koyu.png)

## Architecture

```mermaid
flowchart LR
    UI[React / Vite] -->|HTTP API with JWT| API[Express / Zod / RBAC]
    API -->|Parameterized SQL and transactions| DB[(PostgreSQL)]
    API -->|Socket.IO after commit| UI
    CLI[Migration / admin / demo seed CLI] --> DB
```

In development, Vite proxies requests to the backend. In the local Docker setup, nginx serves the built frontend and forwards API/Socket.IO connections to the backend; PostgreSQL is managed separately. In the single-server deployment, Caddy provides HTTPS and sends API/Socket.IO requests directly to the backend, and PostgreSQL runs with TLS in the same Compose stack on an internal network closed to the internet ([hosting guide](docs/hosting.md)). There is no connection to a physical card reader or door opener.

The [calculation rules](docs/V1-hesaplama-kurallari.md) explain tolerance, night shifts, missing scans, meal/break time and weekly rest days, with examples.

The [data model](docs/V1-veri-modeli.md) describes the main tables, their relationships and the migration order.

## Running locally

Node.js 24 and a reachable PostgreSQL (18 recommended) are required. An optional PostgreSQL 18 instance for development is in `database/compose.development.yaml`: define `GKS_DEV_PG_PASSWORD` in `database/.env` and run `docker compose -f database/compose.development.yaml -p gks-dev up -d`; the server listens only on `127.0.0.1:5433` and data stays in the `gks-pg-data` volume. Run `npm ci` in both package folders. Copy each folder's `.env.example` to `.env` and fill in the backend connection and a strong, random `JWT_SECRET`. Because PostgreSQL lowercases unquoted names, `DB_NAME` consists of lowercase letters, digits and underscores (e.g. `gksdb`). `DB_SSL=false` can be used for local development; TLS is mandatory in production. Do not commit these files.

For an empty database, in the backend folder:

```sh
npm run db:init
npm run db:migrate
npm run admin:create
```

The first-admin command reads the `BOOTSTRAP_USERNAME` and `BOOTSTRAP_PASSWORD` environment variables; the password must be at least 10 characters and at most 72 bytes in UTF-8 (the bcrypt limit). It does nothing if an account already exists. Keep the privileged account used to create/upgrade the database separate from the normal application account.

After installation, configure the [application database role](docs/database-roles.md) for the normal service account. `db:runtime-role` grants only the business-table permissions it needs; migration and schema privileges stay with the installation account.

For an existing database, take a backup first and verify it by restoring it into a separate database. Try `db:migrate` on that copy first. Incompatible records are never deleted automatically; if the upgrade fails, inspect the data.

In two terminals:

```sh
npm start --prefix gks_backend
npm run dev --prefix gks_frontend
```

Frontend: http://127.0.0.1:5173. Vite proxies `/api` and `/socket.io` to the backend. By default the app is reachable only from the local machine.

For a full local Docker setup, follow the [empty DB → migration → first admin → optional seed → nginx](docs/local-docker.md) steps. Local use explicitly adds the `compose.local.yaml` overlay; a production setup that connects to a separately managed PostgreSQL uses only `compose.yaml`. For a single-server setup including PostgreSQL and HTTPS, follow the [hosting guide](docs/hosting.md).

## Checks

```sh
npm test --prefix gks_backend
npm test --prefix gks_frontend
npm run lint --prefix gks_frontend
npm run build --prefix gks_frontend
npm audit --prefix gks_backend --audit-level=high
npm audit --prefix gks_frontend --audit-level=high
node --test scripts/test/*.test.js && node scripts/prepare-release.js
```

This list matches the CI checks job; the last line verifies the release export tooling.

Database tests are skipped by default. Prepare a local PostgreSQL connection in the backend `.env` file and run from the repository root:

```sh
npm run test:db --prefix gks_backend
```

Each test suite creates a new, randomly named `gkstest_` database, runs the real migration command twice and prepares its own synthetic accounts, personnel and shifts. No ready-made demo account, old password or backup restore is needed. `DB_NAME` in `.env` is never used as a test or cleanup target. The connection account must be able to create and drop databases and roles (`CREATEDB`, `CREATEROLE`; role tests use temporary server-wide roles); use a development PostgreSQL server only. Tests refuse to run with `NODE_ENV=production`.

Cleanup drops only the database created by that run, and also runs when a test fails. If the process is killed, a temporary DB may remain; the tool does not delete old DBs on the next run. To run a single suite, use `RUN_DB_TESTS=true node --test test/integration.test.js` or `RUN_SIM_TESTS=true node --test test/seeder.test.js` in the backend folder.

The GitHub Actions configuration covers unit tests, linting, the build and the dependency audit. A separate database job, once a temporary PostgreSQL 18 service (tr-TR ICU) is ready, runs clean install/migration, API, demo, role and live connection tests; it builds the backend/frontend Docker images and checks that the migrations are included in the backend image, the hosting Compose file and the database certificate script. The password in that job is a sample for the temporary CI service only; no real environment secret is used. Each suite still creates and drops its own database. There is no automatic deployment.

## How it works

- `admin` manages records. `user` can read reports and lists; mutating APIs require an administrator.
- Changing a password invalidates existing sessions. Role and session version are checked on every API request and periodically on open socket connections.
- Reports account for shift exits that spill into the next day, shift history, approved leave and personnel hire/termination dates. Calculated overtime is kept separate from approved overtime; a zero-minute approval is preserved.
- Stored `timestamp` values without a time zone are treated as Turkey local time. Although the driver carries them in UTC form, the UI does not add three hours again. Day selection uses `BUSINESS_TIMEZONE=Europe/Istanbul`; the database session opens in the same time zone, so `LOCALTIMESTAMP` and `CURRENT_DATE` give the business day. Integration with real device timestamps is out of scope for V1.
- Personnel, department and log searches are case- and accent-insensitive (`ISIK` → `Işık`, `isci` → `İŞÇİ`). Card number, employee number and panel username are unique case-insensitively.
- Facility design (Tesis Tasarımı menu): an administrator adds floors, draws zones as polygons (drag, add and delete vertices; a self-intersecting zone is not saved) and places doors on zone borders or creates new doors from the plan. A door connects two zones on the same floor, or a zone to the outside, and can be one-way (turnstile); the panel shows what each direction means for attendance. Stair/elevator zones in the same vertical group connect floors. An empty plan can start from the Office (one floor) or Factory (two floors) template (missing door types are added; in a simulation environment all active personnel are granted access to the added doors). The plan is saved as a whole in one request and written to the door audit log; editing is done on a wide screen, phones can view the plan.
- Simulation is off by default and never runs in production. It requires backend `ENABLE_SIMULATION=true`, frontend `VITE_ENABLE_SIMULATION=true` and a separate `gksreview_`/`gkstest_` database. It only adds personnel and doors; by default, generating access records deletes and regenerates the existing records in the selected range.

Release scope, upgrade and rollback steps: [V2.1 release notes](docs/V2.1-surum-notlari.md), [V2 release notes](docs/V2-surum-notlari.md), [V1 release notes](docs/V1-surum-notlari.md).

## Overtime decision contract (V1)

For new leave, the date ranges of approved and pending records may not overlap, start and end days included; rejected leave does not block. If legacy data has more than one approved leave on a day, attendance does not pick one arbitrarily: it shows **İzin Çakışması** (leave conflict), leaves the calculated overtime at zero and rejects new single/bulk overtime decisions with 409 until the records are fixed. An overtime decision saved earlier is not deleted. The Leave screen marks the overlapping approved/pending records; once the wrong record is cancelled, the report is recalculated.

`Hesaplanan_Dk` is the duration the server calculates from the current shift/access records. `Onaylanan_Dk` is the duration in the administrator's decision; `Fazla_Mesai_Dk` carries that duration only for an approved decision and is zero otherwise. These meanings are the same in the daily attendance and the overtime list. The decision note, the deciding account and the time of the last decision are returned in `Mesai_Aciklama`, `Mesai_Islemi_Yapan` and `Mesai_Islem_Zamani`. The overtime table keeps the latest decision. Starting with this version, every decision's previous/new status, minutes and note are also stored as a `MESAİ KARARI` entry in the System and Activity History screen; earlier versions are not reconstructed retroactively.

During single and bulk approval the calculation is redone inside the same SQL transaction. The `hesaplanan_dk` field sent by older clients is optional and not used for the calculation. The approved duration must be an integer between **0 and min(2880, calculated + 120) minutes**; this keeps the current UI's 120-minute administrator adjustment margin. Rejecting or putting on hold resets the approved duration to zero. If the employee is not within the report scope for that day, 404 is returned; exceeding the limit or a duplicate employee/day row returns 400. If any row of a bulk operation fails, the whole operation is rolled back. Concurrent decisions for the same person are applied in order; the last successful decision wins.

The overtime list shows positive calculated durations and records that already have a decision; a reject/hold decision does not disappear because of a zero approval or a calculation that later dropped to zero. If report data changes, the calculation saved at approval time may differ from the current report calculation; the scope of the historical data used is explained in the historical record contract below.

## Excel export

The **Excel İndir (.xlsx)** button on shared data tables downloads a real Office Open XML workbook. The order of visible data columns, active column filters and sorting are preserved; action buttons are not exported. The attendance file carries the selected report date in its name.

The **Dönemsel Rapor** (period report) tab of the attendance page runs the same calculation as the daily attendance for a week (Monday–Sunday), a calendar month or a custom range of up to 92 days; days after today (the reference day in the demo) have not happened yet and are not counted. The scope is one person, a department, up to 100 selected people or all personnel. The summary table totals, per person, worked, absent, on-leave and weekly rest days; late arrival count and minutes, early leave, working time (from first entry to last exit, minus meals and breaks), approved overtime, meals, breaks and break overrun; the person's name opens their daily breakdown. The Excel file has two sheets, "Özet" (summary) and "Günlük" (daily) (`puantaj_<scope>_<start>_<end>.xlsx`). The selection is kept in the address bar, so the link reopens the same report. API: `GET /api/reports/attendance`.

For tables paginated in the browser, every page matching the filter is exported; for lists paginated on the server, only the filtered rows of the loaded page are exported. The scope is shown next to the button. Selected rows are not an extra export filter. User text is never interpreted as an Excel formula; leading zeros in text employee numbers and numeric durations are preserved. The header row is frozen and an Excel auto filter is added. ExcelJS is loaded only when exporting.

`npm test --prefix gks_frontend` reads the workbook back to check cell types, Turkish characters, employee numbers, dates and formula safety; CI runs these tests too.

## Read-only synthetic demo setup

The demo is a review environment for a personal portfolio, with no physical device connection. A normal local setup keeps `DEMO_MODE=false`, and administrator operations are available.

For a separate demo, point the backend `.env` at a **new, empty** `gksdemo_v1` database (`DB_NAME=gksdemo_v1`). Set `DEMO_MODE=true`, `DEMO_SEED_CONFIRM=gksdemo_v1`, `ENABLE_SETUP=false` and `ENABLE_SIMULATION=false`. Fill in a strong `JWT_SECRET` and the connection details in your own environment. In the backend folder:

```sh
npm run db:init
npm run db:migrate
npm run seed:demo
npm start
```

Start the frontend with the normal local command. The "Demoyu İncele" button opens a short-lived session with the `user` role; there is no shared administrator password. If `DEMO_USERNAME` is changed, the seed and the server must use the same value. The mode is read when the server starts; restart the backend after changing it. The frontend learns about the demo through `/api/public-config`; no separate frontend demo flag is needed.

In the personnel form, the Turkish national ID number is validated only as 11 digits; the check-digit algorithm is deliberately not applied, because all personal data is synthetic.

The seed generates one year of data for a fictional foundry and machinery factory (Selvitepe Döküm ve Makine San. A.Ş.; cleaning and security staff from a subcontractor): 119 people in 17 departments (12 hires, 9 terminations, one rehire and two lost cards during the year), morning/evening/night shifts rotating every two weeks plus a head-office shift, 12 doors placed on a two-floor factory plan, public holidays, annual/sick/excused leave records, about 143 thousand access records (including late arrivals, early leaves, absences, forgotten exits, break overruns, weekend work, and unauthorized and unknown card attempts), overtime decisions made with the server's own calculation, and their audit history. The period is 1 November 2025 – 30 October 2026 and the reference day is **30 October 2026**; the last week's overtime is pending approval. Names, national IDs (valid check digit, random), card and employee numbers are fictional and generated identically on every install from a fixed seed. The dashboard and default date filters use the reference day. Running the same seed version again does not duplicate records. Non-empty business tables are refused; data is never deleted automatically. To start over, choose a new `gksdemo_` database name, update both `DB_NAME` and `DEMO_SEED_CONFIRM`, and repeat the commands. The seed confirmation variable is not needed for normal service operation.

Demo mode rejects every business-data write with `403 DEMO_READ_ONLY`, even with an admin token. With `SANDBOX_MODE=true`, a visitor can open their own simulation sandbox: in a private copy of the demo data (a separate PostgreSQL schema) they can work with personnel, doors, shifts, leave and overtime and generate bulk data, and attendance is calculated from that data; account operations are disabled, there is a row quota, and the copy is deleted when it expires. Sign-in endpoints stay open; the seed is a CLI command only. The local development simulator is separate from the demo seed. The public demo runs on the single-server setup ([hosting guide](docs/hosting.md)).

The backend Docker image is built from the repository root with `docker build -f gks_backend/Dockerfile -t gks-backend:local .`; the migrations folder is included in the image. `compose.yaml` expects a separate PostgreSQL; it does not create a database or change an existing one. `compose.hosting.yaml` includes PostgreSQL. Migrations and seeding are never an automatic startup step in any setup. In production (`NODE_ENV=production`) the database connection always uses TLS with certificate verification (`DB_SSL_CA` for a private CA); `DB_SSL=false` is ignored in this mode. The server also refuses to start with a `JWT_SECRET` shorter than 32 characters, the default `admin` password or a superuser database account.

## Historical record contract (V1)

- **Card:** `Logs.User_ID` is bound to the card's owner at the moment the scan is inserted. The card number is also stored as original event data. Later card changes or transfers do not change the owner of an old access record. A scan from an unknown card keeps `User_ID=NULL`; even if the card is registered later, it does not claim the old event. Attendance, the log list and the dashboard use this fixed identity to match people. Bulk inserts from the simulation also fire the SQL triggers. There is no historical card-ownership resolution for importing timestamped records from external devices; V1 offers no real device import.
- **Shift:** a `Personel_Vardiya` assignment carries a copy of the current name/hours/tolerance/break/working-day settings. Editing the definition does not change the calculation for existing assignments. Applying new settings to current personnel requires reassignment. Reassignment takes effect from today; the existing same-day change/cancel rule is kept. Completed earlier days use their own assignment settings.
- **Access meaning:** for a door placed on the facility plan and bound to zones, the meaning of a scan (Ana Giriş, Yemekhane Giriş, Mola…) is computed from the two zones crossed at scan time and written to `Logs.Gecis_Anlami`. Later plan changes (zone type, door position) do not change past attendance. For doors not bound to the plan and for records older than this field, the meaning is read from the door's current type.
- **Employment periods:** rehiring archives the previous period into the `Personel_Calisma_Gecmisi` table and moves the current hire date to today. Old working days stay in the report; the non-working days in between are not included. Undoing a termination on the same day reopens that period. Sending the same status again does not duplicate records. Termination must fall between the current hire date and today. When editing personnel, a new hire date may not overlap an earlier archived period; card and hire-date fields that are not sent are preserved. Status/archive/audit and profile/audit operations are atomic.

These rules are enforced in the database by two `BEFORE INSERT` triggers (copying the card owner on access records and the shift fields on assignments) and the closed employment periods table. The PostgreSQL schema is a single base migration (`001_initial.sql`); it does not include steps to convert legacy data from the earlier SQL Server version, and no data migration path from an old database is offered. Demo and development data are rebuilt with the synthetic seed. Card ownership, shift definitions or employment periods that were overwritten earlier cannot be reconstructed. Before upgrading, stop the application, run `npm run db:migrate` and restart the current backend.

## Audit records

Personnel creation/editing, individual/bulk access-shift-status operations, leave, doors, floor plans, shift definitions, overtime decisions, panel account creation/deletion and password changes complete in the same transaction as their audit records. If the audit record cannot be written, the business change is rolled back. Socket notifications are sent after commit. The HTTP and CLI first-admin setup also creates an audit record.

Passwords, password hashes and tokens are never written to audit details. A password change increments the session version; if several changes are made concurrently with the same old password, only one can succeed. If the audit fails, the password and session version are rolled back too. These records are a history of application operations; they are not an immutable archive against direct intervention by a SQL administrator, nor an external security monitoring system.

## API contract and limits

In development, the backend's `/api-docs` address opens the OpenAPI UI; it is not served in production. The contract in `gks_backend/utils/swagger.js` covers every API operation. If a route is added without being documented, the contract test fails. Most data endpoints require a Bearer JWT; management endpoints also check for the `admin` role. The demo read-only guard is independent of role.

- Dates are valid `YYYY-MM-DD` values; because night-shift SQL queries touch neighboring days, the accepted range is `1753-01-02`–`9999-12-29`. Overtime ranges and two-date log queries cover at most 366 calendar days, start and end included.
- List `page` is 1–100000 and `limit` is 1–500; the defaults are 1 and 100. Search text is at most 100 characters. Repeating a parameter that expects a single value is rejected with 400.
- A missing record returns 404, invalid input 400, a leave/employment period conflict 409 and a demo write 403. Malformed JSON gets 400 and a body over 256 kB gets 413; responses never contain the submitted password or SQL error details.
- Bulk hiring applies only to inactive people; other bulk personnel operations apply to active people. Company/department targets match exactly. Form suggestions use the same audience. A bulk operation cannot start while the data list is loading or has failed to load.

In the demo environment, the general API limit is 300 requests per minute per IP, and demo sign-in is 30 per minute. Failed attempts on normal sign-in are limited separately. These limits, CORS, HTTPS and WebSocket forwarding were verified on the public demo server.

## Local development simulation

The **Toplu Veri Üretici** (bulk data generator) tab of the Facility Design page uses the hours of the selected active shift as a **generation template**. It does not change existing personnel's shift history; it assigns the selected shift only to people with no assignment at all. So for a person who already has a different assignment, the report evaluates the records generated from the template hours against that person's own assignment. Missing door permissions for the main entrance/exit are added; no random permissions are handed out.

The range is at most 31 days, start and end included, with 1–100 new personnel and 1–50 new doors. An empty/malformed shift ID or one beyond the SQL integer range is rejected; a missing/inactive shift returns 404. Access records keep the shift's minute values. A night shift's exit, meal and breaks move to the next day when needed; generated breaks stay within the entry–exit window and do not overlap each other. Breaks/meals that do not fit in a very short window are not generated. The default "delete and regenerate" option first deletes active personnel's access records that count toward those days' attendance (the shift's 24-hour window, including a night shift's morning exit); if "append to existing records" is chosen and the same range is run again, records are duplicated.

### Door access simulation

The **Canlı Simülasyon** (live simulation) tab of the Facility Design page (in a personal sandbox or with local simulation enabled) plays a day live. The server generates entry, break, meal and exit times for active personnel with a shift that day (late arrival and absence rates can be chosen; people on leave or on their weekly rest day do not come, and a night shift runs into the next morning). The clock runs in the browser (1×, 5×, 20×); people walk the shortest path that respects door types and one-way restrictions (main entrance only inward, main exit only outward, canteen entrance/exit and break-area doors in their own direction) and change floors by stairs/elevator without scanning; the plan is followed floor by floor. Every scan at a door is sent to the server in batches; the server makes the decision (is the door active, is the card known, is the person active, do they have access to the door, is the door open in this direction) and writes it with the result to the `Logs` table. The animation predicts with the same rules and continues without waiting; if the server's decision differs, it is flagged in the feed. A rejected person turns back, and a misread card is retried. Manual mode: pick a person and a door to try a pass, or scan an unknown card at a door. When the day ends, that day's attendance, overtime approvals and access logs are calculated from these records. If the selected day already has access records (e.g. demo data or a previous run), you are asked before starting; if confirmed, the access records that count toward that day's attendance for personnel with a shift that day are deleted and the day is simulated again, so access records are not counted twice.

This development tool generates random scenarios; use `npm run seed:demo` for reproducible public demo scenarios. The two flows are separate, and HTTP simulation is disabled in production.

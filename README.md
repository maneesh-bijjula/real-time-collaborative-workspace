# Commonplace · Real-Time Collaborative Workspace

A shared writing workspace built with **TypeScript, Next.js, Node.js, Yjs, WebSockets, PostgreSQL, and Redis**. Create a document, share its private link, and edit together with live cursors and presence.

[**Open live demo**](https://commonplace-live.onrender.com) · [Run locally](#run-with-docker) · [Editor](docs/screenshots/editor.png) · [Mobile](docs/screenshots/mobile.png) · [Benchmark results](docs/evidence/README.md) · [Recovery tests](docs/disaster-recovery.md)

Select **Try live editing**, type a few words, then use **Share document** and open the copied link in a second browser window to see both cursors. The [free demo](deploy/README.md) can take about a minute to wake up. Use sample text and download anything you want to keep. Documents reset when the service sleeps or restarts.

In the [recorded packaged benchmark](docs/evidence/release-benchmark/analysis.json), 50 simulated writers edited one document across four servers. The three runs measured p95 update propagation of **67.25, 57.84 and 58.13 ms** between Yjs clients on one host. These measurements exclude browser rendering and internet latency.

![The Commonplace workspace](docs/screenshots/workspace.png)

## Features

- Rich text editing with headings, bold, italic, lists, quotes, code blocks, and collaborative undo/redo.
- Live document synchronization through Yjs CRDTs and Hocuspocus WebSockets.
- Shared cursors, selection highlights, participant presence, and editable display names.
- PostgreSQL storage of Yjs binary state, with transactional merging of concurrent snapshots.
- Separate database-confirmed save status, automatic persistence retries, and tested application-crash recovery for confirmed saves.
- Redis synchronization across server instances, periodic missed-message repair, and tested four-process reconnect recovery.
- IndexedDB document copies, offline editing in an open page, and automatic merging on reconnect.
- Private share links, hashed server-side access tokens, document renaming, search, and text export.
- Bounded socket/authentication/message/document admission, protected Prometheus metrics, dependency readiness, and structured logs.
- Responsive interface, Docker services, versioned SQL migrations, and automated CI.
- Consistent PostgreSQL backup/restore tools, migration/startup recovery checks, and tested packaged restart/recovery procedures.

## Run with Docker

Install Docker with the Compose plugin, then run:

```sh
docker compose up --build -d
```

Open [localhost:3000](http://localhost:3000), create a document, and click **Share document**. Open that complete link in another browser or incognito window to collaborate.

If clipboard access is unavailable, Share document displays the complete private link in a selectable field for manual copying. This also works when the current page was opened using a remembered token and its address has no share key.

| Service            | Local address                  |
| ------------------ | ------------------------------ |
| Web interface      | `http://localhost:3000`        |
| API and WebSockets | `http://localhost:4000`        |
| Dependency health  | `http://localhost:4000/health` |
| PostgreSQL         | `localhost:5433`               |
| Redis              | `localhost:6380`               |

Exposed Compose ports bind to localhost. `docker compose down` retains the PostgreSQL data volume. Redis carries transient synchronization messages; persistent document content lives in PostgreSQL.

## Develop locally

Use Node.js 24 and Docker:

```sh
npm ci
docker compose up -d postgres redis
npm run dev
```

The defaults match the local service ports above. Optional backend settings are listed in `.env.example`. Compose reads the root `.env`; native workspace commands accept exported variables or `.env` in their working directory. Browser-facing API and WebSocket URLs can be set in `apps/web/.env.local` before building. The backend and frontend must be rebuilt together when changing the collaboration protocol or editor schema.

## Architecture

```mermaid
flowchart LR
    A[Next.js editor A] <-->|Yjs updates + awareness| S1[Node.js / Hocuspocus]
    B[Next.js editor B] <-->|Yjs updates + awareness| S2[Node.js / Hocuspocus]
    S1 <-->|Pub/Sub| R[(Redis)]
    R <-->|Pub/Sub| S2
    S1 <-->|binary CRDT state| P[(PostgreSQL)]
    S2 <-->|binary CRDT state| P
    A <--> I1[(Browser IndexedDB)]
    B <--> I2[(Browser IndexedDB)]
```

Tiptap provides the rich text editor; Yjs merges concurrent operations; Hocuspocus handles synchronization, awareness, and WebSocket sessions. The application supplies document APIs, share-link authorization, PostgreSQL persistence, Redis configuration, browser storage, and the workspace interface.

Snapshot writes lock their document row and merge the incoming Yjs state with the stored state before committing with `synchronous_commit=on`. An older snapshot therefore cannot overwrite a newer CRDT history or resurrect deleted text. PostgreSQL transactions coordinate persistence across instances; Redis is used for synchronization rather than a best-effort persistence lock. Migrations run transactionally under an advisory lock and verify checksums of previously applied files.

The default Compose topology has one collaboration server. The cluster integration suite starts four independent Node processes and verifies concurrent edits, presence, Redis reconnection, offline migration, and restart recovery. A disposable four-container topology adds a shared nginx gateway; see [synchronization and reconnects](docs/synchronization.md).

## Access and persistence behavior

Each document has a random 256-bit access token. The database stores only its SHA-256 hash. HTTP metadata reads and writes require a bearer token; WebSocket sessions authenticate before loading a document. Share links put the token in the URL fragment, which is not sent as part of an HTTP page request. The browser keeps up to 50 recent document links locally and updates open dashboards when another tab creates or renames a document, so the dashboard lists documents known to that browser rather than a public directory.

Opening a document without a key can reuse a remembered link. An explicit invalid or repeated key prompts for the complete link.

Anyone holding a complete share link can read and edit that document. Display names are participant labels, not verified identities. The application uses document-level access links without user accounts, per-user roles, link revocation, or audit history. Keep share links private.

Server snapshots are debounced for 300 ms, with a maximum debounce of one second. The interface distinguishes three independent states:

- **Changes synced** means the collaboration provider has acknowledged the current updates.
- **Saved to database** means an authenticated check read committed PostgreSQL state whose Yjs snapshot matches the editor's current state, including deletions. A new local/remote edit or connection change invalidates that confirmation. While online and awaiting confirmation, checks run every 500 ms; checks stop once the current state is confirmed.
- **Offline copy enabled** means initial IndexedDB restoration completed. It is not a per-edit browser-disk acknowledgement.
- **Offline copy unavailable** means browser storage could not open or a transaction failed. Online collaboration and database confirmation continue independently; stay online or download your text. The existing cache is retained rather than deleted on failure. Reload after resolving browser permissions or capacity to try local storage again.

Failed writes retry automatically, with exponential backoff and jitter capped at five seconds, even if no further edits occur or the last editor disconnects. Pending saves keep their server document loaded. Changes received through Redis are also scheduled for persistence. The interface shows **Database save delayed; retrying…** when the database check fails or a failed write is pending, and **Database save unconfirmed** while disconnected.

Graceful shutdown closes collaboration connections, flushes pending stores, and allows retries for up to 12 seconds. If it must abandon a pending save, shutdown reports failure and the process exits unsuccessfully; an outer 15-second process deadline bounds a stalled shutdown. An abrupt server crash can still lose **unconfirmed** edits that have not reached PostgreSQL or another surviving client. Confirmed saves are tested against application-process crashes with PostgreSQL and its storage intact, not database-volume destruction. Browser-local copies provide an additional recovery path and merge when reconnected.

See the [persistence contract](docs/persistence.md) for protocol, failure behavior, and limits. Rebuild the browser and backend together for this save-confirmation protocol; an older backend cannot provide the new database confirmation.

Offline editing works in an already loaded document. IndexedDB restores local content when the page is available, but the app does not install a service worker to load an uncached page without a network. Clearing browser storage removes local copies and the recent-document list; retain the full share link to reopen a document afterward.

## API

| Method    | Path                 | Behavior                                                                                  |
| --------- | -------------------- | ----------------------------------------------------------------------------------------- |
| POST      | `/api/documents`     | Create a document with `{ "title": "Team notes" }`; returns metadata and its access token |
| GET       | `/api/documents/:id` | Read metadata with `Authorization: Bearer TOKEN`                                          |
| PATCH     | `/api/documents/:id` | Rename with the same bearer header and `{ "title": "New title" }`                         |
| GET       | `/health`, `/ready`  | Check active PostgreSQL/Redis probes, reconciliation, pending-save health, and draining   |
| GET       | `/live`              | Process liveness without dependency checks                                                |
| GET       | `/metrics`           | Per-instance Prometheus data with a separate configured operator bearer secret            |
| WebSocket | `/collaboration`     | Hocuspocus protocol; document ID and token supplied through its provider                  |

Titles are trimmed, limited to 120 characters, and validated before parameterized SQL queries. The API rejects unknown fields and malformed input. Per-instance token buckets limit API requests, creation (30/minute with an initial burst of 30), upgrades, and authentication attempts per source IP or IPv6 /64. HTTP and WebSocket origins are explicitly allowlisted when present; access tokens remain the document authorization boundary. The bounded transport validates/stages updates before applying them and rejects cross-document traffic even against warm documents. See the [security contract and limits](docs/security.md) for exact policy, capability limitations, and trusted-proxy settings.

## Tests

```sh
# Pure unit tests; no services required.
npm test

# Automatically owned temporary PostgreSQL/Redis, random loopback ports.
npm run test:integration

# Type-check application and test code.
npm run typecheck

# Install Chromium once, then test the interface.
npx playwright install chromium
npm run test:e2e

# Backup format/integrity/guard regressions; no services required.
npm run test:operations

# Real final-image migration, disaster recovery, and restart drill.
npm run test:release
```

The default integration and browser commands create unique `commonplace-test-*` projects with tmpfs databases and remove only those services. Inherited development URLs are replaced with owned test endpoints. Browser tests build production code for their random API port, verify that API with a per-run operator secret, and never reuse an existing web server. Direct Playwright invocation is refused; direct Vitest integration invocation requires explicit isolated `TEST_DATABASE_URL` and `TEST_REDIS_URL`. Database names must end in `_test`; integration tests can clear test document data. Test artifacts live below `test-results/`, with browser cleanup confined to `test-results/browser`.

Coverage includes authorization, validation, SQL-like input, concurrent CRDT edits, offline merging, presence cleanup, four-process Redis recovery, transactional snapshot merging, process-crash recovery, text export, search, and mobile layout. GitHub Actions checks production builds, runs native and final-image browser suites, and verifies a real Redis outage plus gateway failover on the disposable four-container topology.

Durability regressions additionally cover deletion-only changes, stale responses, edits during an in-flight write, retries after a PostgreSQL transaction failure, pending saves after the last client disconnects, SIGKILL recovery with fresh clients, and successful/failed graceful shutdown. Browser SQL write-failure injection runs only when `DATABASE_URL` names a database ending in `_test`; connection-failure injection is further restricted to dedicated `workspace*_test` databases and requires the test fixture's administrative privileges.

To test the final Docker images without ordinary application volumes:

```sh
docker compose -p commonplace-verify -f compose.verify.yaml -f compose.cluster.yaml up -d --build --wait
E2E_EXTERNAL=1 E2E_BASE_URL=http://localhost:3100 \
  DATABASE_URL=postgres://workspace:workspace-local@localhost:15434/workspace_verify_test \
  npm run test:e2e
docker compose -p commonplace-verify -f compose.verify.yaml -f compose.cluster.yaml down
```

This disposable stack uses ports 3100 (web), 4100–4103 (direct APIs/WebSockets), 4200 (gateway), and 15434 (test PostgreSQL). External browser mode validates the named project's actual temporary database, URL/port bindings and cluster endpoints before executing tests. CI runs the complete native-production and final-image browser suites, including fresh-browser recovery after all servers restart. Docker build arguments `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_COLLABORATION_URL` configure browser endpoints at build time.

Functional synchronization and recovery across four independent Node processes and four packaged server containers are tested. A full Ubuntu/Node 24 native-process benchmark verified 50 protocol writers across four production Node instances at two mutations/second each: three 120-second measured windows produced **46.47, 45.89 and 42.59 ms p95** propagation latency, with all **1,764,000** expected peer samples and correctness checks complete. All 30 controlled reconnect trials converged within two seconds, with a **140.47 ms maximum**. These are source-mutation-to-Yjs-model measurements on the recorded single-host environment; they do not measure browser rendering or WAN latency.

A subsequent full Ubuntu Docker campaign verified the same frozen workload across four production server containers: **41.30, 44.02 and 39.27 ms p95**, all **1,764,000** expected peer samples, and all **30 reconnect trials** passing with a **177.15 ms maximum**. The controller now distributes its 50 replicas across four worker isolates to bound GC stalls; source and recipient timestamps are captured before IPC. Both accepted campaigns used the same workload and correctness checks. The accepted Docker run used a four-CPU Intel host; the native result used a separate AMD host, so they are not a performance comparison or a universal capacity promise. See [benchmark results and limits](docs/evidence/README.md#collaboration-benchmarks), the [versioned workload and reproduction commands](docs/benchmarks.md), and the [four-instance packaged verification commands](docs/synchronization.md#disposable-four-container-deployment).

The release benchmark on clean source `e9283a9` also passed the full Docker contract on a separate four-CPU AMD Ubuntu runner: **67.25, 57.84 and 58.13 ms p95**, all **1,764,000** expected peer samples, and all **30 reconnect trials** passing with a **177.60 ms maximum**. [Release benchmark evidence](docs/evidence/README.md#collaboration-benchmarks).

## Security and operations

Use the [deployment and rollback guide](docs/deployment.md) for source-labeled images, explicit migration preflight, HTTPS/WSS edge setup, upgrades and rollback decisions. The [backup and recovery runbook](docs/disaster-recovery.md) provides `npm run db:backup` and `npm run db:restore`: one consistent PostgreSQL snapshot, a private hashed archive, and restoration only to a new database in a separate deployment. A backup covers its recorded snapshot cutoff, not later edits or lost share links. Regular CI exercises real-image restore, migration/startup failure, preserved formatting/deletions and later confirmed-write restart recovery. The [evidence index](docs/evidence/README.md) maps capabilities and claims to their tests, artifacts and limits.

The default topology is a localhost development setup. Public deployments require HTTPS/WSS, private backend networks, strong independent secrets, exact origin configuration, and correctly restricted trusted proxies. Complete-link holders can read/edit their document; display names are not verified identities. The project does not implement accounts, per-user roles, link revocation, or a distributed quota.

Read [capability security and resource limits](docs/security.md) and the [operations runbook](docs/operations.md) before deployment. `/live` and `/ready` serve different purposes; a database failure, stalled Redis command, failed save, or aging persistence debt makes readiness false. Optional `/metrics` requires `METRICS_TOKEN` and must be scraped separately on every private instance. The example gateway blocks operator routes. Validated Prometheus alert rules and failure/healthy fixtures are under `ops/prometheus/`.

Policy rejections pause browser retries and retain local text for export. Limits bound admitted work; their defaults are not benchmark-derived capacity promises. See the [security and resource policy](docs/security.md) for authorization, failure, resource, and packaged verification scope.

## Project structure

```text
apps/web/         Next.js interface, rich text editor, browser storage
apps/server/      Express APIs, Hocuspocus server, PostgreSQL storage
tests/unit/       Validation, token handling, workspace utilities
tests/integration/ HTTP, WebSocket, persistence, Redis tests
tests/e2e/        Independent browser sessions and interface flows
```

## References

- [Yjs documentation](https://docs.yjs.dev/)
- [Hocuspocus database persistence](https://tiptap.dev/docs/hocuspocus/server/extensions/database)
- [Hocuspocus Redis synchronization](https://tiptap.dev/docs/hocuspocus/server/extensions/redis)
- [Tiptap collaboration](https://tiptap.dev/docs/editor/extensions/functionality/collaboration)

[MIT License](LICENSE)

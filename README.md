# Commonplace

**[Open the live demo](https://commonplace-live.onrender.com)** · [Architecture](#architecture) · [Benchmarks](#benchmarks) · [Run locally](#run-with-docker)

[![GitHub release](https://img.shields.io/github/v/release/maneesh-bijjula/real-time-collaborative-workspace)](https://github.com/maneesh-bijjula/real-time-collaborative-workspace/releases/latest) [![Release containers](https://github.com/maneesh-bijjula/real-time-collaborative-workspace/actions/workflows/packages.yml/badge.svg)](https://github.com/maneesh-bijjula/real-time-collaborative-workspace/actions/workflows/packages.yml) · [Run the published images](docs/packages.md)

Commonplace is a real-time document editor. Share a link, write in the same paragraph, and see each other’s cursors. If one writer loses their connection, both can keep editing. When they reconnect, their changes merge automatically.

1. Open the demo and select **Try live editing**. No account is required.
2. Type a sentence, select **Share document**, and open the copied link in a private browser window.
3. Highlight a phrase in one window. Watch the selection move in the other, then edit from either side.

> **[Live demo note](deploy/README.md)** · The demo sleeps when idle and can take about a minute to wake up. Documents reset on sleep or restart. Use **Download text** to keep a copy.

[![Two people editing a design review in Commonplace. Leo’s cursor highlights a phrase in the last bullet.](docs/screenshots/editor.png)](https://commonplace-live.onrender.com)

[Mobile editor](docs/screenshots/mobile.png) · [Workspace dashboard](docs/screenshots/workspace.png) · [Full-size editor](docs/screenshots/editor.png)

## Architecture

An edit can reach a collaborator before PostgreSQL commits it. Commonplace shows **sync status** and **save status** separately so writers can tell when their latest changes have reached the database.

```mermaid
flowchart LR
    A[Next.js editor A] <-->|WebSocket| S1[Node.js server A]
    B[Next.js editor B] <-->|WebSocket| S2[Node.js server B]
    S1 <-->|Pub/Sub| R[(Redis)]
    S2 <-->|Pub/Sub| R
    S1 <-->|Snapshots| P[(PostgreSQL)]
    S2 <-->|Snapshots| P
    A <--> I1[(IndexedDB A)]
    B <--> I2[(IndexedDB B)]
```

The diagram shows two collaboration servers. The live demo and default Docker Compose setup each run one. The [cluster tests](docs/synchronization.md#disposable-four-container-deployment) run four behind nginx.

- **Editing.** The [TypeScript frontend](apps/web/) uses Next.js and Tiptap for rich text, formatting and collaborative undo. Yjs merges concurrent edits. Hocuspocus carries document updates, cursor positions and selections over WebSockets.
- **Reconnection.** IndexedDB keeps a local copy so writers can continue in an open tab. The [Node.js servers](apps/server/) exchange updates through Redis Pub/Sub and [repair missed updates](docs/synchronization.md) after interruptions.
- **Persistence.** Each [snapshot write](apps/server/src/documents.ts) locks the PostgreSQL row and merges the incoming Yjs state with the stored state before committing. This protects newer edits and deletions when servers save out of order.

### Access and persistence behavior

Each document has a random 256-bit key. The share link carries it in the URL fragment, which stays out of the page request. The server stores only its SHA-256 hash and checks access for both the API and WebSocket connection. The dashboard lists up to 50 recent links stored in that browser. Display names identify cursors and provide no access control.

| Editor status            | What it confirms                                                                                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Changes synced**       | The collaboration provider acknowledged the current updates.                                                                                                |
| **Saved to database**    | A separate read verified that committed PostgreSQL state matches the editor, including deletions. The temporary demo calls this **Saved for this session**. |
| **Offline copy enabled** | IndexedDB restored the local copy. Individual writes can still fail.                                                                                        |

If a write fails, the server retries even after the last writer disconnects. An abrupt crash can still lose unconfirmed edits. Offline editing requires an already loaded page. See the [persistence contract](docs/persistence.md) and [share-link security model](docs/security.md) for failure cases and limits.

## Benchmarks

**50 simulated writers** edited one document across **four server instances**. Each writer made two edits per second in three 120-second windows. Every campaign recorded all **1,764,000** expected peer samples and passed all **30** controlled reconnect trials within two seconds.

| Campaign                              | Propagation p95 by window (ms) | Slowest reconnect (ms) | Evidence                                                                                                                  |
| ------------------------------------- | ------------------------------ | ---------------------: | ------------------------------------------------------------------------------------------------------------------------- |
| Ubuntu, native Node processes         | 46.47 / 45.89 / 42.59          |                 140.47 | [Analysis](docs/evidence/ubuntu-native/analysis.json) · [Raw samples and checksums](docs/evidence/ubuntu-native/)         |
| Ubuntu, Docker containers             | 41.30 / 44.02 / 39.27          |                 177.15 | [Analysis](docs/evidence/ubuntu-docker/analysis.json) · [Raw samples and checksums](docs/evidence/ubuntu-docker/)         |
| Ubuntu, packaged release at `e9283a9` | 67.25 / 57.84 / 58.13          |                 177.60 | [Analysis](docs/evidence/release-benchmark/analysis.json) · [Raw samples and checksums](docs/evidence/release-benchmark/) |

These single-host measurements track an edit from the source to the peer’s Yjs model. They exclude browser rendering and internet latency. The campaigns used different machines and revisions. These results describe the four-server tests. The public demo runs on a single instance.

[Workload and reproduction commands](docs/benchmarks.md) · [Raw results and checksums](docs/evidence/README.md#collaboration-benchmarks) · [Recovery evidence](docs/evidence/README.md#packaged-verification-and-recovery)

## Run with Docker

With Docker and the Compose plugin installed, run the following from a terminal.

```sh
git clone https://github.com/maneesh-bijjula/real-time-collaborative-workspace.git
cd real-time-collaborative-workspace
docker compose up --build -d
```

Open [localhost:3000](http://localhost:3000) and select **Create a document**. Use **Share document** to copy the complete link. If clipboard access is blocked, the editor displays a selectable link.

Run `docker compose down` to stop the services. The named PostgreSQL volume retains local documents. Keep the full share link if you plan to clear browser storage.

<details>
<summary>Local ports and development setup</summary>

| Service            | Local address                  |
| ------------------ | ------------------------------ |
| Web interface      | `http://localhost:3000`        |
| API and WebSockets | `http://localhost:4000`        |
| Dependency health  | `http://localhost:4000/health` |
| PostgreSQL         | `localhost:5433`               |
| Redis              | `localhost:6380`               |

Ports bind to localhost. To run the application in development mode, start only the datastores in Docker and use Node.js 24 from the repository root.

```sh
npm ci
docker compose up -d postgres redis
npm run dev
```

See [`.env.example`](.env.example) for server settings. Set browser-facing URLs in `apps/web/.env.local` before building. Rebuild both applications together after changing the editor schema or collaboration protocol.

</details>

## Tests

The [CI workflow](.github/workflows/ci.yaml) runs browser tests against native builds and packaged containers. It also checks a Redis outage, gateway failover, database restoration and recovery after a server restart. [View CI results](https://github.com/maneesh-bijjula/real-time-collaborative-workspace/actions/workflows/ci.yaml)

```sh
# From the repository root with Node.js 24 and Docker
npm ci
npm run typecheck
npm test
npm run test:operations
npm run test:integration
npx playwright install chromium
npm run test:e2e
```

The integration and browser commands create isolated test services on random local ports. Test databases must end in `_test` because these suites can clear document data.

<details>
<summary>Test the packaged cluster or the live demo</summary>

Run the browser suite against disposable containers with a separate database.

```sh
docker compose -p commonplace-verify -f compose.verify.yaml -f compose.cluster.yaml up -d --build --wait
E2E_EXTERNAL=1 E2E_BASE_URL=http://localhost:3100 \
  DATABASE_URL=postgres://workspace:workspace-local@localhost:15434/workspace_verify_test \
  E2E_CLUSTER_WEBSOCKETS=ws://localhost:4100/collaboration,ws://localhost:4101/collaboration,ws://localhost:4102/collaboration,ws://localhost:4103/collaboration \
  npm run test:e2e
docker compose -p commonplace-verify -f compose.verify.yaml -f compose.cluster.yaml down
```

Use `npm run test:release` for the [migration and recovery drill](docs/disaster-recovery.md). To verify the deployed demo, run the following after installing Chromium. It creates one temporary notebook and checks access, two-way editing, presence, save confirmation and text export.

```sh
node scripts/check-demo.mjs https://commonplace-live.onrender.com
```

</details>

## API

<details>
<summary>Document endpoints, WebSockets and health checks</summary>

The table describes the backend. The [demo proxy](deploy/nginx.conf) exposes the document API, collaboration socket and readiness check.

| Method    | Path                 | Behavior                                                                                  |
| --------- | -------------------- | ----------------------------------------------------------------------------------------- |
| POST      | `/api/documents`     | Create a document with `{ "title": "Team notes" }`; returns metadata and its access token |
| GET       | `/api/documents/:id` | Read metadata with `Authorization: Bearer TOKEN`                                          |
| PATCH     | `/api/documents/:id` | Rename with the same bearer header and `{ "title": "New title" }`                         |
| GET       | `/health`, `/ready`  | Check active PostgreSQL/Redis probes, reconciliation, pending-save health, and draining   |
| GET       | `/live`              | Process liveness without dependency checks                                                |
| GET       | `/metrics`           | Per-instance Prometheus data with a separate configured operator bearer secret            |
| WebSocket | `/collaboration`     | Hocuspocus protocol; document ID and token supplied through its provider                  |

Titles must contain 1–120 characters after trimming. The server rejects unknown fields and control characters. [Resource limits](docs/security.md#bounded-processing) cover document creation, connections, authentication and message sizes.

</details>

## Security and operations

- [Deployment and rollback](docs/deployment.md) covers HTTPS, private services, migration checks and versioned images.
- [Operations](docs/operations.md) explains readiness, protected Prometheus metrics, alerts and incident response.
- [Backup and restore](docs/disaster-recovery.md) walks through restoring a PostgreSQL snapshot into a fresh database. A backup cannot recover a lost share key.
- [Security](docs/security.md) explains link permissions, trusted proxies and rate limits. The app has no per-user roles, link revocation or audit history.

[MIT License](LICENSE)

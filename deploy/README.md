# Commonplace demo

Use this single-instance image for a short walkthrough with sample data. A separate browser can join using the full share link. Download text to keep a copy. Anyone with the link can edit, browser storage can retain local copies, and server data disappears when Render replaces the instance.

## Run and verify

From the repository root, build and run the disposable container.

```sh
docker build -f deploy/Dockerfile -t commonplace-demo .
docker run --rm --memory 512m --cpus 0.1 -p 127.0.0.1:10000:10000 commonplace-demo
```

After startup, open http://localhost:10000 or use the browser check in a second terminal with Node 24.

```sh
npm ci
npx playwright install chromium
node scripts/check-demo.mjs http://localhost:10000
```

The check creates one temporary document. It checks authorization, origin rejection, two-way synchronization, presence, mobile layout, database acknowledgement and exported text. To check a deployed instance, pass its HTTPS origin instead.

## Render settings

Use a Docker web service, repository root build context, `deploy/Dockerfile`, the free plan and HTTP health check `/ready`. Leave the start command unset. The image reads Render's supplied `PORT` and `RENDER_EXTERNAL_URL` at startup. For local use the allowed origin defaults to localhost on the published port.

Only nginx listens externally. It routes pages to Next.js and forwards API requests and WebSocket upgrades to the collaboration server. The client uses the page origin, including secure WebSockets over HTTPS. Traffic shares the demo's rate limits because the app ignores incoming IP forwarding headers.

PostgreSQL and Redis have TCP disabled at runtime. They use Unix sockets in a private directory inside the container. PostgreSQL trusts clients with access to that directory. The optional `REDIS_SOCKET_PATH` overrides the TCP host and port in `REDIS_URL`. Never expose its ports or attach a persistent volume. The entrypoint checks both the web page and API readiness before opening ingress, then exits if a required process stops. The readiness endpoint checks collaboration dependencies.

The demo caps open documents at 16, participants at 12 per document and document state at 512 KiB. It uses a different topology from the [benchmark](../docs/evidence/README.md). For persistent storage and multi-server testing, use the [regular deployment](../README.md#run-with-docker).

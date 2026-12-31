# Release images

[`ghcr.io/maneesh-bijjula/commonplace-server`](https://github.com/maneesh-bijjula/real-time-collaborative-workspace/pkgs/container/commonplace-server) · [`ghcr.io/maneesh-bijjula/commonplace-web`](https://github.com/maneesh-bijjula/real-time-collaborative-workspace/pkgs/container/commonplace-web)

The web image points to the local API and WebSocket service on port 4000. For custom hosts, rebuild the web target with the URLs in the Compose configuration.

## Run version 4.0.0

Use a clean checkout of [v4.0.0](https://github.com/maneesh-bijjula/real-time-collaborative-workspace/releases/tag/v4.0.0) with Docker Compose. From the repository root, run these commands in a new shell.

```sh
export COMMONPLACE_SERVER_IMAGE=ghcr.io/maneesh-bijjula/commonplace-server:4.0.0
export COMMONPLACE_WEB_IMAGE=ghcr.io/maneesh-bijjula/commonplace-web:4.0.0
docker compose pull server web
docker compose up -d --no-build --wait server web
```

Open [Commonplace](http://localhost:3000) and create a document. Use `docker compose down` in the same shell to stop the services and retain the volumes.

## Release policy

Images target Linux on AMD64. On other architectures, use Docker emulation or the [local build](../README.md). The numeric image tag corresponds to the GitHub release without its leading `v`. For an exact deployment, use the digest in the [release workflow summary](https://github.com/maneesh-bijjula/real-time-collaborative-workspace/actions/workflows/packages.yml). The v1 through v3 GitHub releases are source archives only.

### Compatibility with the original numbering

The original Docker `1.0.0` tags still deliver the images built from [commit 5c620ba](https://github.com/maneesh-bijjula/real-time-collaborative-workspace/commit/5c620ba937c4ec14bd590380465b486a1830ce91). The Git tag `v1.0.0` now identifies the first historical milestone. Use `v4.0.0` and the `4.0.0` images together for the current release.

### Publishing

Publishing a stable GitHub release starts the [workflow](../.github/workflows/packages.yml). It checks the current release tag, builds the images, runs a Compose smoke test, pushes the versioned images, and pulls them back for verification before updating `latest`. Regular commits and pull requests do not publish images. The hosted demo is deployed independently.

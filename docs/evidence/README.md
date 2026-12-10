# Benchmark and recovery evidence

## Collaboration benchmarks

Each campaign used 50 protocol writers across four instances, two mutations per
second per writer, and three 120-second measured windows. Each recorded all
**1,764,000** expected peer samples and passed all **30** controlled reconnect
trials within two seconds.

| Campaign                              | Propagation p95 by window (ms) | Slowest reconnect (ms) | Evidence                                                                                      |
| ------------------------------------- | ------------------------------ | ---------------------: | --------------------------------------------------------------------------------------------- |
| Ubuntu, native Node processes         | 46.47 / 45.89 / 42.59          |                 140.47 | [Analysis](ubuntu-native/analysis.json) · [Raw samples and checksums](ubuntu-native/)         |
| Ubuntu, Docker containers             | 41.30 / 44.02 / 39.27          |                 177.15 | [Analysis](ubuntu-docker/analysis.json) · [Raw samples and checksums](ubuntu-docker/)         |
| Ubuntu, packaged release at `e9283a9` | 67.25 / 57.84 / 58.13          |                 177.60 | [Analysis](release-benchmark/analysis.json) · [Raw samples and checksums](release-benchmark/) |

Propagation runs from source mutation to application in the peer's Yjs model.
It includes client scheduling, network and server work. Browser rendering and
WAN latency are outside the workload. Campaigns used different hosts and source
revisions. Each directory includes source verification, an independent check,
resource observations and raw records. The [benchmark guide](../benchmarks.md)
describes the workload, acceptance checks and reproduction commands.

## Packaged verification and recovery

The recorded packaged release passed 98 unit, six operations, 84 integration,
12 packaged browser and two packaged security/fault checks. All nine final-image
recovery checks passed. Fresh clients confirmed that the separate restored
deployment preserved rich text, formatting, deletions, metadata and original
share access. New confirmed writes survived a subsequent application restart.
Recovery covered the logical snapshot cutoff on the recorded single-host setup.

[Verification summary](packaged-release/verification.json) ·
[Recovery report](packaged-release/recovery.json) ·
[Image inventory](packaged-release/image-inventory.json) ·
[Backup and restore runbook](../disaster-recovery.md)

Earlier sprint reports, the feature cross-check and exploratory campaigns are
available in the [historical evidence](https://github.com/maneesh-bijjula/real-time-collaborative-workspace/tree/e62d2655a013a8a3f3d790f3a373cb6cda124433/docs/evidence).

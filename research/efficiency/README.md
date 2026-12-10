# M-D offline efficiency — Assignment 004

Baseline `b09424367`. This work does not switch any production campaign to a new runner or add outcome caching.

The local composite action replaces duplicate offline setup/certification across 16 workflows. It uses the existing toolchain installs, pins, dex validation, overlays and migration stages. The reproducible setup manifest contains runtime versions and hashes of the contract, dex, configured pins and materialized lockfiles. Publication remains with the original callers. The synthetic pilot still skips certification when its checkpoint is complete. Credential-bearing reconnect and soak steps require manual dispatch; push-triggered preparation stays offline. The reconnect matrix uses distinct evidence artifact names.

## Measured comparison

Offline, pinned Regulation M-D engine, four-CPU cgroup quota. One trial per configuration, 64 synthetic battles in two fixed 32-job waves, chunk size eight. Wall time includes worker startup and shutdown.

| Workers | Existing pool, seconds | Persistent prototype, seconds | Existing peak RSS, MiB | Persistent peak RSS, MiB |
|---|---:|---:|---:|---:|
| 1 | 10.18 | 10.33 | 450 | 494 |
| 2 | 8.94 | 6.84 | 716 | 776 |
| 4 | 12.36 | 7.88 | 1,183 | 1,274 |

The two-worker prototype cut wall time by about 23% in this single run and raised peak RSS by about 8%. Each pair of waves produced identical result hashes across all configurations after removing Showdown wall-clock `|t:|` records. All runs completed with zero caps and zero fallback-invalid telemetry. This test does not assume every engine action was accepted; adoption requires the fidelity package's richer telemetry. Four workers consumed more memory and were slower than two with the persistent prototype.

In the separately instrumented 32-battle single-process profile, preview and per-turn decisions consumed 1.84 s and 1.93 s respectively out of 5.88 s. V8 serialization encoded 328,127 bytes in 1.50 ms, as a payload proxy rather than a measurement of worker structured-clone wall time. The calls use a small common synthetic panel and a shared four-CPU machine; profile times and gains are preliminary. See [raw benchmark evidence](benchmark-evidence.ndjson).

## Reproduce

1. From a fresh checkout use Node 24 and Python 3.12. Run the shell steps in `.github/actions/md-offline/action.yml` locally. This installs the pinned dependencies and runs only offline certification.
2. Run `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_*.py'` and `node --test tests/discovery_usage.test.mjs research/efficiency/worker_pool.test.ts`. Worker tests cover ordered waves, incomplete/mismatched results, crashes, duplicate inputs and silent startup/batch timeouts.
3. Copy `research/efficiency/{benchmark.ts,worker_pool.ts}` into `champions-lab/scripts/`. Run `LAB_NO_FASTPATH=1 node scripts/benchmark.ts baseline 2`, then `LAB_NO_FASTPATH=1 node scripts/benchmark.ts persistent 2` from the pinned engine. Repeat for one and four workers under the same quota; run `LAB_NO_FASTPATH=1 node scripts/benchmark.ts profile 1` for the in-process breakdown.
4. Compare both wave hashes, terminal outcomes and peak memory before comparing timings. The inputs are the existing synthetic training seeds. This benchmark leaves historical results unchanged.

## Remaining integration

Persistent mode streams work into bounded per-worker batches, but the returned result array still grows with the full workload. Production adoption requires separately reviewed fidelity outcome invariants, compatible evolutionary checkpoints, larger repeated quota-controlled trials, and a memory budget. No caching was introduced. The consolidated build and gates ran locally against the pinned dependencies; the 16 GitHub workflows were inspected without dispatch.

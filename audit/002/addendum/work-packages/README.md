# Subsequent engineering work packages

Each package is intended for a separate branch and reviewable PR. These are scoped implementation plans. This addendum changes the critical gate and its regression coverage.

| Package | Proposed branch | Start in parallel | Integration dependencies |
|---|---|---|---|
| [Simulation fidelity and telemetry](01-fidelity.md) | `codex/simulation-fidelity` | Retail capture design, protocol fixtures, pin manifest and event schemas | Publish an event-schema version for replay and efficiency work |
| [Persistent evolutionary infrastructure](02-evolution.md) | `codex/persistent-evolution` | Snapshot and checkpoint storage, historical fixture review, training/holdout boundaries | Consume validated action outcomes and independently audited field manifests |
| [Competitive intelligence and human replays](03-competitive.md) | `codex/competitive-intelligence` | Replay provenance, split definitions and preregistered comparisons | Consume observable protocol schema and immutable campaign manifests before promotion |
| [Computational efficiency and workflows](04-efficiency.md) | `codex/computation-efficiency` | Profile existing workload and inventory duplicated workflow setup | Require verified outcomes and checkpoint semantics before swapping runners or cache keys |

Freeze each package's baseline, accept results through PR review, and retain untouched control teams, historical reports and immutable field snapshots. Keep Discovery and directed experiments separately versioned with distinct selection, checkpoint and Arena evidence. Keep Arena offline in these work packages and use existing compute within authorized budgets.

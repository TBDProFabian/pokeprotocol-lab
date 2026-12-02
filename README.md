# Poképrotocol Cloud Lab 🧪

A phone-friendly cloud runner for **Pokémon Champions Regulation M-C** simulations using the open-source [Champions Lab](https://github.com/joshuamatalon/champions-lab) simulator.

## Regulation M-D (December 2, 2026)

- [Launch data / source-pinned release delta](data/md/release-delta.json): all 24 new roster entries, four Mega species, separate Tatsugiri forms, eight new held items plus four Mega Stones, newly available moves and abilities, stat data, and balance changes. Raw learnset entries are not a substitute for validator-certified learnsets.
- [Build Regulation M-D dex](.github/workflows/build-md-dex.yml): rebuilds the entire dex (including all previously legal Pokémon) using the pinned December 2 Showdown Champions mod and validates the output against the release delta. Publishes only passing exports under `data/md/`.
- `data/md/dex-validation.json`, when present, attests to the dex export only. It does **not** certify the battle simulator, damage calculator, optimizer, or an M-D tournament field.
- M-D tournament data must be imported separately, with an explicit M-D format and regulation boundary. The M-C archive and its simulation outcomes remain historical. Do not run M-D using the legacy M-C workflows.
- Until the new simulator and M-D opponent pool pass their own checks, the full evolution engine is intentionally not promoted to M-D.

## Unrestricted search policy (December 2, 2026)

[Search policy](data/md/search-policy.json): every regulation-legal Pokémon, including Golisopod and its Mega, is eligible. No forced species or Mega. The initial seeded engineering pilot is not a full-roster search. Finish certification before evaluating unrestricted candidates, and measure roster and Mega-route coverage before calling a result unrestricted. The original opening-day forecast is preserved as a historical snapshot, not an active exclusion rule.

## Regulation migration certification (all future releases)

The [migration contract](data/md/migration-contract.json) and [gate verifier](scripts/migration_gate.py) separate the regulation-specific release delta and synthetic field from a reusable, fail-closed stage sequence. A new contract must name the new format, pins, data and test inputs. A new regulation also needs explicit behavior probes for every release item, move and ability.

The [M-D pilot workflow](.github/workflows/md-synthetic-pilot.yml) performs: (1) database integrity, (2) compilation, (3) inherited mechanics regression/native smoke, (4) every new or changed mechanic tested explicitly, (5) independent calculator damage-roll agreement and autonomous policy tests, (6) evolutionary simulation only with a passing migration certificate. Stage receipts bind to the contract, database, source scripts and team inputs. Missing tests, invalid choices, stale receipts and insufficient calculator agreement block ranking. All artifacts, including failures, are retained. Passing this gate is limited to the tested scope, not proof of full game parity or real tournament performance.

## Discovery and Directed modes

[Search policy](data/md/search-policy.json) · [Mode definitions](data/md/search-modes.json)

Discovery has no forced or excluded species. After migration certification and the seeded engineering pilot, the full-roster inventory constructs validator-legal sets for each registered form and each Mega route/ability, checks calculator data coverage, then attempts one legal randomized six-Pokémon candidate per route against the fixed synthetic benchmark. This screen is a breadth-first exploration, not a definitive ranking of Pokémon or exhaustive moves/items/spreads. Missing coverage, invalid actions and turn caps block promotion. Directed runs use separate constraints/reports; the Commander build is queued but does not influence Discovery.

## How to run

Go to **Actions → Poképrotocol cloud simulation → Run workflow**, or ask ChatGPT to open an Issue titled `POKEPROTOCOL RUN` containing `battles=50`, `mode=both`, `player=heuristic`, and `seed=first-test`.

The workflow validates the teams, runs simulated battles, and produces an artifact with the full report. The workflow uses our validated 35-day Limitless field when available, falling back to the engine's original historical field. Simulator win rates are not equivalent to tournament results.

This is an independent fan project, not affiliated with Nintendo, Game Freak or The Pokémon Company.

## Tournament database

- **Online archive:** `data/field.json`, preserving Regulation M-C history and older carry-over teams.
- **Recent simulation opponents:** `data/field-recent.json`, a 35-day window with eligible validated public Limitless team sheets. This is the default field for new simulation runs.
- **Audit:** `data/pokeprotocol-refresh.json`, including import counts, latest source event, rejects, and skipped API calls.
- **Official tournament reference:** `data/official-meta-nov-23.md`, with LAIC and Gdańsk results from Victory Road/Pokémon Zone. These are not silently mixed into the fully specified simulation teams.

The `Refresh Poképrotocol tournament database` workflow updates the field weekly (Monday) and can be triggered by an owner-authored Issue beginning `POKEPROTOCOL REFRESH`. Its importer excludes tournaments explicitly labeled as other regulations and stops importing new M-C events once that regulation ends in December 2026. A separate simulator/mod update will be needed for M-D.

The database records **public, anonymized tournament registrations** and *inferred* Stat Point spreads when an open team sheet omits them; the data is not a census of every official event or guaranteed to represent the entire metagame.

## Current primary Mega Golisopod team (November 28, 2026)

**[Showdown paste](teams/golisopod-current.txt)** · **[Independent holdout and matchup audit](teams/golisopod-current-notes.md)**

The primary M-C roster is **Mega Golisopod / Corviknight / Tyranitar / Basculegion / Archaludon / Rillaboom**. Golisopite is the **only Mega Stone**; Salamence is excluded from the primary evolution search.

In its reported independent 320-game *simulated* holdout the current roster achieved **184/320 (57.5%)**, with actual Mega Golisopod activation **86.9%**. These are engine policy results, not real-player win rate predictions. The team remains vulnerable to at least one fully registered Torkoal / Charizard Y / Venusaur winner (14/70 = 20% in simulation).

**Regulation boundary:** M-D starts **2026-12-02 02:00 UTC** (December 1 at 8 p.m. CST). Every existing runner and field in this repository is pinned to **M-C**, not M-D. New Pokémon, Mega Stones, moves, balance changes, legality, and the opponent dataset must be explicitly revalidated and the engine upgraded before claiming M-D support. Never silently reuse M-C simulator outcomes as M-D evidence.

**Pre-regulation maintenance:** Run the new M-C preflight before an Evolution Engine run. It fails closed on stale/mislabeled tournament data, unsupported M-D format, species/item/Stat Point roster violations, and multiple Megas. The older `Poképrotocol cloud simulation` workflow is a legacy Incineroar/Sneasler comparison, not the current Golisopod pipeline.

# Assignment 007 — Operational readiness and paired M-D research

Base `dd0129e`, merged PR #61. Issue descriptions and comments were read through the GitHub API, including the exact Queiroz Stats tab and five-game summary. Existing archive results, controls and Arena safeguards remain in place.

## Arena issue #62

[Manual run 48602855835](https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/48602855835) authenticated both trainers. The issue records authentication at 364 ms and 663 ms, an unrecognized/contradictory pause classification followed by the 45-second deadline, and no team send. This locates the failure at owner-pause confirmation. It does not distinguish an unpaused owner card from an authenticated server message differing from the exact admitted phrase. No sanitized positive server fixture or owner card state was supplied. The parser now accepts CRLF line framing around the same exact known positive notice; no other phrase is accepted. Offline tests cover authentication order, unsupported or contradictory message, exact CRLF notice, timeout, and no unauthorized upload. The reconnect workflow requires a manual acknowledgment that both owner cards are paused, OTS-only and concurrency one. No new Arena connection was made.

Before authorizing a paused preflight, verify both owner cards on the owner side and obtain an authoritative current pause phrase or a sanitized frame containing only its public protocol tag and pause text. Keep account identifiers, raw frames, challenges and tokens out of the fixture. Each bot must pass both paused reconnect attempts. A local send is not server acceptance. Supervised BO3 then needs separate owner approval, explicit documentation and offline fixtures for the BO3 series format, game/room transitions, single admission, reconnect drain, and terminal accounting. The current trial is not certified for a multi-game BO3 series.

## Observed M-D and Kaede

The collector uses the documented public Limitless listing, event details and standings with URL and SHA-256 receipts. It resumes only against previously sealed bytes, stops on denial and will not follow redirects. Positive published standard M-D rules can override the generic platform “Custom format” label. Actual custom restrictions, conflicting rules and Las Vegas M-C continue to be excluded. Completion and top-half coverage are explicit; six-slot sheets pass pinned legality, while inferred Stat Points retain their markers. Chronological event split and duplicate controls remain in the importer.

The first authorized listing attempt stopped at the proxy HTTP 403. No observed snapshot was published and no observed campaign was advanced. Supply public `events.json`, each event's `details.html` and `standings.json`, and URLs and collection hashes, or run the resumable collector on a legitimately authorized machine and transfer its unchanged directory. See [collection instructions](../../research/md/persistent-evolution/README.md). Freeze event split boundaries before scoring and resume the sealed campaign using the measured 1% competitive inputs. No new Kaede/Chimera or Reina build was selected for adoption.

## Reina and Discovery bounded comparison

The [paired results](paired-results.json) preserve **400/400 valid battles** across 25 builds, eight synthetic threats, one common seed and both side assignments per opponent. No native rejection or cap was admitted. Threats cover Ground/Grass, rain and Flip Turn, Electric, Psychic/Trick Room, Fairy, Haze and a constructed Mega Gengar Perish Trap panel. The exact archived Curly control was imported without behavioral edits, and the Queiroz replica's six native pre-Mega stat vectors match the Stats tab. The replay comments were used to choose threat families. They report 2–3 for the five supplied Queiroz games, 0–3 with Commander and 2–0 without it, a descriptive split with no causal value. The report retains bring/lead sequences, Commander events, Mega turn, survivors and faints without penalizing lead repetition. Hidden opponent sets were not reconstructed. The screen records survival endpoints rather than controlled per-move damage breakpoints.

| Contrast | Candidate points / 16 | Matched reference points / 16 |
|---|---:|---:|
| Discovery Regidrago 32 SpA | 9 | 9 |
| Discovery Timid Scarf Archaludon, 26 Spe | 8 | 9 |
| Discovery Storm Drain Tatsugiri | 9 | 9 |
| Discovery all three changes | 6 | 9 |
| Bulky Mega Tatsugiri with unchanged moves | 7 | 9 |
| Intermediate HP/Speed Mega | 7 | 9 |
| Dragon Pulse vs Meteor on bulky | 9 | 7 |
| Hydro Pump vs Muddy Water on bulky | 5 | 7 |
| Drop Icy Wind for Dragon Pulse on bulky | 7 | 7 |
| Dondozo Speed allocation / Substitute / combined | 8 / 8 / 5 | 9 |
| Focus Sash Tatsugiri on Curly | 7 | 9 |
| Focus Sash with Latias / Gyarados | 8 / 8 | 7 |
| Latias Recover instead of Protect | 7 | 8 |
| Scarf Tatsugiri with Latias | 8 | 9 |
| Focus Sash with Staraptor / Raichu Y | 9 / 9 | 7 |
| Exact Queiroz replica | 4 | 9 |
| Replica Glimmora White Herb / Sash item swap | 4 / 7 | 4 |
| Hybrid Speed + Substitute + Sash + Latias | 6 | 9 |

Moving Focus Sash to Glimmora also moves Tatsugiri to Mental Herb for Item Clause; it is a joint contrast. Covert Cloak was screened out by the pinned format validator before simulation. Dondozo Speed reallocates Stat Points under the fixed 66-point budget. Staraptor and Raichu Y replace Heatran against the Sash antecedent, keeping the other five slots fixed. The Curly control logged 13 Commander activations and 13 Mega uses; replica logged 16 of each, despite fewer wins. This small completed diagnostic cannot establish the best individual components or support promotion. Perish Trap was 0/2 for the Curly, bulky and replica builds; rain split 2/2 Curly and 1/2 each for bulky and replica. Finer breakpoint testing and independent observed evaluation remain necessary. Both research tracks and the separate Storm Drain result from Assignment 006 remain separate.

Use the manual `md-paired-007.yml` for a reviewed bulk batch after merge, or reproduce from a certified staged engine with the documented runner. The local count was deliberately bounded. No GitHub simulation workflow was dispatched or expense authorized.

## Worker adoption

A targeted Queiroz workload of 32 battles per implementation, in two 16-job waves, returned matching outcome hashes, full completion and identical sealed checkpoint IDs when verified with the journal. Baseline took 4.80 s; persistent reuse took 3.36 s (~30% lower wall time). Peak RSS increased from 749 to 787 MiB, both below the 900 MiB post-run check. Offline worker tests cover wrong, missing, crashed and silent replies and a clean retry pool. One summary-compatibility probe and a post-run RSS check do not establish live OS memory enforcement or end-to-end production journal/worker recovery. Keep the production runner unchanged until representative observed workloads and crash/resume equivalence pass under a process-level memory limit.

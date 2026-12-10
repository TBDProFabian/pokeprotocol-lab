# December 9 M-D research handoff (offline, no production changes)

Baseline: b09424367a9a947653676d585426818970637626 (merged PR 56). This is a research-only supplement to audit/002/addendum/work-packages, not a completed implementation or promotion.

## Arena reconnect failure (A05/A15)

Run https://github.com/TBDProFabian/pokeprotocol-lab/actions/runs/48435254437
- Both native preparation jobs passed (148772943890 and 148772944623).
- Kaede/Chimera preflight job 148773615520: started node arena/paused-reconnect.mjs at 00:00:54 UTC Dec 10; timeout at 00:01:39 UTC.
- Directed preflight job 148773615598: started at 00:00:00 UTC; timeout at 00:00:45 UTC.
- Both report "Handshake timed out" at paused-reconnect.mjs:24, exit 1, and no preflight.json uploaded. The same 45s deadline covers socket connection, challenge/login, pause evidence, upload and grace. Neither log identifies which stage was reached. Do NOT infer invalid credentials, inactive pause, successful authentication or live battles from this failure.
- owner-state.mjs permits only the exact popup "Your owner has paused this bot"; this string has not been independently verified live. An exact-match incompatibility is a hypothesis, not a diagnosis. Keep fail-closed behavior.
- Proposed offline work: emit sanitized stage transitions (socket open, challenge received, authentication accepted, pause classification, upload transmitted, acknowledgement if documented, grace/drain); on every failure write a redacted diagnostic receipt, with connection attempt and stage elapsed time. Mock missing/late/unrecognized/reordered events and timeout at each stage. Never record raw credentials, full frames or team tokens; never relax pause logic just to pass. Any live read-only capture requires separate authorization.
- Integrated paused soak run 48435254431 cancelled; jobs endpoint returned no jobs, so cause unverified. No retry or live dispatch performed.

## M-D observed-field sourcing (A06)

Primary public API reference https://docs.limitlesstcg.com/developer/tournaments and https://docs.limitlesstcg.com/developer.html . List tournaments with pagination, use the documented game/format IDs (resolve against /games rather than guessing), then details and standings; pairings only if needed. Public endpoints do not require an API key. Keep completed-event verification explicit. The old scripts/refresh_field.ts is deliberately M-C-only and uses date cutoffs, minimum 24 participants and topcut max(8,ceil(players/8)); do not reuse those restrictions blindly for the owner's top-half request.

Cross-check indexes, retrieved Dec 9:
- https://www.pikalytics.com/pokedex/championstournaments/ : 3,333 tournament teams in its M-D snapshot, Rillaboom 63.8%, Sneasler 37.1%, Heatran 33.3%. Aggregate tournament usage is a separate observation, not the measured rated Showdown 1% gate. Published top team includes Sneasler/Rillaboom/Mega Salamence/Heatran/Mega Raichu Y/Primarina; obtain complete verified sheet before benchmarking.
- https://www.pokemon-zone.com/champions/tier-list/ : reports 71 online tournaments in M-D; counts differ by source definition and must not be summed.
- https://hoohbattletower.com/tournaments/M-D : lists 62 online events plus one in-person event; the in-person Las Vegas event is misclassified by this index.
- Cross-check https://www.pokemon-zone.com/champions/tournaments/vgc/2027-las-vegas-pokemon-vgc-regional-championships/ and https://www.nimbasacitypost.com/2026/12/las-vegas-regional-2027.html : Las Vegas Dec 4–6 was M-C despite the M-D ranked season having started. EXCLUDE from M-D; date alone cannot prove regulation.
- Candidate online events to reconcile against official Limitless completed standings: Beans VGC #7 (Dec 8, 117 players), Amyverse #22 (Dec 7, 109), Friday Fight Night 84 (Dec 4, 176), Alpensee #86 (Dec 2, 116), Torre Lotta Cup #5 (Dec 5, 138), METAVGC Arena #6 (Dec 5, 114). Counts from public index are candidate metadata only.

Proposed ingestion contract:
1. Keep immutable raw listings/details/standings, source URL, retrieval UTC, explicit game/format, official event ID, completion evidence, rule variations, checksum. Reject M-C and custom rules incompatible with standard M-D; log unresolved events rather than silently admitting them.
2. Take final placement <= ceil(actual participants/2) as a proposed top-half boundary (owner requested top half, odd rounding not specified). No arbitrary minimum event size. Preserve missing-sheet counts and do not substitute lower ranks; keep exact registered sets where available. Record each inferred field and its dated prior; never describe a proxy as exact. Native legality plus explicit research-budget checks are mandatory.
3. Dedupe by event/player identity then separate composition and executable hashes; retain occurrence counts and source attribution. Avoid summing cross-site mirrors. Use separate measured-active, measured-low, unknown and legal-exploration tracks. Do not let historical M-C, synthetic or custom events leak into observed M-D.
4. Freeze chronological event-level development/holdout splits before candidate scoring; preserve existing two-leg results and keep all new evaluations versioned. Report missing sheets, exclusions, exact vs inferred fields and unique counts. No promotion from training. Existing engine is not a verified retail oracle.
5. Use PokéSynergy actual external diagnostics before promotion; this handoff did not execute them. Check Metagross.net and other established sources during ingestion. No complete observed team corpus has yet been downloaded or validated here.

## Commander workflow outcomes (reported logs, no promotion)

At the merged baseline:
- 48435254227 directed gauntlet: 3,560 simulated battles, reported training leaders Heatran-for-Gliscor 0.44318, frozen Cactus v1 0.44091. Not evidence of a significant effect.
- 48435254272 ladder: 11,520, selected megatatsu-sneasler-heat.
- 48435254242 structural: 16,920, selected droopy-gholdengo-heatran.
- 48435254290 endurance: 11,760, selected v2-droopy-form-only (includes Heatran and Kingambit).
Total reported 43,760 across distinct experiments; no claim of unique matchups, human strength, or a persistent improvement. Heatran recurrence is a hypothesis to test against current user Venom, especially rain/Water weaknesses; not authorization to change the control. Discovery campaign 03 (48435254304) and open evolution (48435254175) in progress at inspection. Use existing artifacts rather than relaunching.

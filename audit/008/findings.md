# Assignment 008 operational evidence

The implementation extends Assignment 007 commit `b82820fc19cdf54acec89c7388cff559751a157e` on PR #64. Historical evidence, controls and archived M-C data are retained. No Arena network connection, active-team mutation or candidate promotion occurred.

## Completed offline gates

- Fresh local migration run `eaac92624bb64498b13fbc206c86f37e` executed database verification, the compiler, native regression, change cases and the battle gate. The two distinct oracle seeds each matched 800/800 damage rolls. The receipt binds the engine pins and outputs. Local suite totals were 108 Python tests and 38 Node tests. Four additional native Arena scripts passed offline.
- The local operator advanced the pinned evaluator through separate Discovery exploration, Commander and alternative-ability journals. Each restarted after training and reached immutable review. The original three smoke journals contain 136 total battles, including 16 synthetic diagnostic holdout games. The operational smoke repeats the fixture as a recovery check. The bundle hashes and individual stage counts are in [campaign-checkpoints.json](campaign-checkpoints.json).
- Checkpoints publish only complete steps. Recovery can redo an interrupted step. It does not recover individual battles from within that step. The final review export round-trips each Showdown paste through native packing. An observed-field promotion still requires the independent reviewed comparator and an explicit decision.

## Tournament intake

Run 47677374100 succeeded historically, but its artifact download returned HTTP 403. No public tournament snapshot was present in the supplied local attachment. The public listing was left alone after the prior denial. The owner action is to provide the original snapshot ZIP or run the Windows collector from an authorized network and transfer its directory as a ZIP. The partial verifier records missing files and does not claim full coverage. The collector preserves the exact raw pages and no-replace receipts, rejects repeated pages and validates a frozen listing against its raw hashes. The archive converter preserves the authoritative rules check, top-half cutoff, inferred spread markers, event chronology and Las Vegas M-C exclusion. Without source data, there are zero observed campaign games.

## Paired synthetic diagnostics

The archived study uses four new seeds per opponent, both battle sides, nine synthetic opponents and 17 builds. Three opposing rosters were absent from Assignment 007. Six are related archetypes with an altered nature and roster order. These are useful stress tests and do not constitute independent observed validation. All 1,224 games passed native selection, outcome and invalid-action checks. [Full study and imports](paired-results.json.gz) and [matchup-specific selected four, leads and conversion counts](matchups.json) preserve the data.

- Reina Curly scored 36/72. Focus Sash alone fell to 30/72. Conditional on Sash, Mega Raichu Y scored 43/72, Gyarados 36/72, Latias 33/72 and Staraptor 32/72. Bulky Mega Tatsugiri scored 37/72. Dondozo Speed, Substitute and Water Veil scored 35/72, 34/72 and 31/72 respectively. Darkest Lariat in place of Taunt scored 38/72. Rock Tomb in place of Acrobatics on White Herb Sneasler scored 36/72. Native legality rejected Knock Off on Incineroar before simulation. The Raichu route was selected in 11/72 Mega games and Commander activated in 63/72 games of that variant. The balance matchup remained poor at 2/8. Selected leads and four are recorded without an artificial diversity penalty. The data do not identify the causal value of preview choices because no alternate action was randomized at preview.
- Curly Dondozo has 257 HP and 55 Speed. The tested Speed build has 241 HP and 79 Speed. The panel's unboosted, noncritical Rillaboom Wood Hammer dealt 194–230 under the isolated damage case to both Dondozo builds. It dealt 165–195 to 145-HP Tatsugiri before Focus Sash or other battle-state effects. The raw report records 16-roll ranges and nominal KO counts across six threat types. These are isolated pre-Mega cases and do not represent field effects, Commander boosts, screens, spread targeting, or item survival effects.
- Discovery original scored 37/72. Regidrago and Archaludon corrections each scored 40/72, Storm Drain alone scored 37/72, and the combined challenger scored 46/72. The combined build changes Regidrago's SpA from 132 to 167 and Attack from 136 to 108, boosting its Dragon attacks at Explosion's expense. Timid Scarf Archaludon moves from 184 to 216 nominal effective Speed and 194 to 177 SpA. Storm Drain gives the non-Dondozo Tatsugiri a usable base ability. The original's Charizard and Garchomp each carry a physical Dragon move alongside predominantly special investment, while Primarina's Aqua Jet offers priority with low physical damage. Three potential Megas compete for one route. Multiple Dragon slots concentrate Fairy and Ice exposure, and no redirection or dedicated speed control offsets it. These are portfolio and role observations, not bans on mixed or utility sets. The combined build fell behind the control in Assignment 007, so it stays experimental.
- Exact experimental imports are retained for [Mega Raichu Y with Focus Sash Tatsugiri](sash-raichu-y.txt) and the [Discovery combined corrections](discovery-combined.txt). No tiering or active-team changes follow. A native paired hybrid and matched preview intervention remain outstanding.

## Persistent workers

Each mode completed four waves of 32 games on each of two workloads. All eight pairs of wave digests matched, with no caps, invalid actions or partial output. Process CPU time and peak RSS are in [workers.ndjson](workers.ndjson).

| Workload | Certified runner | Reuse | Process CPU, serial worker batches → reuse | Peak RSS |
| --- | ---: | ---: | ---: | ---: |
| Curly | 14.08 s | 11.17 s | 36.23 → 23.61 s | 799 → 909 MiB |
| Discovery | 13.36 s | 9.46 s | 35.37 → 22.01 s | 789 → 901 MiB |

The kernel-enforced 12 GiB address-space trial aborted during V8 heap commitment before producing a complete baseline wave. It is unsuitable as a resident-memory limit. The successful runs used a 90-second process timeout plus a post-run 1,200 MiB RSS check. The environment does not delegate a memory cgroup. Existing fault tests cover failed slots, timeouts and invalid responses. Production worker integration, recovery-overhead measurement with a true hard memory boundary, and fallback across interrupted persistent-worker campaigns remain unverified. The campaign entrypoint retains the certified serial evaluator.

## Arena owner launch procedure

1. Explicitly authorize a supervised paused reconnect preflight. Verify both owner cards display paused, only M-D OTS is assigned, and concurrency is one. Keep both paused throughout preflight.
2. Dispatch the existing manual reconnect workflow with `owner_verified_paused` and verify two authenticated attempts per bot, exact server confirmation and no battle traffic. Retain only the stage and classification receipt. If pause remains ambiguous, capture the dashboard state and a sanitized authoritative server frame through an authorized operator procedure. Never send raw credentials, unrelated frames or team secrets.
3. Keep competitive BO3 offline until the server provides authoritative set IDs, per-game room and sequence metadata, and tie semantics. The offline BO3 state model tests same-room reconnect, one active game, late duplicate terminals, contradictory results, early closure and unexpected rooms. It is not wired to the live client. A separate supervised authorization with owner available to stop is required for a real trial.

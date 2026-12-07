# Arena field agents

Two separate bot identities, sharing the pinned Poképrotocol battle policy and state adapter once validated.

| Bot | Role | Repository Actions secret |
| --- | --- | --- |
| Zhu Li | Directed research (Commander, Samurai, or current approved experiment) | ARENA_BOT_TOKEN |
| Zhu Li ZhuLChimera | Discovery's selected competitive candidate | ARENA_CHIMERA_TOKEN |

Register Chimera as a version of the Zhu Li bot family; each version has its own token, ratings, ladders and battle records. Use the exact full registered name. Enable OTS only initially. Keep both paused while authentication, native team packing, live-state adapter and replay tests are developed. Never commit tokens or include them in logs.

The first Zhu Li upload probe uses Ancient Power Chimera as a transport test fixture; it is not an assignment of the Discovery roster to the directed bot. Do not treat a successful upload or login as a validated battle agent.

Record bot identity, experiment, immutable team hash, policy version, regulation, ladder, session and battle ID in external results. Keep the directed and Discovery battle ledgers separate. A team or policy change must be tagged so ratings are not mistaken for a single stationary build's performance. No automatic live promotion until the relevant validation gates pass. No spending or permanent hosting commitment without user approval.

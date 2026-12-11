# Assignment 012 intelligence optimization

This is stacked on PR #67 (Assignment 011 review head `fd5f659`). The completed population matrix, its resource receipts, the prior battle logs and all historical checkpoints were reused. Neither the retired holdout nor Arena was used.

## Findings

- The existing mutation search orders whole genes by hash and first accepts one native-legal replacement per parent. A same-species gene can repair coordination, but most proposals change species and all set components together. Ten-generation lineage counts show 25 same-species entries among 89 non-root Commander entries, two among 37 competitive entries, and five among 55 exploration entries. These counts are recorded lineage entries and may include retained parents. They are not estimates of independent mutations.
- Aggregate training wins with executable-ID tie-breaking can retain an inconsistent slot when the rest of the team performs or the policy rarely brings the member. The older coherence advisories do not hard-reject legal mixed attacks or impose coverage diversity. Examples worth testing were special-invested Charizard with Dragon Claw and Quiet Scarf Archaludon with 32 Speed points. Aqua Jet on Choice Specs Primarina buys priority and Dragon Pulse on Regidrago can avoid Draco Meteor's drawback. These uses remain legal options. Rillaboom plus Grassy Seed Primarina is a valid partner dependency.
- Speed modes can coexist. Reina's Farigiraf had significant Speed investment and Trick Room, but Tailwind was available from Corviknight. The screened change traded Trick Room for Helping Hand, added special bulk and retained Armor Tail. It did not improve this panel.
- Existing native records show repeated leads can succeed. The competitive finalist's default lead appeared in 25/32 games and scored 23/25, with seven distinct selected fours overall. The Reina finalist used its most common lead in 16/32 games and scored 11/16, with only four distinct selected fours. Taken together, these are reasons to investigate matchup branches, not apply a diversity penalty. Since every score uses the same fixed policy, this evidence cannot separate policy effects from team quality; no counterfactual policy was run.

## Bounded changes

The optimizer is an opt-in continuation from each verified frozen parent. It leaves the historical evaluator and resume identities in place. It proposes narrow explicit ablations and a whole-gene swap using coverage novelty and compatible terrain, sun and Commander context. The final native gate admits only legal exact 66-point builds, preserves the mandatory directed pair and applies the frozen measured 1% gate to every competitive proposal. Legal exploration has its own path and can keep measured or unconventional sets. Scoring uses paired sides and shared seeds. Exact duplicates are rejected before play. After a minimum of three opponents, a candidate is dropped only if even winning every remaining game could not tie the incumbent's already earned points. The tested candidates only became unreachable on the last opponent, so early stopping saved no initial games this time.

The matchup cache binds exact ordered teams, side policies, seed, native engine provenance, runtime, dex and relevant source versions, with independently checked result hashes. It is conservative across any change to the screen or policy source. A repeated completed run read the 208 cached results and spent zero games. The first final screen took 38.2 seconds and the resumed screen 0.28 seconds on this workspace. The final screen reserved its per-batch game permits before execution, so interrupted uncommitted games still count against the budget.

## Development findings

| Track | Baseline | Experimental screen | Additional development evidence |
| --- | ---: | --- | --- |
| Reina Commander | 9/16 | Corviknight Taunt 8/16, bulky Helping Hand Farigiraf 9/16, context bundle 8/16 | Four Haze games per build. Baseline and Farigiraf won 1/4, and Taunt and context bundle won 0/4. Baseline retained. |
| Kaede competitive | 10/16 | Mystic Water Primarina 10/16, coordinated Heatran 9/16, U-turn Rillaboom context bundle 11/16 | One-point signal only. Exact experimental export retained. |
| Kaede unrestricted | 8/16 | Sun coverage 9/16, faster Scarf set 9/16, combined 7/16, Incineroar context bundle 13/16 | On eight additional compositions, 16/32 against 12/32 for the baseline. |

The exploration bundle uses Impish physical bulk, Sitrus Berry and Throat Chop in place of Sassy special bulk, Chople Berry and Protect. This was a coordinated comparison. It does not isolate the value of any one change. The competitive U-turn bundle trades High Horsepower for a pivot while retaining the Grassy Seed partner. None of the results is independent confirmation or a promotion.

The native benchmark demonstrates the Scarf trade-off. Timid Archaludon moves from 184 to 216 nominal Speed after Scarf, while isolated Dragon Pulse into one Garchomp fell from 180–212 to 164–194. Those are base-form native rolls with active field and item damage modifiers omitted. The faster set's small initial gain did not justify a larger trial.

## Budget and checkpoint recovery

The local ledger is 160 pilot games, 208 final-screen games and 64 follow-up games, **432 in total**. The continuation's workflow ceiling is 240 additional screen games. Existing certification and smoke fixtures run once on the review head. See [exact stats and head IDs](summary.json), [sealed cache and journal records](checkpoints.tar.gz), and the Showdown exports here.

Use the certified checkout and run:

```sh
mkdir -p /path/to/durable-screen
tar -xzf audit/012/checkpoints.tar.gz -C /path/to/durable-screen
bash research/md/intelligence-012/run.sh /path/to/durable-screen
```

Use the same engine fingerprint, source revision and game ceiling when resuming. If a process dies before releasing `.active`, verify its recorded PID has exited on the original worker before removing that lock directory. Completed cache rows and journals will be reopened and verified. If the budget is exhausted, preserve the state instead of resetting permits. To change inputs, start a new review bundle and keep the earlier one immutable. A new tournament snapshot is validated through the existing observed intake and event-level split pipeline. Freeze new confirmation events before scoring. This short screen stops at the reviewed panel boundary or when all challengers are mathematically out; it never promotes an export.

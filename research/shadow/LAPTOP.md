# Supervised laptop capture · review candidate

Professor Zhu Li Moon must certify the exact integrated revision before any live use. This branch depends on #87 and #85. #86 is independent. No cloud persistence, launch authorization or live result is implied. Only the owner can manage pause and supervise the account.

## 1. Offline setup and checks

Use Linux or WSL2 on an encrypted owner-controlled disk, inside the Linux filesystem (avoid /mnt/c), with Git, Bash, Python 3.12, Node 24 and npm. Keep the machine awake on reliable power and network. Use a fresh checkout at the approved revision. Do not use a shared terminal, public runner, recorded shell or sync folder. Use an approved private directory outside Git. Receipts and memory are private plaintext.

From the repository root in Bash, with no credentials loaded, run the following once per fresh checkout. Setup downloads pinned sources and dependencies. Stop on any failure. Use a new checkout if the engine preparation already ran incompletely.

```bash
(
  set -euo pipefail
  unset ARENA_BOT_TOKEN ARENA_CHIMERA_TOKEN ARENA_RUN_TRIAL ARENA_RUN_CLIENT
  git rev-parse HEAD
  python -B scripts/migration_gate.py verify data/md/migration-contract.json reports/md
  python -B scripts/md_offline_setup.py
  python -B scripts/md_patch_calc.py champions-lab/vendor/damage-calc
  python -B scripts/migration_gate.py compile data/md/migration-contract.json reports/md
  for stage in regression changes battle; do
    python -B scripts/migration_gate.py run data/md/migration-contract.json reports/md "$stage"
  done
  bash research/shadow/prepare.sh
)
```

Compare HEAD with the certified revision. The staging script copies the supervised runner and adapter to the pinned lab, installs the existing ws 8.18.3 pin and runs native, mock and recovery tests. It does not log in. The launch checks include staged-file equality, engine revisions, dex, Node, ws and offline gate status. They cannot independently establish certification.

## 2. Initialize once

Set PRIVATE to your approved absolute directory in every new terminal. This example assumes the Linux home volume is approved and encrypted.

```bash
umask 077
export PRIVATE="$HOME/.local/share/pokeprotocol-private"
mkdir -p "$PRIVATE/inbox"
chmod 700 "$PRIVATE"
python -B research/shadow/cycle.py "$PRIVATE" init
```

For an intact #87 ledger run init once to verify and adopt it. For an established installation skip init. Preserve the whole directory including .initialized, ledger.json, sessions and inbox in a verified encrypted private backup between sessions. Never use init to replace missing history. For pre-existing GitHub receipts follow the [inbox instructions](README.md#after-each-completed-session). Local sessions need no download or numeric IDs.

## 3. Owner-only launch after certification

First verify the correct account is **paused**, OTS only, with no games or competing client. Check that no other machine or workflow is connected. Keep the account page open. Confirm the exact trainer, unchanged current roster and mode. Stay present throughout the entire set and drain. Do not pass tokens on the command line, through environment variables, chat, files or logs. Use only the hidden local prompt for the selected account.

```bash
python -B research/shadow/cycle.py "$PRIVATE" sync
python -B research/shadow/cycle.py "$PRIVATE" status
```

Inspect exclusions. If storage, permissions, gates or dashboard state are uncertain, stop. Choose **one** command below. The first is for Reina.

```bash
python -B research/shadow/cycle.py "$PRIVATE" launch Reina --mode single-set
```

For Kaede instead use the following.

```bash
python -B research/shadow/cycle.py "$PRIVATE" launch Kaede --mode single-set
```

For the owner-selected Dec 21 Anti-Meta Commander roster, after exact-revision review, use `python -B research/shadow/cycle.py "$PRIVATE" launch Reina --profile antimeta --mode single-set` and the explicit confirmation `PAUSED Reina antimeta single-set`. This is a distinct immutable fixture; the old `current` profile and old memories remain intact. Existing memory cannot cross the new packed-team hash. Use `--profile antimeta` with `shadow Reina` for offline diagnostics of this roster. Kaede cannot select this profile.

Type the requested phrase (for example, `PAUSED Reina single-set`) and enter only that trainer's token when prompted. The launcher preserves the supervised flags and selected registered fixture, checks the original guard and passes credentials and the frozen snapshot through an anonymous pipe. No credentials are written by the launcher. The registered trainer name in the private receipt is needed by #84.

* Wait for **READY PAUSED** and verify the dashboard. No readiness notice means no permission to resume. Only the present owner may resume on the account page under the approved procedure. For single-set mode pause immediately when the first battle starts.
* Only if separately approved, substitute `--mode consecutive` and use the matching confirmation phrase. This preserves the runner's five-minute admission window. Pause whenever ready to end and immediately on any stop or failure notice.
* Do not terminate the process to end a session. Keep supervising remaining games. The guard requires owner pause, stop-new-work acknowledgement and fresh empty search after the terminal. Single-set and five-minute consecutive trials have a 15-minute total deadline. All modes allow at most four connection attempts. A disconnect is never fresh authorization. Verify paused and no outstanding games on the dashboard even after a successful exit.

### Extended laptop sessions

After separate owner approval for a specific session, select `--mode consecutive-30` in the private laptop launcher. Check the exact trainer and profile in the confirmation prompt. Keep the laptop open, watch the dashboard and stay present throughout. The shared vault permits one session at a time.

The two-minute startup limit applies before authorization. The 30-minute window starts at team upload while paused, including any time spent waiting to resume. Pause earlier to end early. At the cutoff the client requests cancellation of new work. Pause on the account page immediately and supervise the remaining rooms. The hard deadline is 40 minutes from upload. Reconnecting only permits draining and never resets the clock. A deadline or a failed drain requires checking the account and outstanding games before another session.

Use this version of the ledger reader for extended receipts. Older readers may classify the new mode as invalid. History is frozen during play and refreshed after exit. Shadow proposals are diagnostic only.

## 4. Review and restart recovery

```bash
python -B research/shadow/cycle.py "$PRIVATE" sync
python -B research/shadow/cycle.py "$PRIVATE" status
```

The launcher holds a single storage lock, syncs before admission, freezes eligible history and imports again after process exit. A repeated sync should add zero records. The private sessions directory uses a random local UUID per launch. Each session contains events.jsonl, a final receipt.json when available, and a separate shadow.jsonl. No local capture goes to the repository reports directory. The receipt uses the existing supervised schema. Local provenance is tagged local-supervised. Never upload any of these files.

The sessionShadow exit summary counts previews, recommendations and unchanged or unavailable diagnostics. For detailed review use a private local viewer on the session's shadow.jsonl only. Its header identifies the session, code revision, trainer and frozen checkpoint digest. Each preview binds room, attempt, request ID, own side, team version, public roster fingerprint, actual baseline, proposal and diagnostic counts when available. It does not store the opponent paste or private request. A local send is not server acknowledgement. Diagnostics are evaluated after sending the baseline. They never submit actions, update the current session's snapshot, or establish hypothetical wins. No preview after a reconnect may mean no diagnostic. Reconnect history is excluded from learning.

After an interruption, **pause and verify the dashboard first**. Do not start another client while the previous process or any game is active. Once the runner has exited, sync replays completed local receipts idempotently, including a crash between receipt publication and ingestion. A missing, incomplete or unclean receipt is diagnostic only. Never fabricate a receipt or resume a lost battle from disk. If the lock is busy, wait for the owner process. If the checkpoint is missing or corrupt, stop, preserve the damaged state privately, restore a verified backup including its marker and replay retained session folders with sync. A missing backup and missing archived inputs block recovery. No automatic relaunch is performed.

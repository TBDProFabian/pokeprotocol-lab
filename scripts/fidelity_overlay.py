"""Add audited choice evidence to the pinned Champions Lab battle runner."""

from pathlib import Path

MARKER = "pokeprotocol.native-choices.v1"


def audited_battle_source(source):
    if MARKER in source:
        return source

    def replace(anchor, updated):
        nonlocal source
        if source.count(anchor) != 1:
            raise ValueError(f"battle audit anchor changed: {anchor!r}")
        source = source.replace(anchor, updated, 1)

    replace("\tlog?: string[];", """\tlog?: string[];
\tevidence?: {
\t\tschema: 'pokeprotocol.native-choices.v1';
\t\ttermination: 'win' | 'tie' | 'turn-cap' | 'iteration-cap' | 'no-progress';
\t\tselectionVerified: boolean;
\t\tevents: {
\t\t\tturn: number; side: 'p1' | 'p2'; request: 'preview' | 'forced-switch' | 'move';
\t\t\tkind: 'accepted' | 'rejected' | 'default' | 'fallback'; choice: string;
\t\t\taccepted: boolean; recovered: boolean;
\t\t}[];
\t};""")
    replace("\tlet guard = 0;", """\tconst evidence: BattleResult['evidence'] = process.env.POKEPROTOCOL_BATTLE_EVIDENCE === '1' ? {
\t\tschema: 'pokeprotocol.native-choices.v1', termination: 'no-progress',
\t\tselectionVerified: false, events: [],
\t} : undefined;
\tlet guard = 0;
\tlet stalled = false;""")
    replace("\t\t\tlet choice: string;", """\t\t\tlet choice: string;
\t\t\tlet rejected = false;
\t\t\tconst submit = (input: string, fallback = false) => {
\t\t\t\tif (!evidence) return battle.choose(sid, input);
\t\t\t\tconst turn = battle.turn;
\t\t\t\tconst accepted = battle.choose(sid, input);
\t\t\t\tconst kind = fallback ? 'fallback' : !accepted ? 'rejected' : input === 'default' ? 'default' : 'accepted';
\t\t\t\tevidence.events.push({
\t\t\t\t\tturn, side: sid, request: req.teamPreview ? 'preview' : req.forceSwitch ? 'forced-switch' : 'move',
\t\t\t\t\tkind, choice: input, accepted, recovered: accepted && rejected && !fallback,
\t\t\t\t});
\t\t\t\tif (!accepted) rejected = true;
\t\t\t\treturn accepted;
\t\t\t};""")
    replace("accepted = battle.choose(sid, choice);", "accepted = submit(choice);")
    replace("if (!battle.choose(sid, choice)) {", "if (!submit(choice)) {")
    replace("battle.choose(sid, 'default');", "submit('default', true);")
    replace("""\t\t\tprogressed = true;
\t\t}
\t\tif (!progressed) break;""", """\t\t\tif (evidence && req.teamPreview && battle.requestState !== 'teampreview') {
\t\t\t\tevidence.selectionVerified = (['p1', 'p2'] as const).every(previewSide => {
\t\t\t\t\tconst expected = brought[previewSide].map(i => battle.dex.species.get(opts[previewSide][i]?.species || '').id);
\t\t\t\t\tconst actual = battle.getSide(previewSide).pokemon.map((p: any) => battle.dex.species.get(p.set.species).id);
\t\t\t\t\treturn expected.length === 4 && expected.length === actual.length && expected.every((id, i) => id === actual[i]);
\t\t\t\t});
\t\t\t}
\t\t\tprogressed = true;
\t\t}
\t\tif (!progressed) { stalled = true; break; }""")
    replace("\tconst sideSummary = (sid:", """\tif (evidence) evidence.termination = battle.ended ? (winner ? 'win' : 'tie') :
\t\tstalled ? 'no-progress' : battle.turn > maxTurns ? 'turn-cap' : 'iteration-cap';
\tconst sideSummary = (sid:""")
    replace("\t\tlog: opts.keepLog ?", "\t\tevidence,\n\t\tlog: opts.keepLog ?")
    return source


def install(engine):
    battle = Path(engine) / "src/engine/battle.ts"
    original = battle.read_text()
    audited = audited_battle_source(original)
    if audited != original:
        battle.write_text(audited)

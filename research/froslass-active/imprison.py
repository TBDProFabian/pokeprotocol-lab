"""Exclude moves blocked by a public active Imprison user in OTS doubles."""
from pathlib import Path
p=Path('champions-lab/src/engine/policy/actions.ts')
s=p.read_text()
anchor='\t\t\tif (m.disabled) return;'
assert s.count(anchor)==1
s=s.replace(anchor,anchor+"""
            // Public volatile plus open-sheet moves only. Keep native Struggle handling.
            if (m.id !== 'struggle' && view.opp.mons.some(foe =>
                foe.active && !foe.fainted && foe.volatiles.includes('imprison') &&
                foe.set.moves.some(move => move.toLowerCase().replace(/[^a-z0-9]/g, '') === m.id))) return;""")
p.write_text(s)

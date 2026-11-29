"""Scratch-only provenance, set-structure and Mega-use regression tests."""
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
from evolve import parse_team, read_mega_usage, exclusive_mega_golisopod, has_excluded_species
from pre_md_audit import validate_roster

SEEDS=("scratch-mc-a-semiroom.txt","scratch-mc-b-counterpunch.txt","scratch-mc-c-electric-shield.txt")
OLD=(ROOT/"teams/golisopod-current.txt").read_text(encoding="utf-8")

class ScratchMC(unittest.TestCase):
    def test_three_new_independent_seed_sixes(self):
        seen=set()
        for fname in SEEDS:
            raw=(ROOT/"teams"/fname).read_text(encoding="utf-8")
            p=parse_team(raw)
            validate_roster(raw)
            self.assertTrue(exclusive_mega_golisopod(p))
            self.assertFalse(has_excluded_species(p,{"salamence"}))
            self.assertNotEqual(raw,OLD)
            seen.add(tuple(x.species for x in p))
        self.assertEqual(len(seen),3)
    def test_no_archived_or_previous_team_as_parent(self):
        work=(ROOT/".github/workflows/scratch-mc-final.yml").read_text(encoding="utf-8")
        self.assertIn("--team teams/scratch-mc-a-semiroom.txt",work)
        self.assertIn("--incumbent teams/scratch-mc-b-counterpunch.txt",work)
        self.assertIn("--incumbent teams/scratch-mc-c-electric-shield.txt",work)
        self.assertNotIn("--incumbent teams/golisopod-current.txt",work)
        self.assertNotIn("--team teams/golisopod-current.txt",work)
    def test_mega_use_is_actual_field_telemetry_not_held_item(self):
        r={"side":{"megaEvolvedIn":0.83,"bringRate":[{"species":"Golisopod","brought":0.94}]}}
        self.assertEqual(read_mega_usage(r,required=True)["mega_evolved_in"],0.83)
        self.assertEqual(read_mega_usage(r,required=True)["golisopod_brought"],0.94)
    def test_missing_or_invalid_mega_telemetry_fails_closed(self):
        for x in ({},{"side":{"megaEvolvedIn":None,"bringRate":[]}},
                  {"side":{"megaEvolvedIn":1.3,"bringRate":[{"species":"Golisopod","brought":.8}]}}):
            with self.assertRaises(RuntimeError):
                read_mega_usage(x,required=True)
if __name__=="__main__":unittest.main()

import copy
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from fidelity_manifest import compare_dex, dex_manifest
from migration_results import check_battle_evidence
from retail_fidelity import compare


class RetailFidelityTests(unittest.TestCase):
    def setUp(self):
        self.format = "md"
        self.engine = {"showdown": "pin"}
        self.panel = {
            "format": self.format, "confidence": 0.95,
            "strata": {
                "exact": {"minimum": 2, "kind": "exact"},
                "roll": {"minimum": 1000, "kind": "distribution", "tolerance": 0.15, "bins": [0, 1]},
            },
        }

    def rows(self, count, stratum, offset=0):
        for i in range(count):
            r = {"origin": "retail", "independent": True, "format": self.format, "stratum": stratum,
                 "sampleId": str(i), "source": "synthetic unit fixture", "sourceSha256": "a" * 64,
                 "scenario": {"move": "fixture"}, "outcome": i % 2}
            yield r, dict(r, origin="simulator", engine=self.engine, sourceSha256="b" * 64,
                          outcome=(i % 2 if not offset else 1))

    def result(self, pairs):
        retail, sim = [list(x) for x in zip(*pairs)] if pairs else ([], [])
        return compare(self.panel, retail, sim, self.engine)

    def test_empty_panel_never_certifies(self):
        self.assertFalse(self.result([])["passed"])

    def test_independent_distribution_and_deterministic_comparison(self):
        result = self.result([*self.rows(2, "exact"), *self.rows(2000, "roll")])
        self.assertTrue(result["passed"])
        result = self.result([*self.rows(2, "exact", 1), *self.rows(2000, "roll", 1)])
        self.assertEqual(result["strata"]["exact"]["mismatches"], ["0"])
        self.assertEqual(result["strata"]["roll"]["status"], "failed")

    def test_duplicate_and_wrong_pin_rejected(self):
        retail, sim = next(self.rows(1, "exact"))
        with self.assertRaisesRegex(ValueError, "duplicate"):
            self.result([(retail, sim), (retail, sim)])
        with self.assertRaisesRegex(ValueError, "pins"):
            self.result([(retail, dict(sim, engine={}))])
        with self.assertRaisesRegex(ValueError, "origin"):
            self.result([(dict(retail, origin="synthetic"), sim)])
        with self.assertRaisesRegex(ValueError, "scenario"):
            self.result([(retail, dict(sim, scenario={"move": "other"}))])


class ManifestAndChoiceTests(unittest.TestCase):
    def test_dex_manifest_ignores_order_and_build_timestamp(self):
        dex = json.loads((ROOT / "data/md/dex.json").read_bytes())
        reordered = copy.deepcopy(dex)
        reordered["meta"]["builtAt"] = "other"
        reordered["species"].reverse()
        reordered["species"][0]["learnset"].reverse()
        self.assertEqual(dex_manifest(dex), dex_manifest(reordered))
        mon = next(row for row in reordered["species"] if row["learnset"])
        mon["learnset"].pop()
        diff = compare_dex(dex, reordered)
        self.assertEqual(diff["changes"]["learnsets"]["changed"], [mon["id"]])
        self.assertNotEqual(diff["from"]["categories"]["learnsets"], diff["to"]["categories"]["learnsets"])

    def test_telemetry_rejects_mismatch_stall_recovery_and_fallback(self):
        first = {"side": "p1", "request": "preview", "choice": "team 1234", "kind": "accepted",
                 "accepted": True, "recovered": False}
        base = {"endedBy": "win", "evidence": {"schema": "pokeprotocol.native-choices.v1",
                                               "selectionVerified": True, "termination": "win",
                                               "events": [first, dict(first, side="p2")]}}
        native = {"attempts": 2, "rejected": 0, "defaults": 0}
        check_battle_evidence([base], native)
        for key, value in (("selectionVerified", False), ("termination", "no-progress")):
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, "selection or termination"):
                check_battle_evidence([{**base, "evidence": {**base["evidence"], key: value}}], native)
        for changed in ({"recovered": True}, {"kind": "fallback"}):
            bad = copy.deepcopy(base)
            bad["evidence"]["events"][0].update(changed)
            with self.assertRaisesRegex(ValueError, "fallback"):
                check_battle_evidence([bad], native)
        with self.assertRaisesRegex(ValueError, "mismatch"):
            check_battle_evidence([base], dict(native, attempts=3))


if __name__ == "__main__":
    unittest.main()

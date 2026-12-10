from copy import deepcopy
from itertools import product
import unittest

from research.competitive.paired import evaluate, freeze
from research.competitive.replays import FORMAT, digest

class PairedTests(unittest.TestCase):
    def setUp(self):
        self.field = {"format":FORMAT, "regulation":"M-D", "observed":True,
                      "splits":{"training":[self.opponent("train","training","01")],
                                "development":[self.opponent("dev","development","02")],
                                "holdout":[self.opponent("h1","event1","03"),self.opponent("h2","event2","03")]}}
        self.config = {"split":"holdout", "seeds":["s0","s1"],
                       "policy_sha256":{"control":"a"*64,"aa":"a"*64,"candidate":"b"*64},
                       "thresholds":{"minimum_delta":.1,"minimum_events":2,"max_p95_ms":10}}
        self.study = freeze(self.field,self.config)

    def opponent(self, id, event, day):
        return {"id":id,"eventId":event,"buildId":id,"date":f"2026-12-{day}"}

    def rows(self):
        rows = []
        for opp, seed, side, variant in product(self.study["opponents"],self.study["seeds"],["p1","p2"],
                                               ["control","aa","candidate"]):
            rows.append({"opponent":opp,"event":self.study["opponents"][opp],"seed":seed,"side":side,"variant":variant,
                         "study_sha256":digest(self.study),"policy_sha256":self.study["policy_sha256"][variant],
                         "terminal":"win","outcome":int(variant=="candidate"),"invalid_actions":0,
                         "latency_ms":4,"trace_sha256":"d"*64})
        return rows

    def test_positive_holdout_and_zero_effect_a_a(self):
        rows = self.rows()
        result = evaluate(self.study,rows)
        self.assertEqual(result["clustered_95_interval"],[1,1])
        self.assertTrue(result["eligible_for_review"])
        for row in rows:
            row["outcome"] = 0
        result = evaluate(self.study,rows)
        self.assertEqual(result["clustered_95_interval"],[0,0])
        self.assertFalse(result["eligible_for_review"])

    def test_training_and_synthetic_do_not_qualify(self):
        self.config["split"] = "training"
        self.study = freeze(self.field,self.config)
        self.assertFalse(evaluate(self.study,self.rows())["eligible_for_review"])
        self.field["observed"] = False
        self.config["split"] = "holdout"
        self.study = freeze(self.field,self.config)
        self.assertFalse(evaluate(self.study,self.rows())["eligible_for_review"])

    def test_fail_closed_on_incomplete_or_inconsistent_evidence(self):
        rows = self.rows()
        with self.assertRaisesRegex(ValueError,"incomplete"):
            evaluate(self.study,rows[:-1])
        with self.assertRaisesRegex(ValueError,"duplicate"):
            evaluate(self.study,rows+[rows[0]])
        for key, value, hint in (("invalid_actions",1,"unresolved"),("terminal","turncap","unresolved"),
                                 ("trace_sha256","f"*64,"A/A"),("study_sha256","c"*64,"preregistration")):
            mutated = deepcopy(rows)
            mutated[0][key] = value
            with self.subTest(key=key), self.assertRaisesRegex(ValueError,hint):
                evaluate(self.study,mutated)

    def test_event_build_and_date_overlap(self):
        for key, value in (("eventId","training"),("buildId","train"),("date","2026-12-01")):
            field = deepcopy(self.field)
            field["splits"]["holdout"][0][key] = value
            with self.subTest(key=key), self.assertRaisesRegex(ValueError,"leaks|overlap"):
                freeze(field,self.config)

    def test_frozen_team_executables_bind_every_variant(self):
        self.config["executables"] = {"control": "e"*64, "candidate": "f"*64}
        self.study = freeze(self.field, self.config)
        rows = self.rows()
        for row in rows:
            name = "candidate" if row["variant"] == "candidate" else "control"
            row["executable"] = self.config["executables"][name]
        self.assertEqual(evaluate(self.study, rows)["executables"], self.config["executables"])
        rows[0]["executable"] = "c"*64
        with self.assertRaisesRegex(ValueError, "executable identity mismatch"):
            evaluate(self.study, rows)

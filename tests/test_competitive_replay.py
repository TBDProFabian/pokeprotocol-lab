import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from research.competitive.replays import FORMAT, build_corpus, calibrate, claim_events, fit, parse_public_protocol


def protocol(move="Surf"):
    team1 = ["Dondozo", "Tatsugiri", "Rillaboom", "Farigiraf", "Incineroar", "Gholdengo"]
    team2 = ["Pelipper", "Archaludon", "Sneasler", "Torkoal", "Whimsicott", "Dragonite"]
    return "\n".join([
        "|gametype|doubles", "|tier|[Gen 9 Champions] VGC 2026 Reg M-D",
        *(f"|poke|{side}|{name}, L50" for side, team in [("p1", team1), ("p2", team2)] for name in team),
        "|start|", "|switch|p1a: fish|Dondozo, L50|100/100", "|switch|p1b: dough|Tatsugiri, L50|100/100",
        "|switch|p2a: bird|Pelipper, L50|100/100", "|switch|p2b: bridge|Archaludon, L50|100/100",
        "|turn|1", f"|move|p1a: fish|{move}|p2a: bird", "|future-state|secret",
        "|switch|p2a: speed|Sneasler, L50|100/100", "|turn|2", "|win|unexported-private-display-name",
    ])+"\n"


class ReplayTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.path = self.root/"manifest.json"
        self.manifest = {"format": FORMAT, "train_end": "2026-12-01", "development_end": "2026-12-02", "replays": []}
        for i, move in enumerate(("Surf", "Protect", "Order Up"), 1):
            name = f"r{i}.log"
            raw = protocol(move).encode()
            (self.root/name).write_bytes(raw)
            self.manifest["replays"].append({
                "id": f"r{i}", "date": f"2026-12-0{i}", "file": name, "sha256": hashlib.sha256(raw).hexdigest(),
                "visibility": "public-protocol", "format": FORMAT, "event": f"event{i}", "source_kind": "synthetic",
                "source": "handmade local test fixture", "participants": [f"p{i}a", f"p{i}b"],
            })

    def build(self):
        self.path.write_text(json.dumps(self.manifest))
        return build_corpus(self.path)

    def test_turn_snapshot_contains_only_information_visible_at_turn_start(self):
        state = parse_public_protocol(protocol())
        self.assertEqual(state["turns"][0]["active"]["p2"]["a"], "Pelipper")
        self.assertEqual(state["turns"][1]["active"]["p2"]["a"], "Sneasler")
        self.assertIn("legal_joint_actions", state["turns"][0]["unknown"])
        self.assertIn("future-state", state["unhandled_tags"])
        self.assertNotIn("secret", json.dumps(state))
        self.assertNotIn("unexported-private-display-name", json.dumps(state))

    def test_rejects_private_and_non_md_protocol(self):
        with self.assertRaisesRegex(ValueError, "mixed-visibility"):
            parse_public_protocol(protocol().replace("|turn|1", "|request|private\n|turn|1"))
        with self.assertRaisesRegex(ValueError, "tier differs"):
            parse_public_protocol(protocol().replace("Reg M-D", "Reg M-C"))

    def test_split_integrity_and_train_only_model(self):
        corpus = self.build()
        model = fit(corpus)
        self.assertEqual(model["counts"]["Dondozo"], [1, 1])
        self.assertEqual(calibrate(corpus, model, "development")["sample"], 2)
        corpus["splits"]["holdout"][0]["leads"]["p1"] = ["Farigiraf", "Incineroar"]
        self.assertEqual(fit(corpus), model)
        self.manifest["replays"][2]["participants"][0] = "p1a"
        with self.assertRaisesRegex(ValueError, "player spans"):
            self.build()

    def test_relabelled_copy_and_reused_holdout_event_rejected(self):
        raw = protocol().replace("unexported-private-display-name", "changed-name").encode()
        (self.root/"r3.log").write_bytes(raw)
        self.manifest["replays"][2]["sha256"] = hashlib.sha256(raw).hexdigest()
        with self.assertRaisesRegex(ValueError,"duplicated observed battle"):
            self.build()
        claim_events(self.root, ["holdout"], "first")
        with self.assertRaisesRegex(ValueError,"already been evaluated"):
            claim_events(self.root, ["holdout", "another"], "second")


class ObservationReviewTests(unittest.TestCase):
    def test_switches_and_reveals_are_chronological_and_private(self):
        from research.competitive.owner_replay_review import review_protocol

        state = review_protocol(protocol())
        first, second = state["decisionTime"]
        self.assertEqual(first["active"]["p2a"], "Pelipper")
        self.assertEqual(second["active"]["p2a"], "Sneasler")
        self.assertIn("legal_joint_actions", first["unknown"])
        before = state["events"][:first["eventCount"]]
        self.assertTrue(all(event["kind"] != "move" for event in before))
        self.assertEqual(state["revealedSelected"], {"p1": 2, "p2": 3})
        self.assertNotIn("unexported-private-display-name", json.dumps(state))

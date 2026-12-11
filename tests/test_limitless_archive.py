import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "research/md/persistent-evolution/limitless_archive.py"
SPEC = importlib.util.spec_from_file_location("limitless_archive", SCRIPT)
archive = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(archive)


class LimitlessArchiveTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def event(self, ident, details, *, day="2026-12-03", name="Doubles League"):
        folder = self.root / ident
        folder.mkdir()
        (folder / "details.html").write_text(details)
        (folder / "standings.json").write_text(json.dumps([{
            "player": "account-name", "placing": 1,
            "decklist": [{"id": "tatsugiri", "item": "", "nature": "Timid", "attacks": ["Protect"]}],
        }]))
        return dict(id=ident, name=name, date=day, players=12)

    def convert(self, *rows):
        (self.root / "events.json").write_text(json.dumps(rows))
        return archive.archive_to_snapshot(self.root, "historical-fixture", "2026-12-08")

    def test_attribution_incomplete_sheet_and_privacy(self):
        result = self.convert(self.event("event-1", "<b>Champions Regulation M-D</b>"))
        row = result["events"][0]
        self.assertEqual(row["event"]["format"], archive.FORMAT)
        self.assertEqual(row["standings"][0]["decklist"][0]["attacks"], ["Protect"])
        self.assertNotIn("player", row["standings"][0])
        self.assertEqual(set(result["archiveEvidence"]["files"]),
                         {"events.json", "event-1/details.html", "event-1/standings.json"})

    def test_mixed_and_unverified_regulations_stay_out(self):
        result = self.convert(
            self.event("mixed", "Regulation M-D or M-C"),
            self.event("hidden", "<script>Reg M-D</script>Unspecified"),
            self.event("old", "Regulation M-D", name="Reg M-C League"),
            self.event("future", "Regulation M-D", day="2026-12-08"),
        )
        self.assertEqual(result["events"], [])
        self.assertEqual(len(result["archiveEvidence"]["excludedEvents"]), 4)

    def test_las_vegas_is_excluded_even_if_snapshot_page_claims_md(self):
        result = self.convert(self.event("vegas2027", "Regulation M-D", day="2026-12-05",
                                         name="2027 Las Vegas Pokemon VGC Regional Championships"))
        self.assertEqual(result["events"], [])
        self.assertEqual(result["archiveEvidence"]["excludedEvents"][0]["reason"], "2027 Las Vegas Regional was M-C")

    def test_path_traversal_and_duplicate_id_rejected(self):
        with self.assertRaisesRegex(ValueError, "identifier"):
            self.convert(dict(id="../outside"))
        event = self.event("event", "Regulation M-D")
        with self.assertRaisesRegex(ValueError, "duplicate"):
            self.convert(event, event)

    def test_cli_refuses_to_overwrite_normalized_snapshot(self):
        self.convert(self.event("event", "Champions Regulation M-D"))
        output = self.root / "normalized.json"
        args = [sys.executable, str(SCRIPT), str(self.root), str(output),
                "--source", "historical-fixture", "--as-of", "2026-12-08"]
        self.assertEqual(subprocess.run(args, capture_output=True).returncode, 0)
        first = output.read_bytes()
        self.assertNotEqual(subprocess.run(args, capture_output=True).returncode, 0)
        self.assertEqual(output.read_bytes(), first)

    def test_platform_custom_label_with_standard_rules_and_true_restrictions(self):
        allowed = self.event("generic", "<b>Custom format</b><p>Standard Champions Regulation M-D</p>",
                             name="Custom format")
        blocked = self.event("rules", "<p>Regulation M-D</p><p>Banned Pokémon: Rillaboom</p>")
        only_label = self.event("unverified", "<b>Custom format</b>")
        result = self.convert({**allowed, "format": "Custom format"}, blocked, only_label)
        self.assertEqual([row["event"]["id"] for row in result["events"]], ["generic"])
        self.assertEqual(result["events"][0]["intakeEvidence"]["topHalfRowsWithoutSixSlots"], 1)

    def test_archived_bracket_and_ordinary_words_are_not_battle_formats(self):
        tenki = self.event("tenki", "Custom format Standard Champions Regulation M-D "
                           "Top Cut Single Elimination Bracket My opponent has a disconnect")
        spanish = self.event("express", "Organized by MI.Team Custom format Reglas Reg M-D "
                             "Fase Se Corta cabezas Single Elimination Bracket")
        incompatible = self.event("singles", "Regulation M-D. Format: Singles")
        conflict = self.event("mixed", "Regulation M-D. Platform Regulation Set M-C")
        accepted = self.convert(tenki, spanish, incompatible, conflict)
        self.assertEqual([r["event"]["id"] for r in accepted["events"]], ["tenki", "express"])

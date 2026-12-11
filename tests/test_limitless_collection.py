import json
from pathlib import Path
import sys
import tempfile
from urllib.error import HTTPError
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "research/md/persistent-evolution"))
from collect_limitless import collect


class CollectionTests(unittest.TestCase):
    def test_stop_on_denial_and_resume_verified_bytes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            row = {"id":"event","date":"2026-12-03","name":"Custom format","players":2,"finished":True}
            calls = []
            def denied(url):
                calls.append(url)
                if "?" in url:
                    return json.dumps([row]).encode()
                raise HTTPError(url, 403, "denied", {}, None)
            with self.assertRaises(HTTPError):
                collect(root, "2026-12-08", denied)
            self.assertEqual(len(calls), 2)
            self.assertFalse((root / "normalized.json").exists())
            def resumed(url):
                self.assertNotIn("?", url)
                if url.endswith("/details"):
                    return b"Custom format: standard Champions Regulation M-D"
                return b'[{"placing":1,"decklist":[]}]'
            result = collect(root, "2026-12-08", resumed)
            self.assertEqual(result["events"][0]["event"]["format"], "gen9championsvgc2026regmd")
            (root / "pages/1.json").write_text("[]")
            with self.assertRaisesRegex(ValueError, "modified cache"):
                collect(root, "2026-12-08", resumed)

    def test_partial_archive_validates_receipts_and_frozen_index(self):
        from collect_limitless import verify_partial
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            row = {"id":"event","date":"2026-12-03","name":"Doubles","players":4,"finished":True}
            def fetch(url):
                if "?" in url:
                    return json.dumps([row]).encode()
                if url.endswith("/details"):
                    return b"Champions Regulation M-D"
                raise HTTPError(url, 403, "denied", {}, None)
            with self.assertRaises(HTTPError):
                collect(root, "2026-12-08", fetch)
            verified = verify_partial(root)
            self.assertFalse(verified["archiveEvidence"]["collectionComplete"])
            self.assertEqual(verified["archiveEvidence"]["missingSourceFiles"], ["event/standings.json"])
            self.assertEqual(verified["archiveEvidence"]["excludedEvents"][0]["id"], "event")
            (root / "event/standings.json").write_text("[]")
            with self.assertRaisesRegex(ValueError, "Unsealed"):
                verify_partial(root)
            (root / "event/standings.json").unlink()
            (root / "events.json").write_text("[]")
            with self.assertRaisesRegex(ValueError, "differs"):
                verify_partial(root)

    def test_repeated_listing_page_stops_before_reading_event_files(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            rows = [{"id":f"event-{n}","date":"2026-12-03","name":"Doubles","players":4} for n in range(100)]
            def fetch(url):
                self.assertIn("/api/tournaments?", url)
                return json.dumps(rows).encode()
            with self.assertRaisesRegex(ValueError, "duplicated listing"):
                collect(root, "2026-12-08", fetch)
            self.assertFalse((root / "events.json").exists())

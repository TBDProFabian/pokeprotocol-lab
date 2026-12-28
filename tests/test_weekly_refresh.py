import json
from datetime import date,datetime,timezone
from pathlib import Path
import tempfile
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"research/md/persistent-evolution"))
from weekly_refresh import window,collect_week

class WeeklyRefreshTests(unittest.TestCase):
    def test_local_window(self):
        now=datetime(2026,12,28,2,tzinfo=timezone.utc)
        self.assertEqual(window(weekend=True,now=now),(date(2026,12,25),date(2026,12,28)))
        self.assertEqual(window(now=now),(date(2026,12,20),date(2026,12,28)))

    def test_weekend_excludes_monday_and_custom_and_keeps_sunday_night(self):
        def e(id,time,fmt="M-D",name="Champions regulation M-D"):
            return dict(id=id,date=time,game="VGC",format=fmt,name=name,players=2)
        rows=[e("monday","2026-12-28T06:01:00Z"),e("sunday","2026-12-28T02:00:00Z"),
              e("custom","2026-12-27T15:00:00Z","CUSTOM","Monotype"),
              e("friday","2026-12-25T06:00:00Z"),e("thursday","2026-12-25T05:59:00Z")]
        def download(url):
            if "/completed?" in url:
                return b'<a href="/tournament/sunday/standings">Sunday</a><a href="/tournament/friday/standings">Friday</a>'
            if "api/tournaments?" in url: return json.dumps(rows).encode()
            if "/custom/" in url and url.endswith("/details"): return b"Regulation M-D monotype"
            if url.endswith("/details"): return b"Pokemon Champions Regulation M-D"
            if url.endswith("/standings"): return b'[{"placing":1,"decklist":[]},{"placing":null,"decklist":[]}]'
            raise AssertionError(url)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"week"
            collect_week(root,date(2026,12,25),date(2026,12,28),download)
            s=json.loads((root/"snapshot.json").read_text())
            self.assertEqual([x["event"]["id"] for x in s["events"]],["sunday","friday"])
            self.assertTrue(all(x["event"]["finished"] for x in s["events"]))
            self.assertEqual(s["archiveEvidence"]["excludedEvents"][0]["id"],"custom")
            self.assertEqual(len(s["archiveEvidence"]["listedEvents"]),3)
            self.assertEqual(s["asOf"],"2026-12-29")

    def test_organizer_specific_restrictions(self):
        from weekly_refresh import additional_restriction
        for details in ("NOT M-D!!! CUSTOM FORMAT", "Special Format: Only Pokemon that are mostly Green, Red, & White will be allowed",
                        "Only the Pokémon listed at the bottom are allowed", "Closed Team Sheet (CTS) format",
                        "They may switch between different teams each game", "Banned Moves: OHKO moves are prohibited."):
            self.assertIsNotNone(additional_restriction(details),details)
        self.assertIsNone(additional_restriction("Custom format Nintendo Switch [Champions] VGC 2026 Reg M-D Open Team Sheet"))
        self.assertIsNone(additional_restriction("Players must use their registered team throughout the tournament. Banned Moves: none."))

import sys
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from md_offline_setup import configure_pins

UPSTREAM = """524413e8415fe179781e9bbcc7c79a85543b3409 2026-09-10
gen9championsvgc2026regmc Reg M-C e7fd7e59f3eef7ea42fba3c8b83261cb4a14109d 2026-09-11
vetted source
"""


class OfflineSetupTests(unittest.TestCase):
    def setUp(self):
        self.contract = {
            "engine": {"showdown": "a" * 40, "calc": "b" * 40},
            "format": "gen9championsvgc2026regmd",
        }

    def test_replacements_match_prior_workflow_behavior(self):
        self.assertEqual(
            configure_pins(UPSTREAM, self.contract),
            "a" * 40 + " 2026-12-02\ngen9championsvgc2026regmd Reg M-D " +
            "b" * 40 + " 2026-11-29\nvetted source\n",
        )

    def test_incompatible_and_already_patched_anchors_fail(self):
        with self.assertRaisesRegex(ValueError, "missing 2026-09-11"):
            configure_pins(UPSTREAM.replace("2026-09-11", "other date"), self.contract)
        cooked = configure_pins(UPSTREAM, self.contract)
        with self.assertRaisesRegex(ValueError, "Unexpected upstream pins"):
            configure_pins(cooked, self.contract)

    def test_synthetic_pilot_keeps_active_checkpoint_guard(self):
        workflow = (ROOT / ".github/workflows/md-synthetic-pilot.yml").read_text()
        self.assertIn(
            "if: steps.campaign.outputs.active == 'true'\n        uses: ./.github/actions/md-offline",
            workflow,
        )
        self.assertIn(
            "name: Prepare experiment scripts\n        if: steps.campaign.outputs.active == 'true'",
            workflow,
        )

    def test_credential_bearing_reconnect_and_soak_require_manual_dispatch(self):
        workflows = ROOT / ".github/workflows"
        reconnect = (workflows / "arena-reconnect.yml").read_text()
        self.assertIn("preflight:\n    needs: prepare\n    if: github.event_name == 'workflow_dispatch'", reconnect)
        soak = (workflows / "arena-paused-soak.yml").read_text()
        for name in ("Kaede", "Reina"):
            self.assertIn(f"name: {name} owner-paused integrated soak\n"
                          "        if: github.event_name == 'workflow_dispatch'", soak)


if __name__ == "__main__":
    unittest.main()

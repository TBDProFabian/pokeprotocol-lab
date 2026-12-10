import importlib.util
from pathlib import Path
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "research/md/persistent-evolution/checkpoint_bundle.py"
spec = importlib.util.spec_from_file_location("checkpoint_bundle", SCRIPT)
bundle = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bundle)


class CheckpointBundleTests(unittest.TestCase):
    def test_required_inputs_payload_drift_and_unexpected_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "config.json").write_text("{}")
            with self.assertRaisesRegex(ValueError, "requires"):
                bundle.inventory(root)
            field = root / "field.json"
            field.write_text("{}")
            original = bundle.inventory(root)
            field.write_text('{"observed":false}')
            self.assertNotEqual(original, bundle.inventory(root))
            (root / "decision.json").write_text("{}")
            with self.assertRaisesRegex(ValueError, "Unexpected"):
                bundle.inventory(root)

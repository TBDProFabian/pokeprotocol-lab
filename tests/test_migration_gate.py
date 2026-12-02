import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from migration_gate import expected_cases,verify_coverage
class GateTests(unittest.TestCase):
    def setUp(self):
        self.delta={"items":[{"name":"Choice Band"}],"newMoves":["Crush Grip"],"moveChanges":[{"name":"Rock Slide"}],"newAbilities":["Toxic Boost"],"abilityChanges":[{"name":"Toxic Boost"}]}
    def test_unique_cases(self):
        self.assertEqual(len(expected_cases(self.delta)),4)
    def test_data_only_is_not_certification(self):
        with self.assertRaises(ValueError):verify_coverage(self.delta,{"cases":[{"id":i,"status":"passed","kind":"data"} for i in expected_cases(self.delta)]})
    def test_missing_case_blocks(self):
        with self.assertRaises(ValueError):verify_coverage(self.delta,{"cases":[{"id":i,"status":"passed","kind":"behavior"} for i in expected_cases(self.delta)[:-1]]})
    def test_complete_cases_pass(self):
        verify_coverage(self.delta,{"cases":[{"id":i,"status":"passed","kind":"behavior"} for i in expected_cases(self.delta)]})
    def test_failed_probe_blocks(self):
        rows=[{"id":i,"status":"passed","kind":"behavior"} for i in expected_cases(self.delta)]
        rows[0]["status"]="failed"
        with self.assertRaises(ValueError):verify_coverage(self.delta,{"cases":rows})
if __name__=="__main__":unittest.main()

import unittest,sys
from tempfile import TemporaryDirectory
from unittest.mock import patch
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from migration_gate import compile_receipt, expected_cases, promote, receipt, require_prior, save, verify_coverage
from migration_results import check_actions, checked_cases, oracle_summary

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
    def test_substituted_and_extra_case_ids_are_rejected(self):
        row={"status":"passed","kind":"behavior"}
        for ids in (["invented"],["legacy:accepted","invented"]):
            with self.subTest(ids=ids), self.assertRaisesRegex(ValueError,"case IDs"):
                checked_cases(["legacy:accepted"],{"cases":[dict(row,id=i) for i in ids]})

    def test_native_rejections_cannot_hide_behind_zero_fallbacks(self):
        check_actions({"attempts":5,"rejected":0,"defaults":1})
        with self.assertRaisesRegex(ValueError,"invalid native"):
            check_actions({"attempts":5,"rejected":1,"defaults":0})

    def test_repeated_oracle_seed_is_rejected(self):
        with TemporaryDirectory() as directory:
            out=Path(directory)
            for tag in ("a","b"):
                save(out/f"oracle-{tag}.json",{"seed":"md-oracle-a"})
            with self.assertRaisesRegex(ValueError,"repeated oracle seeds"):
                oracle_summary({},out)

class CompileEvidenceTests(unittest.TestCase):
    def setUp(self):
        scratch=TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.out=Path(scratch.name)
        self.contract={"format":"test","scope":"test"}
        fp=patch("migration_gate.fingerprint",return_value="current")
        fp.start()
        self.addCleanup(fp.stop)
        for stage in ("database","compile","regression","changes","battle"):
            save(self.out/f"gate-{stage}.json",self.stage(stage))

    def stage(self,stage,**fields):
        return dict(stage=stage,passed=True,fingerprint="current",runId="run",**fields)

    def test_receipt_shortcut_rejected(self):
        with self.assertRaisesRegex(ValueError,"use verify or compile"):
            receipt(self.contract,self.out,"compile")

    def test_failed_compiler_removes_prior_compile_receipt(self):
        with patch("migration_gate.compile_calculator",side_effect=ValueError("compiler exit 1")):
            with self.assertRaisesRegex(ValueError,"compiler exit 1"):
                compile_receipt(self.contract,self.out)
        self.assertFalse((self.out/"gate-compile.json").exists())

    def test_stale_run_rejected(self):
        stale=self.stage("compile")
        stale["runId"]="earlier"
        save(self.out/"gate-compile.json",stale)
        with self.assertRaisesRegex(ValueError,"stale or failed compile"):
            require_prior(self.contract,self.out,"regression")

    def test_incomplete_receipt_rejected(self):
        with self.assertRaises(KeyError):
            promote(self.contract,self.out)

    def test_fabricated_receipt_rejected(self):
        save(self.out/"gate-compile.json",self.stage("compile",evidence={"exitStatus":0}))
        with patch("migration_gate.compile_calculator",return_value={"exitStatus":0,"outputs":{"index.js":"compiled"}}):
            with self.assertRaisesRegex(ValueError,"compile evidence mismatch"):
                promote(self.contract,self.out)
        self.assertFalse((self.out/"migration-certification.json").exists())

    def test_changed_installed_output_rejected(self):
        evidence={"exitStatus":0,"outputs":{"index.js":"compiled"}}
        save(self.out/"gate-compile.json",self.stage("compile",evidence=evidence))
        with patch("migration_gate.compile_calculator",return_value=evidence), patch("migration_gate.verify_installed",return_value=False):
            with self.assertRaisesRegex(ValueError,"compile evidence mismatch"):
                promote(self.contract,self.out)

if __name__=="__main__":unittest.main()

import copy
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from openpyxl import load_workbook

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('export_readiness',Path(__file__).with_name('export_readiness.py'))
export=importlib.util.module_from_spec(spec);spec.loader.exec_module(export)


class MethodologyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.method=ROOT/'project-readiness'/'AIST_Stage_Gate_Readiness_Master.xlsx'
        cls.explorer=json.loads((ROOT/'data'/'explorer-data.json').read_text(encoding='utf-8'))
        cls.catalog=json.loads((ROOT/'data'/'explorer_catalog.json').read_text(encoding='utf-8'))
        cls.guidance=json.loads((ROOT/'data'/'stage-gate-guidance.json').read_text(encoding='utf-8'))
        cls.config,cls.rows,cls.rules=export.parse_methodology(cls.method)

    def test_exact_source_coverage_and_no_duplicate_associations(self):
        rows,q=export.validate_rows(self.rows,self.explorer,self.catalog)
        self.assertEqual(len(rows),41)
        self.assertEqual(len({(r['blockerId'],r['stageGateId']) for r in rows}),41)
        self.assertEqual(len(q['questions']),41)

    def test_invalid_missing_duplicate_or_changed_mapping_is_rejected(self):
        cases=[]
        d=copy.deepcopy(self.rows);d.append(copy.deepcopy(d[0]));cases.append(d)
        d=copy.deepcopy(self.rows);d.pop();cases.append(d)
        d=copy.deepcopy(self.rows);d[0]['Stage_Gate_ID']='G5';cases.append(d)
        d=copy.deepcopy(self.rows);d[0]['Required_Maturity']=None;cases.append(d)
        d=copy.deepcopy(self.rows);d[0]['Required_Maturity']=5;cases.append(d)
        d=copy.deepcopy(self.rows);d[0]['Review_Status']='Rejected';cases.append(d)
        for rows in cases:
            with self.subTest(rows=rows[:1]), self.assertRaises(ValueError):
                export.validate_rows(rows,self.explorer,self.catalog)

    def test_unknown_dependency_or_grouped_question_is_rejected(self):
        explorer=copy.deepcopy(self.explorer);explorer['blockerDependencies'][0]['dependsOnBlockerId']=-1
        with self.assertRaisesRegex(ValueError,'dependency'):export.validate_rows(self.rows,explorer,self.catalog)
        catalog=copy.deepcopy(self.catalog)
        q=next(q for q in catalog['questionnaires'] if q['assessment_type']=='project' and q['mode']=='expert')
        q['questions'][0]['blocker_ids'].append(999)
        with self.assertRaisesRegex(ValueError,'Grouped'):export.validate_rows(self.rows,self.explorer,catalog)

    def test_rules_cannot_be_changed_without_updating_engine(self):
        with tempfile.TemporaryDirectory() as td:
            path=Path(td)/'method.xlsx';book=load_workbook(self.method);book['03_Decision_Rules']['D8']='Different logic';book.save(path)
            with self.assertRaisesRegex(ValueError,'rule text changed'):export.parse_methodology(path)

    def test_editing_excel_maturity_changes_export_and_revision(self):
        with tempfile.TemporaryDirectory() as td:
            td=Path(td); master=td/'master.xlsx';master.write_bytes(b'fake-master-for-contract-test')
            source_sha=export.sha(master)
            ex=copy.deepcopy(self.explorer);ex['meta']['sourceWorkbookSha256']=source_sha
            cat=copy.deepcopy(self.catalog);cat['source']['workbook_sha256']=source_sha
            guidance=copy.deepcopy(self.guidance);guidance['sourceWorkbookSha256']=source_sha
            book=load_workbook(self.method);book['00_Config']['C10']=source_sha;book['00_Config']['C11']=cat['catalog_version']
            path=td/'method.xlsx';book.save(path)
            old=export.build(path,master,ex,cat,guidance)
            book['01_Required_Maturity']['D8']=4;book.save(path)
            new=export.build(path,master,ex,cat,guidance)
            self.assertEqual(new['requirements'][0]['level'],4)
            self.assertNotEqual(old['methodology']['revision'],new['methodology']['revision'])
            self.assertNotIn('dependencies',new)

    def test_source_hash_mismatch_fails(self):
        with tempfile.TemporaryDirectory() as td:
            fake=Path(td)/'wrong.xlsx';fake.write_bytes(b'not the Master')
            with self.assertRaisesRegex(ValueError,'exact Master'):
                export.build(self.method,fake,self.explorer,self.catalog,self.guidance)


if __name__=='__main__':unittest.main()

import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location('audit_cai',
    Path(__file__).resolve().parents[1] / "scripts" / "audit_osm2cai_atlas_crosswalk_v1.py")
audit=importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)

class ReconciliationTest(unittest.TestCase):
    def test_exact_identity(self):
        self.assertEqual((7064261,'hiking'),audit.match_source(
            {'slug':'osm-hiking-7064261','sourceUrl':'https://www.openstreetmap.org/relation/7064261'}))
        with self.assertRaises(ValueError):
            audit.match_source({'slug':'osm-hiking-7064261','sourceUrl':'https://www.openstreetmap.org/relation/7064262'})
    def test_number_only_and_fallback(self):
        self.assertTrue(audit.is_generic('Sentiero 343-1'))
        self.assertTrue(audit.is_generic('242'))
        self.assertFalse(audit.is_generic('Sentiero della Pertica e di Giogo Malo'))
        self.assertEqual(('Da Pertega a Bosco Giogo Malo · 242','estremi CAI'),
            audit.title(dict(name=None, **{'from':'Pertega','to':'Bosco Giogo Malo','ref':'242'})))
    def test_official_names_and_unknowns(self):
        self.assertEqual(('Sentiero dei Vitelli','nome CAI'),
            audit.title({'name':{'it':'Sentiero dei Vitelli'}}))
        self.assertEqual((None,None),audit.title({'name':'Sentiero 42','from':'Malga','to':'Malga'}))
        self.assertIsNone(audit.plain('<span>non automaticamente</span>'))

    def test_junction_alone_is_not_a_title_but_qualified_place_is(self):
        self.assertIsNone(audit.label("Bivio BIAN10-BIAR09-BIAR22"))
        self.assertEqual("Bosco Giogo Malo",audit.label("Bosco Giogo Malo (bivio 842)"))
        self.assertEqual(("Da Monte Lama a Piana del Lago · 536A","estremi CAI"),
            audit.title({"name":"536A - Monte Lama - Piana del Lago","ref":"536A",
                         "from":"Monte Lama","to":"Piana del Lago"}))

if __name__=='__main__':
    unittest.main()

import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import import_camptocamp_inventory_g0_v1 as c

class TestInventory(unittest.TestCase):
    def test_upsert_and_cursor(self):
        with tempfile.TemporaryDirectory() as d:
            db=c.open_db(Path(d)/"inventory.sqlite")
            item={"document_id":1,"type":"r","version":2,"activities":["hiking"],"description":"discard"}
            page={"documents":[item],"total":1}
            c.save_page(db,"test","routes",0,page)
            c.save_page(db,"test","routes",0,page)
            c.save_page(db,"test","routes",0,{"documents":[dict(item,version=1)],"total":1})
            self.assertEqual(c.report(db)["counts"],{"routes":1})
            row=db.execute("SELECT version,metadata FROM inventory").fetchone()
            self.assertEqual(row[0],2)
            self.assertNotIn("description",row[1])
            self.assertTrue(c.report(db)["cursors"][0]["complete"])
    def test_wrong_kind_and_missing_page(self):
        with self.assertRaises(ValueError): c.checked_page({"documents":[{"document_id":3,"type":"o"}],"total":1},"routes",0)
        with self.assertRaises(ValueError): c.checked_page({"documents":[],"total":1},"routes",0)
    def test_bbox(self):
        self.assertEqual(c.mercator(0,0),(0,0))
        with self.assertRaises(ValueError): c.bbox_param((0,0,1,1))
        self.assertEqual(len(c.bbox_param(c.PILOT).split(",")),4)

if __name__=="__main__": unittest.main()

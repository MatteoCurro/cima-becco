import copy, json, unittest, xml.etree.ElementTree as ET
from c2c_verified_route_projection import project,sha,to_gpx,verify_gpx,LICENCE_URL
from pyproj import Transformer
M=Transformer.from_crs(4326,3857,always_xy=True)
def fixture():
    x,y=M.transform(12,46)
    doc={"type":"r","document_id":1,"activities":["skitouring"],"license":{"id":"CC-BY-SA-3.0","url":LICENCE_URL},"locales":[{"lang":"it","title_prefix":"Monte & prova","title":"Salita"}],
         "geometry":{"geom_detail":{"type":"MultiLineString","coordinates":[[[x+i*10,y,1000+i,12345] for i in range(4)],[[x+45+i*10,y,0,12346] for i in range(4)]]}}}
    raw=json.dumps(doc).encode()
    return doc,{"kind":"ski_tour","external_id":"1","scope":"italy_geometry","content_sha256":sha(raw),"title_sha256":sha("Monte & prova — Salita".encode()),"points":8,"parts":2}
def encode(doc,e): 
    raw=json.dumps(doc).encode();return raw,{**e,"content_sha256":sha(raw)}
class Test(unittest.TestCase):
    def test_multi_segment(self):
        d,e=fixture();r=project(*encode(d,e));g=to_gpx(r);verify_gpx(r,g)
        self.assertEqual(len(r["segments"]),2);self.assertEqual(r["segments"][1][0][2],None);self.assertIsNone(r["geometryFacts"]["gainM"])
        self.assertNotIn(b"12345",g);self.assertIn(b"Monte &amp; prova",g)
        self.assertFalse(r["quality"]["publicationAllowed"])
    def test_invalid_evidence(self):
        d,e=fixture();raw,_=encode(d,e)
        for k,v in [("content_sha256","0"*64),("external_id","2"),("scope","outside"),("kind","itinerary"),("title_sha256","0"*64),("points",9),("parts",1)]:
            with self.subTest(k=k),self.assertRaises(ValueError):project(raw,{**e,k:v})
    def test_missing_and_discontinuous(self):
        d,e=fixture();d["geometry"]["geom_detail"]["coordinates"][1][0][0]+=5000
        with self.assertRaises(ValueError):project(*encode(d,e))
        d,e=fixture();d["geometry"]["geom_detail"]=None
        with self.assertRaises(ValueError):project(*encode(d,e))
    def test_localization_bound_to_raw_source_and_canonical_title(self):
        d,e=fixture();d["locales"]=[{"lang":"fr","title_prefix":"Monte & prova","title":"  Montée  "}]
        name="Monte & prova — Salita"
        e.update(localized_title=name,localization={"locale_index":0,"language":"fr","prefix_sha256":sha("Monte & prova".encode()),"original_sha256":sha("Montée".encode()),"localized_sha256":sha(name.encode())})
        raw,e=encode(d,e);r=project(raw,e);self.assertEqual(r["name"],name);self.assertIn("italiano",r["source"]["titleAdaptation"]);verify_gpx(r,to_gpx(r))
        for key,value in [("locale_index",1),("language","en"),("prefix_sha256","0"*64),("original_sha256","0"*64),("localized_sha256","0"*64)]:
            with self.subTest(key=key),self.assertRaises(ValueError):project(raw,{**e,"localization":{**e["localization"],key:value}})
        with self.assertRaises(ValueError):project(raw,{**e,"localized_title":"Non approvato"})
        with self.assertRaises(ValueError):project(raw,{**e,"localization":None})
        d["locales"].append({"lang":"it","title":"Titolo ufficiale"})
        with self.assertRaises(ValueError):project(*encode(d,e))
    def test_rights_and_mixed(self):
        d,e=fixture();d["license"]["id"]="unknown"
        with self.assertRaises(ValueError):project(*encode(d,e))
        d,e=fixture();d["activities"].append("rock_climbing")
        with self.assertRaises(ValueError):project(*encode(d,e))
if __name__=="__main__":unittest.main()

from hashlib import sha256
import json
from pathlib import Path
import tempfile
import unittest
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))

from audit_trail_region_relation_identity_v1 import audit

class IdentityAuditTest(unittest.TestCase):
    def fixture(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        home=Path(tmp.name)
        pack=home/"pack";pack.mkdir()
        # Two coordinate endpoints coincide, but distinct OSM IDs must not form a junction.
        rows=[[7,[100],[[[13.0,42.0],[13.001,42.0]]]],
              [8,[100],[[[13.001,42.0],[13.002,42.0]]]]]
        payload=json.dumps(rows).encode()
        cell="network-104_336-"+sha256(payload).hexdigest()[:12]+".json"
        (pack/cell).write_bytes(payload)
        manifest={"quality":"G0","isPublished":False,"dataset":"osm-region-network-g0","cells":{"104:336":{"file":cell}}}
        (pack/"manifest.json").write_text(json.dumps(manifest))
        osm=home/"osm.xml"
        xml="""<osm>
        <node id="1" lon="13" lat="42"/><node id="2" lon="13.001" lat="42"/>
        <node id="3" lon="13.001" lat="42"/><node id="4" lon="13.002" lat="42"/>
        <way id="7"><nd ref="1"/><nd ref="2"/></way><way id="8"><nd ref="3"/><nd ref="4"/></way>
        <relation id="100" version="1"><member type="way" ref="7"/><member type="way" ref="8"/></relation>
        </osm>"""
        osm.write_text(xml)
        return pack,osm,xml,pack/cell

    def test_exact_coordinates_do_not_join_distinct_nodes(self):
        pack,osm,xml,_=self.fixture()
        out=audit(pack,osm,100)
        self.assertEqual(out["coordinateComponents"],[3])
        self.assertEqual(out["verifiedNodeComponents"],[2,2])
        self.assertEqual(out["matchedWayEdges"],2)
        self.assertFalse(out["startAccessVerified"])
        osm.write_text(xml.replace('<nd ref="3"/>','<nd ref="2"/>'))
        self.assertEqual(audit(pack,osm,100)["verifiedNodeComponents"],[3])

    def test_divergence_and_integrity(self):
        pack,osm,xml,cell=self.fixture()
        osm.write_text(xml.replace('lon="13.002"','lon="13.0021"'))
        self.assertEqual(audit(pack,osm,100)["matchedWayEdges"],1)
        cell.write_bytes(cell.read_bytes()+b" ")
        with self.assertRaisesRegex(ValueError,"Mismatched"):
            audit(pack,osm,100)

if __name__=="__main__":unittest.main()

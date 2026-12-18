import copy
import unittest
from audit_cai_attic_snapshot_v1 import comparison


def fixture():
    # 1→2→3→2→4: retain the repeated edge.
    coords = [(0, 0), (1, 0), (1, 1), (2, 0)]
    date = "2025-01-01T00:00:00Z"
    elements = [dict(type="node", id=i, lon=x, lat=y, timestamp=date, version=1)
                for i, (x, y) in enumerate(coords, 1)]
    elements += [dict(type="way", id=i, nodes=ns, timestamp=date, version=1)
                 for i, ns in [(10,[1, 2]), (11,[2, 3]), (12,[2, 4])]]
    elements.append(dict(type="relation", id=55, tags={"type":"route","route":"hiking"},
                         members=[dict(type="way",ref=i,role="") for i in [10,11,11,12]],
                         timestamp=date, version=1))
    cai = {"properties":{"osm_id":55,"id":5}, "geometry":{"type":"MultiLineString",
           "coordinates":[[[0,0],[1,0],[1,1]],[[2,0],[1,0],[1,1]]]}}
    return {"elements":elements}, cai


class CompareTest(unittest.TestCase):
    def test_exact_split_reversed_and_repeated_edge(self):
        o,c=fixture()
        r=comparison(o,c,55,"2025-01-02T00:00:00Z")
        self.assertTrue(r["exactEdgeMultiset"])
        self.assertEqual((r["startNode"],r["endNode"],r["vertexCount"]),(1,4,5))
        self.assertFalse(r["nativeLoop"])
        self.assertFalse(r["provesCurrentOpening"])

    def test_nearby_not_equal(self):
        o,c=fixture()
        c["geometry"]["coordinates"][0][1][0] += 0.0000001
        self.assertFalse(comparison(o,c,55)["exactEdgeMultiset"])

    def test_repeated_edge_cannot_disappear(self):
        o,c=fixture()
        c["geometry"]["coordinates"][1].pop()
        self.assertEqual(comparison(o,c,55)["onlyOsmEdges"],1)

    def test_disconnected_missing_and_id_mismatch(self):
        o,c=fixture()
        bad=copy.deepcopy(o)
        bad["elements"][4]["nodes"]=[1,4]
        with self.assertRaisesRegex(ValueError,"Disconnected"):
            comparison(bad,c,55)
        o["elements"].pop(2)
        with self.assertRaisesRegex(ValueError,"snapshot object"):
            comparison(o,c,55)
        o,c=fixture()
        c["properties"]["relation_id"]=56
        with self.assertRaisesRegex(ValueError,"identity mismatch"):
            comparison(o,c,55)

    def test_future_or_ambiguous_snapshot_fails(self):
        o,c=fixture()
        o["elements"][2]["timestamp"]="2027-01-01T00:00:00Z"
        with self.assertRaisesRegex(ValueError,"snapshot object"):
            comparison(o,c,55,"2025-10-27T12:00:00Z")
        o,c=fixture()
        o["elements"].append(o["elements"][2])
        with self.assertRaisesRegex(ValueError,"ambiguous"):
            comparison(o,c,55)

    def test_foot_restriction_not_ignored(self):
        o,c=fixture()
        o["elements"][4]["tags"]={"foot":"use_sidepath"}
        r=comparison(o,c,55)
        self.assertEqual(r["taggedBlockedWays"],[10])
        self.assertTrue(r["exactEdgeMultiset"])

if __name__=="__main__":
    unittest.main()

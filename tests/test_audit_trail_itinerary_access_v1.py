import unittest
from scripts.audit_trail_itinerary_access_v1 import topology,anchor_nodes,allowed
def w(nodes,start,end,length=100,tags=None):
 return {"nodes":nodes,"first":start,"last":end,"length":length,"complete":True,"tags":tags or {"highway":"footway"}}
class AuditTests(unittest.TestCase):
 def test_chains_do_not_join_by_coordinates(self):
  ways={1:w([1,2],(11,46),(11.001,46)),2:w([3,4],(11.001,46),(11.002,46))}
  g,why=topology([("w",1,""),("w",2,"")],ways,{"route":"hiking"})
  self.assertIsNone(g);self.assertEqual(why,"disconnected")
 def test_two_exact_ends_and_geometry_match(self):
  ways={1:w([1,2],(11,46),(11.001,46)),2:w([2,4],(11.001,46),(11.002,46))}
  g,why=topology([("w",1,""),("w",2,"")],ways,{"route":"hiking"})
  self.assertIsNone(why)
  self.assertEqual(anchor_nodes({"loop":False,"start":[11,46],"end":[11.002,46],"distanceM":200},g)[0],[1,4])
  self.assertEqual(anchor_nodes({"loop":False,"start":[11.5,46],"end":[11.002,46],"distanceM":200},g)[1],"endpoint_geometry_mismatch")
 def test_access_and_variants_hold(self):
  self.assertFalse(allowed({"foot":"private"}));self.assertFalse(allowed({"access:conditional":"no @ winter"}))
  self.assertEqual(topology([("w",1,"alternative")],{},{"route":"hiking"})[1],"nested_or_variant")
if __name__=="__main__":unittest.main()

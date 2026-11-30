"""Fail closed: only route coordinates tied to exact reviewed photo OSM identities."""
import json
import sqlite3
import unittest
from scripts.materialize_climbing_route_osm_points_v1 import analyze


class VerifiedClimbingGeoTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.db.execute('create table climbing_features (osmType text,osmId integer,type text,lat real,lon real,countryCode text,tags text,parentId integer)')
        self.db.executemany('insert into climbing_features values (?,?,?,?,?,?,?,?)',[
            ('node',101,'route',46.521,12.001,'it',json.dumps({'climbing':'route_bottom'}),200),
            ('node',102,'route',46.5211,12.0012,'it',json.dumps({'climbing':'route'}),200),
            ('node',103,'route',47.6,12.3,'it','{}',200),
            ('node',104,'route',46.521,12.001,'fr','{}',200),
            ('way',105,'route',46.521,12.001,'it','{}',200),
        ])
        site={'id':'cragguide:site:x','kind':'site','name':'Test crag',
              'point':{'lat':46.521,'lon':12.001},'parentId':None}
        sector={'id':'cragguide:sector:x','kind':'sector','name':'Wall',
                'parentId':site['id'],'point':site['point']}
        routes=[{'id':f'cragguide:route:{n}','kind':'route','name':f'Route {n}',
                 'parentId':sector['id']} for n in (101,102,103,105)]
        self.curated={'schema':'cimabecco.climbing-curated-public.v1','qualityGate':'G1',
                      'records':[site,sector,*routes]}
        self.approved={'schema':'cimabecco.climbing-photo-topos-approved.v1','qualityGate':'G1',
            'photos':[{'routes':[{'curatedRouteId':f'cragguide:route:{n}','osmRouteId':
                                  ('osm:way:105' if n==105 else f'osm:node:{n}')}
                                for n in (101,102,103)]}]}

    def tearDown(self):self.db.close()

    def test_only_exact_identifiers_and_site_nearby_are_emitted(self):
        result,audit=analyze(self.db,self.curated,self.approved,date='2026-11-30')
        self.assertEqual(audit['approvedPhotoRouteLinks'],3)
        self.assertEqual(audit['verifiedRoutePointLinks'],2)
        self.assertEqual(audit['distanceConflictHeldForReview'],1)
        self.assertEqual(audit['sectorsWith3DistinctPoints'],0)
        self.assertEqual(result['qualityGate'],'G1')
        self.assertFalse(result['isExactAttackGuarantee'])
        self.assertEqual(result['points'][0]['coordinateRole'],'route_bottom')
        self.assertEqual(result['points'][1]['coordinateRole'],'route_node_not_necessarily_attack')
        self.assertTrue(all(p['siteId']=='cragguide:site:x' for p in result['points']))

    def test_osm_way_never_equated_to_accurate_node(self):
        self.approved['photos'][0]['routes']=[{
            'curatedRouteId':'cragguide:route:105','osmRouteId':'osm:way:105'}]
        with self.assertRaises(ValueError):
            analyze(self.db,self.curated,self.approved)

    def test_wrong_g1_row_or_duplicate_mappings_rejected(self):
        self.approved['photos'][0]['routes'][0]['curatedRouteId']='cragguide:route:nonexistent'
        with self.assertRaises(ValueError):
            analyze(self.db,self.curated,self.approved)
        self.approved['photos'][0]['routes'][0]['curatedRouteId']='cragguide:route:101'
        self.approved['photos'][0]['routes'].append({
            'curatedRouteId':'cragguide:route:101','osmRouteId':'osm:node:202'})
        with self.assertRaises(ValueError):
            analyze(self.db,self.curated,self.approved)


if __name__=='__main__':
    unittest.main()

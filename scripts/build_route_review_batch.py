#!/usr/bin/env python3
"""Build a guarded, reversible DML-only review batch from the private reconciliation manifest."""
import argparse, hashlib, json, pathlib
from audit_route_catalog_macro1 import jsonl, read_json
def q(v):return "'"+str(v).replace("'","''")+"'"
def j(v):return q(json.dumps(v,ensure_ascii=False,separators=(",",":"),sort_keys=True))+"::jsonb"
def build(out,db):
    manifest=out/"canonical-reconciliation.jsonl";digest=hashlib.sha256(manifest.read_bytes()).hexdigest();batch="route-catalog-macro2-20261217-"+digest[:12]
    rows=list(jsonl(manifest));report=read_json(out/"report.json");prior=read_json(db/"prior-positive.json")
    inserts=[r for r in rows if r["stage_review_status"] and not r["previous_review"]]
    upgrades=[r for r in rows if r["stage_review_status"] and r["previous_review"]]
    old={x["entity_id"]:x for x in prior};assert all(x["decision"]=="upgrade_machine_review_documented_candidate" and x["entity_id"] in old for x in upgrades)
    codes=sorted({(r["stage_review_status"],r["decision"]) for r in inserts})
    cc={k:i for i,k in enumerate(codes)}
    codevals=",".join(f"({i},{q(s)},{q(d)})" for i,(s,d) in enumerate(codes))
    # Compact values for connector query limit. Hashes are verified by the full fingerprint and row locks.
    inp=",\n".join(f"({q(r['entity_id'])}::uuid,{cc[(r['stage_review_status'],r['decision'])]})" for r in inserts)
    fp=report["canonical_fingerprints"]
    kinds=",".join(q(k) for k in sorted(fp))
    fpcheck=f"""SELECT jsonb_object_agg(kind,jsonb_build_object('n',n,'fingerprint',fingerprint)) INTO v_finger FROM
    (SELECT e.kind,count(*) n,md5(string_agg(e.entity_id::text||':'||e.atlas_id||':'||e.publication_state||':'||d.content_md5,',' ORDER BY e.entity_id)) fingerprint
     FROM public.cima_atlas_entities e JOIN cima_atlas_v2_private.entity_data d USING(entity_id)
     WHERE e.kind IN ({kinds}) GROUP BY e.kind) q;
    IF v_finger IS DISTINCT FROM {j(fp)} THEN RAISE EXCEPTION 'canonical snapshot drift; abort'; END IF;"""
    evidence=f"jsonb_build_object('batch_id',{q(batch)},'manifest_sha256',{q(digest)},'schema','route-catalog-reconcile-v1','decision',c.decision,'status',c.status,'batch_reviewed_at',v_at,'publication_authorized',false,'passability_verified',false)"
    start=f"""-- Private, DML-only: does not modify canonical entities, relations, tracks or publisher.
DO $macro$
DECLARE v_at timestamptz:=clock_timestamp(); v_count integer; v_finger jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(45320261209);
  LOCK TABLE cima_atlas_v2_private.trail_review_decisions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  PERFORM e.entity_id FROM public.cima_atlas_entities e JOIN cima_atlas_v2_private.entity_data d USING(entity_id) WHERE e.kind IN ({kinds}) FOR SHARE OF e,d NOWAIT;
  {fpcheck}
  IF (SELECT count(*) FROM cima_atlas_v2_private.trail_review_decisions) <> {len(rows)-len(inserts)-sum(r['kind']!='trail' for r in rows)} THEN RAISE EXCEPTION 'prior review count changed'; END IF;
  WITH todo(entity_id,code) AS (VALUES
{inp}
  ), codes(code,status,decision) AS (VALUES {codevals})
  INSERT INTO cima_atlas_v2_private.trail_review_decisions(entity_id,publication_status,source_content_md5,evidence,reviewed_at)
  SELECT t.entity_id,c.status,d.content_md5,{evidence},v_at
  FROM todo t JOIN codes c USING(code) JOIN cima_atlas_v2_private.entity_data d USING(entity_id) JOIN public.cima_atlas_entities e USING(entity_id)
  WHERE e.kind='trail' AND NOT EXISTS (SELECT 1 FROM cima_atlas_v2_private.trail_review_decisions rr WHERE rr.entity_id=t.entity_id);
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count <> {len(inserts)} THEN RAISE EXCEPTION 'incomplete review insert: %',v_count; END IF;
"""
    undo_updates=[]
    for r in upgrades:
        o=old[r["entity_id"]]
        b={"batch_id":batch,"manifest_sha256":digest,"schema":"route-catalog-reconcile-v1","decision":r["decision"],"status":r["stage_review_status"],"publication_authorized":False,"passability_verified":False}
        where=f"entity_id={q(r['entity_id'])}::uuid AND publication_status={q(o['publication_status'])} AND source_content_md5={q(o['source_content_md5'])} AND evidence={j(o['evidence'])} AND reviewed_at={q(o['reviewed_at'])}::timestamptz AND reviewed_by IS NULL"
        meta=f"({j(b)} || jsonb_build_object('batch_reviewed_at',v_at))"
        start+=f"""  UPDATE cima_atlas_v2_private.trail_review_decisions SET publication_status='itinerary_candidate',evidence=evidence || jsonb_build_object('macro2_reconciliation',{meta}),reviewed_at=v_at WHERE {where};
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count<>1 THEN RAISE EXCEPTION 'prior machine review changed'; END IF;
"""
        back_where=f"entity_id={q(r['entity_id'])}::uuid AND publication_status='itinerary_candidate' AND source_content_md5={q(o['source_content_md5'])} AND reviewed_by IS NULL AND (evidence-'macro2_reconciliation')={j(o['evidence'])} AND (evidence->'macro2_reconciliation')=({j(b)} || jsonb_build_object('batch_reviewed_at',reviewed_at))"
        undo_updates.append(f"""  UPDATE cima_atlas_v2_private.trail_review_decisions SET publication_status={q(o['publication_status'])},evidence={j(o['evidence'])},reviewed_at={q(o['reviewed_at'])}::timestamptz WHERE {back_where};
  GET DIAGNOSTICS v_count=ROW_COUNT; IF v_count<>1 THEN RAISE EXCEPTION 'prior review changed after macro2'; END IF;""")
    start+="  "+fpcheck+"\nEND $macro$;\n"
    undo=f"""-- Rollback ONLY this batch. Refuses any newer revision / changed snapshot. Do not run automatically.
DO $macro$
DECLARE v_count integer; v_finger jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(45320261209);
  LOCK TABLE cima_atlas_v2_private.trail_review_decisions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  PERFORM e.entity_id FROM public.cima_atlas_entities e JOIN cima_atlas_v2_private.entity_data d USING(entity_id) WHERE e.kind IN ({kinds}) FOR SHARE OF e,d NOWAIT;
  {fpcheck}
  WITH todo(entity_id,code) AS (VALUES
{inp}
  ), codes(code,status,decision) AS (VALUES {codevals})
  DELETE FROM cima_atlas_v2_private.trail_review_decisions r
  USING todo t,codes c,cima_atlas_v2_private.entity_data d
  WHERE r.entity_id=t.entity_id AND t.code=c.code AND d.entity_id=r.entity_id
    AND r.publication_status=c.status AND r.source_content_md5=d.content_md5 AND r.reviewed_by IS NULL
    AND r.evidence=jsonb_build_object('batch_id',{q(batch)},'manifest_sha256',{q(digest)},'schema','route-catalog-reconcile-v1','decision',c.decision,'status',c.status,'batch_reviewed_at',r.reviewed_at,'publication_authorized',false,'passability_verified',false);
  GET DIAGNOSTICS v_count=ROW_COUNT; IF v_count<>{len(inserts)} THEN RAISE EXCEPTION 'batch rows changed after staging; rollback aborted'; END IF;
"""+"\n".join(undo_updates)+"\nEND $macro$;\n"
    (out/"apply-review-batch.sql").write_text(start);(out/"rollback-review-batch.sql").write_text(undo)
    (out/"batch.json").write_text(json.dumps({"batch_id":batch,"manifest_sha256":digest,"insert_count":len(inserts),"upgrade_count":len(upgrades),"status_counts":report["staged_review_counts"],"publication_allowed":False},indent=2)+"\n")
    print(batch,len(inserts),len(upgrades),len(start.encode()))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--out",type=pathlib.Path,required=True);p.add_argument("--db",type=pathlib.Path,required=True);a=p.parse_args();build(a.out,a.db)

-- Run after installing atlas_v2_fast_services.sql on a disposable DB, or
-- append before its final COMMIT and finish with ROLLBACK for real-schema QA.
do $$
declare spec jsonb:='[{"field_key":"fact:wifi","path":["facts","wifi","value"],"label":"Wi-Fi","value_type":"boolean"}]'; result jsonb;
begin
 result:=cima_atlas_v2_private.service_patch('{}','{"fact:wifi":true}',spec);
 if result is distinct from '{"wifi":{"value":true,"label":"Wi-Fi"}}'::jsonb then raise exception 'service projection mismatch';end if;
 if cima_atlas_v2_private.service_patch('{"fact:wifi":true}','{"fact:wifi":false}',spec) is distinct from '{"wifi":{"value":false,"label":"Wi-Fi"}}'::jsonb then raise exception 'explicit false lost';end if;
 if cima_atlas_v2_private.service_patch('{"fact:wifi":true}','{"fact:wifi":null}',spec) is distinct from '{"wifi":{"value":null,"label":"Wi-Fi"}}'::jsonb then raise exception 'unknown value lost';end if;
 if cima_atlas_v2_private.service_patch('{"fact:wifi":true}','{}',spec) is not null then raise exception 'removal of static override accepted';end if;
 if cima_atlas_v2_private.service_patch('{}','{"fact:elevation":999}',spec) is not null then raise exception 'structural field accepted';end if;
 if cima_atlas_v2_private.service_patch('{}','{"fact:wifi":"true"}',spec) is not null then raise exception 'invalid type accepted';end if;
 if cima_atlas_v2_private.service_patch('{}','{"fact:wifi":true}',spec||spec) is not null then raise exception 'ambiguous spec accepted';end if;
 if cima_atlas_v2_private.service_patch('{}','{"fact:wifi":true}','[{"field_key":"fact:wifi","path":["geo","point","lat"],"label":"Wi-Fi","value_type":"boolean"}]') is not null then raise exception 'wrong path accepted';end if;
 if has_function_privilege('anon','public.cima_atlas_v2_publish_services(uuid,uuid,text,jsonb)','EXECUTE') then raise exception 'anonymous write allowed';end if;
 if not has_function_privilege('anon','public.cima_atlas_v2_services(text,text)','EXECUTE') then raise exception 'anonymous read missing';end if;
 if has_table_privilege('anon','cima_atlas_v2_private.service_publications','SELECT') or has_table_privilege('authenticated','cima_atlas_v2_private.service_publications','SELECT') then raise exception 'private table leaked';end if;
 if not (select relrowsecurity from pg_class where oid='cima_atlas_v2_private.service_publications'::regclass) then raise exception 'RLS missing';end if;
 if public.cima_atlas_v2_services('refuge','nonexistent-contract-fixture') is not null then raise exception 'unknown target exposed';end if;
end$$;

do $$
declare spec jsonb:='[{"field_key":"fact:wifi","path":["facts","wifi","value"],"label":"Wi-Fi","value_type":"boolean"},{"field_key":"fact:showers","path":["facts","showers","value"],"label":"Docce","value_type":"boolean"}]'; result jsonb;
begin
 result:=cima_atlas_v2_private.service_projection('{"facts":{"wifi":{"value":false,"sourceId":"cai","method":"reported"},"showers":{"value":false,"sourceId":"cai","method":"reported"}}}','{"fact:wifi":true,"fact:showers":true}',spec);
 if (select count(*) from jsonb_object_keys(result))<>11 or result#>'{wifi,value}' is distinct from 'true'::jsonb or result#>'{showers,value}' is distinct from 'true'::jsonb then raise exception 'complete service projection mismatch';end if;
 if result#>>'{wifi,sourceId}'<>'cimabecco:editorial' or result->'pets' is distinct from 'null'::jsonb then raise exception 'wrong provenance or unknown fact';end if;
 result:=cima_atlas_v2_private.service_projection('{"facts":{"wifi":{"value":true,"sourceId":"cai","method":"reported"}}}','{"fact:wifi":true}',spec);
 if result#>>'{wifi,sourceId}'<>'cai' then raise exception 'unchanged source attribution lost';end if;
end$$;

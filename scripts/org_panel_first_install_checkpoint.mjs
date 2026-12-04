/** Emits SQL only, never opens a database or reads identity data. */
import { pathToFileURL } from 'node:url';

const anon = ['anon','authenticated'];
const auth = ['authenticated'];
const schemas = [
  ['cima_org_private', auth], ['cima_cms_private', auth], ['cima_gallery_private', []],
];
const tables = [
  ['public.cima_admins', auth], ['public.cima_org_targets', anon],
  ['public.cima_org_claims', auth], ['public.cima_org_assignments', auth],
  ['cima_org_private.audit', []],
  ['cima_cms_private.targets', []], ['cima_cms_private.revisions', []], ['cima_cms_private.entries', []],
  ['cima_cms_private.description_publication', []], ['cima_cms_private.description_publication_log', []],
  ['cima_cms_private.org_description_proposals', []], ['cima_cms_private.org_description_submissions', []],
  ['cima_gallery_private.inventory', []], ['cima_gallery_private.revisions', []],
];
const sequences = [['cima_org_private.audit_id_seq', []], ['cima_gallery_private.revisions_revision_seq', []]];
const functions = [
  ['public.cima_org_is_admin()',auth],
  ['public.cima_org_request_claim(text,text,text)',auth],
  ['public.cima_org_review_claim(uuid,text,text,text)',auth],
  ['public.cima_org_assign(text,text,uuid,text,text)',auth],
  ['public.cima_org_revoke(uuid,text)',auth],
  ['public.cima_org_lookup_account(text)',auth],
  ['public.cima_cms_get_entry(text,text)',auth],
  ['public.cima_cms_list_revisions(text,text)',auth],
  ['public.cima_cms_save_revision(text,text,uuid,jsonb)',auth],
  ['public.cima_cms_restore_revision(text,text,uuid,uuid)',auth],
  ['public.cima_gym_gallery_public(text)',anon],
  ['public.cima_gym_gallery_admin_get(text)',auth],
  ['public.cima_gym_gallery_admin_save(text,text,text,text[],text[],text)',auth],
  ['public.cima_cms_description_public(text,text)',anon],
  ['public.cima_cms_description_publication_get(text,text)',auth],
  ['public.cima_cms_description_publication_set(text,text,text,uuid,integer)',auth],
  ['public.cima_org_own_description_proposal(text,text)',auth],
  ['public.cima_org_save_description_proposal(text,text,uuid,integer,text)',auth],
  ['public.cima_org_description_submission_status(text,text)',auth],
  ['public.cima_org_submit_description_proposal(text,text,uuid,integer)',auth],
  ['public.cima_admin_description_proposals(text,text)',auth],
  ['public.cima_admin_review_description_proposal(text,text,uuid,text,uuid,text)',auth],
  ['cima_org_private.is_admin()',auth],
  ['cima_org_private.can_edit(text,text)',auth],
  ['cima_org_private.request_claim(text,text,text)',auth],
  ['cima_org_private.review_claim(uuid,text,text,text)',auth],
  ['cima_org_private.assign(text,text,uuid,text,text)',auth],
  ['cima_org_private.revoke_assignment(uuid,text)',auth],
  ['cima_org_private.lookup_account(text)',auth],
  ['cima_cms_private.target_is_active(text,text)',[]],
  ['cima_cms_private.validate_content(text,jsonb)',[]],
  ['cima_cms_private.get_entry(text,text)',auth],
  ['cima_cms_private.list_revisions(text,text)',auth],
  ['cima_cms_private.write_revision(text,text,uuid,jsonb,uuid)',auth],
  ['cima_cms_private.description_assignment(text,text)',[]],
  ['cima_gallery_private.require_admin(text)',[]],
];

const scope = [
  ...schemas.map(([ref,roles])=>['schema',ref,roles,'usage']),
  ...tables.map(([ref,roles])=>['table',ref,roles,'select']),
  ...sequences.map(([ref,roles])=>['sequence',ref,roles,'usage']),
  ...functions.map(([ref,roles])=>['function',ref,roles,'execute']),
];
const resolve = {schema:'to_regnamespace',table:'to_regclass',sequence:'to_regclass',function:'to_regprocedure'};
const extra = {schema:'CREATE',table:'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER',sequence:'SELECT,UPDATE'};
const has = (kind,role,object,permission)=>`has_${kind}_privilege('${role}',${object},'${permission}')`;
const values = scope.map(([kind,ref])=>`('${kind}','${ref}',${resolve[kind]}('${ref}')::oid)`).join(',\n');

export function inventory() {
  return `-- Scope inventory only: no SELECT from app, storage or account tables.
with scope(kind,ref,oid) as (values
${values}
), resolved as (
  select s.*, coalesce(p.proowner,c.relowner,n.nspowner) as owner_oid,
    coalesce(p.proacl,c.relacl,n.nspacl) as acl,
    case s.kind when 'schema' then 'n' when 'function' then 'f' when 'sequence' then 's' else 'r' end as acl_type,
    coalesce(p.prosecdef,false) as security_definer,c.relrowsecurity as rls,c.relforcerowsecurity as force_rls,
    case when p.oid is not null then md5(pg_get_functiondef(p.oid)) end as definition_fingerprint
  from scope s left join pg_proc p on s.kind='function' and p.oid=s.oid
  left join pg_class c on s.kind in ('table','sequence') and c.oid=s.oid
  left join pg_namespace n on s.kind='schema' and n.oid=s.oid
)
select kind,ref,oid is not null as exists, pg_get_userbyid(owner_oid) as owner,rls,force_rls,security_definer,definition_fingerprint,
  coalesce((select jsonb_agg(jsonb_build_object('role',case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
    'privilege',a.privilege_type,'grantable',a.is_grantable) order by a.grantee,a.privilege_type)
    from aclexplode(coalesce(acl,acldefault(acl_type::"char",owner_oid))) a),'[]'::jsonb) as grants,
  case when kind='table' then coalesce((select jsonb_object_agg(a.attname,a.attacl::text)
    from pg_attribute a where a.attrelid=oid and a.attnum>0 and not a.attisdropped and a.attacl is not null),'{}'::jsonb) end as column_acl,
  case when kind='table' then coalesce((select jsonb_agg(i.indexname order by i.indexname)
    from pg_indexes i where i.schemaname||'.'||i.tablename=ref),'[]'::jsonb) end as indexes,
  case when kind='table' then coalesce((select jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(k.oid)) order by conname)
    from pg_constraint k where k.conrelid=resolved.oid),'[]'::jsonb) end as constraints,
  case when kind='table' then coalesce((select jsonb_agg(to_jsonb(k) - 'tablename' - 'schemaname' order by k.policyname)
    from pg_policies k where k.schemaname||'.'||k.tablename=ref),'[]'::jsonb) end as policies
from resolved order by kind,ref;`;
}

function checks(kind,ref,roles,permission) {
  return anon.flatMap(role=>{
    const yes=roles.includes(role) ? 'true':'false';
    const statements=[`if ${has(kind,role,'obj',permission)} is distinct from ${yes} then
    raise exception 'Unexpected effective % on % for %','${permission}','${ref}','${role}'; end if;`];
    if(extra[kind]) statements.push(`if ${has(kind,role,'obj',extra[kind])} then
    raise exception 'Unexpected write/DDL grant on % for %','${ref}','${role}'; end if;`);
    if(kind==='table') statements.push(`if has_any_column_privilege('${role}',obj,'SELECT') is distinct from ${yes}
    or has_any_column_privilege('${role}',obj,'INSERT,UPDATE,REFERENCES') then
    raise exception 'Unexpected column ACL on % for %','${ref}','${role}'; end if;`);
    return statements;
  });
}

export function gate(mode) {
  if(!['close','open'].includes(mode)) throw new Error('Expected close or open');
  const opening=mode==='open';
  const actions=scope.map(([kind,ref,roles,permission])=>{
    if(ref==='cima_gallery_private.require_admin(text)') {
      // Preserve the migration's default internal EXECUTE ACL; the schema has
      // no client USAGE, so this helper remains unreachable in both modes.
      return `obj := to_regprocedure('${ref}')::oid;
if obj is not null and (has_schema_privilege('anon','cima_gallery_private','USAGE') or
   has_schema_privilege('authenticated','cima_gallery_private','USAGE')) then
  raise exception 'Unexpected effective access to internal gallery admin helper'; end if;
${opening?`if obj is null then raise exception 'Missing internal gallery admin helper'; end if;`:''}`;
    }
    const mutate=opening ? (roles.length?`grant ${permission} on ${kind} ${ref} to ${roles.join(',')};`:'')
      : `revoke all privileges on ${kind} ${ref} from public,anon,authenticated restrict;`;
    const before=opening?checks(kind,ref,[],permission).join('\n'):'';
    const after=checks(kind,ref,opening?roles:[],permission).join('\n');
    return `obj := ${resolve[kind]}('${ref}')::oid;
if obj is not null then
 ${before}
 ${mutate}
 ${after}
${opening?`else raise exception 'Missing object before reopening: %','${ref}';`:''}
end if;`;
  });
  return `-- ${opening?'REOPEN CHECKED CLIENT ACCESS':'CLOSE CHECKED CLIENT ACCESS'}; exact first-install objects only.
-- No data writes, role assignments, drops, user changes, or service-role ACL changes.
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
do $org_panel_acl$ declare obj oid; begin
${actions.join('\n')}
end $org_panel_acl$;
commit;`;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [mode,...rest]=process.argv.slice(2);
  if(rest.length || !['inventory','close','open'].includes(mode)) throw new Error('Usage: node scripts/org_panel_first_install_checkpoint.mjs inventory|close|open');
  console.log(mode==='inventory'?inventory():gate(mode));
}

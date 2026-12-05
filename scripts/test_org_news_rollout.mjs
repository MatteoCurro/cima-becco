import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Pages wires News separately without changing direct Course',()=>{
  const yaml=read('.github/workflows/deploy.yml');
  const expr=x=>'$'+'{{ '+x+' }}';
  for(const name of ['VITE_ORG_NEWS_RICH_EDITOR_ENABLED','VITE_ORG_DIRECT_RICH_NEWS_ENABLED'])
    assert(yaml.includes(name+': '+expr('steps.editorial_news.outputs.enabled')));
  assert(yaml.includes('VITE_ORG_DIRECT_COURSE_ENABLED: '+expr('steps.editorial.outputs.direct_course_enabled')));
  assert.match(yaml,/node scripts\/resolve_org_news_rollout\.mjs/);
  assert.equal(typeof JSON.parse(read('config/organization-rich-news-release.json')).enabled,'boolean');
});

import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {buildClimbingPermalinks} from '../src/lib/climbingPermalinks.mjs';
const release=JSON.parse(readFileSync('public/data/atlas/climbing-curated-public-v1.json','utf8'));
const links=buildClimbingPermalinks(release.records);
const site=release.records.find((x:{kind:string})=>x.kind==='site');
const route=release.records.find((x:{kind:string})=>x.kind==='route');
const get=(id:string)=>links.byRecord.get(id)?.path;
test('verified crag dossier has canonical direct URL, histogram and map satellite',async({page})=>{
  test.skip(!site,'No published G1 crag');
  await page.goto(get(site.id)!);
  await expect(page.getByRole('heading',{level:1,name:site.name})).toBeVisible();
  await expect(page.getByText('La parete, dall’alto.',{exact:false})).toBeVisible();
  await expect(page.locator('.cb-climb-map-frame')).toBeVisible();
  await expect(page.locator('.cb-climb-dossier-hero')).toBeVisible();
  const bar=page.locator('.cb-climb-grade-filter button').first();
  if(await bar.count())await expect(bar).toHaveAttribute('aria-pressed','true');
});
test('individual climbing route loads without a generated GPS attack pin',async({page})=>{
  test.skip(!route,'No published G1 route');
  await page.goto(get(route.id)!);
  await expect(page.getByRole('heading',{level:1,name:route.name})).toBeVisible();
  await expect(page.getByText('Rinvii consigliati')).toBeVisible();
  await expect(page.locator('.cb-climb-map-note')).toContainText('non l’attacco della via');
});
test('grade filter removes nonmatching sector groups',async({page})=>{
  const byId=new Map(release.records.map((r:{id:string})=>[r.id,r]));
  const siteFor=(route:any)=>{
    let id=route.parentId;
    while(id){const p:any=byId.get(id);if(!p)return null;if(p.kind==='site')return p;id=p.parentId;}
    return null;
  };
  const chosen:any=release.records.find((r:any)=>r.kind==='route'&&r.gradeReported&&siteFor(r));
  test.skip(!chosen,'No graded routes');
  const target=siteFor(chosen);
  await page.goto(get(target.id)!);
  const filter=page.locator('.cb-climb-grade-filter button').filter({hasText:chosen.gradeReported}).first();
  await expect(filter).toBeVisible();
  await filter.click();
  await expect(filter).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.cb-climb-result-count')).not.toContainText('0 vie');
  const groups=page.locator('.cb-climb-sector-group');
  for(let index=0;index<await groups.count();index++){
    const grades=groups.nth(index).locator('.cb-climb-grade');
    for(let j=0;j<await grades.count();j++)await expect(grades.nth(j)).toHaveText(chosen.gradeReported);
  }
});

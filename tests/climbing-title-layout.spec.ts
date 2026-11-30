import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {buildClimbingPermalinks} from '../src/lib/climbingPermalinks.mjs';
const dataset=JSON.parse(readFileSync('public/data/atlas/climbing-curated-public-v1.json','utf8'));
const links=buildClimbingPermalinks(dataset.records);
const targets=([
 dataset.records.find((row:{name:string;kind:string})=>row.kind==='site'&&row.name.toLowerCase().includes('rocca pendice')),
 dataset.records.find((row:{kind:string;name:string})=>row.kind==='route'&&row.name.length>=10),
]).filter(Boolean);
for(const row of targets){
 test('crag and route title are horizontal and metrics never turn vertical: '+row.name,async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  const path=links.byRecord.get(row.id)?.path;
  expect(path).toBeTruthy();
  await page.goto(path!);
  const title=page.locator('header.cb-climb-dossier-hero h1');
  await expect(title).toBeVisible();
  const geometry=await title.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const computed=getComputedStyle(el);
    const parent=el.parentElement!.getBoundingClientRect();
    return {width:rect.width,height:rect.height,parentWidth:parent.width,
      mode:computed.writingMode,break:computed.wordBreak,
      scrollW:el.scrollWidth,clientW:el.clientWidth};
  });
  expect(geometry.mode).toBe('horizontal-tb');
  expect(geometry.width).toBeGreaterThan(220);
  expect(geometry.width/geometry.parentWidth).toBeGreaterThan(.85);
  expect(geometry.height).toBeLessThan(155);
  expect(geometry.scrollW-geometry.clientW).toBeLessThanOrEqual(2);
  const metricValues=page.locator('header.cb-climb-dossier-hero .cb-detail-metric strong');
  for(let n=0;n<await metricValues.count();n++){
    const style=await metricValues.nth(n).evaluate(el=>({
      whiteSpace:getComputedStyle(el).whiteSpace,
      width:el.getBoundingClientRect().width
    }));
    expect(style.whiteSpace).toBe('nowrap');
    expect(style.width).toBeGreaterThan(40);
  }
  await page.screenshot({path:'build/climbing-layout/'+row.kind+'-title-horizontal.png',fullPage:false}).catch(()=>{});
 });
}

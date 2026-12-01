import {test,expect} from '@playwright/test';
import {readFileSync,mkdirSync} from 'node:fs';
const demo=readFileSync('docs/design/cimabecco-v1/labs/00-indice-dossier-design-kit.html','utf8');
for(const width of [390,1440]){
  test('Demo 00: original computed heading typography at '+width+'px',async({page,context})=>{
    await page.setViewportSize({width,height:900});
    const reference=await context.newPage();
    await reference.setViewportSize({width,height:900});
    await reference.setContent(demo,{waitUntil:'domcontentloaded'});
    await expect(reference.locator('.indexHeader h1')).toBeVisible();
    await page.goto('/#rifugi');
    await expect(page.locator('.cbv1-index__title')).toBeVisible({timeout:45000});
    const measure=(el:Element)=>{
      const css=getComputedStyle(el);
      return {family:css.fontFamily,weight:css.fontWeight,size:parseFloat(css.fontSize),
        line:parseFloat(css.lineHeight),spacing:parseFloat(css.letterSpacing)};
    };
    const expected=await reference.locator('.indexHeader h1').evaluate(measure);
    const actual=await page.locator('.cbv1-index__title').evaluate(measure);
    expect(actual.family.replace(/["'\s]/g,'')).toBe(expected.family.replace(/["'\s]/g,''));
    expect(actual.weight).toBe(expected.weight);
    expect(actual.size).toBeCloseTo(expected.size,0);
    expect(actual.line).toBeCloseTo(expected.line,0);
    expect(actual.spacing).toBeCloseTo(expected.spacing,0);
    const dir='build/cimabecco-v1';
    mkdirSync(dir,{recursive:true});
    await reference.screenshot({path:dir+'/demo-00-'+width+'-'+test.info().project.name+'.png'});
    await page.screenshot({path:dir+'/real-index-'+width+'-'+test.info().project.name+'.png'});
    await reference.close();
  });
}

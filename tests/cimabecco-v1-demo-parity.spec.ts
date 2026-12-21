import {test,expect} from '@playwright/test';
import {readFileSync,mkdirSync} from 'node:fs';
const demo=readFileSync('docs/design/cimabecco-v1/labs/00-indice-dossier-design-kit.html','utf8');
for(const width of [390,1440]){
  test('Indice: scala tipografica editoriale a '+width+'px',async({page,context})=>{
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
    const actual=await page.locator('.cbv1-index__title').evaluate(measure);
    expect(actual.family).toContain('Archivo');
    expect(actual.weight).toBe('900');
    expect(actual.size).toBeGreaterThanOrEqual(width===390?42:60);
    expect(actual.size).toBeLessThanOrEqual(width===390?54:70);
    expect(actual.line/actual.size).toBeCloseTo(.98,1);
    expect(actual.spacing/actual.size).toBeCloseTo(-.05,1);
    const dir='build/cimabecco-v1';
    mkdirSync(dir,{recursive:true});
    await reference.screenshot({path:dir+'/demo-00-'+width+'-'+test.info().project.name+'.png'});
    await page.screenshot({path:dir+'/real-index-'+width+'-'+test.info().project.name+'.png'});
    await reference.close();
  });
}

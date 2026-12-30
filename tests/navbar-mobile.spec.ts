import {test,expect} from '@playwright/test';

test('la testata lascia spazio al marchio e alle azioni su smartphone',async({page})=>{
 for(const width of [320,375,390,430]){
  await page.setViewportSize({width,height:844});
  await page.goto('/');
  const header=page.locator('.site-header-row').first();
  const brand=header.locator('.wordmark');
  const add=header.getByRole('button',{name:'Aggiungi un luogo o una traccia'});
  const menu=header.getByRole('button',{name:'Esplora'});
  const account=header.getByRole('button',{name:'Accedi a Cima Becco'});
  for(const control of [brand,add,menu,account])await expect(control).toBeVisible();
  await page.evaluate(async()=>{await document.fonts.ready;});
  const boxes=await Promise.all([brand,add,menu,account].map(control=>control.boundingBox()));
  for(let i=0;i<boxes.length;i++){
   expect(boxes[i]).not.toBeNull();
   expect(boxes[i]!.x).toBeGreaterThanOrEqual(0);
   expect(boxes[i]!.x+boxes[i]!.width).toBeLessThanOrEqual(width);
   if(i)expect(boxes[i]!.x).toBeGreaterThanOrEqual(boxes[i-1]!.x+boxes[i-1]!.width-0.5);
  }
  await menu.click();await expect(page.getByRole('dialog',{name:'Esplora Cima Becco'})).toBeVisible();
 }
});

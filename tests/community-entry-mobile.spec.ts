import {test,expect} from '@playwright/test';

test('mobile: accesso al profilo e contributo sempre visibili',async({page})=>{
 for(const width of [320,375,390]){
  await page.setViewportSize({width,height:812});
  await page.goto('/');
  const header=page.locator('.cbv1-floating-nav-root');
  await expect(header.getByRole('button',{name:'Aggiungi un luogo o una traccia'})).toBeVisible();
  await expect(header.getByRole('button',{name:'Accedi a Cima Becco'})).toBeVisible();
  await expect(header.getByRole('button',{name:/Esplora/})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await header.getByRole('button',{name:'Aggiungi un luogo o una traccia'}).click();
  const modal=page.getByRole('dialog',{name:'Aggiungi a Cima Becco'});
  await expect(modal.getByRole('link',{name:/Aggiungi una falesia/})).toBeVisible();
  await expect(modal.getByRole('link',{name:/itinerario GPX/})).toBeVisible();
  await expect(modal.getByRole('button',{name:/Accedi o registrati/})).toBeVisible();
  await page.keyboard.press('Escape');
 }
});

import { test, expect } from '@playwright/test';

test('route opens independently and leaks no admin controls for guests on mobile',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const response=await page.goto('/amministrazione/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading',{name:'Amministrazione'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.getByText('Nota privata del richiedente')).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Richieste in verifica'})).toHaveCount(0);
});

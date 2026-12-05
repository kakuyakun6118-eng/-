import { expect, test } from '@playwright/test';

test('動いている最中にタイトルへ戻っても、オートセーブから「つづきから」再開できる', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('toho-ryoshu'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }));
  await page.reload();
  await page.getByTestId('new-game').click();
  await page.getByTestId('family').fill('李'); await page.getByTestId('given').fill('天佑');
  await page.getByTestId('start').click();
  await page.waitForFunction(() => !!(window as any).__scene?.player);
  await page.getByTestId('speed-16').click();
  await page.waitForTimeout(500);
  await page.getByLabel('タイトルへ').click();
  await expect(page.getByTestId('continue')).toBeVisible();
  await expect(page.getByText('破損')).toHaveCount(0);
  await page.reload();
  await page.getByTestId('continue').click();
  await page.waitForFunction(() => !!(window as any).__scene?.player);
});

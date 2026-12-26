/** Landing page and way out of the game (phase 5). L6, no console error, is checked by the `game` fixture. */
import { expect, test } from './game';

test('landing → game → menu → game → landing', async ({ game, page }) => {
  await page.goto('/');
  await page.locator('.btn-play').first().click();
  await expect(page, 'L1').toHaveURL(/\/play\//);
  await game.waitForScene('MainMenuScene');
  await game.startNewGame();

  expect(await game.ui((ui) => ui.children.list.some((o: any) => o.type === 'Text' && o.visible && o.text.includes('Échap'))), 'L4').toBe(true);

  await game.press('Escape');
  await game.waitForScene('MainMenuScene');
  expect(await game.activeScenes(), 'L2').toEqual(['MainMenuScene']);

  await game.clickText('MainMenuScene', 'Continuer');
  await game.waitForZone('zone_01');
  expect(await game.activeScenes(), 'L3').toEqual(expect.arrayContaining(['ZoneScene', 'UIScene']));

  await game.press('Escape');
  await game.waitForScene('MainMenuScene');
  await game.clickText('MainMenuScene', 'Quitter');
  await page.waitForURL((url) => url.pathname === '/');
});

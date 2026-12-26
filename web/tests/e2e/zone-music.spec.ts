/** Zone music (phase 3). M6, no console error, is checked by the `game` fixture in every test. */
import { expect, test, type Game } from './game';

const ZONES = ['zone_01', 'zone_02', 'zone_03', 'zone_04', 'zone_05'];
const playing = (game: Game) => game.page.evaluate(() =>
  (window as any).__game.sound.sounds.filter((s: any) => s.isPlaying && s.key.startsWith('music.')).map((s: any) => s.key));

test('one music plays at a time and follows the scene', async ({ game }) => {
  await game.open();
  const missing = await game.page.evaluate((keys) => keys.filter((k) => !(window as any).__game.cache.audio.exists(k)),
    ['music.menu', ...ZONES.map((z) => `music.${z}`), 'sfx.interact', 'sfx.correct', 'sfx.wrong', 'sfx.door', 'sfx.uiClick']);
  expect(missing, 'M1: audio keys missing from the cache').toEqual([]);

  await game.page.mouse.click(100, 100); // browsers only allow sound after a user gesture
  await expect.poll(() => playing(game), 'M2').toEqual(['music.menu']);

  await game.startNewGame();
  await expect.poll(() => playing(game), 'M3').toEqual(['music.zone_01']);

  await game.zone((z) => void z.scene.restart({ zoneId: 'zone_02' }));
  await game.waitForZone('zone_02');
  await expect.poll(() => playing(game), 'M4').toEqual(['music.zone_02']);

  await game.press('m');
  expect((await game.save()).muted, 'M5: saved').toBe(true);
  expect(await game.page.evaluate(() => (window as any).__game.sound.sounds.find((s: any) => s.key === 'music.zone_02').volume), 'M5: silent').toBe(0);
});

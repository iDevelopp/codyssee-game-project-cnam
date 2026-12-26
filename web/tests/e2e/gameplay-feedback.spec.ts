/** Gameplay feedback fixes (phase 4). G5, no console error, is checked by the `game` fixture. */
import { expect, test, type Game } from './game';

const pool = (game: Game) => game.zone<string[]>((z) => z.getAllCards().map((c: any) => c.id));
const player = (game: Game) => game.zone((z) => ({ flipX: z.player.flipX, anim: z.player.anims.currentAnim?.key }));

test('cards are unlocked zone after zone', async ({ game }) => {
  await game.open();
  await game.startNewGame();
  expect(await pool(game), 'G1: zone_01').toHaveLength(5);
  expect((await game.save()).deckCardIds.sort(), 'G3: initial deck').toEqual(['html', 'python']);
  for (const [zone, size] of [['zone_02', 9], ['zone_05', 19]] as const) {
    await game.zone(new Function('z', `z.scene.restart({ zoneId: '${zone}' })`) as any);
    await game.waitForZone(zone);
    expect(await pool(game), `G2: ${zone}`).toHaveLength(size);
  }
});

test('the character faces the way it walks', async ({ game }) => {
  await game.open();
  await game.startNewGame();
  for (const [key, flipX] of [['ArrowRight', false], ['ArrowLeft', true]] as const) {
    await game.page.keyboard.down(key);
    await expect.poll(() => player(game), `G4: ${key}`).toEqual({ flipX, anim: 'walk-side' });
    await game.page.keyboard.up(key);
  }
});

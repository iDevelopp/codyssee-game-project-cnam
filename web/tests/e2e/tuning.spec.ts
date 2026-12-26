/** Playtest tuning (phase 6). T1, the volumes, is checked by tests/unit/content.test.ts. */
import { expect, test, type Game } from './game';

const prompt = (game: Game) => game.zone<string[]>((z) =>
  z.children.list.filter((o: any) => o.type === 'Text' && o.visible && o.text.startsWith('[E]')).map((o: any) => o.text));

test('T2: the player walks at 240 px/s with the arrows and with ZQSD', async ({ game }) => {
  await game.open();
  await game.startNewGame();
  for (const key of ['ArrowRight', 'd']) {
    const x = await game.zone((z) => z.player.x);
    await game.page.keyboard.down(key);
    await expect.poll(() => game.zone((z) => z.player.body.velocity.x)).toBe(240);
    await expect.poll(() => game.zone((z) => z.player.x)).toBeGreaterThan(x + 20);
    await game.page.keyboard.up(key);
  }
});

test('T3: the [E] prompt appears next to a character and goes away', async ({ game }) => {
  await game.open();
  await game.startNewGame();
  await game.goToNpc('npc_lea');
  expect(await prompt(game)).toEqual(['[E] Parler à Léa']);
  await game.goTo({ x: 1300, y: 231 });
  expect(await prompt(game)).toEqual([]);
});

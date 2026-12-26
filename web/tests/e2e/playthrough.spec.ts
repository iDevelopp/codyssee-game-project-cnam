/**
 * The game from start to end. Takes over the criteria of the milestone scripts j1–j5 that
 * still apply (see tests/e2e-archive/README.md).
 */
import { expect, test } from './game';

/** Every zone starts from the save left by the previous ones, so that they can run in parallel. */
const ROUTE = [
  { zone: 'zone_01', npcs: ['npc_lea', 'npc_thomas', 'npc_clara'], cards: ['javascript', 'csharp', 'sql'], door: 'door_exit', next: 'zone_02' },
  { zone: 'zone_02', npcs: ['npc_ernst', 'npc_grace', 'npc_john'], cards: ['fortran', 'cobol', 'lisp'], door: 'door_exit_02', next: 'maze_01', then: 'zone_03' },
  { zone: 'zone_03', npcs: ['npc_bjarne', 'npc_larry', 'npc_ada'], cards: ['cpp', 'perl', 'c'], door: 'door_exit_03', next: 'zone_04' },
  { zone: 'zone_04', npcs: ['npc_rasmus', 'npc_yukihiro', 'npc_james'], cards: ['php', 'ruby', 'java'], door: 'door_exit_04', next: 'maze_02', then: 'zone_05' },
  { zone: 'zone_05', npcs: ['npc_rob', 'npc_jetbrains', 'npc_anders'], cards: ['go', 'kotlin', 'typescript'], door: 'door_exit_05', next: null },
];

ROUTE.forEach(({ zone, npcs, cards, door, next, then }, i) => {
  test(`${zone} can be finished${next ? ` and leads to ${then ?? next}` : ', which ends the game'}`, async ({ game }) => {
    const before = ROUTE.slice(0, i);
    if (i === 0) {
      await game.open();
      await game.startNewGame();
    } else {
      await game.resume({
        currentZoneId: zone,
        deckCardIds: ['html', 'python', ...before.flatMap((z) => z.cards)],
        helpedNpcIds: before.flatMap((z) => z.npcs),
        unlockedDoorIds: before.map((z) => z.door),
        solvedTerminalTaskIds: before.flatMap((z) => z.cards),
      });
    }
    await game.waitForZone(zone);

    const isOpen = () => game.zone<boolean>(new Function('z', `return z.doors.find((d) => d.doorData.id === '${door}').isOpen;`) as any);
    expect(await isOpen(), 'the exit is closed on arrival').toBe(false);
    for (const npc of npcs) await game.help(npc);
    expect(await isOpen(), 'the exit waits for the terminal').toBe(false);
    await game.solveTerminal();
    expect(await isOpen()).toBe(true);

    const save = await game.save();
    expect(save.helpedNpcIds).toEqual([...before.flatMap((z) => z.npcs), ...npcs]);
    expect(save.deckCardIds.slice(-3)).toEqual(cards);
    expect(save.solvedTerminalTaskIds.slice(-3).sort()).toEqual([...cards].sort());
    expect(save.unlockedDoorIds).toContain(door);

    await game.goToDoor(door);
    await game.press('e');
    if (next) await game.waitForZone(next);
    if (then) {
      await game.goTo(await game.zone((z) => ({ x: z.mazeExit.centerX, y: z.mazeExit.centerY })));
      await game.waitForZone(then);
      expect((await game.save()).escapedMazeIds).toEqual([next]);
    }
    if (!next) {
      await expect.poll(() => game.ui((ui) => ui.endScreen.isOpen())).toBe(true);
      // 2 initial cards + 15 rewards. No character gives Rust or Swift yet: a known limit of the content.
      expect(new Set(save.deckCardIds).size).toBe(17);
      await game.clickText('UIScene', 'Menu principal');
      await game.waitForScene('MainMenuScene');
    }
  });
});

test('a wrong card gives a hint, then the player can try again', async ({ game }) => {
  await game.open();
  await game.startNewGame();
  await game.talkUntilCards('npc_lea');
  const energy = (await game.save()).energy;
  await game.pickCard('html');
  expect((await game.save()).helpedNpcIds).toEqual([]);
  expect((await game.save()).energy).toBeLessThan(energy);
  await game.press('e');
  await expect.poll(() => game.ui((ui) => ui.deckPanel.isOpen())).toBe(true);
  await game.pickCard('javascript');
  expect(await game.save()).toMatchObject({ helpedNpcIds: ['npc_lea'], deckCardIds: expect.arrayContaining(['javascript']) });
});

test('progress survives a reload, without a second introduction', async ({ game }) => {
  await game.open();
  await game.startNewGame('Ada');
  await game.help('npc_lea');
  await game.page.reload();
  await game.waitForScene('MainMenuScene');
  await game.clickText('MainMenuScene', 'Continuer');
  await game.waitForZone('zone_01');
  expect(await game.save()).toMatchObject({ profile: { name: 'Ada' }, helpedNpcIds: ['npc_lea'] });
  expect(await game.zone((z) => z.npcs.find((n: any) => n.npcContent.id === 'npc_lea').isResolved())).toBe(true);
});

test('the timeline opens with T, freezes the player, and closes', async ({ game }) => {
  await game.open();
  await game.startNewGame();
  const isOpen = () => game.page.evaluate(() => (window as any).__game.scene.getScene('TimelineScene').isOpen);
  await game.press('t');
  await expect.poll(isOpen).toBe(true);
  const x = await game.zone((z) => z.player.x);
  await game.press('ArrowRight');
  expect(await game.zone((z) => z.player.x)).toBe(x);
  await game.press('Escape');
  await expect.poll(isOpen).toBe(false);
  await game.waitForZone('zone_01');
});

test('every character of the cafeteria is drawn, and the way back leads to the zone', async ({ game }) => {
  await game.open();
  await game.startNewGame();
  await game.goToDoor('door_cafeteria_01');
  await game.press('e');
  await game.waitForZone('cafeteria');
  expect(await game.zone((z) => z.npcs.map((n: any) => n.texture.key))).toEqual(['npc_npc_momo', 'npc_npc_octet', 'npc_npc_lina']);
  await game.goToDoor('door_cafeteria_return');
  await game.press('e');
  await game.waitForZone('zone_01');
});

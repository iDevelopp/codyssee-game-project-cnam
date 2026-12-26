import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentLoader } from '@/systems/ContentLoader';
import { freshGame, readContent, stubContent, stubStorage } from './helpers';

const KEY = 'codyssee.save.v1';
const OLD_SAVE = { version: 1, deckCardIds: ['html'], helpedNpcIds: ['npc_lea'], unlockedDoorIds: [], currentZoneId: 'zone_02' };

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('SaveSystem', () => {
  it('persists each kind of progress and reads it back', async () => {
    const { save, storage } = await freshGame();
    save.saveDeck(['html', 'sql']);
    for (let i = 0; i < 2; i++) {
      save.recordNpcHelped('npc_lea');
      save.recordDoorUnlocked('door_exit');
      save.recordZoneUnlocked('zone_02');
      save.recordQuestionSeen('npc_lea');
      save.recordTerminalTaskSolved('javascript');
      save.recordStyleOwned('neon');
    }
    expect([save.recordMazeEscaped('maze_01'), save.recordMazeEscaped('maze_01')]).toEqual([true, false]);
    save.setXp(12.6);
    save.setEnergy(40);
    save.saveMasterVolume(0.4);
    save.toggleMuted();
    save.setProfile({ name: 'Sam', pronoun: 'iel', styleId: 'classic' });
    save.setStyle('neon');
    save.setLastStoryZoneId('zone_02');
    save.setCurrentZoneId('cafeteria');

    const again = await freshGame({}, JSON.parse(storage.get(KEY)!));
    const s = again.save;
    expect(s.getDeckCardIds()).toEqual(['html', 'sql']);
    expect([s.getHelpedNpcIds(), s.getSeenQuestionNpcIds()]).toEqual([['npc_lea'], ['npc_lea']]);
    expect([s.isDoorUnlocked('door_exit'), s.isDoorUnlocked('other')]).toEqual([true, false]);
    expect([s.getUnlockedZoneIds(), s.getCurrentZoneId(), s.getLastStoryZoneId()]).toEqual([['zone_02'], 'cafeteria', 'zone_02']);
    expect([s.getSolvedTerminalTaskIds(), s.getOwnedStyleIds()]).toEqual([['javascript'], ['neon']]);
    expect([s.getXp(), s.getEnergy(), s.getMasterVolume(), s.getMuted()]).toEqual([13, 40, 0.4, true]);
    expect(s.getProfile()).toEqual({ name: 'Sam', pronoun: 'iel', styleId: 'neon' });
  });

  it('completes a save made by an older version', async () => {
    const { save } = await freshGame({}, OLD_SAVE);
    expect(save.getDeckCardIds()).toEqual(['html']);
    expect([save.getXp(), save.getEnergy(), save.getMasterVolume(), save.getMuted(), save.getProfile()]).toEqual([0, null, 1, false, null]);
    expect(save.getSeenQuestionNpcIds()).toEqual(['npc_lea']);
    expect(save.getLastStoryZoneId()).toBe('zone_02');
  });

  it.each([['{broken'], ['null'], ['{"version":2}'], ['[]']])('starts again from an unreadable save: %s', async (raw) => {
    const { save } = await freshGame();
    stubStorage({ [KEY]: raw });
    save.load();
    expect([save.getCurrentZoneId(), save.getDeckCardIds()]).toEqual([null, []]);
  });

  it('writes nothing during an editor test session, then reloads the real save', async () => {
    const { save, storage } = await freshGame({}, OLD_SAVE);
    const before = storage.get(KEY);
    save.setSandbox(true);
    save.setXp(500);
    expect(storage.get(KEY)).toBe(before);
    save.setSandbox(false);
    expect(save.getXp()).toBe(0);
  });

  it('survives a full or forbidden storage, and reset erases the save', async () => {
    const { save, storage } = await freshGame({}, OLD_SAVE);
    save.reset();
    expect(storage.has(KEY)).toBe(false);
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('quota'); } });
    expect(() => save.setXp(5)).not.toThrow();
  });
});

describe('ContentLoader', () => {
  it('gives access to the real content', async () => {
    const { content } = await freshGame();
    expect(content.getZoneIds()).toEqual(readContent('zones/index.json').zones);
    expect(content.getZones().map((z) => z.id)).toEqual(content.getZoneIds());
    expect(content.getZone('cafeteria')?.hub).toBe(true);
    expect([content.getCard('sql')?.id, content.getCard('nope')]).toEqual(['sql', undefined]);
    expect(content.getNpc('npc_lea')?.question?.expectedCardId).toBe('javascript');
    expect(content.getTimeline().length).toBe(content.getCards().length);
    expect(content.getNarrative().intro.length).toBeGreaterThan(0);
    expect(content.getTerminalTask('sql')).toBeDefined();
    expect(content.getStyles().some((s) => s.price === 0)).toBe(true);
    expect(Object.keys(content.getSynthManifest()).length).toBeGreaterThan(0);
    expect(content.getAudioManifest()).toHaveProperty(['music.menu']);
  });

  it('starts the player with the first zone cards that are not an answer', async () => {
    const { content } = await freshGame();
    expect(content.getInitialDeckCards().map((c) => c.id).sort()).toEqual(['html', 'python']);
  });

  it('returns the key of a missing text', async () => {
    const { content } = await freshGame();
    expect(content.getString('no.such.key')).toBe('no.such.key');
    expect(content.getString('menu.play')).not.toBe('menu.play');
  });

  it('works without the optional files', async () => {
    const files = ['timeline', 'audio', 'narrative', 'economy', 'synth-sfx', 'cosmetics', 'terminal'];
    const { content } = await freshGame(Object.fromEntries(files.map((f) => [`${f}.json`, null])));
    expect([content.getTimeline(), content.getStyles(), content.getAudioManifest()]).toEqual([[], [], null]);
    expect(content.getNarrative()).toEqual({ intro: [], zoneIntros: {}, outro: [] });
    expect(content.getEconomy().energy.max).toBeGreaterThan(0);
  });

  it('keeps the default of an economy value with the wrong type', async () => {
    const defaults = (await freshGame({ 'economy.json': null })).content.getEconomy();
    const { content } = await freshGame({ 'economy.json': { energy: { max: 'lots', start: 7 } } });
    expect([content.getEconomy().energy.max, content.getEconomy().energy.start]).toEqual([defaults.energy.max, 7]);
  });

  it('adds or replaces a level made in the editor', async () => {
    const { content } = await freshGame();
    const custom = { ...content.getZone('zone_01')!, id: 'custom' };
    content.registerRuntimeZone(custom);
    content.registerRuntimeZone({ ...custom, displayName: 'v2' });
    expect(content.getZoneIds().filter((id) => id === 'custom')).toHaveLength(1);
    expect(content.getZone('custom')?.displayName).toBe('v2');
  });

  const npc = readContent('npcs.json')[0], card = readContent('cards.json')[0], zone = readContent('zones/zone_01.json');
  it.each<[string, Record<string, unknown>, RegExp]>([
    ['cards is not a list', { 'cards.json': {} }, /cards\.json must be/],
    ['a card has no name', { 'cards.json': [{ ...card, displayName: '' }] }, /cards\[0\]\.displayName/],
    ['npcs is not a list', { 'npcs.json': {} }, /npcs\.json must be/],
    ['an unknown card is expected', { 'npcs.json': [{ ...npc, question: { ...npc.question, expectedCardId: 'cobbol' } }] }, /cobbol/],
    ['texts are a list', { 'strings.fr.json': [] }, /strings\.fr\.json must be/],
    ['a zone uses an unknown character', { 'zones/zone_01.json': { ...zone, npcs: ['npc_ghost'] } }, /npc_ghost/],
    ['a map has no size', { 'zones/zone_01.json': { ...zone, map: { ...zone.map, width: '40' } } }, /width\/height/],
    ['a required file is missing', { 'cards.json': null }, /cards\.json/],
  ])('fails with a clear message when %s', async (_, overrides, message) => {
    await expect(freshGame(overrides)).rejects.toThrow(message);
  });

  it('refuses to be read before loading, and loads only once', async () => {
    (ContentLoader as any).instance = null;
    const loader = ContentLoader.getInstance();
    expect(() => loader.getCards()).toThrow(/not loaded yet/);
    stubContent();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await Promise.all([loader.load(), loader.load()]);
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).endsWith('cards.json'))).toHaveLength(1);
  });
});

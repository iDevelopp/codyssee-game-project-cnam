import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeckSystem } from '@/systems/DeckSystem';
import { EnergySystem } from '@/systems/EnergySystem';
import { EventScope } from '@/systems/EventScope';
import { GameEvents } from '@/systems/GameEvents';
import { InputLock } from '@/systems/InputLock';
import { LevelValidator } from '@/systems/LevelValidator';
import { MazeBuilder } from '@/systems/MazeBuilder';
import { personalize } from '@/systems/Personalize';
import { ProgressionSystem } from '@/systems/ProgressionSystem';
import { XpSystem } from '@/systems/XpSystem';
import { FakeEmitter, freshGame, readContent } from './helpers';

const card = (id: string) => ({ id, displayName: id, description: '', usage: '' });
let bus: FakeEmitter;

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  bus = new FakeEmitter();
});

describe('DeckSystem', () => {
  it('ignores duplicates and notifies once per new card', () => {
    const deck = new DeckSystem(), added: string[] = [];
    deck.init([card('html')]);
    deck.onCardAdded((c) => added.push(c.id));
    deck.add(card('html'));
    deck.add(card('sql'));
    deck.add(card('sql'));
    expect(added).toEqual(['sql']);
    expect(deck.listIds()).toEqual(['html', 'sql']);
    expect(deck.list().map((c) => c.id)).toEqual(['html', 'sql']);
    expect([deck.has('sql'), deck.has('c')]).toEqual([true, false]);
  });

  it('restores known cards only', () => {
    const deck = new DeckSystem();
    deck.restoreFromIds(['sql', 'removed'], [card('sql'), card('c')]);
    expect(deck.listIds()).toEqual(['sql']);
  });
});

describe('EventScope', () => {
  it('removes its own listeners and leaves the others', () => {
    const scope = new EventScope(bus.asPhaser()), mine = vi.fn(), other = vi.fn();
    scope.on('x', mine);
    bus.on('x', other);
    scope.clear();
    scope.clear();
    bus.emit('x');
    expect(mine).not.toHaveBeenCalled();
    expect(other).toHaveBeenCalledOnce();
  });
});

describe('ProgressionSystem', () => {
  const make = () => new ProgressionSystem(bus.asPhaser(), 2, new Set(['a', 'b']), new EventScope(bus.asPhaser()));
  const completions = () => bus.names().filter((e) => e === GameEvents.ALL_NPCS_HELPED).length;

  it('completes once, when every quest character of the zone is helped', () => {
    const p = make();
    for (const id of ['a', 'a', 'someone-from-another-zone']) bus.emit(GameEvents.NPC_RESOLVED, id);
    expect([p.isComplete(), completions()]).toEqual([false, 0]);
    bus.emit(GameEvents.NPC_RESOLVED, 'b');
    bus.emit(GameEvents.NPC_RESOLVED, 'b');
    expect([p.isComplete(), completions()]).toEqual([true, 1]);
    expect(p.getResolvedIds()).toEqual(['a', 'b']);
  });

  it('does not count another zone when restoring a save (BUG-03)', () => {
    vi.useFakeTimers();
    make().restoreResolved(['x', 'y', 'a']);
    vi.runAllTimers();
    expect(completions()).toBe(0);
    make().restoreResolved(['a', 'b']);
    vi.runAllTimers();
    expect(completions()).toBe(1);
    vi.useRealTimers();
  });
});

describe('XpSystem', () => {
  it('earns, spends and never goes below zero', async () => {
    const { save } = await freshGame();
    const xp = new XpSystem(bus.asPhaser());
    xp.gain(30, 'r');
    xp.gain(-5, 'r');
    expect(xp.spend(40, 'r')).toBe(false);
    expect(xp.spend(-1, 'r')).toBe(false);
    expect(xp.spend(10, 'r')).toBe(true);
    expect(xp.lose(0, 'r')).toBe(0);
    expect(xp.lose(50, 'r')).toBe(20);
    expect([xp.get(), save.getXp()]).toEqual([0, 0]);
    xp.refresh();
    expect(bus.log.map(([, p]) => p.delta)).toEqual([30, -10, -20, 0]);
  });
});

describe('EnergySystem', () => {
  it('starts from the economy file and stays between 0 and the maximum', async () => {
    const { content, save } = await freshGame();
    const { start, max } = content.getEconomy().energy;
    const energy = new EnergySystem(bus.asPhaser());
    expect(energy.get()).toBe(start);
    energy.gain(max * 2);
    expect(energy.get()).toBe(max);
    energy.drain(max * 2);
    expect([energy.get(), energy.isExhausted(), save.getEnergy()]).toEqual([0, true, 0]);
    const before = bus.log.length;
    energy.drain(5);
    energy.gain(-5);
    expect(bus.log).toHaveLength(before);
    energy.refresh();
    expect(bus.log.at(-1)![1]).toEqual({ energy: 0, max, delta: 0 });
  });
});

describe('personalize', () => {
  it.each([['il', 'Sam est prêt'], ['elle', 'Sam est prête'], ['iel', 'Sam est prêt·e']] as const)('agrees with « %s »', async (pronoun, expected) => {
    const { save } = await freshGame();
    expect(personalize('{player} est prêt·e')).toBe('{player} est prêt·e');
    save.setProfile({ name: 'Sam', pronoun, styleId: 'classic' });
    expect(personalize('{player} est prêt·e')).toBe(expected);
  });
});

describe('InputLock', () => {
  it('locks and unlocks', () => {
    InputLock.lock();
    expect(InputLock.isLocked()).toBe(true);
    InputLock.unlock();
    expect(InputLock.isLocked()).toBe(false);
  });
});

describe('MazeBuilder', () => {
  it('gives the same maze for a seed, and another one for another seed', () => {
    const a = MazeBuilder.generate(10, 6, 'one');
    expect(MazeBuilder.generate(10, 6, 'one')).toEqual(a);
    expect(MazeBuilder.generate(10, 6, 'two')).not.toEqual(a);
    // a maze without loops opens exactly (cells - 1) walls
    const open = (g: boolean[][], w: number, h: number) => g.slice(0, h).flatMap((r) => r.slice(0, w)).filter((x) => !x).length;
    expect(open(a.east, 9, 6) + open(a.south, 10, 5)).toBe(10 * 6 - 1);
  });

  it('builds the border and every remaining wall', () => {
    const walls: number[][] = [];
    const rect = { setStrokeStyle: () => rect, setDepth: () => rect };
    const scene = {
      physics: { add: { staticGroup: () => ({ add: () => {}, refresh: () => {} }) } },
      add: { rectangle: (...a: number[]) => { walls.push(a); return rect; } },
    };
    MazeBuilder.build(scene as any, { cols: 4, rows: 3, cell: 100, wall: 10, seed: 's', exitTo: 'z', parSeconds: 1 }, { x: 0, y: 0 });
    const inner = 3 * 3 + 4 * 2;
    expect(walls).toHaveLength(4 + inner - (4 * 3 - 1));
  });
});

describe('LevelValidator', () => {
  const npcs = readContent('npcs.json');
  const zone = () => structuredClone(readContent('zones/zone_01.json'));
  const keys = (z: any) => LevelValidator.validate(z, npcs, ['zone_01', 'zone_02', 'cafeteria']).issues.map((i) => i.key);
  const CELL = 64;

  it.each<[string, (z: any) => void]>([
    ['issue.map.missing', (z) => { delete z.map; }],
    ['issue.map.dims', (z) => { z.map.ground.pop(); }],
    ['issue.spawn.out', (z) => { z.spawn.x = -10; }],
    ['issue.spawn.blocked', (z) => { z.map.walls[Math.floor(z.spawn.y / CELL)][Math.floor(z.spawn.x / CELL)] = 1; }],
    ['issue.door.dupe', (z) => { z.doors.push(z.doors[0]); }],
    ['issue.door.unknownZone', (z) => { z.doors[0].leadsToZoneId = 'nowhere'; }],
    ['issue.door.out', (z) => { z.doors[0].position.x = 99999; }],
    ['issue.door.blocked', (z) => { const p = z.doors[0].position; z.map.walls[Math.floor(p.y / CELL)][Math.floor(p.x / CELL)] = 1; }],
    ['issue.npc.unknown', (z) => { z.npcs.push('npc_ghost'); }],
    ['issue.npc.out', (z) => { z.npcPositions = { ...z.npcPositions, npc_lea: { x: -1, y: -1 } }; }],
    ['issue.noDoors', (z) => { z.doors = []; }],
    ['issue.noNpcs', (z) => { z.npcs = []; }],
  ])('reports %s', (key, damage) => {
    const z = zone();
    expect(keys(z)).toEqual([]);
    damage(z);
    expect(keys(z)).toContain(key);
  });

  it('reports what a wall cuts off from the player', () => {
    const z = zone();
    const column = Math.floor(z.spawn.x / CELL) + 2;
    for (const row of z.map.walls) row[column] = 1;
    expect(keys(z)).toEqual(expect.arrayContaining(['issue.npc.unreachable', 'issue.door.unreachable']));
  });
});

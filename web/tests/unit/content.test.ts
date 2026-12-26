/** The game is data-driven: a mistake in a JSON file is a bug. These tests check the real content. */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LevelValidator } from '@/systems/LevelValidator';
import { MazeBuilder } from '@/systems/MazeBuilder';
import { publicUrl, readContent, zoneFiles } from './helpers';

const cards = readContent('cards.json');
const npcs = readContent('npcs.json');
const strings = readContent('strings.fr.json');
const terminal = readContent('terminal.json').tasks;
const timeline = readContent('timeline.json');
const index = readContent('zones/index.json');
const zones = Object.fromEntries(zoneFiles().map((f) => [f.replace('.json', ''), readContent(`zones/${f}`)]));
const cardIds = cards.map((c: any) => c.id);
const npcById = Object.fromEntries(npcs.map((n: any) => [n.id, n]));

const unique = (list: string[]) => expect(new Set(list).size).toBe(list.length);

describe('characters', () => {
  it.each(npcs.map((n: any) => n.id))('%s has a sprite sheet and a portrait', (id) => {
    expect(existsSync(publicUrl(`assets/sprites/npcs/${id}.png`))).toBe(true);
    expect(existsSync(publicUrl(`assets/sprites/portraits/${id}.png`))).toBe(true);
  });

  it('are unique and expect an existing card', () => {
    unique(npcs.map((n: any) => n.id));
    for (const n of npcs) if (n.question) expect(cardIds).toContain(n.question.expectedCardId);
  });
});

describe('zones', () => {
  it('match the index', () => {
    expect(Object.keys(zones).sort()).toEqual([...index.zones, ...index.hubs].sort());
    for (const [id, z] of Object.entries<any>(zones)) expect(z.id).toBe(id);
  });

  it.each(index.zones as string[])('%s can be completed with the cards available at that point', (id) => {
    const pool = index.zones.slice(0, index.zones.indexOf(id) + 1).flatMap((z: string) => zones[z].cardPool);
    for (const npc of zones[id].npcs) {
      const expected = npcById[npc].question?.expectedCardId;
      expect(pool, npc).toContain(expected);
      expect(terminal[expected], `terminal line for ${expected}`).toBeDefined();
    }
  });

  it.each(index.zones as string[])('%s passes the level validator without any issue', (id) => {
    const { issues, blocked } = LevelValidator.validate(zones[id], npcs, Object.keys(zones).concat('@return'));
    expect(issues).toEqual([]);
    expect(blocked).toBe(false);
  });

  it('lead from the first zone to the last one, then end the game', () => {
    const path: string[] = [];
    for (let id: string | undefined = index.zones[0]; id; ) {
      expect(path, 'no loop').not.toContain(id);
      path.push(id);
      id = zones[id].maze ? zones[id].maze.exitTo : zones[id].doors.find((d: any) => !d.alwaysOpen)?.leadsToZoneId;
    }
    expect(path.filter((id) => index.zones.includes(id))).toEqual(index.zones);
  });

  it('only use texts that exist', () => {
    for (const z of Object.values<any>(zones)) {
      for (const d of z.doors) for (const key of [d.lockedMessageKey, d.exitMessageKey, d.labelKey]) if (key) expect(strings, key).toHaveProperty([key]);
    }
  });

  it('have solvable mazes', () => {
    for (const { maze } of Object.values<any>(zones)) {
      if (!maze) continue;
      const { east, south, cols, rows } = MazeBuilder.generate(maze.cols, maze.rows, maze.seed);
      const seen = new Set(['0,0']);
      for (const cell of seen) {
        const [c, r] = cell.split(',').map(Number);
        if (c + 1 < cols && !east[r][c]) seen.add(`${c + 1},${r}`);
        if (c > 0 && !east[r][c - 1]) seen.add(`${c - 1},${r}`);
        if (r + 1 < rows && !south[r][c]) seen.add(`${c},${r + 1}`);
        if (r > 0 && !south[r - 1][c]) seen.add(`${c},${r - 1}`);
      }
      expect(seen.size).toBe(cols * rows);
    }
  });
});

describe('terminal, timeline and audio', () => {
  it.each(Object.keys(terminal))('terminal line %s has one blank and a valid answer', (id) => {
    const t = terminal[id];
    expect(cardIds).toContain(id);
    expect(t.code.split('____')).toHaveLength(2);
    expect(t.choices[t.answer]).toBeTypeOf('string');
    unique(t.choices);
  });

  it('the timeline covers every card and only refers to known languages', () => {
    expect(timeline.map((e: any) => e.cardId).sort()).toEqual([...cardIds].sort());
    const languages = timeline.flatMap((e: any) => [e.language, e.cardId]);
    for (const e of timeline) for (const parent of e.influences ?? []) expect(languages, e.language).toContain(parent);
  });

  it('audio files exist and stay at a moderate volume', () => {
    for (const [key, entry] of Object.entries<any>(readContent('audio.json'))) {
      for (const file of entry.files) expect(existsSync(publicUrl(file.replace(/^\//, ''))), file).toBe(true);
      expect(entry.volume).toBeLessThanOrEqual(key.startsWith('music.') ? 0.2 : 0.6);
    }
  });
});

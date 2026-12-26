import { test as base, expect, type Page } from '@playwright/test';

/**
 * Drives the game like a player (mouse and keyboard) and reads its state through
 * `window.__game`. The only shortcut is `goTo`, which moves the player next to a target
 * instead of walking there; walking itself has its own test.
 */
export class Game {
  constructor(readonly page: Page) {}

  async open(): Promise<void> {
    await this.page.goto('/play/');
    await this.waitForScene('MainMenuScene');
  }

  /** From the menu of a new game to zone 1: character creation, then the intro slides. */
  async startNewGame(name = 'Sam'): Promise<void> {
    await this.clickText('MainMenuScene', 'Jouer');
    const input = this.page.getByRole('textbox');
    await input.fill(name);
    await input.press('Enter');
    await expect(input).toHaveCount(0);
    const slides = await this.page.evaluate(() => (window as any).__game.scene.getScene('UIScene').narrativeOverlay.slides.length);
    for (let i = 0; i < slides; i++) await this.press('Space');
    await this.waitForZone('zone_01');
  }

  /** Open the game with a save, and continue it. */
  async resume(save: Record<string, unknown>): Promise<void> {
    await this.page.addInitScript((data) => {
      if (!localStorage.getItem('codyssee.save.v1')) localStorage.setItem('codyssee.save.v1', data);
    }, JSON.stringify({ version: 1, profile: { name: 'Sam', pronoun: 'iel', styleId: 'classic' }, ...save }));
    await this.open();
    await this.clickText('MainMenuScene', 'Continuer');
  }

  waitForScene(key: string) {
    return this.page.waitForFunction((k) => (window as any).__game?.scene.isActive(k), key);
  }

  /** The zone is running, faded in, and the player can move. */
  waitForZone(id: string) {
    return this.page.waitForFunction((zoneId) => {
      const zone = (window as any).__game?.scene.getScene('ZoneScene');
      return zone?.sys.isActive() && zone.zoneData?.id === zoneId && zone.player?.active && !zone.transitioning
        && !zone.cameras.main.fadeEffect.isRunning;
    }, id);
  }

  activeScenes(): Promise<string[]> {
    return this.page.evaluate(() => (window as any).__game.scene.getScenes(true).map((s: any) => s.scene.key));
  }

  save(): Promise<any> {
    return this.page.evaluate(() => JSON.parse(localStorage.getItem('codyssee.save.v1') ?? 'null'));
  }

  zone<T>(read: (zone: any) => T): Promise<T> {
    return this.page.evaluate(`(${read})(window.__game.scene.getScene('ZoneScene'))`) as Promise<T>;
  }

  ui<T>(read: (ui: any) => T): Promise<T> {
    return this.page.evaluate(`(${read})(window.__game.scene.getScene('UIScene'))`) as Promise<T>;
  }

  /** Let the game loop run: it reads the keyboard once per frame. */
  async frames(n = 2): Promise<void> {
    await this.page.evaluate((count) => new Promise<void>((done) => {
      const { loop } = (window as any).__game;
      const until = loop.frame + count;
      const tick = () => (loop.frame >= until ? done() : requestAnimationFrame(tick));
      tick();
    }), n);
  }

  async press(key: string): Promise<void> {
    await this.page.keyboard.down(key);
    await this.frames();
    await this.page.keyboard.up(key);
    await this.frames();
  }

  /** Click a text drawn on the canvas; fails if the scene does not show it. */
  async clickText(sceneKey: string, text: string): Promise<void> {
    const find = ([key, wanted]: string[]) => {
      const scene = (window as any).__game.scene.getScene(key);
      const walk = (list: any[]): any => {
        for (const o of list) {
          if (!o.visible) continue;
          if (o.type === 'Text' && o.text === wanted) return o;
          const inside = o.list && walk(o.list);
          if (inside) return inside;
        }
        return null;
      };
      const found = walk(scene.children.list);
      if (!found) return null;
      const { centerX, centerY } = found.getBounds();
      return { x: centerX, y: centerY };
    };
    const handle = await this.page.waitForFunction(find, [sceneKey, text]);
    const point = (await handle.jsonValue()) as { x: number; y: number };
    await this.page.mouse.click(point.x, point.y);
  }

  /** Put the player next to a point of the current zone. */
  async goTo(target: { x: number; y: number }): Promise<void> {
    await this.page.evaluate(({ x, y }) => (window as any).__game.scene.getScene('ZoneScene').player.body.reset(x, y), target);
    await this.frames(3);
  }

  async goToNpc(id: string): Promise<void> {
    await this.goTo(await this.zone<{ x: number; y: number }>(
      new Function('z', `const n = z.npcs.find((n) => n.npcContent.id === '${id}'); return { x: n.npcContent.position.x, y: n.npcContent.position.y + 60 };`) as any));
  }

  async goToDoor(id: string): Promise<void> {
    await this.goTo(await this.zone<{ x: number; y: number }>(
      new Function('z', `const d = z.doors.find((d) => d.doorData.id === '${id}'); return { x: d.x, y: d.y };`) as any));
  }

  /** Read the lines of the dialogue with E until the cards are shown. */
  async talkUntilCards(npcId: string): Promise<void> {
    await this.goToNpc(npcId);
    for (let i = 0; i < 20 && !(await this.ui((ui) => ui.deckPanel.isOpen())); i++) await this.press('e');
    expect(await this.ui((ui) => ui.deckPanel.isOpen()), `cards shown by ${npcId}`).toBe(true);
  }

  async pickCard(cardId: string): Promise<void> {
    const point = await this.page.evaluate((id) => {
      const card = (window as any).__game.scene.getScene('UIScene').deckPanel.cardMeta.get(id)?.container;
      return card && { x: card.x, y: card.y };
    }, cardId);
    expect(point, `card ${cardId}`).toBeTruthy();
    await this.page.mouse.click(point.x, point.y);
    await this.frames();
  }

  /** Talk, answer with the expected card, and close the thanks. */
  async help(npcId: string): Promise<void> {
    await this.talkUntilCards(npcId);
    const expected = await this.page.evaluate(
      (id) => (window as any).__game.scene.getScene('ZoneScene').npcs.find((n: any) => n.npcContent.id === id).npcContent.question.expectedCardId, npcId);
    await this.pickCard(expected);
    await this.press('e');
    expect((await this.save()).helpedNpcIds).toContain(npcId);
  }

  /** Complete every line of the zone's terminal with the mouse. */
  async solveTerminal(): Promise<void> {
    await this.goTo(await this.zone((z) => ({ x: z.terminal.x, y: z.terminal.y + 80 })));
    await this.press('e');
    await expect.poll(() => this.ui((ui) => ui.terminalPanel.isOpen())).toBe(true);
    for (;;) {
      const next = await this.page.evaluate(() => {
        const g = (window as any).__game;
        const ui = g.scene.getScene('UIScene');
        const lines = ui._terminalLines(g.scene.getScene('ZoneScene').zoneData.id);
        const line = lines.find((l: any) => l.state === 'open');
        if (!line) return null;
        const texts = ui.terminalPanel.rows.filter((o: any) => o.type === 'Text');
        const head = texts.find((t: any) => t.text.includes(`[${line.language}]`));
        const choice = texts.filter((t: any) => t.y > head.y && t.text === line.task.choices[line.task.answer]).sort((a: any, b: any) => a.y - b.y)[0];
        return { x: choice.x, y: choice.y };
      });
      if (!next) break;
      await this.page.mouse.click(next.x, next.y);
      await this.frames();
    }
    await this.press('Escape');
    await expect.poll(() => this.ui((ui) => ui.terminalPanel.isOpen())).toBe(false);
  }
}

/** `game` also fails the test on any error in the page or in its console. */
export const test = base.extend<{ game: Game }>({
  game: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await use(new Game(page));
    expect(errors, 'errors in the page').toEqual([]);
  },
});
export { expect };

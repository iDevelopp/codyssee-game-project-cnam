import { readFileSync, readdirSync } from 'node:fs';
import { vi } from 'vitest';
import type Phaser from 'phaser';
import { ContentLoader } from '@/systems/ContentLoader';
import { SaveSystem } from '@/systems/SaveSystem';

const WEB = new URL('../../', import.meta.url);

export const readContent = <T = any>(file: string): T => JSON.parse(readFileSync(new URL(`content/${file}`, WEB), 'utf8'));
export const zoneFiles = (): string[] => readdirSync(new URL('content/zones/', WEB)).filter((f) => f !== 'index.json');
export const publicUrl = (path: string): URL => new URL(`public/${path}`, WEB);

/** Minimal event bus with the part of Phaser's EventEmitter API that the systems use. */
export class FakeEmitter {
  readonly log: Array<[string, any]> = [];
  private handlers = new Map<string, Set<(...a: any[]) => void>>();
  on(e: string, f: (...a: any[]) => void): this {
    if (!this.handlers.has(e)) this.handlers.set(e, new Set());
    this.handlers.get(e)!.add(f);
    return this;
  }
  off(e: string, f: (...a: any[]) => void): this {
    this.handlers.get(e)?.delete(f);
    return this;
  }
  emit(e: string, payload?: any): boolean {
    this.log.push([e, payload]);
    for (const f of [...(this.handlers.get(e) ?? [])]) f(payload);
    return true;
  }
  names(): string[] {
    return this.log.map(([e]) => e);
  }
  asPhaser(): Phaser.Events.EventEmitter {
    return this as unknown as Phaser.Events.EventEmitter;
  }
}

export function stubStorage(initial: Record<string, string> = {}): Map<string, string> {
  const map = new Map(Object.entries(initial));
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  });
  return map;
}

/** Serves the content folder through fetch; `overrides` replaces a file, null makes it missing. */
export function stubContent(overrides: Record<string, unknown> = {}): void {
  vi.stubGlobal('fetch', async (url: string) => {
    const file = String(url).replace(/^.*content\//, '');
    let body: unknown;
    try {
      body = file in overrides ? overrides[file] : readContent(file);
    } catch {
      body = null;
    }
    return body === null
      ? { ok: false, status: 404, statusText: 'Not Found', json: async () => { throw new Error('no body'); } }
      : { ok: true, status: 200, statusText: 'OK', json: async () => structuredClone(body) };
  });
}

/** Both classes are singletons: start each test from a fresh one. */
export async function freshGame(overrides: Record<string, unknown> = {}, save?: unknown): Promise<{
  content: ContentLoader; save: SaveSystem; storage: Map<string, string>;
}> {
  (ContentLoader as any).instance = null;
  (SaveSystem as any).instance = null;
  const storage = stubStorage(save === undefined ? {} : { 'codyssee.save.v1': JSON.stringify(save) });
  stubContent(overrides);
  const content = ContentLoader.getInstance();
  await content.load();
  const s = SaveSystem.getInstance();
  s.load();
  return { content, save: s, storage };
}

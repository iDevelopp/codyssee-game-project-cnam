import type { CardData } from '@/types/CardData';
import type { NpcData } from '@/types/NpcData';
import type { ZoneData } from '@/types/ZoneData';
import type { TimelineEntry } from '@/types/TimelineEntry';
import type { Strings } from '@/types/Strings';
import { ECONOMY_DEFAULT, type EconomyData } from '@/types/Economy';
import type { CosmeticStyle } from '@/types/Profile';
import type { TerminalTask } from '@/types/Terminal';
import { personalize } from '@/systems/Personalize';

// ---------------------------------------------------------------------------
// Narrative types (TASK-026) — shape of content/narrative.json
// ---------------------------------------------------------------------------

/**
 * Shape of content/narrative.json.
 *
 * - intro: slides shown before zone_01 on a new game.
 * - zoneIntros: keyed by zone id, shown as a fade banner on each zone entry.
 * - outro: slides shown in the EndScreen after the final zone is cleared.
 */
export interface NarrativeData {
  /** Lines shown in sequence on a new game (before zone_01). */
  intro: string[];
  /** Per-zone lines shown as a non-blocking banner on zone entry. Keyed by zone id. */
  zoneIntros: Record<string, string[]>;
  /** Lines shown in the EndScreen after the final zone. */
  outro: string[];
}

// ---------------------------------------------------------------------------
// Internal raw shapes — exactly what the JSON files contain.
// The engine uses the typed accessors below, never the raw arrays directly.
// ---------------------------------------------------------------------------

/**
 * Shape of a single entry in audio.json.
 * Keys match what agent-art defined in content/audio.json (TASK-015).
 */
export interface AudioEntry {
  /** Ordered list of file paths (.ogg first, .mp3 fallback) for browser compatibility. */
  files: string[];
  /** Whether this sound loops (true for ambient music, false for SFX). */
  loop: boolean;
  /** Default volume in [0, 1] as authored by agent-art. */
  volume: number;
}

/** The full audio manifest from content/audio.json — keyed by sound id. */
export type AudioManifest = Record<string, AudioEntry>;

/** One procedural sound recipe from content/synth-sfx.json. */
export interface SynthRecipe {
  wave: OscillatorType;
  volume: number;
  /** [frequency Hz, duration ms] played in sequence; 0 Hz = rest. */
  notes: Array<[number, number]>;
  /** Optional glide: each note ramps to frequency × slideTo. */
  slideTo?: number;
}

export type SynthManifest = Record<string, SynthRecipe>;

interface ContentStore {
  cards: CardData[];
  npcs: NpcData[];
  zones: Map<string, ZoneData>;
  /** Ordered zone id list from zones/index.json — used to preserve authoring order. */
  zoneOrder: string[];
  timeline: TimelineEntry[];
  strings: Strings;
  /** Audio manifest from content/audio.json — null if file is missing (graceful). */
  audio: AudioManifest | null;
  /** Narrative data from content/narrative.json — defaults to empty if missing. */
  narrative: NarrativeData;
  /** Game balance numbers from content/economy.json, merged over defaults. */
  economy: EconomyData;
  /** Procedural SFX recipes from content/synth-sfx.json ({} if missing). */
  synth: SynthManifest;
  /** Outfit styles from content/cosmetics.json ([] if missing). */
  styles: CosmeticStyle[];
  /** Terminal lines keyed by card id (content/terminal.json, {} if missing). */
  terminalTasks: Record<string, TerminalTask>;
}

/**
 * Recursively merge a parsed JSON object over a defaults object. Only keys that
 * exist in the defaults are kept, and a value is taken from the JSON only when
 * its type matches the default — so a typo in economy.json falls back silently
 * to the default instead of injecting NaN into the economy.
 */
function mergeDefaults<T>(defaults: T, raw: unknown): T {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return defaults;
  const src = raw as Record<string, unknown>;
  const out = { ...(defaults as Record<string, unknown>) };
  for (const key of Object.keys(out)) {
    const def = out[key];
    const val = src[key];
    if (def !== null && typeof def === 'object' && !Array.isArray(def)) {
      out[key] = mergeDefaults(def, val);
    } else if (val !== undefined && typeof val === typeof def) {
      out[key] = val;
    }
  }
  return out as T;
}

// ---------------------------------------------------------------------------
// Validation helpers (dev-only guard — stripped by tree-shaking in prod
// because they are only called inside the `if (import.meta.env.DEV)` blocks).
// ---------------------------------------------------------------------------

/**
 * Asserts that `value` is a non-empty string. Throws a descriptive error
 * so authoring mistakes surface immediately during development.
 */
function assertString(value: unknown, path: string): void {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`ContentLoader: expected non-empty string at ${path}, got ${JSON.stringify(value)}`);
  }
}

/**
 * Asserts that `value` is an array (not necessarily non-empty).
 */
function assertArray(value: unknown, path: string): void {
  if (!Array.isArray(value)) {
    throw new Error(`ContentLoader: expected array at ${path}, got ${JSON.stringify(value)}`);
  }
}

/**
 * Validates a single CardData object at the given source path.
 * Called in dev mode only; no-ops in production.
 */
function validateCard(card: unknown, index: number): void {
  const path = `cards[${index}]`;
  if (typeof card !== 'object' || card === null) {
    throw new Error(`ContentLoader: ${path} is not an object`);
  }
  const c = card as Record<string, unknown>;
  assertString(c['id'], `${path}.id`);
  assertString(c['displayName'], `${path}.displayName`);
  assertString(c['description'], `${path}.description`);
  assertString(c['usage'], `${path}.usage`);
}

/**
 * Validates a single NpcData object and checks that its expectedCardId
 * references a card that actually exists in the loaded card list.
 */
function validateNpc(npc: unknown, index: number, cardIds: Set<string>): void {
  const path = `npcs[${index}]`;
  if (typeof npc !== 'object' || npc === null) {
    throw new Error(`ContentLoader: ${path} is not an object`);
  }
  const n = npc as Record<string, unknown>;
  assertString(n['id'], `${path}.id`);
  assertString(n['name'], `${path}.name`);
  assertArray(n['dialogueLines'], `${path}.dialogueLines`);
  assertArray(n['resolvedLines'], `${path}.resolvedLines`);

  if (n['question'] !== null && n['question'] !== undefined) {
    const q = n['question'] as Record<string, unknown>;
    assertString(q['expectedCardId'], `${path}.question.expectedCardId`);
    assertString(q['thanksLine'], `${path}.question.thanksLine`);
    assertString(q['hintLine'], `${path}.question.hintLine`);

    // Cross-reference: the expected card must exist in cards.json
    if (!cardIds.has(q['expectedCardId'] as string)) {
      throw new Error(
        `ContentLoader: ${path}.question.expectedCardId "${q['expectedCardId']}" ` +
        `not found in cards.json — check spelling or add the card.`
      );
    }
  }
}

/**
 * Validates a ZoneData object and checks that its NPC references exist.
 */
function validateZone(zone: unknown, npcIds: Set<string>): void {
  if (typeof zone !== 'object' || zone === null) {
    throw new Error(`ContentLoader: zone file is not an object`);
  }
  const z = zone as Record<string, unknown>;
  assertString(z['id'], 'zone.id');
  assertString(z['displayName'], 'zone.displayName');
  assertString(z['tilemap'], 'zone.tilemap');
  assertArray(z['npcs'], 'zone.npcs');
  assertArray(z['doors'], 'zone.doors');
  assertString(z['unlockCondition'], 'zone.unlockCondition');
  assertString(z['themeEra'], 'zone.themeEra');

  // Cross-reference: each NPC id in the zone must be defined in npcs.json
  for (const npcId of z['npcs'] as string[]) {
    if (!npcIds.has(npcId)) {
      throw new Error(
        `ContentLoader: zone "${z['id']}" references npc "${npcId}" ` +
        `not found in npcs.json — add the NPC or fix the id.`
      );
    }
  }

  // --- Phase 2 fields: `map` and `theme` are both optional and validated
  // permissively (shape-only) so content authoring can land independently of
  // this schema without breaking older zone files that predate it.
  if (z['theme'] !== undefined && z['theme'] !== null) {
    const theme = z['theme'] as Record<string, unknown>;
    assertString(theme['background'], `zone "${z['id']}".theme.background`);
  }

  if (z['map'] !== undefined && z['map'] !== null) {
    const map = z['map'] as Record<string, unknown>;
    if (typeof map['tileSize'] !== 'number' || typeof map['tileScale'] !== 'number') {
      throw new Error(`ContentLoader: zone "${z['id']}".map.tileSize/tileScale must be numbers`);
    }
    if (typeof map['width'] !== 'number' || typeof map['height'] !== 'number') {
      throw new Error(`ContentLoader: zone "${z['id']}".map.width/height must be numbers`);
    }
    assertArray(map['ground'], `zone "${z['id']}".map.ground`);
    assertArray(map['walls'], `zone "${z['id']}".map.walls`);
    assertArray(map['decor'], `zone "${z['id']}".map.decor`);
    assertArray(map['props'], `zone "${z['id']}".map.props`);
  }
}

// ---------------------------------------------------------------------------
// ContentLoader
// ---------------------------------------------------------------------------

/**
 * ContentLoader — singleton that fetches and exposes all game content.
 *
 * Design rationale: fetch over Vite static JSON import.
 * Vite JSON imports are inlined into the JS bundle at build time, which
 * defeats the data-driven architecture (adding a card would require a
 * rebuild). fetch() loads the files at runtime from the /content directory
 * served as static assets, so content can be updated without touching the
 * engine bundle. This matches ADR-002.
 *
 * Usage:
 *   await ContentLoader.getInstance().load();
 *   const card = ContentLoader.getInstance().getCard('python');
 *
 * BASE_URL: all fetch paths are constructed from `import.meta.env.BASE_URL`
 * (resolves to '/codyssee/' in production, '/' in dev — ADR-004).
 */
export class ContentLoader {
  private static instance: ContentLoader | null = null;

  private store: ContentStore | null = null;
  private loadPromise: Promise<void> | null = null;

  private constructor() {}

  /**
   * Returns the singleton instance. Creates it on first call.
   */
  static getInstance(): ContentLoader {
    if (!ContentLoader.instance) {
      ContentLoader.instance = new ContentLoader();
    }
    return ContentLoader.instance;
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /**
   * Loads all content files from /content. Idempotent: calling twice returns
   * the same promise without re-fetching.
   *
   * Must be awaited before any accessor is called (typically in PreloadScene).
   *
   * @throws Error if any file is missing, malformed, or internally inconsistent
   *   (invalid cross-references). In production the error propagates to Phaser's
   *   error handler; in dev it includes an actionable message.
   */
  async load(): Promise<void> {
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = this._loadAll();
    return this.loadPromise;
  }

  /**
   * Returns all cards. Throws if ContentLoader has not been loaded yet.
   */
  getCards(): CardData[] {
    return this._require().cards;
  }

  /**
   * Returns a single card by id, or undefined if not found.
   */
  getCard(id: string): CardData | undefined {
    return this._require().cards.find((c) => c.id === id);
  }

  /**
   * Returns all NPCs. Throws if ContentLoader has not been loaded yet.
   */
  getNpcs(): NpcData[] {
    return this._require().npcs;
  }

  /**
   * Returns a single NPC by id, or undefined if not found.
   */
  getNpc(id: string): NpcData | undefined {
    return this._require().npcs.find((n) => n.id === id);
  }

  /**
   * Returns the zone data for the given zone id, or undefined if not found.
   */
  getZone(id: string): ZoneData | undefined {
    return this._require().zones.get(id);
  }

  /**
   * Returns the story zones in authoring order (zones/index.json "zones").
   * Hub zones ("hubs") are excluded — fetch them with getZone(id).
   */
  getZones(): ZoneData[] {
    const store = this._require();
    // Preserve the order from index.json rather than Map insertion order
    return store.zoneOrder
      .map((id) => store.zones.get(id))
      .filter((z): z is ZoneData => z !== undefined);
  }

  /**
   * Returns the ordered list of zone ids from zones/index.json.
   * Useful for multi-zone navigation and authoring tooling.
   */
  getZoneIds(): string[] {
    return [...this._require().zoneOrder];
  }

  /**
   * Inject a runtime-authored zone into the in-memory zone list (level editor).
   *
   * Used by EditorScene (test play) and FanLevelsScene (imported fan levels):
   * the zone is NOT on disk, so the normal fetch path cannot see it. Runtime
   * zones are appended AFTER the authored ones in zoneOrder — order matters
   * for the progressive card pool (ZoneScene.getAllCards), which must still
   * start from zone_01.
   *
   * Deduplicated by id: re-registering a zone with the same id (e.g. a draft
   * re-tested after edits) replaces the previous in-memory copy in place.
   * The store is never written back to disk — reloads drop runtime zones.
   *
   * @param zone - Validated zone data (caller is responsible for validation)
   */
  registerRuntimeZone(zone: ZoneData): void {
    const store = this._require();
    if (store.zones.has(zone.id)) {
      store.zones.set(zone.id, zone);
      return;
    }
    store.zones.set(zone.id, zone);
    store.zoneOrder.push(zone.id);
  }

  /**
   * Returns all timeline entries in authoring order.
   */
  getTimeline(): TimelineEntry[] {
    return this._require().timeline;
  }

  /**
   * Returns a UI string by dot-separated key (e.g. "menu.play").
   * Returns the key itself if not found — visible in the UI as a sentinel
   * that triggers content author attention without crashing.
   */
  getString(key: string): string {
    const s = this._require().strings[key];
    if (s === undefined) {
      // Log a warning but return the key so the UI stays functional
      console.warn(`ContentLoader: missing string key "${key}" in strings.fr.json`);
      return key;
    }
    // {player} and "·e" agreement from the player profile (feat/character-creation)
    return personalize(s);
  }

  /**
   * Returns the audio manifest from content/audio.json, or null if the file
   * was missing at load time (graceful — audio is non-blocking).
   *
   * AudioManager calls this to discover sound keys and file paths without
   * hardcoding any filename in engine code (ADR-002).
   */
  getAudioManifest(): AudioManifest | null {
    return this._require().audio;
  }

  /**
   * Returns the narrative data loaded from content/narrative.json.
   *
   * Always returns a valid object — if the file was missing at load time,
   * returns `{intro:[], zoneIntros:{}, outro:[]}` (graceful degradation).
   * Callers never need to handle null.
   */
  getNarrative(): NarrativeData {
    return this._require().narrative;
  }

  /**
   * Returns the game economy (XP rewards, costs…) from content/economy.json.
   * Always complete: missing keys fall back to ECONOMY_DEFAULT.
   */
  getEconomy(): EconomyData {
    return this._require().economy;
  }

  /** Terminal line for a language (card id), or undefined if none authored. */
  getTerminalTask(cardId: string): TerminalTask | undefined {
    return this._require().terminalTasks[cardId];
  }

  /** Outfit styles (content/cosmetics.json), in authoring order. */
  getStyles(): CosmeticStyle[] {
    return this._require().styles;
  }

  /** Procedural SFX recipes (content/synth-sfx.json). Never null. */
  getSynthManifest(): SynthManifest {
    return this._require().synth;
  }

  /**
   * Returns the initial player deck: cards that are NOT expected answers for
   * any NPC (matching the Unity GameManager.Start complement-set logic),
   * restricted to the first zone's `cardPool` when one is authored — so a
   * fresh save doesn't start owning late-game languages (progressive unlock).
   * See gdd/01-boucle-reference.md §Deck & cartes.
   */
  getInitialDeckCards(): CardData[] {
    const store = this._require();
    const answerIds = new Set<string>();
    for (const npc of store.npcs) {
      if (npc.question) {
        answerIds.add(npc.question.expectedCardId);
      }
    }
    const firstPool = store.zones.get(store.zoneOrder[0])?.cardPool;
    const base = firstPool
      ? store.cards.filter((c) => firstPool.includes(c.id))
      : store.cards;
    return base.filter((c) => !answerIds.has(c.id));
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /**
   * Asserts content is loaded and returns the store.
   * Throws a clear error if called before `load()` resolves.
   */
  private _require(): ContentStore {
    if (!this.store) {
      throw new Error(
        'ContentLoader: data not loaded yet. Await ContentLoader.getInstance().load() first.'
      );
    }
    return this.store;
  }

  /**
   * Fetches and validates all content files. Called once by load().
   */
  private async _loadAll(): Promise<void> {
    const base = import.meta.env.BASE_URL;

    /** Default narrative returned when narrative.json is absent (graceful degradation). */
    const NARRATIVE_DEFAULT: NarrativeData = { intro: [], zoneIntros: {}, outro: [] };

    // Fetch all root-level JSON files in parallel for performance.
    // audio.json and narrative.json are optional — gracefully degrade if missing.
    const [cardsRaw, npcsRaw, timelineRaw, stringsRaw, audioRaw, narrativeRaw, economyRaw, synthRaw, cosmeticsRaw, terminalRaw] = await Promise.all([
      this._fetchJson(`${base}content/cards.json`),
      this._fetchJson(`${base}content/npcs.json`),
      // timeline.json is optional in J0 — returns empty array if missing
      this._fetchJsonOptional(`${base}content/timeline.json`, []),
      this._fetchJson(`${base}content/strings.fr.json`),
      // audio.json is optional — returns null if missing so AudioManager can skip gracefully
      this._fetchJsonOptional(`${base}content/audio.json`, null),
      // narrative.json is optional — default empty if missing (TASK-026)
      this._fetchJsonOptional(`${base}content/narrative.json`, null),
      // economy.json is optional — every field has a default (ECONOMY_DEFAULT)
      this._fetchJsonOptional(`${base}content/economy.json`, null),
      // synth-sfx.json is optional — no procedural SFX if missing
      this._fetchJsonOptional(`${base}content/synth-sfx.json`, null),
      // cosmetics.json is optional — only the original look if missing
      this._fetchJsonOptional(`${base}content/cosmetics.json`, null),
      // terminal.json is optional — terminals without tasks never block a door
      this._fetchJsonOptional(`${base}content/terminal.json`, null),
    ]);

    // --- Parse cards ---
    if (!Array.isArray(cardsRaw)) {
      throw new Error('ContentLoader: cards.json must be a JSON array');
    }
    const cards = cardsRaw as CardData[];
    if (import.meta.env.DEV) {
      cards.forEach((c, i) => validateCard(c, i));
    }

    // --- Parse NPCs ---
    if (!Array.isArray(npcsRaw)) {
      throw new Error('ContentLoader: npcs.json must be a JSON array');
    }
    const npcs = npcsRaw as NpcData[];
    if (import.meta.env.DEV) {
      const cardIds = new Set(cards.map((c) => c.id));
      npcs.forEach((n, i) => validateNpc(n, i, cardIds));
    }

    // --- Parse timeline (optional) ---
    const timeline = (Array.isArray(timelineRaw) ? timelineRaw : []) as TimelineEntry[];

    // --- Parse strings ---
    if (typeof stringsRaw !== 'object' || Array.isArray(stringsRaw) || stringsRaw === null) {
      throw new Error('ContentLoader: strings.fr.json must be a JSON object (key→string map)');
    }
    const strings = stringsRaw as Strings;

    // --- Load zones ---
    // Zone list is driven by content/zones/index.json (ADR-002, data-driven).
    // Fetching index first, then each zone in parallel for performance.
    // Falls back to an empty list if index is missing (graceful degradation).
    const zones = new Map<string, ZoneData>();
    const npcIds = new Set(npcs.map((n) => n.id));

    const zoneIndexRaw = await this._fetchJsonOptional(`${base}content/zones/index.json`, null);

    // Validate index shape: must be { zones: string[], version: number }
    let zoneIds: string[] = [];
    /** Hub zones (cafeteria…): loaded like zones but outside the story order. */
    let hubIds: string[] = [];
    if (zoneIndexRaw !== null) {
      if (
        typeof zoneIndexRaw !== 'object' ||
        Array.isArray(zoneIndexRaw) ||
        !Array.isArray((zoneIndexRaw as Record<string, unknown>)['zones'])
      ) {
        throw new Error(
          'ContentLoader: content/zones/index.json must be { "zones": string[], "version": number }'
        );
      }
      zoneIds = (zoneIndexRaw as { zones: string[] }).zones;
      const hubs = (zoneIndexRaw as { hubs?: unknown }).hubs;
      if (Array.isArray(hubs)) hubIds = hubs.filter((h): h is string => typeof h === 'string');

      if (import.meta.env.DEV) {
        // Each id must be a non-empty string — catch authoring typos early
        zoneIds.forEach((id, i) => assertString(id, `zones/index.json zones[${i}]`));
      }
    }

    // Fetch all zone files in parallel (order preserved by Promise.all index).
    // Hubs are fetched with the story zones but kept out of zoneOrder.
    const allZoneIds = [...zoneIds, ...hubIds];
    const zoneRaws = await Promise.all(
      allZoneIds.map((id) => this._fetchJsonOptional(`${base}content/zones/${id}.json`, null))
    );

    for (let i = 0; i < allZoneIds.length; i++) {
      const zoneRaw = zoneRaws[i];
      if (zoneRaw === null) {
        // A listed zone file is missing — always throw (not a graceful case)
        throw new Error(
          `ContentLoader: zones/index.json lists "${allZoneIds[i]}" but content/zones/${allZoneIds[i]}.json was not found.`
        );
      }
      if (import.meta.env.DEV) {
        validateZone(zoneRaw, npcIds);
      }
      const zone = zoneRaw as ZoneData;
      zones.set(zone.id, zone);
    }

    // Parse audio manifest — optional, null if missing or malformed.
    // We accept any object shape here; AudioManager validates entries at runtime.
    const audio: AudioManifest | null =
      audioRaw !== null && typeof audioRaw === 'object' && !Array.isArray(audioRaw)
        ? (audioRaw as AudioManifest)
        : null;

    // Parse narrative — optional, default empty structure if missing or malformed.
    // A partial object is also accepted (missing keys default to empty arrays/objects).
    let narrative: NarrativeData = NARRATIVE_DEFAULT;
    if (narrativeRaw !== null && typeof narrativeRaw === 'object' && !Array.isArray(narrativeRaw)) {
      const raw = narrativeRaw as Record<string, unknown>;
      narrative = {
        intro: Array.isArray(raw['intro']) ? (raw['intro'] as string[]) : [],
        zoneIntros:
          raw['zoneIntros'] !== null && typeof raw['zoneIntros'] === 'object' && !Array.isArray(raw['zoneIntros'])
            ? (raw['zoneIntros'] as Record<string, string[]>)
            : {},
        outro: Array.isArray(raw['outro']) ? (raw['outro'] as string[]) : [],
      };
    }

    const economy = mergeDefaults(ECONOMY_DEFAULT, economyRaw);

    // Terminal tasks: keep well-formed entries only (one blank, valid answer)
    const terminalTasks: Record<string, TerminalTask> = {};
    const tasksRaw = (terminalRaw as { tasks?: unknown } | null)?.tasks;
    if (tasksRaw && typeof tasksRaw === 'object') {
      for (const [cardId, t] of Object.entries(tasksRaw as Record<string, TerminalTask>)) {
        const ok = t && typeof t.goal === 'string' && typeof t.code === 'string'
          && t.code.split('____').length === 2 && Array.isArray(t.choices)
          && Number.isInteger(t.answer) && t.answer >= 0 && t.answer < t.choices.length;
        if (ok) terminalTasks[cardId] = t;
        else if (import.meta.env.DEV) console.warn(`ContentLoader: terminal task "${cardId}" is malformed — skipped.`);
      }
    }

    // Outfit styles: keep well-formed entries only
    const stylesRaw = (cosmeticsRaw as { styles?: unknown } | null)?.styles;
    const styles: CosmeticStyle[] = Array.isArray(stylesRaw)
      ? (stylesRaw as CosmeticStyle[]).filter((st) =>
          st && typeof st.id === 'string' && typeof st.name === 'string'
          && (st.tint === null || typeof st.tint === 'string') && typeof st.price === 'number')
      : [];

    // Keep only well-formed recipes; "_doc" and malformed entries are skipped.
    const synth: SynthManifest = {};
    if (synthRaw !== null && typeof synthRaw === 'object' && !Array.isArray(synthRaw)) {
      for (const [key, value] of Object.entries(synthRaw as Record<string, unknown>)) {
        const r = value as Partial<SynthRecipe> | null;
        if (r && typeof r === 'object' && typeof r.wave === 'string' && typeof r.volume === 'number' && Array.isArray(r.notes)) {
          synth[key] = r as SynthRecipe;
        }
      }
    }

    this.store = { cards, npcs, zones, zoneOrder: zoneIds, timeline, strings, audio, narrative, economy, synth, styles, terminalTasks };
  }

  /**
   * Fetches a JSON file and throws a clear error if it is missing or invalid.
   */
  private async _fetchJson(url: string): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(url);
    } catch (e) {
      throw new Error(`ContentLoader: network error fetching "${url}": ${String(e)}`, { cause: e });
    }
    if (!response.ok) {
      throw new Error(
        `ContentLoader: "${url}" returned HTTP ${response.status}. ` +
        `Check that the file exists in /web/content/.`
      );
    }
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new Error(`ContentLoader: "${url}" is not valid JSON.`);
    }
  }

  /**
   * Like _fetchJson but returns `fallback` when the file is missing (404)
   * instead of throwing. Used for optional content files (timeline, future zone index).
   */
  private async _fetchJsonOptional(url: string, fallback: unknown): Promise<unknown> {
    try {
      const response = await fetch(url);
      if (!response.ok) return fallback;
      return (await response.json()) as unknown;
    } catch {
      return fallback;
    }
  }
}

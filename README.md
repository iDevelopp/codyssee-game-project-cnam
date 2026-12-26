# Codysse

[![CI](https://github.com/iDevelopp/codyssee-game-project-cnam/actions/workflows/ci.yml/badge.svg)](https://github.com/iDevelopp/codyssee-game-project-cnam/actions/workflows/ci.yml)

A browser game about the history of programming languages. The player explores five eras from
above, answers the questions of characters with cards that stand for languages, repairs small
code snippets on a terminal, and uncovers a timeline of languages and their influences.

It is written in TypeScript with Phaser 3, has no server and no account, and is played in French
at [codysse.fr](https://codysse.fr). Published by ARKHYA. [Version française](docs/README.fr.md).

![Zone, card choice, terminal and timeline](docs/screenshots.png)

## Features

- Five story zones, two generated mazes and a cafeteria where characters give hints
- Fifteen quest characters; a wrong card costs energy, gives a hint and can be retried
- One terminal per zone: complete a line of code in each language to open the exit
- Timeline of 19 languages with their influences, and travel back to visited zones
- XP, energy, hint shop, outfits, question journal, optional text-to-speech
- Level editor in the browser, which checks that a level can be finished
- Progress saved in `localStorage`, with older saves upgraded on load

Keys: arrows or `ZQSD` to walk, `E` to interact, `T` timeline, `J` journal, `B` outfits, `V` voice,
`M` mute, `Esc` menu.

## Run it

Requires Node.js 22.12 or later (CI uses 24) and [pnpm](https://pnpm.io) 10.

```bash
git clone https://github.com/iDevelopp/codyssee-game-project-cnam.git
cd codyssee-game-project-cnam/web
pnpm install
pnpm dev
```

Open <http://localhost:5173/play/> for the game, or <http://localhost:5173/> for the landing page.
`pnpm build` checks the types and writes a static site to `web/dist/`; `pnpm preview` serves it.

## Architecture

```mermaid
flowchart LR
    JSON[content/*.json] --> Loader[ContentLoader<br>validates references]
    Loader --> Zone[ZoneScene<br>player, characters, doors]
    Zone <-- event bus --> UI[UIScene<br>dialogue, cards, terminal, HUD]
    Zone <-- event bus --> Timeline[TimelineScene]
    Zone --> Systems[Systems<br>deck, XP, energy, progression]
    Systems --> Save[SaveSystem<br>localStorage]
    Editor[EditorScene] --> Validator[LevelValidator]
    Editor -- playtest --> Zone
```

- **The content is data.** Zones, characters, questions, cards and texts are JSON files, so most
  additions need no code. A wrong reference stops the loading with a message that names it.
- **Scenes talk through events** (`systems/GameEvents.ts`). `EventScope` removes a scene's listeners
  when it stops, so that a former zone never reacts to the current one.
- **Rules are kept apart from rendering**, in `src/systems/`, which makes them testable without a browser.

```text
web/
├── content/          zones, characters, cards, timeline, texts, balance
├── public/assets/    sprites, tiles, audio
├── src/scenes/       menu, zone, interface, timeline, editor
├── src/systems/      game rules, save, content loading, audio
├── src/entities/     player, characters, doors, terminal, coffee machine
├── src/ui/           panels and widgets
└── tests/            unit/, e2e/, e2e-archive/
docs/specs/           design documents (French)
vault/                project log and architecture decisions (French)
```

## Tests

```bash
pnpm lint
pnpm test:coverage                        # rules and content
pnpm exec playwright install chromium     # once
pnpm build && pnpm test:e2e               # browser tests, on the production build
```

| Suite | What it checks |
|---|---|
| Unit (99 tests) | Game rules, saves and their upgrade, content loading errors, level validation. It also checks the real content: each zone can be finished with the cards available there, mazes have a way out, sprites and sounds exist. |
| Browser (15 tests) | Each of the five zones played to its exit with mouse and keyboard, up to the end screen; wrong answers, reload, timeline, cafeteria, music, movement. Any error in the console fails the test. |

Browser tests place the player next to a character instead of walking there; walking has its own test.

Unit coverage is 97 % of lines and 92 % of branches **for `src/systems/` only**, without the four files
bound to the renderer, the keyboard or browser audio. CI requires 90 % of lines and functions and 80 % of branches.
Scenes and panels are exercised by the browser tests, which do not measure coverage: there is no
coverage figure for the whole game.

CI runs lint, type checking, both suites, the build and a dependency audit on each pull request
and on each push to `main` and `web`.

## Known limitations

- Rust and Swift are on the timeline but no character teaches them, so a complete game reveals
  17 languages out of 19, although the final text says nineteen.
- The interface is only in French, and the game needs a keyboard: it cannot be played on a phone.
- The level editor, the outfit shop and the hint shop have no browser test.
- The build warns about Phaser's size (about 1.5 MB, 340 kB compressed).
- `tests/e2e-archive/` holds the scripts of the first milestones. They no longer pass and do not run;
  their [README](web/tests/e2e-archive/README.md) says which tests replaced them.

## Possible next steps

- Add the two missing characters
- Split `ZoneScene`, which handles input, energy, mazes and progression in one file
- Test the editor from level creation to playtest

## Origin and credits

The game began as a school project at the CNAM: a Unity prototype (branch `dev-Egor`), rewritten
for the web. Contributors, from the Git history: Ivan Cros, Arthur and Egor Gut.

Tileset: [Neo Zero](https://yaninyunus.itch.io/neo-zero-cyberpunk-city-tileset) by yanin. Sound effects:
[Kenney](https://kenney.nl) (CC0). Sources are listed in [`vault/gdd/02-assets.md`](vault/gdd/02-assets.md).

This repository has no licence file: the code and assets are not free to reuse without permission.

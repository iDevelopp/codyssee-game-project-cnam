# Archived milestone scripts (June 2026)

These seven scripts are the QA record of milestones J1 to J5. `vault/` cites them under their
former location, `web/tests/e2e/`. **They fail on the current game and CI does not run them**:
they expect the old `/codyssee/` base path, earlier level layouts, no character creation, no
terminal and no maze. They are kept unchanged as history.

Their criteria that still apply are covered by maintained tests:

| Archived criteria | Now checked by |
|---|---|
| J1 C1, C3–C6: menu, dialogue, right and wrong card, exit, save | `tests/e2e/playthrough.spec.ts` |
| J1 C2: movement and animation | `tests/e2e/tuning.spec.ts` T2, `gameplay-feedback.spec.ts` G4 |
| J2 A1, A2: audio and mute | `tests/e2e/zone-music.spec.ts` |
| J2 A3: every character and card | `tests/unit/content.test.ts`, `playthrough.spec.ts` |
| J3 C1–C5: zones, deck, last zone, resume | `playthrough.spec.ts` |
| J3 fix R1–R3 (BUG-03): the next exit stays closed | `tests/unit/systems.test.ts`, `playthrough.spec.ts` |
| J4 T1: open and close the timeline | `playthrough.spec.ts` |
| J5 F1, F2, F4, F9: intro, resume, whole game, clean console | `playthrough.spec.ts`, `tests/e2e/game.ts` |

Not taken over: visual checks made from screenshots (J3 C6, J4 T5, J5 F7), the zone banner (J5 F3),
the texts of the end screen (J5 F5) and the bundle layout (J5 F8).

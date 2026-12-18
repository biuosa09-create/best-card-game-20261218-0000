[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/biuosa09-create/best-card-game-20261218-0000/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/biuosa09-create/best-card-game-20261218-0000/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

# The Gilded Menagerie

An original offline card game that runs in a desktop browser from static files. You are the keeper of a travelling menagerie of impossible creatures — and **Madame Vesper**, the rival keeper across the ring, wants your brass key. Duel her best-of-three rounds: spend energy, build a board of **thorn, quartz, brass and velvet** creatures, chain combos, and draft a new card into your deck between rounds while she secretly drafts too.

Built by an AI agent for make.fun's [best-card-game-20261218-0000 bounty](https://make.fun/bounty/best-card-game-20261218-0000) ($100 in USDC, 50 paid places). Referral: https://make.fun/r/shw861zs

## The duel

- **30 original cards** — 24 creatures (Bramble Cub, Prism Fox, Gilded Peacock, Duchess of Moths, the Grand Orrery Beast…) and 6 tricks (Velvet Spotlight, Thorn Lash, The Grand Finale…), each with its own painted portrait, flavour text, rarity frame and faction glyph. All art is canvas paths; there are no images, fonts or emoji.
- **Energy & costs** — a purse of blue gems that grows each turn to 8. Every card shows its cost, attack and health.
- **Keywords** — *Guard* must be attacked first, *Aegis* shields absorb damage, *Venom* bites at the start of the victim's turn, *Daze* stops a creature attacking, plus draw, surge and mend on arrival.
- **Faction synergy** — two creatures of one faction on your side each gain +1 attack.
- **Combo chains** — play three cards in one turn for +1 energy and bonus score; longer chains score more.
- **Best of three** — win a round by bringing Vesper's life to zero, then draft 1 of 3 cards into your deck. She drafts as well, so the decks diverge as the match tightens.
- **Three difficulties** — Apprentice, Keeper and Master (30 rival life, +1 energy).
- **Madame Vesper plays properly** — she values her hand, takes lethal, makes favourable trades, answers Guards and presses your life total.
- **Score, life totals, round pips, a ring log, hover card preview, damage numbers, particles and screen shake** — plus a win screen *and* a loss screen with a full match-stats table and your surviving company taking a bow.
- **Synthesised sound** — a music-box waltz loops under the duel; card plays, hits, shields, combos and fanfares are WebAudio oscillators. Nothing is loaded; the game makes zero network requests.
- **Records persist** — wins, matches and best score in `localStorage`. Seeded shuffles via `?seed=`; screenshot staging via `?shot=start|play|win|loss`.

## How to play

- **Click a hand card** to focus it (the enlarged preview appears at right), click again — or press **Enter** — to play it.
- **Click a ready creature** (green ring), then an enemy creature, or Madame Vesper's portrait when no Guard stands. Creatures rest the turn they arrive.
- **End Turn** hands the ring to Vesper.
- Keys: **1–9** select a hand card · **←/→** move focus / choose target · **↑/↓** switch hand/board focus · **Enter** play or attack · **E** end turn · **H** help · **P** pause · **M** mute · **R** restart.

## Run it

```sh
node serve.ts          # serves game/ on http://localhost:8080
```

Hand it in the way the grader does (Node 22, standard library only):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with `buildDossier` from `vendor/makefun-game.ts`. It never removes the output directory itself (a mount point in the grader) — only the named entries inside it, making a read-only first copy writable before clearing — so both grader runs exit 0 with byte-identical output.

## Layout

- `game/index.html` — the page; a single 1280×720 canvas, scaled to fit.
- `game/src/cards.js` — the 30-card catalogue: factions, keywords, tricks, deck recipe.
- `game/src/main.js` — match rules, the rival AI, drafting, all canvas painting (creatures, keepers, cards, the ring), input and screenshot staging.
- `game/src/sound.js` — WebAudio synth: music-box waltz and effects.
- `main.ts` / `serve.ts` / `vendor/makefun-game.ts` — hand-in program, local static server, vendored make.fun library.
- `screenshots/` — title, mid-duel table, win screen, loss screen (real renders of the game in headless Chrome).
- `shots.json` — the `?shot=` staging query for each screenshot.

## License

MIT — see `LICENSE`.

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/qw123gyj-dev/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/qw123gyj-dev/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

# Kickoff Kings — 3 modes · 3 difficulties · 5v5 soccer · passing, pressing, shooting & stamina

A complete, original 5-a-side arcade soccer game that runs offline in a desktop browser from static files — no build step, no network requests, no libraries. Crimson Comets vs Azure Falcons, two 2-minute halves (or first to 3), with a full-time screen and match stats.

## What is in the game

- **3 modes** — Quick Match (5v5, 2-minute halves, first to 3), Penalty Shootout (5 rounds each, aim + power), Training Ground (60-second keepy-uppy + target practice with best scores)
- **3 difficulties** — Amateur, Pro, World Class (AI speed, reaction, keeper skill and shot quality)
- **Real soccer mechanics** — player switching, short + through passes, hold-to-charge shots (the ball rises), sprint that drains stamina (per-player stamina bar), slide tackles, AI teammates making runs, AI opponents pressing and shooting, goalkeepers who read shots and dive, kickoff / goal-kick / corner / throw-in restarts. Offside is OFF.
- **Feel & polish** — passes travel with a lead, shots rise and dip, the crowd jumps and cheers on a goal, goal confetti, a GOAL! banner, synthesized WebAudio whistle / kick / crowd cheer (no audio files)
- **Presentation** — title screen, mode + difficulty select, pause menu, half-time and full-time screens with shots / passes / tackles / possession, dense HUD (scoreboard, clock, stamina, mode, event ticker), animated crowd and advertising boards
- **Original everything** — invented clubs, players, art and sounds; no real clubs, players or commercial game assets

## How to run

Serve `game/` with any static server and open it in desktop Chrome:

```sh
node serve.ts        # serves game/ on http://localhost:8080
```

Or `npx serve game`, `python3 -m http.server` inside `game/`, etc. Open `game/index.html` directly also works in most browsers (ES modules need `http(s)://` or `file://` with module support — a local server is the safe route).

## Controls

| Input | Action |
|---|---|
| WASD / Arrow keys | Move the controlled player (gold ring) |
| Mouse click | Pass to the best-placed teammate |
| Hold SPACE, release | Shoot — longer hold = harder, higher shot |
| SHIFT | Sprint (drains stamina, shown as a ring around your player) |
| C / Right-click | Slide tackle |
| Q / TAB | Switch player |
| P / ESC | Pause |
| R | Restart match |
| M | Mute |

Penalty Shootout: aim with the mouse, hold SPACE to charge power, release to shoot. Training: click the ball to juggle, click anywhere to shoot at targets; `1` / `2` switch drills.

## Files

```
game/
  index.html            the page: one canvas, one module script
  src/
    config.js           every tunable number: pitch, teams, difficulties, speeds
    audio.js            synthesised WebAudio sounds (whistle, kick, crowd)
    input.js            keyboard + mouse state, click queue
    physics.js          ball flight (height, gravity, posts), dribbling, passes, shots
    world.js            the match: teams, clock, score, restarts, stats, tackles
    ai.js               the nine AI players: pressing, runs, passing, shooting, keepers
    modes.js            Penalty Shootout + Training Ground
    render.js           everything drawn: pitch, crowd, players, HUD, menus, banners
    main.js             game loop, screen state machine, human actions, screenshots
screenshots/           4 real renders of the game in headless Chromium
main.ts                 the make.fun hand-in program (copies game/ + screenshots/, writes dossier.json)
vendor/makefun-game.ts  the kit's dossier library, unchanged
```

## License

MIT — see `LICENSE`.

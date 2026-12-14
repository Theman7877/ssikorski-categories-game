# 🎄 Christmas Scattergories

A host-less, Christmas-themed Scattergories for parties. Put the TV page on a big screen, everyone joins by scanning the QR code, and the game runs itself.

- **TV / big screen:** `/` — QR code, letter, countdown timer, the category prompts, and a walk-through of every answer.
- **Phones:** `/play?r=ABCD` (what the QR code opens) — enter a name, type answers, veto bad ones.

## How a game works

1. Open the site on a TV. It creates a 4-letter room and shows a QR code.
2. Players scan it, pick a name and elf. Up to 12 players.
3. When everyone's in, **anyone** taps **ALL PLAYERS READY** (twice, to confirm). The game locks and no host is needed after that.
4. 3 rounds. Each round: a letter and 8 Christmas categories, 2 minutes to answer. Fill in all 8 and tap *I'm finished* to drop everyone's clock to 15 seconds.
5. The TV then walks through **every category, entry by entry**. Scoring:
   - Starts with the letter (a leading "the / a / an" is ignored), not vetoed → **1 point**
   - Same answer as another player → **0** for everyone who matched
   - Wrong letter, or a majority of the other players tap 👎 → **0**
   - Phones can tap *Ready for next* to skip ahead once everyone agrees.
6. Scoreboard between rounds, podium and confetti at the end, and **Play again** returns to the lobby.

## Tech

- Cloudflare Worker (`src/index.js`) serving static files from `public/`.
- One **Durable Object** per room (`Room`) holds the whole game as a state machine driven by alarms and WebSockets (hibernation API). State is persisted, so a phone that refreshes or reconnects just rejoins.
- No build step. Vanilla JS on the client; QR via vendored `qrcode-generator`.

Game knobs (rounds, categories per round, timings) are in `public/shared.js` and `timings()` in `src/index.js`. Categories and letters are in `src/data.js`.

## Develop

```bash
npm install
npm run dev          # http://localhost:8787
npm run dev:fast     # short timers, for testing
npm test             # bots play a whole game (needs dev:fast running)
```

## Deploy

Pushing to `main` deploys through Cloudflare Workers Builds (`npx wrangler deploy`). The Worker name in `wrangler.jsonc` must match the Worker name in the Cloudflare dashboard.

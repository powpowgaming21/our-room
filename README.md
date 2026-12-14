# Our Room 💞

A cozy private room for two people who live far apart. Installable on iPhone and Android (it's a web app).

**Inside:** a daily question (answers stay hidden until you both lock in), a private text chat, a "thinking of you" heart
(no cooldown), who's online / last seen, a Stats tab, and a Games tab with 15 two-player games: Would You Rather,
Who's Most Likely To, Trivia About Each Other, Truth or Dare, Draw and Guess, Wordle Duel, 21 Questions, Hangman,
Memory Match, Tic tac toe, Connect 4, Dots and Boxes, Checkers, Battleship and Rock Paper Scissors.

**Just us:** a 🎁 Surprise button (a random cute message + animation pops up on your partner's phone), a shared virtual pet
you both feed, play with and cuddle (it gets hungry and bored over time), love notes (send now or seal one to open on a
date), Watch & listen (a shared list of links; YouTube and Spotify play inside the app, and "▶ Together" starts a 3-2-1
countdown on both phones so you press play at the same moment), and themes (Cozy, Holiday with snow, Rose, Ocean,
Lavender, Mint; each person picks their own).
**Chat** also sends photos (shrunk on the phone first, max ~450 KB) and voice notes (up to 60 s), and opens as a small
panel over any game, the pet and Watch & listen so you can talk while you play.
**Chat extras:** tap a message to react (❤️ 😂 😮 😢 👍 🔥), reply (quotes it), copy or unsend it (photos and voice notes are
deleted from the database too). ✓ sent, ✓✓ delivered, blue ✓✓ seen. 🔍 searches old messages, and lists all photos or voice notes.
Messages typed while offline wait in an outbox and send when you're back. The chat header shows "Online now" / "Last seen".
**Profile pictures:** in Settings, pick a photo, drag/zoom it inside a circle, and save. It's shrunk on the phone to 384×384 (~15–60 KB), stored in the database (media table, not on disk) and only room members can fetch it. Shows in the home header, chat, stats, scoreboards and message names; remove it to go back to your emoji. Not shown in push notifications (they'd need a public image URL).
**Card album 🎴:** 36 cute animal cards (original SVG art in `public/animals.js`, no outside images) in four rarities: Common 62%, Rare 27%, Epic 9%, Legendary 2% at level 1. Every 10th card is Rare or better. Each person earns card packs (10 points = 1 pack, up to 6 earned packs a day) from chatting, finished game rounds, the daily question, surprises, love notes and pet care, plus a free card every day, 3 starter packs and a bonus pack each level-up. Opening a pack plays a reveal (gold rays for Legendary). Collections are personal, shown in one shared album: both counts, ×duplicates, a face badge for cards only your partner has, locked silhouettes for missing ones. Spare duplicates can be gifted to your partner (5 a day).
**Couple level:** one shared level for the two of you, on the Home screen. XP: message +2 (one per 4 s, 50 a day), heart +1 (one per 30 s, 15 a day), daily answer +15 (+10 each when you both answer), finished game round +10 each (25 a day), surprise / note / pet care +3 (12 a day). Unsending a message within 10 minutes takes its XP and point back. Level L→L+1 needs 100×L XP. Each level up gives both of you a bonus pack, a new title and slightly better Epic/Legendary odds (+0.3% / +0.1% per level, capped at 14% / 4%). The celebration waits for Home, the album or Stats so it never covers the chat or a game. Stored on the room in the database (`server/cards.js`).
**Home:** a daily-streak card (days in a row you both answered, plus your best), an "Add to home screen" card and a
notifications card. **Notifications** (web push) for chat, hearts, surprises, love notes and reactions while the app is closed
or in the background. Needs `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` (and optionally `VAPID_SUBJECT`) set on the server;
generate with `npx web-push generate-vapid-keys`. Never commit the private key.
No ads, no analytics, no trackers. Everything is stored only on the server you run it on.

## Run it on your computer
```
npm install
npm start          # http://localhost:3000   (data is saved in ./data/rooms.json)
npm test           # rules + hidden-answer checks + QoL checks (test/qol.js) with two pretend phones
node test/browser.js   # needs Chrome; drives two phone-sized browsers and saves screenshots
node test/browser-pfp.js   # profile pictures: upload, partner sees it, change, remove (screenshots)
node test/browser-cards.js   # cards + level: album, pack reveal, legendary, gifting, level-up (screenshots)
node test/browser-qol.js   # same for reactions, replies, search, offline outbox, streak, install + notifications cards
```

## How it works
- `server/server.js` – web server + WebSocket. Keeps the rules, so a phone can't peek or cheat.
- `server/games.js` – daily question + the first games. `server/games2.js` – the newer games and the stats.
  `server/prompts.js` – words and prompts for the newer games. Rooms saved before a game existed get it added on load.
- `server/questions.js` – the question banks (175 daily, 90 would-you-rather).
- `server/extras.js` – surprise, pet, love notes, watch & listen, themes.
- `server/store.js` – saves rooms, chat messages and chat photos/voice notes: Postgres (`rooms`, `messages`, `media` tables)
  if `DATABASE_URL` is set, otherwise files in `DATA_DIR`. Photos and voice notes go to the database (not the server disk,
  which Render wipes on restart) through `/api/media`, which only accepts the room's own secret token.
- `public/` – the app (plain HTML/CSS/JS, no build step, no third-party code).

## Privacy and safety
- A room is two people only. You join with a 6-character code; each phone gets a long secret token it remembers.
- The server never sends your partner's daily answer, pick or secret until the rules say it's time (tested).
- No accounts, no email, no tracking. Room codes and join attempts are rate-limited.

## Hosting (Render free tier)
- Web service: free, Node. Sleeps after ~15 min with nobody using it; the first open after that takes ~30–60 seconds
  before it can connect. The app itself now opens instantly from the phone's cache (service worker + last-known room
  and chat), shows a "Waking up" banner, and files are served compressed with ETags.
- Database: `DATABASE_URL` is set on the Render service (Environment), not in `render.yaml`.
  Room data and chat history live in Postgres (`rooms` and `messages` tables). To copy them
  to a new database: `node tools/migrate.js "<old url>" "<new url>"` (this copies rooms and chat text, **not** photos or
  voice notes in the `media` table).
- Limits: photo uploads max 900 KB (the app shrinks them first), voice notes max 60 s / 1.5 MB, 30 uploads per person
  per 10 minutes. The free Neon database has limited storage, so lots of photos and voice notes will fill it over time.

## Adding questions
Edit `server/questions.js` (arrays near the top), commit and push. Render redeploys by itself.

## Credits

- Character art: [Avataaars](https://avataaars.com/) by Pablo Stanley, free for personal and commercial use. Drawn on our own server with the [DiceBear](https://www.dicebear.com/) avataaars style (code MIT, Florian Körner), bundled via npm (@dicebear/core, @dicebear/avataaars). No outside API calls.
- 3D characters by Studio Polyport (Modular Character Pack, licensed to the room owner). Only converted, optimized GLB files are included; the original pack is not in this repo.
- 3D rendering by three.js (MIT license, see public/vendor/three/LICENSE).

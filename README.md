# Our Room 💞

A cozy private room for two people who live far apart. Installable on iPhone and Android (it's a web app).

**Inside:** a daily question (answers stay hidden until you both lock in), Would You Rather, 21 Questions,
Tic tac toe, Connect 4, Rock Paper Scissors, a private text chat, a "thinking of you" heart, and who's online / last seen.
No ads, no analytics, no trackers. Everything is stored only on the server you run it on.

## Run it on your computer
```
npm install
npm start          # http://localhost:3000   (data is saved in ./data/rooms.json)
npm test           # rules + hidden-answer checks with two pretend phones
node test/browser.js   # needs Chrome; drives two phone-sized browsers and saves screenshots
```

## How it works
- `server/server.js` – web server + WebSocket. Keeps the rules, so a phone can't peek or cheat.
- `server/games.js` – all the game and daily-question logic. `server/questions.js` – the question banks (175 daily, 90 would-you-rather).
- `server/store.js` – saves rooms and chat messages: Postgres (`rooms` + `messages` tables) if `DATABASE_URL` is set, otherwise JSON files in `DATA_DIR`.
- `public/` – the app (plain HTML/CSS/JS, no build step, no third-party code).

## Privacy and safety
- A room is two people only. You join with a 6-character code; each phone gets a long secret token it remembers.
- The server never sends your partner's daily answer, pick or secret until the rules say it's time (tested).
- No accounts, no email, no tracking. Room codes and join attempts are rate-limited.

## Hosting (Render free tier)
- Web service: free, Node. Sleeps after ~15 min with nobody using it; the first open after that takes ~30–60 seconds.
- Database: set `DATABASE_URL` to any Postgres. Render's free Postgres **expires 30 days after creation**.
  To keep the data forever for free, make a free Postgres at neon.tech or supabase.com and paste its connection string
  into the `DATABASE_URL` environment variable on the Render service. Export the old data first:
  `node tools/migrate.js "<old url>" "<new url>"` (copies the `rooms` and `messages` tables).

## Adding questions
Edit `server/questions.js` (arrays near the top), commit and push. Render redeploys by itself.

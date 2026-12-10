# Our Room 💞

A cozy private room for two people who live far apart. Installable on iPhone and Android (it's a web app).

**Inside:** a daily question (answers stay hidden until you both lock in), a private text chat, a "thinking of you" heart
(no cooldown), who's online / last seen, a Stats tab, and a Games tab with 15 two-player games: Would You Rather,
Who's Most Likely To, Trivia About Each Other, Truth or Dare, Draw and Guess, Wordle Duel, 21 Questions, Hangman,
Memory Match, Tic tac toe, Connect 4, Dots and Boxes, Checkers, Battleship and Rock Paper Scissors.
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
- `server/games.js` – daily question + the first games. `server/games2.js` – the newer games and the stats.
  `server/prompts.js` – words and prompts for the newer games. Rooms saved before a game existed get it added on load.
- `server/questions.js` – the question banks (175 daily, 90 would-you-rather).
- `server/store.js` – saves rooms and chat messages: Postgres (`rooms` + `messages` tables) if `DATABASE_URL` is set, otherwise JSON files in `DATA_DIR`.
- `public/` – the app (plain HTML/CSS/JS, no build step, no third-party code).

## Privacy and safety
- A room is two people only. You join with a 6-character code; each phone gets a long secret token it remembers.
- The server never sends your partner's daily answer, pick or secret until the rules say it's time (tested).
- No accounts, no email, no tracking. Room codes and join attempts are rate-limited.

## Hosting (Render free tier)
- Web service: free, Node. Sleeps after ~15 min with nobody using it; the first open after that takes ~30–60 seconds.
- Database: `DATABASE_URL` is set on the Render service (Environment), not in `render.yaml`.
  Room data and chat history live in Postgres (`rooms` and `messages` tables). To copy them
  to a new database: `node tools/migrate.js "<old url>" "<new url>"`.

## Adding questions
Edit `server/questions.js` (arrays near the top), commit and push. Render redeploys by itself.

# The shared ladder

A small [Cloudflare Worker](https://developers.cloudflare.com/workers/) with a database that ranks the people who play LevelFlight. The game works without it; then the ladder only shows the computer's pilots.

## Put it online

1. Open [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/TheHypaaa/LevelFlight/tree/main/rankings), make a free account or sign in, and confirm. Cloudflare puts a copy of this folder into a repository of its own in your GitHub account, creates the database and starts the service.
2. It shows an address such as `https://levelflight-rankings.<your name>.workers.dev`. Put it into `client/.env` as `VITE_LADDER=` and merge that to `main`. The game then shows **Real players** on the ladder screen.

Later changes to this folder do not reach that copy by themselves. Run `npx wrangler deploy` here, or change the copy too.

The free plan allows 100,000 requests and 100,000 written rows a day. Beyond that the list is unavailable until the next day, and the game goes on without it.

## What it stores

For each pilot who joins: a callsign, the rating, the number of matches, when the rating last rose, when they were last seen, and a hash of a secret that their browser made up. No email address, and no internet address. **Leave the shared ladder** in the game deletes the row. To remove somebody yourself, delete their row in the `pilots` table in the Cloudflare dashboard.

## Cheating

Matches run in the players' browsers, so a rating cannot be proved. The service only holds back ratings that rise faster than matches can be flown: nobody joins above 1,300, and a rating rises by at most 64 for every 90 seconds.

## Try it here

`npm install` and `npm run dev` in this folder run it on http://localhost:8787. Start the game with `VITE_LADDER=http://localhost:8787 npm run dev -w client`.

# Basketball predictions

Public page `basketball.html`: straight win, over/under, our own combinations, and every result.
It works like the football page and is free to read.

## Setup

1. Create a free account at https://www.balldontlie.io and copy the API key.
2. On the server put it in `/etc/balls49/site.env` as `BALLDONTLIE_API_KEY=...`. Never in Git or in chat.
3. Restart `balls49-site`. The two seasons load in about ten minutes; until then the page says the
   predictions are being prepared. Only the website uses the key, not the bot.

The free plan covers NBA games (five calls a minute; we make four at most). Its EuroLeague **games** need
the EuroLeague ALL-STAR plan (9.99 dollars a month in December 2026). The site asks once a day; as soon as the key includes them,
a EuroLeague tab appears by itself. Their terms (section 6) allow commercial use.
EuroLeague's own feed is not used: it says a key is required and its rules could not be read.

## How it works

- `basketball-model.js`: an attack and a defence rating per team, recent games count more, home advantage,
  a small cut for a team that played the night before, and a correction when the league's scoring drifts.
- Over/under: the published line is 12 points (EuroLeague 10) safer than our expected total. The page also
  shows the chance of over and under at five lines, because we have no bookmaker lines (paid plan).
- `basketball-service.js`: refreshes every 30 minutes, saves each pick once about 36 hours before the game
  and never changes it, settles with overtime included. A game called off or moved by more than a day is void.
- Combinations of 3, 5 and 10 games. No 20: in the test it almost never won, and there are rarely 20 games.
- Tables `basketball_games`, `basketball_picks`, `basketball_state`, `basketball_tickets`.
- `TeamBall.jsx` shows the NBA logo from `a.espncdn.com` (asked for by the owner, who was told logos are trademarks).
  If a logo cannot load, and for EuroLeague clubs, it draws a ball in the team's colour with its letters.

## Test on past seasons

`node scripts/basketball-backtest.js <folder> --download` (NBA results from sportsdataverse, CC BY 4.0).
Settings were chosen on the seasons ending 2023 and 2024. On 2025, 2026 and 2027 so far (3,134 games):

| Pick | Right |
| --- | --- |
| Straight win, all games | 67% (always the home team: 54%) |
| Straight win, 80% or surer | 85% |
| Over / under, published line | 74% |
| 3 / 5 / 10-game combination, all won | 58% / 40% / 12% |

This season alone the over picks did worse (64%) and the unders 74%. On 2022-2023 the bookmaker's favourite
was right slightly more often than ours, and our side of the bookmaker's own total was right only about half
the time. So this is not a way to beat bookmaker odds.

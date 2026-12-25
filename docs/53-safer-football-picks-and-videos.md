# Safer football picks, automatic combinations and pick videos

## Safer picks

The model is unchanged; the site publishes a safer version of each pick:

| Model's pick | Published pick |
| --- | --- |
| Straight win | That team to win or draw |
| Draw | Draw, or a win for the likelier team |
| Over 2.5 goals | Over 1.5 goals |
| Under 2.5 goals | Under 3.5 goals |

Both teams to score is unchanged. The safer picks are saved with the prediction
(`safe` in `football_picks`) and settle on their own. The original pick stays in
the record. Unplayed picks saved before this change get the safer version when
the website starts, worked out from the expected goals saved with them. Finished
picks are never rewritten, so Results counts earlier picks separately.

Test on two held-out seasons (2,496 matches, `scripts/football-backtest.js`):

| Pick | Came in |
| --- | --- |
| Straight result | 52.8% |
| Win or draw | 77.7% |
| Over/under 2.5 | 57.1% |
| Over 1.5 / under 3.5 | 79.2% |
| Week's surest 3 / 5 / 10 / 20, all won | 83% / 66% / 29% / 6% |

Safer picks pay lower odds. The test did not include odds for these markets, so
it says nothing about profit.

## Automatic combinations

`football-service.js` publishes the 3, 5, 10 and 20-match lists after a league
refresh, with no approval. Each match contributes its surer safe pick. A new list
of a size is published once every match of the last one has started. After a
restart it waits until every league has answered. Results fill in from the final
scores, checked about every 30 minutes per league.

The owner can delete a list on Football, Combinations
(`POST /admin/football-combinations/delete`). Deleting sets `hidden_at`; the row
stays in the database, and an open list that was deleted is not published again.

## Pick videos

`pick-videos.html` (Owner menu) makes an MP4 in the browser from a day's surest
picks or a combination of up to 10 matches: 1080x1920 for TikTok, Reels and
Shorts, 1920x1080 for YouTube. `web/src/pick-video.js` draws the frames and
`mediabunny` writes the file. It needs Chrome or Edge. The sound is described below.
Club badges come through `GET /public-crest?id=`, which only serves teams in the
loaded fixtures.

## Sound in the pick videos

- A male voice reads each match and pick, and music plays underneath. Both are on by default and can be turned off on the page.
- Everything is made in the browser: nothing is uploaded and there is no monthly cost. The first use of a voice downloads about 60 MB from Hugging Face, which the browser keeps.
- Voices are Piper models (Bryce, Norman, Joe) made from public domain or CC0 recordings. Bryce is the default because a speech checker understood all the team names it was tested on.
- The music is written in code in `web/src/pick-sound.js`, so there is no recording for anyone to claim.
- Each scene lasts as long as its lines, and the pick appears as it is said.
- Sound needs a browser that can write AAC audio: Chrome or Edge on Windows or Mac.

## Thumbnail, title and description

- The Pick videos page also makes a thumbnail (1280x720 for YouTube, 1080x1920 as a cover for vertical videos), a title and a description for the chosen picks.
- The owner chooses which match is on the thumbnail and can change the words before copying them. Nothing is posted automatically.
- The words come from `web/src/pick-post.js`: dates are written out in full, titles stay within YouTube's 100 characters, and every description has the 18+ line.

## The presenter

- A presenter talks in the pick videos and points when each pick appears. It is on by default and can be turned off on the page. He is not a real person: his pictures were made with AI once and are part of the site, so new videos cost nothing.
- The pictures are in `web/src/assets/presenter/`. They line up exactly, so `web/src/pick-presenter.js` lays the mouth and eyes over the body. To change the presenter, every picture has to come from the same base picture.
- `web/src/pick-speech.js` picks one of four mouth shapes from the loudness and pitch of the recorded voice. The preview has no voice yet and uses a fixed pattern.
- With the presenter on, the thumbnail shows him with up to six picks, the club badges and the title. With him off, it is the single-match design.
- YouTube and TikTok ask for realistic AI people to be labelled. The page reminds the owner after a video is made, and the last scene and the description say it too.

## The look of the videos

- The scenes play in a floodlit stadium at night. `web/src/pick-stage.js` draws it from two pictures per shape in `web/src/assets/stadium/` (one sharp, one out of focus) and adds the camera move, a crowd that bobs up and down, camera flashes in the stands, light beams, drifting haze, dust and the sweep of light between scenes. The stadium was made with AI and is not a real ground.
- Everything depends only on the time, so the preview and the saved video match.
- The presenter's pictures are lit to suit the stadium. `surprised.webp` is for the thumbnail and keeps its white outline.

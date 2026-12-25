// The title and description to post with a pick video. Dates are written out in full, because a
// post that says "today" is wrong tomorrow.
const TITLE_LIMIT = 100; // YouTube's limit
const LEAGUE_TAGS = { 'Premier League': 'PremierLeague', 'La Liga': 'LaLiga', Bundesliga: 'Bundesliga', 'Serie A': 'SerieA', 'Ligue 1': 'Ligue1', 'Champions League': 'ChampionsLeague' };
const longDay = value => new Date(value).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = value => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

function dates(matches) {
  const days = matches.map(m => m.kickoff).sort((a, b) => Date.parse(a) - Date.parse(b));
  const first = days[0], last = days[days.length - 1];
  return longDay(first) === longDay(last) ? longDay(first) : `${shortDay(first)} to ${shortDay(last)}`;
}

export function postText({ matches, combination, site, presenter }, lead = 0) {
  const count = matches.length, when = dates(matches), main = matches[lead] || matches[0], others = count - 1;
  const start = combination ? `${count}-match football combination, ${when}` : `Football predictions, ${when}`;
  const withMatch = `${start}: ${main.home} v ${main.away}${others ? ` and ${others} more` : ''}`;
  const leagues = [...new Set(matches.map(m => m.league).filter(Boolean))];
  const zone = new Intl.DateTimeFormat('en-GB', { timeZoneName: 'long' }).formatToParts(new Date(matches[0].kickoff)).find(part => part.type === 'timeZoneName')?.value;
  const opening = combination ? `Our ${count}-match combination for ${when}. Every pick has to win for the combination to win.`
    : count === 1 ? `Our football pick for ${when}.` : `Our ${count} surest football picks for ${when}.`;
  return {
    title: withMatch.length <= TITLE_LIMIT ? withMatch : start,
    description: [
      `${opening} The percentage is the chance we give each pick.`,
      matches.map((m, i) => `${i + 1}. ${m.home} v ${m.away}: ${m.pick} (${Math.round(m.probability)}%)\n${[m.league, m.when].filter(Boolean).join(', ')}`).join('\n\n'),
      zone && `Kick-off times are in ${zone}.`,
      `See every pick and result, wins and losses: https://${site}/football.html`,
      '18+ only. These are estimates, not guarantees. Bet only what you can afford to lose.',
      presenter && 'The presenter in this video is made with AI.',
      ['FootballPredictions', 'FootballTips', ...leagues.map(name => LEAGUE_TAGS[name]).filter(Boolean)].slice(0, 5).map(tag => `#${tag}`).join(' '),
    ].filter(Boolean).join('\n\n'),
  };
}

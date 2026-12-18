// Turns raw API-Football files (data/raw) into the compact dataset the site loads (site/players.json).
// One row per player per season: league stats summed across clubs if the player moved mid-season.
// Usage: node pipeline/build.js
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const LEAGUES = { 39: 'Premier League', 140: 'La Liga', 135: 'Serie A', 78: 'Bundesliga', 61: 'Ligue 1' };
const POS = { Goalkeeper: 'GK', Defender: 'DEF', Midfielder: 'MID', Attacker: 'ATT' };
const MIN_MINUTES = 270; // keep anyone with 3 full games; the site applies its own reliability threshold

const n = v => (typeof v === 'number' && isFinite(v) ? v : 0);
// Raw counting stats kept per player-season. Order matters: it is the column order in players.json.
// passes.accuracy is left out on purpose: the API's value is inconsistent (often null, or a count, not a %).
const COLS = ['min', 'apps', 'starts', 'goals', 'pens', 'assists', 'shots', 'sot', 'keyp', 'passes', 'tkl', 'blocks', 'int',
  'duels', 'duelsWon', 'drbAtt', 'drbWon', 'drbPast', 'foulsC', 'foulsD', 'yellow', 'red', 'saves', 'conceded', 'penSaved', 'ratingMin'];

function rowFrom(s) {
  const min = n(s.games.minutes), rating = parseFloat(s.games.rating);
  return {
    min, apps: n(s.games.appearences), starts: n(s.games.lineups),
    goals: n(s.goals.total), pens: n(s.penalty.scored), assists: n(s.goals.assists),
    shots: n(s.shots.total), sot: n(s.shots.on), keyp: n(s.passes.key), passes: n(s.passes.total),
    tkl: n(s.tackles.total), blocks: n(s.tackles.blocks), int: n(s.tackles.interceptions),
    duels: n(s.duels.total), duelsWon: n(s.duels.won),
    drbAtt: n(s.dribbles.attempts), drbWon: n(s.dribbles.success), drbPast: n(s.dribbles.past),
    foulsC: n(s.fouls.committed), foulsD: n(s.fouls.drawn), yellow: n(s.cards.yellow), red: n(s.cards.red) + n(s.cards.yellowred),
    saves: n(s.goals.saves), conceded: n(s.goals.conceded), penSaved: n(s.penalty.saved),
    ratingMin: isFinite(rating) ? rating * min : 0, // minutes-weighted, averaged at the end
  };
}

// API-Football repeats a player's season stats under the club he joined AFTER the season
// (e.g. Kepa 2024-25 shows under Bournemouth and Arsenal). A copy has the same rating and
// near-identical minutes, and its substitutes fields are empty; the real entry has them filled.
const isReal = s => !!s.substitutes && (s.substitutes.bench !== null || s.substitutes.out !== null);
const sameStats = (a, b) => a.games.rating === b.games.rating &&
  Math.abs(n(a.games.minutes) - n(b.games.minutes)) <= Math.max(5, 0.01 * n(a.games.minutes));
function dedupe(list) {
  const keep = [];
  for (const s of list.slice().sort((a, b) => isReal(b) - isReal(a) || n(b.games.minutes) - n(a.games.minutes))) {
    if (!keep.some(k => sameStats(k, s))) keep.push(s);
  }
  return keep;
}

// responses: [{ season, response: [...] }] -> rows for players.json
function buildRows(responses) {
  const entries = new Map(); // playerId|season -> { player, season, list: [statistics] }
  for (const { season, response } of responses) {
    for (const { player, statistics } of response || []) {
      for (const s of statistics) {
        if (!LEAGUES[s.league.id] || +s.league.season !== +season || !n(s.games.minutes)) continue;
        const key = player.id + '|' + season;
        if (!entries.has(key)) entries.set(key, { player, season: +season, list: [] });
        const e = entries.get(key);
        if (!e.list.some(x => x.team.id === s.team.id && x.league.id === s.league.id)) e.list.push(s);
      }
    }
  }
  let ghosts = 0;
  const rows = [];
  for (const { player, season, list } of entries.values()) {
    const keep = dedupe(list);
    ghosts += list.length - keep.length;
    const stats = Object.fromEntries(COLS.map(c => [c, 0])), pos = {}, clubs = [];
    for (const s of keep) {
      const r = rowFrom(s);
      clubs.push({ club: s.team.name, league: LEAGUES[s.league.id], min: r.min });
      for (const c of COLS) stats[c] += r[c];
      pos[s.games.position] = (pos[s.games.position] || 0) + r.min;
    }
    if (stats.min < MIN_MINUTES) continue;
    const p = POS[Object.entries(pos).sort((a, b) => b[1] - a[1])[0][0]];
    if (!p) continue;
    clubs.sort((a, b) => b.min - a.min);
    stats.ratingMin = Math.round(stats.ratingMin / stats.min * 100) / 100; // becomes average rating
    rows.push([player.id, player.name, [player.firstname, player.lastname].filter(Boolean).join(' '), player.age, player.nationality,
      season, p, clubs[0].club, clubs[0].league, clubs.slice(1).map(c => c.club).join(', '), ...COLS.map(c => stats[c])]);
  }
  rows.sort((a, b) => b[5] - a[5] || a[1].localeCompare(b[1]));
  return { rows, ghosts };
}

const COLUMNS = ['id', 'name', 'fullName', 'age', 'nationality', 'season', 'pos', 'club', 'league', 'otherClubs',
  ...COLS.map(c => c === 'ratingMin' ? 'rating' : c)];

function main() {
  const RAW = process.env.RAW_DIR || path.join(ROOT, 'data', 'raw');
  const OUT = process.env.OUT_FILE || path.join(ROOT, 'site', 'players.json');
  const files = fs.existsSync(RAW) ? fs.readdirSync(RAW).filter(f => /^players_\d+_\d+_t\d+_(p|id)\d+\.json$/.test(f)) : [];
  const responses = files.map(f => ({ season: +f.split('_')[2], response: JSON.parse(fs.readFileSync(path.join(RAW, f))).response }));
  const { rows, ghosts } = buildRows(responses);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ source: 'API-Football (free plan)', built: new Date().toISOString().slice(0, 10), columns: COLUMNS, rows }));
  const count = {};
  rows.forEach(r => { const k = `${r[5]}-${String(r[5] + 1).slice(2)} ${r[8]}`; count[k] = (count[k] || 0) + 1; });
  console.log(`Removed ${ghosts} duplicate entries copied under a player's later club.`);
  console.log(`${files.length} raw files -> ${rows.length} player-seasons with ${MIN_MINUTES}+ minutes -> ${path.relative(ROOT, OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`);
  console.log(Object.entries(count).sort().map(([k, v]) => `  ${k}: ${v}`).join('\n'));
}

module.exports = { buildRows, dedupe, COLUMNS };
if (require.main === module) main();

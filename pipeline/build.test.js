// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildRows, COLUMNS } = require('./build');

const stat = (teamId, team, leagueId, minutes, { rating = '7.1', subs = { in: 0, out: 3, bench: 1 }, goals = 2 } = {}) => ({
  team: { id: teamId, name: team }, league: { id: leagueId, season: 2024 },
  games: { appearences: 30, lineups: 30, minutes, position: 'Midfielder', rating },
  substitutes: subs, shots: { total: 20, on: 8 }, goals: { total: goals, conceded: 0, assists: 1, saves: null },
  passes: { total: 900, key: 20, accuracy: null }, tackles: { total: 40, blocks: 5, interceptions: 15 },
  duels: { total: 200, won: 110 }, dribbles: { attempts: 30, success: 15, past: 10 },
  fouls: { drawn: 20, committed: 25 }, cards: { yellow: 4, yellowred: 0, red: 0 },
  penalty: { won: 0, commited: 0, scored: 0, missed: 0, saved: null },
});
const player = (id, name) => ({ id, name, firstname: name, lastname: 'Test', age: 25, nationality: 'Spain' });
const col = (row, k) => row[COLUMNS.indexOf(k)];

test('drops a ghost copy filed under the club a player joined after the season', () => {
  const real = stat(35, 'Bournemouth', 39, 2790);
  const ghost = stat(42, 'Arsenal', 39, 2790, { subs: { in: 1, out: null, bench: null } });
  const { rows, ghosts } = buildRows([{ season: 2024, response: [{ player: player(1, 'Kepa'), statistics: [ghost, real] }] }]);
  assert.equal(ghosts, 1);
  assert.equal(col(rows[0], 'club'), 'Bournemouth');
  assert.equal(col(rows[0], 'min'), 2790);
});

test('keeps and sums a genuine mid-season transfer', () => {
  const a = stat(49, 'Chelsea', 39, 400, { rating: '6.8', goals: 0 });
  const b = stat(52, 'Crystal Palace', 39, 1200, { rating: '7.0', goals: 1 });
  const { rows, ghosts } = buildRows([{ season: 2024, response: [{ player: player(2, 'B. Chilwell'), statistics: [a, b] }] }]);
  assert.equal(ghosts, 0);
  assert.equal(col(rows[0], 'min'), 1600);
  assert.equal(col(rows[0], 'club'), 'Crystal Palace');
  assert.equal(col(rows[0], 'otherClubs'), 'Chelsea');
});

test('does not double count the same club found in two files', () => {
  const s = stat(40, 'Liverpool', 39, 3000);
  const r = { player: player(3, 'M. Salah'), statistics: [s] };
  const { rows } = buildRows([{ season: 2024, response: [r] }, { season: 2024, response: [r] }]);
  assert.equal(rows.length, 1);
  assert.equal(col(rows[0], 'min'), 3000);
});

test('ignores non top-5 leagues and players under the minutes threshold', () => {
  const cup = stat(40, 'Liverpool', 2, 900);          // Champions League
  const short = stat(40, 'Liverpool', 39, 120);
  const { rows } = buildRows([{ season: 2024, response: [
    { player: player(4, 'Cup Only'), statistics: [cup] },
    { player: player(5, 'Few Minutes'), statistics: [short] }] }]);
  assert.equal(rows.length, 0);
});

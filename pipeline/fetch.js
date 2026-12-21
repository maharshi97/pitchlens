// PitchLens raw loader for API-Football.
// Free plan limits: 100 requests/day, ~10/minute, seasons 2022-2024, and page <= 3 per query.
// Because of the page cap it loads club by club: /teams per league-season, then /players per team.
// Clubs listing more than 60 players get a top-up for the newest season: the club's squad list,
// then one lookup per squad player not already saved.
// Resumable: files already saved in data/raw are skipped, so run it daily until it reports "Complete".
// Usage: node pipeline/fetch.js            (uses today's remaining quota, keeps a reserve of 2)
//        node pipeline/fetch.js --max 20   (stop after 20 requests)
// Config: API_FOOTBALL_KEY (required) and API_FOOTBALL_URL from the environment or a local .env file.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const RAW = process.env.RAW_DIR || path.join(ROOT, 'data', 'raw');
const LEAGUES = { 39: 'Premier League', 140: 'La Liga', 135: 'Serie A', 78: 'Bundesliga', 61: 'Ligue 1' };
const SEASONS = [2024, 2023, 2022]; // newest first: 2024 = 2024-25
const TOPUP_SEASONS = [2024];       // squad lists are current squads, so only useful for the latest season
const MAX_PAGE = 3;                 // free plan cap
const GAP_MS = 7000;                // stays under 10 requests/minute
const RESERVE = 2;
const API_HOST = 'v3.football.api-sports.io';

function loadEnv() {
  const f = path.join(ROOT, '.env');
  if (fs.existsSync(f)) {
    for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  }
  if (!process.env.API_FOOTBALL_KEY) throw new Error('API_FOOTBALL_KEY is not set (environment or .env)');
  const host = (process.env.API_FOOTBALL_URL || API_HOST).replace(/^https?:\/\//, '').replace(/\/$/, '');
  // Only ever send the key to the real API host, whatever the config says.
  if (host !== API_HOST) throw new Error(`API_FOOTBALL_URL must be ${API_HOST}`);
  return 'https://' + API_HOST;
}

// IDs taken from saved responses go into request URLs and file names: accept positive integers only.
const toId = v => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`Unexpected id in API data: ${JSON.stringify(v)}`);
  return n;
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const read = f => JSON.parse(fs.readFileSync(f));
const hasErrors = j => j.errors && (Array.isArray(j.errors) ? j.errors.length : Object.keys(j.errors).length);

async function main() {
  const base = loadEnv();
  const headers = { 'x-apisports-key': process.env.API_FOOTBALL_KEY };
  const maxArg = process.argv.indexOf('--max');
  const budget = maxArg > 0 ? +process.argv[maxArg + 1] : Infinity;
  fs.mkdirSync(RAW, { recursive: true });

  let used = 0, left = 0, stopped = null;
  const call = async url => {
    if (used >= left || used >= budget) throw { pause: true };
    if (used) await sleep(GAP_MS);
    const r = await fetch(base + url, { headers });
    used++;
    if (!r.ok) throw { api: `HTTP ${r.status}`, url };
    const j = await r.json();
    if (hasErrors(j)) throw { api: j.errors, url };
    return j;
  };
  const cached = async (f, url) => {
    // Read first and fall back to the API, instead of check-then-read (no race window).
    try { return read(f); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const j = await call(url);
    fs.writeFileSync(f, JSON.stringify(j));
    return j;
  };

  // /status does not count against the daily quota.
  const st = await (await fetch(base + '/status', { headers })).json();
  const q = st.response && st.response.requests;
  if (!q) throw new Error('Could not read quota: ' + JSON.stringify(st.errors));
  left = q.limit_day - q.current - RESERVE;
  console.log(`Plan ${st.response.subscription.plan}: ${q.current}/${q.limit_day} used today, will use up to ${Math.max(0, Math.min(left, budget))}.`);

  let clubSeasons = 0, toppedUp = 0;
  try {
    for (const s of SEASONS) for (const lg of Object.keys(LEAGUES)) {
      const tag = `${LEAGUES[lg]} ${s}-${String(s + 1).slice(2)}`;
      const teams = (await cached(path.join(RAW, `teams_${lg}_${s}.json`), `/teams?league=${lg}&season=${s}`)).response;
      for (const { team: t } of teams) {
        const team = { id: toId(t.id), name: String(t.name) };
        let total = 1;
        const seen = new Set();
        for (let p = 1; p <= Math.min(total, MAX_PAGE); p++) {
          const j = await cached(path.join(RAW, `players_${lg}_${s}_t${team.id}_p${p}.json`), `/players?team=${team.id}&league=${lg}&season=${s}&page=${p}`);
          total = j.paging.total;
          j.response.forEach(x => seen.add(x.player.id));
        }
        if (total > MAX_PAGE && TOPUP_SEASONS.includes(s)) {
          const squad = await cached(path.join(RAW, `squad_${team.id}.json`), `/players/squads?team=${team.id}`);
          const missing = (squad.response[0] ? squad.response[0].players : []).map(x => toId(x.id)).filter(id => !seen.has(id));
          for (const id of missing) await cached(path.join(RAW, `players_${lg}_${s}_t${team.id}_id${id}.json`), `/players?id=${id}&season=${s}`);
          toppedUp++;
        }
        clubSeasons++;
        if (used) console.log(`${tag}: ${team.name} done (${used} requests this run)`);
      }
    }
  } catch (e) {
    if (e.pause) stopped = 'daily quota reached';
    else if (e.api) { stopped = 'API error'; console.error(`API error on ${e.url}: ${JSON.stringify(e.api)}`); }
    else throw e;
  }
  const files = fs.readdirSync(RAW).filter(n => n.startsWith('players_')).length;
  console.log(stopped
    ? `Paused (${stopped}) after ${used} requests: ${files} player files saved so far. The next run continues from here.`
    : `Complete: ${clubSeasons} club-seasons (${toppedUp} topped up from squad lists), ${files} player files saved.`);
  if (stopped === 'API error') process.exitCode = 1;
}

main().catch(e => { console.error(e.message || e); process.exit(1); });

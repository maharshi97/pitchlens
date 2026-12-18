// PitchLens prototype data layer.
// Metric catalog + position guide content are real football knowledge.
// Player rows are SYNTHETIC (fictional names/clubs, generated stats) until the free-data ETL is wired in.
// The ETL should later emit the same shape: PLAYERS = [{id,name,club,league,age,pos,seasons:{[season]:{min,v:{metricId:value}}}}]

window.PL = (() => {
  // id: [name, short radar label, unit, lowerIsBetter, definition]
  const M = {
    gp: ['Goals prevented', 'Goals prev.', '/90', 0, 'Post-shot xG faced minus goals conceded, per 90. Positive means saving more than an average keeper would from the same shots.'],
    save_pct: ['Save %', 'Save %', '%', 0, 'Share of shots on target saved. Easy to read but ignores shot quality.'],
    cross_stop: ['Crosses stopped %', 'Crosses stop.', '%', 0, 'Share of crosses into the box the keeper claims or punches.'],
    sweep: ['Sweeper actions', 'Sweeping', '/90', 0, 'Defensive actions outside the penalty area, per 90.'],
    def_dist: ['Avg. action distance', 'Action dist.', 'm', 0, 'Average distance from goal of the keeper’s defensive actions. Higher means the keeper defends space behind a high line.'],
    pass_cmp: ['Pass completion %', 'Pass %', '%', 0, 'Completed passes divided by attempted passes.'],
    launch_pct: ['Launch %', 'Launch %', '%', 1, 'Share of passes longer than 40m. Lower means more short build-up from the back.'],
    prog_pass: ['Progressive passes', 'Prog. passes', '/90', 0, 'Passes that move the ball at least 10m towards goal, or into the box, per 90.'],
    err: ['Errors leading to shot', 'Errors', '/90', 1, 'Mistakes that directly give the opponent a shot, per 90.'],
    padj_ti: ['Tackles + interceptions (PAdj)', 'Tkl+Int PAdj', '/90', 0, 'Tackles plus interceptions per 90, adjusted for how much the opponent had the ball. Removes the bias of playing for a team that rarely has possession.'],
    aerial_pct: ['Aerial duels won %', 'Aerial %', '%', 0, 'Share of headed duels won.'],
    drib_stop: ['Dribblers stopped %', '1v1 stop %', '%', 0, 'Share of opponent take-ons faced that ended with a tackle.'],
    blocks: ['Blocks', 'Blocks', '/90', 0, 'Shots and passes blocked, per 90.'],
    clear: ['Clearances', 'Clearances', '/90', 0, 'Balls cleared away from danger, per 90.'],
    prog_carry: ['Progressive carries', 'Prog. carries', '/90', 0, 'Carries that move the ball at least 10m towards goal, per 90.'],
    long_cmp: ['Long pass completion %', 'Long pass %', '%', 0, 'Completion rate of passes over 30m.'],
    final3: ['Passes into final third', 'Final-third passes', '/90', 0, 'Completed passes that enter the attacking third, per 90.'],
    xa: ['Expected assists (xA)', 'xA', '/90', 0, 'Chance quality of the passes a player makes, summed per 90. Unlike assists, it ignores whether the team-mate scored.'],
    cross_box: ['Crosses into box', 'Crosses in box', '/90', 0, 'Completed crosses into the penalty area, per 90.'],
    sca: ['Shot-creating actions', 'SCA', '/90', 0, 'The two actions (passes, carries, fouls won) directly before a shot, per 90.'],
    takeons: ['Successful take-ons', 'Take-ons', '/90', 0, 'Dribbles past an opponent, per 90.'],
    recov: ['Ball recoveries', 'Recoveries', '/90', 0, 'Times the player wins back a loose ball, per 90.'],
    interc: ['Interceptions', 'Interceptions', '/90', 0, 'Opponent passes read and cut out, per 90.'],
    tkl_won: ['Tackles won', 'Tackles won', '/90', 0, 'Tackles where the player’s team wins the ball, per 90.'],
    duel_pct: ['Ground duels won %', 'Duel %', '%', 0, 'Share of ground duels won.'],
    switches: ['Switches of play', 'Switches', '/90', 0, 'Passes that travel 40m+ across the width of the pitch, per 90.'],
    press_ret: ['Retention under pressure %', 'Press resist.', '%', 0, 'Share of possessions under pressure kept, by a completed pass or carry.'],
    drib_past: ['Times dribbled past', 'Dribbled past', '/90', 1, 'Times an opponent dribbles past the player, per 90.'],
    fouls: ['Fouls committed', 'Fouls', '/90', 1, 'Fouls committed, per 90.'],
    npxg: ['Non-penalty xG', 'npxG', '/90', 0, 'Quality of shots taken, excluding penalties, per 90. The best single predictor of future goals.'],
    box_touches: ['Touches in box', 'Box touches', '/90', 0, 'Touches in the opponent’s penalty area, per 90.'],
    press: ['Pressing actions', 'Pressures', '/90', 0, 'Times the player closes down an opponent on the ball, per 90.'],
    key_passes: ['Key passes', 'Key passes', '/90', 0, 'Passes directly before a shot, per 90.'],
    passes_box: ['Passes into box', 'Passes in box', '/90', 0, 'Completed passes into the penalty area, per 90.'],
    through: ['Through balls', 'Through balls', '/90', 0, 'Passes played between defenders into space, per 90.'],
    turnovers: ['Turnovers', 'Turnovers', '/90', 1, 'Miscontrols plus times dispossessed, per 90.'],
    takeon_pct: ['Take-on success %', 'Take-on %', '%', 0, 'Share of attempted dribbles that beat the opponent.'],
    carry_box: ['Carries into box', 'Carries in box', '/90', 0, 'Carries that end inside the penalty area, per 90.'],
    att3_rec: ['Attacking-third recoveries', 'High recoveries', '/90', 0, 'Ball recoveries in the attacking third, per 90. A sign of effective pressing.'],
    shots: ['Shots', 'Shots', '/90', 0, 'Non-penalty shots, per 90.'],
    xg_shot: ['xG per shot', 'xG/shot', '', 0, 'Average quality of each shot. High means the player gets into good positions.'],
    g_xg: ['Goals minus xG', 'G−xG', '/90', 0, 'Non-penalty goals minus npxG, per 90. Positive means finishing above expectation, but it swings a lot between seasons.'],
    aerial_won: ['Aerials won', 'Aerials won', '/90', 0, 'Headed duels won, per 90.'],
    prog_recv: ['Progressive passes received', 'Prog. received', '/90', 0, 'Progressive passes received, per 90. Shows movement and how often the team finds the player.'],
  };
  const metric = id => { const a = M[id]; return { id, name: a[0], short: a[1], unit: a[2], low: !!a[3], def: a[4] }; };

  // Position guide. groups: [title, [[metricId, mean, sd], ...]]. roles: [name, description, [key metric ids]]
  const P = [
    { id: 'GK', name: 'Goalkeeper', xy: [[6, 32]],
      demands: 'Stop shots above expectation, command the box, sweep behind a high line and start attacks with short and long passes.',
      groups: [
        ['Shot-stopping', [['gp', 0, 0.12], ['save_pct', 70, 5]]],
        ['Box and sweeping', [['cross_stop', 7.5, 2.5], ['sweep', 0.9, 0.4], ['def_dist', 14, 2.2]]],
        ['Distribution', [['pass_cmp', 78, 8], ['launch_pct', 30, 10], ['prog_pass', 1.0, 0.5]]],
        ['Mistakes', [['err', 0.03, 0.02]]],
      ],
      roles: [
        ['Sweeper keeper', 'Plays high, defends space behind the back line and is a passing option in build-up.', ['sweep', 'def_dist', 'pass_cmp', 'launch_pct', 'prog_pass']],
        ['Shot-stopper', 'Judged mainly on saves, crosses and avoiding errors.', ['gp', 'save_pct', 'cross_stop', 'err']],
      ],
      traps: ['Save % rewards keepers who face lots of easy shots. Goals prevented accounts for how hard each shot was.', 'One season of goals prevented is noisy. Check that both seasons agree.', 'Pass completion depends on team style. A side that builds short gives its keeper easy passes.'] },
    { id: 'CB', name: 'Centre-back', xy: [[20, 22], [20, 42]],
      demands: 'Win duels and defend space behind, then break lines with passes or carries so the team can build from the back.',
      groups: [
        ['Defending', [['padj_ti', 4.2, 1.1], ['aerial_pct', 62, 8], ['drib_stop', 60, 10], ['blocks', 1.3, 0.4], ['clear', 4.5, 1.5]]],
        ['Ball-playing', [['prog_pass', 4.5, 1.8], ['prog_carry', 0.9, 0.5], ['long_cmp', 60, 9], ['final3', 4.0, 1.6], ['pass_cmp', 87, 4]]],
        ['Mistakes', [['err', 0.03, 0.02]]],
      ],
      roles: [
        ['Ball-playing', 'Starts attacks: line-breaking passes, carries into midfield, accurate long balls.', ['prog_pass', 'prog_carry', 'long_cmp', 'final3', 'pass_cmp']],
        ['Stopper', 'Steps out aggressively, wins headers and challenges.', ['aerial_pct', 'padj_ti', 'drib_stop', 'blocks']],
        ['Covering', 'Reads danger, rarely beaten 1v1, rarely makes errors.', ['drib_stop', 'padj_ti', 'err', 'pass_cmp']],
      ],
      traps: ['High clearance numbers usually mean the team defends deep, not that the defender is better.', 'Raw tackles rise when a team rarely has the ball. Use the possession-adjusted (PAdj) number.', 'Aerial % without volume misleads. Winning 4 of 5 headers is not the same as 40 of 50.'] },
    { id: 'FB', name: 'Full-back / wing-back', xy: [[24, 7], [24, 57]],
      demands: 'Give width or step inside to build play, create from wide areas, and still win 1v1s against wingers.',
      groups: [
        ['Attacking', [['xa', 0.11, 0.05], ['cross_box', 0.5, 0.25], ['sca', 2.4, 0.8], ['takeons', 0.7, 0.4]]],
        ['Progression', [['prog_carry', 2.2, 0.9], ['prog_pass', 4.0, 1.4], ['final3', 4.2, 1.5], ['pass_cmp', 81, 5]]],
        ['Defending', [['padj_ti', 4.4, 1.0], ['drib_stop', 55, 10], ['recov', 5.5, 1.3]]],
      ],
      roles: [
        ['Overlapping', 'Runs outside the winger to cross and create.', ['cross_box', 'xa', 'takeons', 'prog_carry', 'sca']],
        ['Inverted', 'Steps into midfield in possession and helps build play.', ['prog_pass', 'final3', 'pass_cmp', 'recov']],
        ['Defensive', 'Stays home and shuts down the opposition winger.', ['drib_stop', 'padj_ti', 'recov']],
      ],
      traps: ['Inverted full-backs post low crossing numbers by design. Don’t judge them with an overlapping template.', 'A team that defends deep inflates its full-backs’ defensive numbers.', 'xA beats assists for full-backs: assists depend on who is finishing the crosses.'] },
    { id: 'DM', name: 'Defensive midfielder', xy: [[36, 32]],
      demands: 'Screen the back line, win the ball back, and keep possession under pressure so the team can play through midfield.',
      groups: [
        ['Ball-winning', [['interc', 1.4, 0.5], ['tkl_won', 1.6, 0.6], ['recov', 7.0, 1.4], ['duel_pct', 56, 7]]],
        ['Distribution', [['pass_cmp', 88, 4], ['prog_pass', 6.0, 2.0], ['switches', 0.6, 0.35]]],
        ['Press resistance', [['press_ret', 88, 4]]],
        ['Discipline', [['drib_past', 0.9, 0.35], ['fouls', 1.4, 0.5]]],
      ],
      roles: [
        ['Anchor', 'Holds position, intercepts and keeps it simple.', ['interc', 'recov', 'drib_past', 'pass_cmp']],
        ['Deep-lying playmaker', 'Dictates tempo from deep with progressive and switching passes.', ['prog_pass', 'switches', 'press_ret', 'pass_cmp']],
        ['Ball-winner', 'Hunts the ball and wins duels all over midfield.', ['tkl_won', 'duel_pct', 'recov', 'interc']],
      ],
      traps: ['High pass completion can just mean safe sideways passing. Read it next to progressive passes.', 'Lots of tackles can mean the player is often out of position. Check interceptions and times dribbled past as well.'] },
    { id: 'CM', name: 'Central midfielder', xy: [[48, 20], [48, 44]],
      demands: 'Connect defence and attack: move the ball forward, arrive in the box, and cover ground with and without the ball.',
      groups: [
        ['Progression', [['prog_pass', 5.2, 1.7], ['prog_carry', 1.8, 0.8], ['final3', 5.5, 1.8], ['pass_cmp', 86, 4]]],
        ['Creation', [['xa', 0.1, 0.05], ['sca', 2.8, 0.9]]],
        ['Goal threat', [['npxg', 0.1, 0.06], ['box_touches', 1.6, 0.9]]],
        ['Work rate', [['recov', 5.8, 1.3], ['press', 14, 3.5]]],
      ],
      roles: [
        ['Box-to-box', 'Covers both boxes: carries forward, arrives late, presses and recovers.', ['prog_carry', 'npxg', 'box_touches', 'recov', 'press']],
        ['Advanced 8', 'Plays in the half-spaces and creates chances.', ['xa', 'sca', 'final3', 'npxg']],
        ['Progressor', 'Moves the ball forward by passing and carrying.', ['prog_pass', 'prog_carry', 'final3', 'pass_cmp']],
      ],
      traps: ['Box-to-box players rarely top a single metric. Judge the width of the radar shape, not just its peaks.', 'Pressing numbers depend on the coach’s system. Compare players from teams that press a similar amount.'] },
    { id: 'AM', name: 'Attacking midfielder', xy: [[62, 32]],
      demands: 'Find space between the lines and turn possession into chances: final passes, through balls and shots.',
      groups: [
        ['Creation', [['xa', 0.2, 0.07], ['key_passes', 2.0, 0.6], ['sca', 4.2, 1.0], ['passes_box', 1.8, 0.7], ['through', 0.35, 0.2]]],
        ['Goal threat', [['npxg', 0.22, 0.09], ['box_touches', 3.5, 1.3]]],
        ['Ball carrying', [['takeons', 1.4, 0.7]]],
        ['Ball security', [['turnovers', 3.6, 1.0]]],
      ],
      roles: [
        ['Classic 10', 'The creator: final passes and through balls.', ['xa', 'key_passes', 'through', 'passes_box']],
        ['Shadow striker', 'Arrives in the box to shoot.', ['npxg', 'box_touches', 'sca', 'takeons']],
      ],
      traps: ['Key passes count a hopeful 30-yard shot the same as an open goal. Prefer xA.', 'Every creative player loses the ball a lot. Compare turnovers only against other creators.'] },
    { id: 'W', name: 'Winger', xy: [[72, 8], [72, 56]],
      demands: 'Beat full-backs 1v1, carry into the box, score or create, and press the opposition’s first pass.',
      groups: [
        ['Output', [['npxg', 0.25, 0.1], ['xa', 0.17, 0.07]]],
        ['Carrying and 1v1', [['takeons', 2.0, 0.9], ['takeon_pct', 45, 9], ['prog_carry', 4.0, 1.4], ['carry_box', 1.3, 0.6]]],
        ['Chance involvement', [['box_touches', 4.5, 1.5], ['sca', 4.0, 1.0], ['cross_box', 0.6, 0.35]]],
        ['Pressing', [['att3_rec', 1.1, 0.4]]],
      ],
      roles: [
        ['Inside forward', 'Cuts inside onto the stronger foot to shoot.', ['npxg', 'box_touches', 'carry_box', 'takeons']],
        ['Traditional winger', 'Holds the touchline, beats the full-back and delivers.', ['xa', 'cross_box', 'sca', 'takeons', 'takeon_pct']],
      ],
      traps: ['Take-on success % favours players who rarely try. Always read it with volume (successful take-ons).', 'Over one season, npxG + xA tells you more than goals + assists.'] },
    { id: 'ST', name: 'Striker', xy: [[86, 32]],
      demands: 'Get high-quality shots, link play with back-to-goal work, and lead the press.',
      groups: [
        ['Shooting', [['npxg', 0.42, 0.13], ['shots', 2.8, 0.8], ['xg_shot', 0.14, 0.03], ['g_xg', 0, 0.08]]],
        ['Box presence', [['box_touches', 5.5, 1.5], ['aerial_won', 2.0, 1.3]]],
        ['Link-up', [['prog_recv', 7.0, 2.5], ['xa', 0.1, 0.05]]],
        ['Pressing', [['att3_rec', 0.9, 0.35]]],
      ],
      roles: [
        ['Poacher', 'Lives in the box and gets high-quality chances.', ['npxg', 'xg_shot', 'box_touches', 'g_xg']],
        ['Target forward', 'Wins headers, holds the ball up and brings others in.', ['aerial_won', 'prog_recv', 'xa', 'box_touches']],
        ['Pressing forward', 'Leads the press and runs in behind.', ['att3_rec', 'npxg', 'prog_recv', 'shots']],
      ],
      traps: ['Goals minus xG swings a lot from season to season. npxG predicts future goals better.', 'Penalties inflate goal totals. Always use non-penalty numbers.'] },
  ];
  P.forEach(p => { p.metrics = p.groups.flatMap(g => g[1].map(x => x[0])); });

  const SEASONS = [
    { id: '2025-26', label: '2025-26 (full season)', minMin: 900, mins: [700, 3300] },
    { id: '2026-27', label: '2026-27 (so far)', minMin: 450, mins: [250, 1500] },
  ];
  const LEAGUES = {
    'Premier League': ['Northbridge FC', 'Harrowgate United', 'Kestrel Town', 'Ashford Rovers'],
    'La Liga': ['CD Montserra', 'Real Valdoria', 'UD Costablanca', 'Atlético Serrano'],
    'Serie A': ['AC Vellara', 'US Montebruno', 'FC Lagoverde', 'SS Arcadia'],
    'Bundesliga': ['FC Rheinwald', 'SV Eichenburg', 'VfB Kalten', 'Borussia Lindau'],
    'Ligue 1': ['AS Montclair', 'FC Rivebelle', 'OGC Valmont', 'Stade Lorient-Sud'],
  };
  const FIRST = ['Mateo', 'Lukas', 'Ethan', 'Joao', 'Kenji', 'Amadou', 'Luca', 'Nils', 'Rafael', 'Theo', 'Idris', 'Marco', 'Dani', 'Emil', 'Kofi', 'Yanis', 'Oskar', 'Tiago', 'Samir', 'Jonas', 'Hugo', 'Arda', 'Milan', 'Bruno', 'Felix', 'Iker', 'Jules', 'Noah', 'Adrian', 'Zeki', 'Pablo', 'Elias', 'Malik', 'Sven', 'Andrea', 'Ilyas', 'Rui', 'Leon', 'Ousmane', 'Callum'];
  const LAST = ['Ferreira', 'Brandt', 'Okafor', 'Lindqvist', 'Moreau', 'Castell', 'Varga', 'Hollis', 'Benali', 'Kruger', 'Santoro', 'Diallo', 'Whitmore', 'Pereira', 'Novak', 'Aksoy', 'Delacroix', 'Mensah', 'Rossetti', 'Jensen', 'Albrecht', 'Quintero', 'Marchetti', 'Haddad', 'Sorensen', 'Ibarra', 'Collard', 'Asante', 'Bellamy', 'Vidal', 'Tanaka', 'Krasniqi', 'Ortega', 'Fontaine', 'Baptiste', 'Galli', 'Hartmann', 'Nwosu', 'Esposito', 'Larsen'];

  // Deterministic RNG so every visit shows the same sample players.
  let s = 20261218;
  const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const norm = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const NOISY = ['g_xg', 'gp', 'save_pct', 'err'];

  const used = new Set(), PLAYERS = [];
  const leagueNames = Object.keys(LEAGUES);
  P.forEach(p => {
    for (let i = 0; i < 36; i++) {
      let name; do { name = pick(FIRST) + ' ' + pick(LAST); } while (used.has(name)); used.add(name);
      const league = leagueNames[i % 5];
      const role = p.roles[Math.floor(rnd() * p.roles.length)];
      const q = norm() * 0.6;
      const z1 = {}, seasons = {};
      p.groups.forEach(g => g[1].forEach(([id]) => { z1[id] = q * 0.6 + (role[2].includes(id) ? 0.9 : 0) + norm() * 0.75; }));
      SEASONS.forEach((se, k) => {
        const v = {};
        p.groups.forEach(g => g[1].forEach(([id, mean, sd]) => {
          const z = k === 0 ? z1[id] : z1[id] + norm() * (NOISY.includes(id) ? 0.9 : 0.4);
          let x = M[id][3] ? mean - z * sd : mean + z * sd;
          if (M[id][2] === '%') x = Math.min(99, Math.max(5, x));
          else if (id !== 'gp' && id !== 'g_xg') x = Math.max(0, x);
          v[id] = x;
        }));
        seasons[se.id] = { min: Math.round(se.mins[0] + rnd() * (se.mins[1] - se.mins[0])), v };
      });
      PLAYERS.push({ id: p.id + i, name, pos: p.id, league, club: pick(LEAGUES[league]), age: 18 + Math.floor(rnd() * 17), seasons });
    }
  });

  return { M, metric, P, SEASONS, PLAYERS };
})();

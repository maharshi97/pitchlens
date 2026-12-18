{
const { R, G, M, P, HAVE } = window.PL;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const grpOf = id => G.find(g => g.id === id);
const posOf = id => P.find(p => p.id === id);
const metricsOf = g => g.groups.flatMap(x => x[1]);
const seasonLabel = s => `${s}-${String(s + 1).slice(2)}`;
const VIEWS = ['compare', 'positions', 'explore', 'glossary'];
const MAX = 10, POOL_MIN = 900;

let st = { grp: 'MID', role: 0, season: null, sel: [], focus: [null, null, null], sort: 'fit', show: 'pct', x: '', y: '', guide: 'CM', q: '' };
let ALL = [], SEASONS = [], BYKEY = new Map(), META = null;

// ---------- data ----------
function load(json) {
  const c = json.columns;
  ALL = json.rows.map(r => {
    const o = {};
    c.forEach((k, i) => { o[k] = r[i]; });
    o.v = {};
    for (const [id, m] of Object.entries(R)) { const x = m[5](o); o.v[id] = x === null || !isFinite(x) ? null : x; }
    return o;
  });
  ALL.forEach(o => BYKEY.set(o.id + '|' + o.season, o));
  SEASONS = [...new Set(ALL.map(o => o.season))].sort((a, b) => b - a);
  META = json;
}
const player = id => BYKEY.get(id + '|' + st.season);

const cache = {};
function stats(grp, season) {
  const k = grp + season;
  if (cache[k]) return cache[k];
  const all = ALL.filter(o => o.pos === grp && o.season === season);
  const pool = all.filter(o => o.min >= POOL_MIN);
  const sorted = {}, mu = {}, sd = {};
  metricsOf(grpOf(grp)).forEach(id => {
    const vals = pool.map(o => o.v[id]).filter(v => v !== null).sort((a, b) => a - b);
    sorted[id] = vals;
    mu[id] = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
    sd[id] = Math.sqrt(vals.reduce((a, b) => a + (b - mu[id]) ** 2, 0) / (vals.length || 1)) || 1;
  });
  const pct = (o, id) => {
    const v = o.v[id], a = sorted[id];
    if (v === null || !a.length) return null;
    let lo = 0, eq = 0;
    for (const x of a) { if (x < v) lo++; else if (x === v) eq++; }
    const r = Math.round((lo + eq / 2) / a.length * 100);
    return Math.max(0, Math.min(100, R[id][3] ? 100 - r : r));
  };
  const z = (o, id) => o.v[id] === null ? 0 : (o.v[id] - mu[id]) / sd[id] * (R[id][3] ? -1 : 1);
  return cache[k] = { all, pool, pct, z };
}
const fmt = (id, v) => v === null || v === undefined ? '–' : R[id][2] === '%' ? v.toFixed(1) + '%' : v.toFixed(2);
const ord = n => n === null ? 'not enough data' : n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th') + ' percentile';
const roleKeys = () => grpOf(st.grp).roles[st.role][2];
function fit(o) {
  const S = stats(st.grp, st.season), keys = roleKeys();
  let w = 0, t = 0;
  metricsOf(grpOf(st.grp)).forEach(id => { const p = S.pct(o, id); if (p === null) return; const k = keys.includes(id) ? 3 : 1; w += k; t += k * p; });
  return w ? Math.round(t / w) : 0;
}
function similar(o, n = 5) {
  const S = stats(st.grp, st.season), ms = metricsOf(grpOf(st.grp));
  const vec = x => ms.map(id => S.z(x, id));
  const a = vec(o), na = Math.hypot(...a) || 1;
  return S.pool.filter(x => x !== o)
    .map(x => { const b = vec(x); return [x, a.reduce((s, v, i) => s + v * b[i], 0) / (na * (Math.hypot(...b) || 1))]; })
    .sort((p, q) => q[1] - p[1]).slice(0, n);
}
const topByFit = n => stats(st.grp, st.season).pool.map(o => [o, fit(o)]).sort((a, b) => b[1] - a[1]).slice(0, n).map(r => r[0].id);
function resetSel(n) { st.sel = topByFit(n); st.focus = [st.sel[0] ?? null, st.sel[1] ?? null, null]; }
const present = () => st.sel.map(player).filter(Boolean);
const fIdx = id => st.focus.indexOf(id);
const colorOf = id => fIdx(id) >= 0 ? `var(--s${fIdx(id)})` : 'var(--dot)';
const say = t => { $('c-msg').textContent = t; };
const clubLine = o => esc(o.club) + (o.otherClubs ? ' (also ' + esc(o.otherClubs) + ')' : '') + ' · ' + esc(o.league);

// ---------- selection ----------
function addPlayer(id) {
  if (st.sel.includes(id)) return 'dup';
  if (st.sel.length >= MAX) return 'full';
  st.sel.push(id);
  if (!st.focus.some(x => x !== null)) st.focus[0] = id;
  return 'ok';
}
function removePlayer(id) { st.sel = st.sel.filter(x => x !== id); const i = fIdx(id); if (i >= 0) st.focus[i] = null; }
function toggleFocus(id) {
  const i = fIdx(id);
  if (i >= 0) { st.focus[i] = null; return true; }
  const f = st.focus.indexOf(null);
  if (f < 0) return false;
  st.focus[f] = id; return true;
}

// ---------- tooltip ----------
const tip = $('tip');
document.addEventListener('pointerover', e => {
  const t = e.target.closest?.('[data-tip]');
  if (!t) { tip.style.display = 'none'; return; }
  tip.textContent = t.getAttribute('data-tip');
  tip.style.display = 'block';
  const r = t.getBoundingClientRect();
  const x = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2));
  const y = r.top - tip.offsetHeight - 8 < 8 ? r.bottom + 8 : r.top - tip.offsetHeight - 8;
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
});
document.addEventListener('scroll', () => { tip.style.display = 'none'; }, true);

// ---------- shared controls ----------
const chips = cur => G.map(g => `<button class="chip" data-grp="${g.id}" aria-pressed="${g.id === cur}">${esc(g.name)}</button>`).join('');
const seasonOpts = () => SEASONS.map(s => `<option value="${s}"${s === st.season ? ' selected' : ''}>${seasonLabel(s)}</option>`).join('');
function setGrp(id) {
  if (id === st.grp) return;
  st.grp = id; st.role = 0; st.x = ''; st.y = ''; st.sort = 'fit';
  resetSel(6); say('');
  render();
}
function coverage() {
  const by = {};
  ALL.forEach(o => { const k = seasonLabel(o.season); (by[k] ||= {})[o.league] = (by[k][o.league] || 0) + 1; });
  return Object.entries(by).map(([s, l]) => `${s}: ` + Object.entries(l).map(([n, c]) => `${esc(n)} (${c})`).join(', ')).join(' · ');
}

// ---------- compare ----------
function renderCompare() {
  const g = grpOf(st.grp), S = stats(st.grp, st.season), keys = roleKeys(), pl = present(), ms = metricsOf(g);
  $('c-chips').innerHTML = chips(st.grp);
  $('c-role').innerHTML = g.roles.map((r, i) => `<option value="${i}"${i === st.role ? ' selected' : ''}>${esc(r[0])}</option>`).join('');
  $('c-season').innerHTML = seasonOpts();

  const full = st.sel.length >= MAX;
  $('c-count').textContent = `${st.sel.length} of ${MAX} players. Add a ${g.one}`;
  $('c-add').disabled = full;
  $('c-add').placeholder = full ? 'Comparison full: remove a player first' : 'Type a name or club';
  $('c-list').innerHTML = S.all.filter(o => !st.sel.includes(o.id)).sort((a, b) => a.name.localeCompare(b.name))
    .map(o => `<option value="${esc(o.name + ' · ' + o.club)}"></option>`).join('');

  $('slots').innerHTML = st.sel.map(id => {
    const o = player(id), on = fIdx(id) >= 0;
    if (!o) return `<li class="pr" style="--c:var(--dot)"><div><strong>Player ${esc(id)}</strong><span class="meta">No ${seasonLabel(st.season)} data in the top five leagues</span></div><div></div>
      <div class="acts"><button class="btn ghost" data-rm="${id}">Remove</button></div></li>`;
    return `<li class="pr" style="--c:${colorOf(id)}">
      <div><strong>${esc(o.name)}</strong><span class="meta">${clubLine(o)} · age ${esc(o.age)} · ${o.min.toLocaleString()} min</span>
      ${o.min < POOL_MIN ? `<span class="warn">Only ${o.min} minutes: small sample</span>` : ''}</div>
      <div class="fit" data-tip="Role fit: weighted average percentile, key metrics count three times"><b>${fit(o)}</b><span>fit</span></div>
      <div class="acts"><button class="btn ghost tog" data-focus="${id}" aria-pressed="${on}">${on ? 'On radar' : 'Overlay'}</button><button class="btn ghost" data-rm="${id}" aria-label="Remove ${esc(o.name)}">Remove</button></div>
    </li>`;
  }).join('') || '<li class="mute">No players yet. Search above or load the top 10.</li>';

  const foc = st.focus.map(id => id === null ? null : player(id));
  $('c-legend').innerHTML = foc.map((o, i) => o ? `<span style="--c:var(--s${i})">${esc(o.name)}</span>` : '').join('');
  $('c-focus').innerHTML = `<b>${esc(g.roles[st.role][0])}:</b> ${esc(g.roles[st.role][1])} Key metrics: ${keys.map(k => esc(R[k][0])).join(', ')}. They count three times as much in the role-fit score. <span style="opacity:.85">Not in this data: ${esc(g.missing)}</span>`;

  $('mini').innerHTML = pl.map(o => {
    const c = colorOf(o.id) === 'var(--dot)' ? 'var(--ink)' : colorOf(o.id);
    const pt = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / ms.length; return [90 + Math.cos(a) * 76 * v / 100, 90 + Math.sin(a) * 76 * v / 100]; };
    const ring = r => ms.map((_, i) => pt(i, r).join(',')).join(' ');
    let s = `<polygon points="${ring(100)}" fill="none" stroke="var(--line)"/><polygon points="${ring(50)}" fill="none" stroke="var(--mute)" stroke-dasharray="3 3" opacity=".6"/>`;
    ms.forEach((_, i) => { const [a, b] = pt(i, 100); s += `<line x1="90" y1="90" x2="${a}" y2="${b}" stroke="var(--line)"/>`; });
    s += `<polygon points="${ms.map((id, i) => pt(i, Math.max(S.pct(o, id) ?? 0, 3)).join(',')).join(' ')}" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`;
    ms.forEach((id, i) => { const pc = S.pct(o, id), [a, b] = pt(i, Math.max(pc ?? 0, 3)); s += `<circle cx="${a}" cy="${b}" r="9" fill="transparent" data-tip="${esc(o.name)}, ${esc(R[id][0])}: ${fmt(id, o.v[id])} (${ord(pc)})"/>`; });
    return `<figure><svg viewBox="0 0 180 180" role="img" aria-label="Radar of ${esc(o.name)}">${s}</svg><figcaption><b>${esc(o.name)}</b><br><span class="mute">Fit ${fit(o)} · ${esc(o.club)}</span></figcaption></figure>`;
  }).join('');

  const rows = pl.slice().sort((a, b) => st.sort === 'fit' ? fit(b) - fit(a) : (S.pct(b, st.sort) ?? -1) - (S.pct(a, st.sort) ?? -1));
  const sortAttr = id => st.sort === id ? ' aria-sort="descending"' : '';
  $('c-show-pct').setAttribute('aria-pressed', st.show === 'pct');
  $('c-show-val').setAttribute('aria-pressed', st.show === 'val');
  $('c-table').innerHTML = `<thead><tr><th rowspan="2" style="text-align:start">Player</th><th rowspan="2"${sortAttr('fit')}><button data-sort="fit">Role fit</button></th>` +
    g.groups.map(([t, gm]) => `<th class="gh" colspan="${gm.length}">${esc(t)}</th>`).join('') + '</tr><tr>' +
    ms.map(id => `<th${sortAttr(id)}><button data-sort="${id}" class="${keys.includes(id) ? 'key' : ''}" data-tip="${esc(R[id][0])}${keys.includes(id) ? ' (key for this role)' : ''}: ${esc(R[id][4])}">${esc(R[id][1])}</button></th>`).join('') + '</tr></thead><tbody>' +
    rows.map(o => `<tr><th style="--c:${colorOf(o.id)}">${esc(o.name)}</th><td class="fitc">${fit(o)}</td>` + ms.map(id => {
      const pc = S.pct(o, id), v = fmt(id, o.v[id]);
      if (pc === null) return `<td class="c" style="--p:0" data-tip="${esc(o.name)}, ${esc(R[id][0])}: not enough attempts to rate">–</td>`;
      return `<td class="c${pc >= 55 ? ' hi' : ''}" style="--p:${pc}" data-tip="${esc(o.name)}, ${esc(R[id][0])}: ${v}${R[id][2] === '/90' ? ' per 90' : ''}, ${ord(pc)}">${st.show === 'pct' ? pc : v}</td>`;
    }).join('') + '</tr>').join('') + '</tbody>';

  const target = foc.find(Boolean) || pl[0];
  $('sim-h').textContent = target ? 'Players similar to ' + target.name : 'Similar players';
  $('sim').innerHTML = target ? similar(target).map(([o, s]) => {
    const inn = st.sel.includes(o.id);
    return `<div><strong>${esc(o.name)}</strong><span class="mute">${clubLine(o)} · ${o.min} min</span><span class="pct">${Math.round(Math.max(0, s) * 100)}%</span><button class="btn ghost" data-add="${o.id}"${inn || full ? ' disabled' : ''}>${inn ? 'In comparison' : full ? 'Comparison full' : 'Add'}</button></div>`;
  }).join('') : '<p class="mute">Add a player to see similar profiles.</p>';
  drawRadar();
}

function drawRadar() {
  const svg = $('radar'), w = svg.clientWidth;
  if (!w || !st.season) return;
  const g = grpOf(st.grp), S = stats(st.grp, st.season), keys = roleKeys(), ms = metricsOf(g);
  const narrow = w < 460, pad = narrow ? 62 : 92;
  const Rr = Math.min(w / 2 - pad, 230), h = 2 * Rr + (narrow ? 70 : 90), cx = w / 2, cy = h / 2;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('height', h);
  const ang = i => -Math.PI / 2 + i * 2 * Math.PI / ms.length;
  const pt = (i, v) => [cx + Math.cos(ang(i)) * Rr * v / 100, cy + Math.sin(ang(i)) * Rr * v / 100];
  let o = '';
  [25, 50, 75, 100].forEach(r => {
    o += `<polygon points="${ms.map((_, i) => pt(i, r).join(',')).join(' ')}" fill="none" stroke="var(--line)" stroke-width="${r === 100 ? 1.5 : 1}"${r < 100 ? ' stroke-dasharray="3 4"' : ''}/>`;
  });
  [50, 100].forEach(r => { o += `<text x="${cx + 4}" y="${cy - Rr * r / 100 + 12}" font-size="12" style="fill:var(--mute)">${r}</text>`; });
  ms.forEach((id, i) => {
    const [x, y] = pt(i, 100), [lx, ly] = pt(i, 100 + (narrow ? 9 : 11) * 100 / Rr);
    const c = Math.cos(ang(i)), anchor = Math.abs(c) < .25 ? 'middle' : c > 0 ? 'start' : 'end';
    const k = keys.includes(id);
    o += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--line)"/>`;
    o += `<text x="${lx}" y="${ly}" text-anchor="${anchor}" dominant-baseline="central" font-size="${narrow ? 12 : 13}" font-weight="${k ? 700 : 500}" style="${k ? 'fill:var(--acc);' : ''}cursor:help" data-tip="${esc(R[id][0])}: ${esc(R[id][4])}">${esc(R[id][1])}</text>`;
  });
  const foc = st.focus.map(id => id === null ? null : player(id));
  foc.forEach((p, si) => {
    if (!p) return;
    o += `<polygon points="${ms.map((id, i) => pt(i, Math.max(S.pct(p, id) ?? 0, 3)).join(',')).join(' ')}" fill="var(--s${si})" fill-opacity=".12" stroke="var(--s${si})" stroke-width="2" stroke-linejoin="round"/>`;
  });
  foc.forEach((p, si) => {
    if (!p) return;
    ms.forEach((id, i) => {
      const pc = S.pct(p, id), [px, py] = pt(i, Math.max(pc ?? 0, 3));
      o += `<circle cx="${px}" cy="${py}" r="4.5" fill="var(--s${si})" stroke="var(--panel)" stroke-width="2"/><circle cx="${px}" cy="${py}" r="13" fill="transparent" data-tip="${esc(p.name)}, ${esc(R[id][0])}: ${fmt(id, p.v[id])} (${ord(pc)})"/>`;
    });
  });
  if (!foc.some(Boolean)) o += `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-size="15" font-weight="600">Press Overlay on up to three players</text>`;
  svg.innerHTML = o;
}

// ---------- positions ----------
function renderPositions() {
  let o = '';
  for (let i = 0; i < 10; i++) if (i % 2) o += `<rect x="${i * 10}" y="0" width="10" height="64" fill="var(--pitch2)"/>`;
  const L = 'fill="none" stroke="rgba(234,245,238,.75)" stroke-width=".35"';
  o += `<rect x="1.5" y="1.5" width="97" height="61" ${L}/><line x1="50" y1="1.5" x2="50" y2="62.5" ${L}/><circle cx="50" cy="32" r="8.7" ${L}/><circle cx="50" cy="32" r=".5" fill="rgba(234,245,238,.75)"/>
    <rect x="1.5" y="13" width="15.7" height="38" ${L}/><rect x="82.8" y="13" width="15.7" height="38" ${L}/>
    <rect x="1.5" y="23.3" width="5.2" height="17.4" ${L}/><rect x="93.3" y="23.3" width="5.2" height="17.4" ${L}/>
    <path d="M17.2 25.5 A8.7 8.7 0 0 1 17.2 38.5" ${L}/><path d="M82.8 25.5 A8.7 8.7 0 0 0 82.8 38.5" ${L}/>
    <text x="96" y="60.5" font-size="2.2" text-anchor="end" style="fill:rgba(234,245,238,.8)">Attacking direction →</text>`;
  P.forEach(p => p.xy.forEach(([x, y]) => {
    o += `<g class="pd${p.id === st.guide ? ' on' : ''}" data-guide="${p.id}" tabindex="0" role="button" aria-label="${esc(p.name)}"><circle cx="${x}" cy="${y}" r="3.6"/><text x="${x}" y="${y}">${p.id}</text></g>`;
  }));
  $('pitch').innerHTML = o;
  const p = posOf(st.guide), g = grpOf(p.group);
  $('p-panel').innerHTML = `<h2>${esc(p.name)}</h2>
    <p style="font-size:17px">${esc(p.demands)}</p>
    <h3 style="margin-top:16px">Metrics that matter</h3>
    <p class="mute" style="margin:2px 0 0;font-size:14px">Outlined tags are in PitchLens data today. The rest need event data, which the free source doesn’t include.</p>
    ${p.groups.map(([t, ms]) => `<p style="margin:8px 0 2px"><b>${esc(t)}</b></p><div class="tags">${ms.map(id => `<span class="${HAVE.has(id) ? 'have' : ''}" data-tip="${esc(M[id][3])}">${esc(M[id][0])}${M[id][2] ? ' (lower is better)' : ''}</span>`).join('')}</div>`).join('')}
    <h3 style="margin:20px 0 8px">Roles</h3>
    <div class="roles">${p.roles.map(r => `<div class="role"><b>${esc(r[0])}</b><p>${esc(r[1])}</p><div class="tags">${r[2].map(k => `<span>${esc(M[k][1])}</span>`).join('')}</div></div>`).join('')}</div>
    <h3 style="margin:20px 0 0">Common traps</h3>
    <ul class="traps">${p.traps.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    <p class="mute" style="font-size:15px">In PitchLens, ${esc(p.name.toLowerCase())}s are compared in the ${esc(g.name.toLowerCase())} group using: ${metricsOf(g).map(id => esc(R[id][0])).join(', ')}.</p>
    <button class="btn" id="p-go">Compare the top 10 ${esc(g.name.toLowerCase())}</button>`;
}

// ---------- explore ----------
function renderExplore() {
  const g = grpOf(st.grp), ms = metricsOf(g);
  if (!ms.includes(st.x)) st.x = roleKeys()[0];
  if (!ms.includes(st.y) || st.y === st.x) st.y = roleKeys().find(k => k !== st.x) || ms[1];
  $('e-chips').innerHTML = chips(st.grp);
  const mo = cur => ms.map(id => `<option value="${id}"${id === cur ? ' selected' : ''}>${esc(R[id][0])}</option>`).join('');
  $('e-x').innerHTML = mo(st.x); $('e-y').innerHTML = mo(st.y);
  $('e-season').innerHTML = seasonOpts();
  const others = present().filter(o => fIdx(o.id) < 0).length;
  $('e-legend').innerHTML = `<span style="--c:var(--dot)">Other ${esc(g.name.toLowerCase())} (${POOL_MIN}+ minutes)</span>` +
    (others ? `<span style="--c:var(--ink)">In your comparison (${others})</span>` : '') +
    st.focus.map((id, i) => id !== null && player(id) ? `<span style="--c:var(--s${i})">${esc(player(id).name)}</span>` : '').join('');
  drawScatter();
}
function drawScatter() {
  const svg = $('scatter'), w = svg.clientWidth;
  if (!w || !st.season) return;
  const S = stats(st.grp, st.season), X = st.x, Y = st.y;
  if (!R[X] || !R[Y]) return;
  const h = Math.min(560, Math.max(320, w * 0.62)), m = { l: 60, r: 16, t: 16, b: 52 };
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('height', h);
  const shown = S.all.filter(o => (o.min >= POOL_MIN || st.sel.includes(o.id)) && o.v[X] !== null && o.v[Y] !== null);
  if (!shown.length) { svg.innerHTML = `<text x="${w / 2}" y="${h / 2}" text-anchor="middle">No players with enough data for these metrics</text>`; return; }
  const ext = id => { const v = shown.map(o => o.v[id]); const lo = Math.min(...v), hi = Math.max(...v), pd = (hi - lo) * .06 || 1; return [lo - pd, hi + pd]; };
  const [x0, x1] = ext(X), [y0, y1] = ext(Y);
  const sx = v => { const t = (v - x0) / (x1 - x0); return m.l + (R[X][3] ? 1 - t : t) * (w - m.l - m.r); };
  const sy = v => { const t = (v - y0) / (y1 - y0); return h - m.b - (R[Y][3] ? 1 - t : t) * (h - m.t - m.b); };
  const med = id => { const a = S.pool.map(o => o.v[id]).filter(v => v !== null).sort((p, q) => p - q); return a[a.length >> 1]; };
  let o = '';
  for (let i = 0; i <= 4; i++) {
    const vx = x0 + (x1 - x0) * i / 4, vy = y0 + (y1 - y0) * i / 4;
    o += `<text x="${sx(vx)}" y="${h - m.b + 18}" font-size="12" text-anchor="middle" style="fill:var(--mute)">${fmt(X, vx)}</text>`;
    o += `<text x="${m.l - 8}" y="${sy(vy)}" font-size="12" text-anchor="end" dominant-baseline="central" style="fill:var(--mute)">${fmt(Y, vy)}</text>`;
  }
  o += `<line x1="${m.l}" y1="${h - m.b}" x2="${w - m.r}" y2="${h - m.b}" stroke="var(--line)"/><line x1="${m.l}" y1="${m.t}" x2="${m.l}" y2="${h - m.b}" stroke="var(--line)"/>`;
  const mx = sx(med(X)), my = sy(med(Y));
  o += `<line x1="${mx}" y1="${m.t}" x2="${mx}" y2="${h - m.b}" stroke="var(--mute)" stroke-dasharray="4 5" opacity=".6"/><line x1="${m.l}" y1="${my}" x2="${w - m.r}" y2="${my}" stroke="var(--mute)" stroke-dasharray="4 5" opacity=".6"/>`;
  o += `<text x="${w - m.r - 4}" y="${m.t + 12}" text-anchor="end" font-size="13" font-weight="600" style="fill:var(--acc)">Above median on both</text>`;
  o += `<text x="${(m.l + w - m.r) / 2}" y="${h - 10}" text-anchor="middle" font-size="13" font-weight="600">${esc(R[X][0])}${R[X][3] ? ' (lower is better, axis flipped)' : ''} →</text>`;
  o += `<text transform="translate(14 ${(m.t + h - m.b) / 2}) rotate(-90)" text-anchor="middle" font-size="13" font-weight="600">${esc(R[Y][0])}${R[Y][3] ? ' (flipped)' : ''} →</text>`;
  const dot = (p, fill, r) => {
    const t = `${p.name} (${p.club}): ${R[X][1]} ${fmt(X, p.v[X])}, ${R[Y][1]} ${fmt(Y, p.v[Y])}.${st.sel.includes(p.id) ? ' In your comparison.' : ' Tap to add to Compare.'}`;
    return `<circle cx="${sx(p.v[X])}" cy="${sy(p.v[Y])}" r="${r}" fill="${fill}" stroke="var(--panel)" stroke-width="2"/><circle cx="${sx(p.v[X])}" cy="${sy(p.v[Y])}" r="12" fill="transparent" style="cursor:pointer" data-tip="${esc(t)}" data-pick="${p.id}"/>`;
  };
  shown.filter(p => !st.sel.includes(p.id)).forEach(p => { o += dot(p, 'var(--dot)', 5); });
  shown.filter(p => st.sel.includes(p.id) && fIdx(p.id) < 0).forEach(p => { o += dot(p, 'var(--ink)', 6); });
  shown.filter(p => fIdx(p.id) >= 0).forEach(p => {
    const i = fIdx(p.id), cx = sx(p.v[X]), cy = sy(p.v[Y]), right = cx < w - 140;
    o += dot(p, `var(--s${i})`, 7);
    o += `<text x="${cx + (right ? 11 : -11)}" y="${cy - 10}" text-anchor="${right ? 'start' : 'end'}" font-size="13" font-weight="700" paint-order="stroke" stroke="var(--panel)" stroke-width="4">${esc(p.name)}</text>`;
  });
  svg.innerHTML = o;
}

// ---------- glossary ----------
const glossRows = () => [
  ...Object.entries(R).map(([id, m]) => ({ name: m[0], def: m[4], low: m[3], tag: 'In PitchLens data', pos: G.filter(g => metricsOf(g).includes(id)).map(g => g.name).join(', ') })),
  ...Object.entries(M).map(([, m]) => ({ name: m[0], def: m[3], low: m[2], tag: 'Position guide (needs event data)', pos: '' })),
];
function renderGlossary() {
  const q = st.q.trim().toLowerCase();
  const rows = glossRows().filter(r => !q || (r.name + ' ' + r.def).toLowerCase().includes(q));
  $('gl').innerHTML = rows.length ? rows.map(r => `<article><h3>${esc(r.name)}</h3><div>${esc(r.def)}${r.low ? ' <b>Lower is better.</b>' : ''}</div>
    <div class="tags"><span class="${r.tag.startsWith('In') ? 'have' : ''}">${esc(r.tag)}</span>${r.pos ? `<span>${esc(r.pos)}</span>` : ''}</div></article>`).join('') : '<p class="mute">No metric matches that search.</p>';
}
addEventListener('claude:export', e => e.detail.setRows('#gl', glossRows().map(r => ({ Metric: r.name, Definition: r.def, 'Lower is better': r.low ? 'Yes' : 'No', Source: r.tag, Groups: r.pos }))));

// ---------- routing & render ----------
function view() { const h = location.hash.slice(1); return VIEWS.includes(h) ? h : 'compare'; }
function render() {
  const v = view();
  VIEWS.forEach(n => { $('v-' + n).classList.toggle('on', n === v); const a = $('n-' + n); n === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  const ready = !!st.season;
  $('empty').hidden = ready || v === 'positions' || v === 'glossary';
  if (v === 'compare' && ready) renderCompare();
  if (v === 'explore' && ready) renderExplore();
  if (v === 'positions') renderPositions();
  if (v === 'glossary') renderGlossary();
  ['v-compare', 'v-explore'].forEach(id => { if (!ready) $(id).classList.remove('on'); });
  window.claude?.hot?.snapshot?.(() => st);
}
addEventListener('hashchange', () => { tip.style.display = 'none'; render(); });

// ---------- events ----------
document.addEventListener('click', e => {
  const t = e.target.closest('[data-grp],[data-add],[data-pick],[data-guide],[data-focus],[data-rm],[data-sort],#p-go,#c-top,#c-clear,#c-show-pct,#c-show-val');
  if (!t || t.disabled) return;
  const d = t.dataset;
  if (d.grp) return setGrp(d.grp);
  if (d.add) { const r = addPlayer(+d.add); say(r === 'full' ? `Comparison is full (${MAX} players). Remove one first.` : ''); }
  else if (d.pick) {
    const o = player(+d.pick), r = addPlayer(+d.pick);
    render();
    $('toast').textContent = r === 'ok' ? o.name + ' added to Compare.' : r === 'dup' ? o.name + ' is already in Compare.' : `Compare is full (${MAX} players). Remove one there first.`;
    return;
  }
  else if (d.focus) say(toggleFocus(+d.focus) ? '' : 'The radar overlays three players at most. Turn one off first.');
  else if (d.rm) { removePlayer(+d.rm); say(''); }
  else if (d.sort) st.sort = d.sort;
  else if (d.guide) st.guide = d.guide;
  else if (t.id === 'p-go') { if (!st.season) return; st.grp = posOf(st.guide).group; st.role = 0; st.sort = 'fit'; resetSel(MAX); location.hash = 'compare'; return; }
  else if (t.id === 'c-top') { resetSel(MAX); say(''); }
  else if (t.id === 'c-clear') { st.sel = []; st.focus = [null, null, null]; say(''); }
  else if (t.id === 'c-show-pct') st.show = 'pct';
  else if (t.id === 'c-show-val') st.show = 'val';
  render();
});
document.addEventListener('keydown', e => {
  const gd = e.target.closest?.('[data-guide]');
  if (gd && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); st.guide = gd.dataset.guide; render(); document.querySelector(`[data-guide="${st.guide}"]`)?.focus(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'c-add') {
    const o = stats(st.grp, st.season).all.find(x => x.name + ' · ' + x.club === t.value);
    t.value = '';
    if (!o) { say('Pick a player from the list.'); return; }
    const r = addPlayer(o.id); say(r === 'full' ? `Comparison is full (${MAX} players).` : r === 'dup' ? o.name + ' is already in the comparison.' : '');
  }
  else if (t.id === 'c-role') { st.role = +t.value; st.sort = 'fit'; }
  else if (t.id === 'c-season' || t.id === 'e-season') st.season = +t.value;
  else if (t.id === 'e-x') st.x = t.value;
  else if (t.id === 'e-y') st.y = t.value;
  else return;
  render();
});
$('g-q').addEventListener('input', e => { st.q = e.target.value; renderGlossary(); window.claude?.hot?.snapshot?.(() => st); });

const roR = new ResizeObserver(() => drawRadar()); roR.observe($('radar'));
const roS = new ResizeObserver(() => drawScatter()); roS.observe($('scatter'));

async function start(d) {
  if (d && d.grp && grpOf(d.grp) && Array.isArray(d.focus)) st = { ...st, ...d };
  $('g-q').value = st.q || '';
  try {
    const r = await fetch('players.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    load(await r.json());
  } catch (err) {
    $('status').textContent = 'Player data is not available yet. The daily data job builds it; the position guide and glossary work meanwhile.';
  }
  if (SEASONS.length) {
    if (!SEASONS.includes(st.season)) st.season = SEASONS[0];
    st.sel = st.sel.filter(id => typeof id === 'number').slice(0, MAX);
    if (!st.sel.length) resetSel(6);
    $('status').innerHTML = `Real data from API-Football, updated ${esc(META.built)}. Loaded so far: ${coverage()}. Percentiles compare players with ${POOL_MIN}+ minutes in the same position group and season.`;
  }
  render();
}
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
}

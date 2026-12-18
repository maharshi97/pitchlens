{
const { M, metric, P, SEASONS, PLAYERS } = window.PL;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const posOf = id => P.find(p => p.id === id);
const byId = id => PLAYERS.find(p => p.id === id);
const seasonOf = id => SEASONS.find(s => s.id === id);
const VIEWS = ['compare', 'positions', 'explore', 'glossary'];
const MAX = 10; // players in one comparison
const FOC = 3;  // players overlaid on the big radar (colour-safe limit)

let st = { pos: 'CM', role: 0, season: '2025-26', sel: [], focus: [null, null, null], sort: 'fit', show: 'pct', x: '', y: '', guide: 'CM', q: '' };

// ---------- stats ----------
const cache = {};
function stats(pos, season) {
  const k = pos + season;
  if (cache[k]) return cache[k];
  const p = posOf(pos), se = seasonOf(season);
  const all = PLAYERS.filter(x => x.pos === pos);
  const pool = all.filter(x => x.seasons[season].min >= se.minMin);
  const sorted = {}, mu = {}, sd = {}, dec = {};
  p.groups.forEach(g => g[1].forEach(([id, , s]) => {
    const vals = pool.map(x => x.seasons[season].v[id]).sort((a, b) => a - b);
    sorted[id] = vals;
    mu[id] = vals.reduce((a, b) => a + b, 0) / vals.length;
    sd[id] = Math.sqrt(vals.reduce((a, b) => a + (b - mu[id]) ** 2, 0) / vals.length) || 1;
    dec[id] = M[id][2] === '%' || M[id][2] === 'm' ? 1 : s < 1 ? 2 : 1;
  }));
  const pct = (pl, id) => {
    const v = pl.seasons[season].v[id], a = sorted[id];
    let lo = 0, eq = 0;
    for (const x of a) { if (x < v) lo++; else if (x === v) eq++; }
    const r = Math.round((lo + eq / 2) / a.length * 100);
    return Math.max(0, Math.min(100, M[id][3] ? 100 - r : r));
  };
  const z = (pl, id) => (pl.seasons[season].v[id] - mu[id]) / sd[id] * (M[id][3] ? -1 : 1);
  return cache[k] = { all, pool, pct, z, dec, minMin: se.minMin };
}
const fmt = (id, v, dec) => { const u = M[id][2]; return v.toFixed(dec) + (u === '%' ? '%' : u === 'm' ? 'm' : ''); };
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const roleKeys = () => posOf(st.pos).roles[st.role][2];
function fit(pl) {
  const S = stats(st.pos, st.season), keys = roleKeys();
  let w = 0, t = 0;
  posOf(st.pos).metrics.forEach(id => { const k = keys.includes(id) ? 3 : 1; w += k; t += k * S.pct(pl, id); });
  return Math.round(t / w);
}
function similar(pl, n = 5) {
  const S = stats(st.pos, st.season), ms = posOf(st.pos).metrics;
  const vec = x => ms.map(id => S.z(x, id));
  const a = vec(pl), na = Math.hypot(...a);
  return S.all.filter(x => x !== pl && x.seasons[st.season].min >= S.minMin / 2)
    .map(x => { const b = vec(x); return [x, a.reduce((s, v, i) => s + v * b[i], 0) / (na * Math.hypot(...b))]; })
    .sort((p, q) => q[1] - p[1]).slice(0, n);
}
const topByFit = n => stats(st.pos, st.season).pool.map(x => [x, fit(x)]).sort((a, b) => b[1] - a[1]).slice(0, n).map(r => r[0].id);
function resetSel(n) { st.sel = topByFit(n); st.focus = [st.sel[0] || null, st.sel[1] || null, null]; }
const players = () => st.sel.map(byId).filter(Boolean);
const fIdx = id => st.focus.indexOf(id);
const colorOf = id => fIdx(id) >= 0 ? `var(--s${fIdx(id)})` : 'var(--dot)';
const say = t => { const m = $('c-msg'); if (m) m.textContent = t; };

// ---------- selection ----------
function addPlayer(id) {
  if (st.sel.includes(id)) return 'dup';
  if (st.sel.length >= MAX) return 'full';
  st.sel.push(id);
  if (!st.focus.some(Boolean)) st.focus[0] = id;
  return 'ok';
}
function removePlayer(id) {
  st.sel = st.sel.filter(x => x !== id);
  const i = fIdx(id); if (i >= 0) st.focus[i] = null;
}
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
const chips = cur => P.map(p => `<button class="chip" data-pos="${p.id}" aria-pressed="${p.id === cur}" title="${esc(p.name)}">${p.id}</button>`).join('');
const seasonOpts = () => SEASONS.map(s => `<option value="${s.id}"${s.id === st.season ? ' selected' : ''}>${esc(s.label)}</option>`).join('');
function setPos(id) {
  if (id === st.pos) return;
  st.pos = id; st.role = 0; st.x = ''; st.y = ''; st.sort = 'fit';
  resetSel(6); say('');
  render();
}

// ---------- compare ----------
function renderCompare() {
  const p = posOf(st.pos), S = stats(st.pos, st.season), keys = roleKeys(), pl = players();
  $('c-chips').innerHTML = chips(st.pos);
  $('c-role').innerHTML = p.roles.map((r, i) => `<option value="${i}"${i === st.role ? ' selected' : ''}>${esc(r[0])} ${p.id}</option>`).join('');
  $('c-season').innerHTML = seasonOpts();

  // add-player picker
  const full = st.sel.length >= MAX;
  $('c-count').textContent = `${st.sel.length} of ${MAX} players. Add a ${p.name.toLowerCase()}`;
  const byLeague = {};
  S.all.filter(x => !st.sel.includes(x.id)).forEach(x => (byLeague[x.league] ||= []).push(x));
  $('c-add').innerHTML = (full ? '<option value="">Comparison full: remove a player first</option>' : '<option value="">Choose a player</option>') +
    Object.keys(byLeague).map(l => `<optgroup label="${esc(l)}">` + byLeague[l].slice().sort((a, b) => a.name.localeCompare(b.name))
      .map(x => `<option value="${x.id}">${esc(x.name)} (${esc(x.club)})</option>`).join('') + '</optgroup>').join('');
  $('c-add').disabled = full;

  // player list
  $('slots').innerHTML = pl.map(x => {
    const d = x.seasons[st.season], on = fIdx(x.id) >= 0;
    return `<li class="pr" style="--c:${colorOf(x.id)}">
      <div><strong>${esc(x.name)}</strong><span class="meta">${esc(x.club)} · ${esc(x.league)} · age ${x.age} · ${d.min.toLocaleString()} min</span>
      ${d.min < S.minMin ? `<span class="warn">Only ${d.min} minutes: small sample</span>` : ''}</div>
      <div class="fit" data-tip="Role fit: weighted average percentile, key metrics count three times"><b>${fit(x)}</b><span>fit</span></div>
      <div class="acts"><button class="btn ghost tog" data-focus="${x.id}" aria-pressed="${on}">${on ? 'On radar' : 'Overlay'}</button><button class="btn ghost" data-rm="${x.id}" aria-label="Remove ${esc(x.name)}">Remove</button></div>
    </li>`;
  }).join('') || '<li class="mute">No players yet. Pick one above or load the top 10.</li>';

  const foc = st.focus.map(byId);
  $('c-legend').innerHTML = foc.map((x, i) => x ? `<span style="--c:var(--s${i})">${esc(x.name)}</span>` : '').join('');
  $('c-focus').innerHTML = `<b>${esc(p.roles[st.role][0])} ${esc(p.name.toLowerCase())}:</b> ${esc(p.roles[st.role][1])} Focus on ${keys.map(k => esc(M[k][0])).join(', ')}. These count three times as much in the role-fit score. <a href="#positions" style="color:inherit">Position guide</a>`;

  // small multiples
  const ms = p.metrics;
  $('mini').innerHTML = pl.map(x => {
    const c = colorOf(x.id) === 'var(--dot)' ? 'var(--ink)' : colorOf(x.id);
    const pt = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / ms.length; return [90 + Math.cos(a) * 76 * v / 100, 90 + Math.sin(a) * 76 * v / 100]; };
    const ring = r => ms.map((_, i) => pt(i, r).join(',')).join(' ');
    let o = `<polygon points="${ring(100)}" fill="none" stroke="var(--line)"/><polygon points="${ring(50)}" fill="none" stroke="var(--mute)" stroke-dasharray="3 3" opacity=".6"/>`;
    ms.forEach((_, i) => { const [a, b] = pt(i, 100); o += `<line x1="90" y1="90" x2="${a}" y2="${b}" stroke="var(--line)"/>`; });
    o += `<polygon points="${ms.map((id, i) => pt(i, Math.max(S.pct(x, id), 3)).join(',')).join(' ')}" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`;
    ms.forEach((id, i) => { const pc = S.pct(x, id), [a, b] = pt(i, Math.max(pc, 3)); o += `<circle cx="${a}" cy="${b}" r="9" fill="transparent" data-tip="${esc(x.name)}, ${esc(M[id][0])}: ${fmt(id, x.seasons[st.season].v[id], S.dec[id])} (${ord(pc)} percentile)"/>`; });
    return `<figure><svg viewBox="0 0 180 180" role="img" aria-label="Radar of ${esc(x.name)}">${o}</svg><figcaption><b>${esc(x.name)}</b><br><span class="mute">Fit ${fit(x)} · ${esc(x.club)}</span></figcaption></figure>`;
  }).join('');

  // heatmap table
  const rows = pl.slice().sort((a, b) => st.sort === 'fit' ? fit(b) - fit(a) : S.pct(b, st.sort) - S.pct(a, st.sort));
  const sortAttr = id => st.sort === id ? ' aria-sort="descending"' : '';
  $('c-show-pct').setAttribute('aria-pressed', st.show === 'pct');
  $('c-show-val').setAttribute('aria-pressed', st.show === 'val');
  $('c-table').innerHTML = `<thead><tr><th rowspan="2" style="text-align:start">Player</th><th rowspan="2"${sortAttr('fit')}><button data-sort="fit">Role fit</button></th>` +
    p.groups.map(([g, gm]) => `<th class="gh" colspan="${gm.length}">${esc(g)}</th>`).join('') + '</tr><tr>' +
    ms.map(id => `<th${sortAttr(id)}><button data-sort="${id}" class="${keys.includes(id) ? 'key' : ''}" data-tip="${esc(M[id][0])}${keys.includes(id) ? ' (key for this role)' : ''}: ${esc(M[id][4])}">${esc(M[id][1])}</button></th>`).join('') + '</tr></thead><tbody>' +
    rows.map(x => `<tr><th style="--c:${colorOf(x.id)}">${esc(x.name)}</th><td class="fitc">${fit(x)}</td>` + ms.map(id => {
      const pc = S.pct(x, id), v = fmt(id, x.seasons[st.season].v[id], S.dec[id]);
      return `<td class="c${pc >= 55 ? ' hi' : ''}" style="--p:${pc}" data-tip="${esc(x.name)}, ${esc(M[id][0])}: ${v}${M[id][2] === '/90' ? ' per 90' : ''}, ${ord(pc)} percentile">${st.show === 'pct' ? pc : v}</td>`;
    }).join('') + '</tr>').join('') + '</tbody>';

  // similar players
  const target = foc.find(Boolean) || pl[0];
  $('sim-h').textContent = target ? 'Players similar to ' + target.name : 'Similar players';
  $('sim').innerHTML = target ? similar(target).map(([x, s]) => {
    const inn = st.sel.includes(x.id);
    return `<div><strong>${esc(x.name)}</strong><span class="mute">${esc(x.club)} · ${esc(x.league)} · ${x.seasons[st.season].min} min</span><span class="pct">${Math.round(Math.max(0, s) * 100)}%</span><button class="btn ghost" data-add="${x.id}"${inn || full ? ' disabled' : ''}>${inn ? 'In comparison' : full ? 'Comparison full' : 'Add'}</button></div>`;
  }).join('') : '<p class="mute">Add a player to see similar profiles.</p>';
  drawRadar();
}

function drawRadar() {
  const svg = $('radar'), w = svg.clientWidth;
  if (!w) return;
  const p = posOf(st.pos), S = stats(st.pos, st.season), keys = roleKeys(), ms = p.metrics;
  const narrow = w < 460, pad = narrow ? 62 : 92;
  const R = Math.min(w / 2 - pad, 230), h = 2 * R + (narrow ? 70 : 90), cx = w / 2, cy = h / 2;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('height', h);
  const ang = i => -Math.PI / 2 + i * 2 * Math.PI / ms.length;
  const pt = (i, v) => [cx + Math.cos(ang(i)) * R * v / 100, cy + Math.sin(ang(i)) * R * v / 100];
  let o = '';
  [25, 50, 75, 100].forEach(r => {
    o += `<polygon points="${ms.map((_, i) => pt(i, r).join(',')).join(' ')}" fill="none" stroke="var(--line)" stroke-width="${r === 100 ? 1.5 : 1}"${r < 100 ? ' stroke-dasharray="3 4"' : ''}/>`;
  });
  [50, 100].forEach(r => { o += `<text x="${cx + 4}" y="${cy - R * r / 100 + 12}" font-size="12" style="fill:var(--mute)">${r}</text>`; });
  ms.forEach((id, i) => {
    const [x, y] = pt(i, 100), [lx, ly] = pt(i, 100 + (narrow ? 9 : 11) * 100 / R);
    const c = Math.cos(ang(i)), anchor = Math.abs(c) < .25 ? 'middle' : c > 0 ? 'start' : 'end';
    const k = keys.includes(id);
    o += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--line)"/>`;
    o += `<text x="${lx}" y="${ly}" text-anchor="${anchor}" dominant-baseline="central" font-size="${narrow ? 12 : 13}" font-weight="${k ? 700 : 500}" style="${k ? 'fill:var(--acc);' : ''}cursor:help" data-tip="${esc(M[id][0])}: ${esc(M[id][4])}">${esc(M[id][1])}</text>`;
  });
  const foc = st.focus.map(byId);
  foc.forEach((x, si) => {
    if (!x) return;
    o += `<polygon points="${ms.map((id, i) => pt(i, Math.max(S.pct(x, id), 3)).join(',')).join(' ')}" fill="var(--s${si})" fill-opacity=".12" stroke="var(--s${si})" stroke-width="2" stroke-linejoin="round"/>`;
  });
  foc.forEach((x, si) => {
    if (!x) return;
    ms.forEach((id, i) => {
      const pc = S.pct(x, id), [px, py] = pt(i, Math.max(pc, 3));
      o += `<circle cx="${px}" cy="${py}" r="4.5" fill="var(--s${si})" stroke="var(--panel)" stroke-width="2"/><circle cx="${px}" cy="${py}" r="13" fill="transparent" data-tip="${esc(x.name)}, ${esc(M[id][0])}: ${fmt(id, x.seasons[st.season].v[id], S.dec[id])} (${ord(pc)} percentile)"/>`;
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
  const p = posOf(st.guide);
  $('p-panel').innerHTML = `<h2>${esc(p.name)}</h2>
    <p style="font-size:17px">${esc(p.demands)}</p>
    <h3 style="margin-top:16px">Metrics that matter</h3>
    ${p.groups.map(([g, ms]) => `<p style="margin:8px 0 2px"><b>${esc(g)}</b></p><div class="tags">${ms.map(([id]) => `<span data-tip="${esc(M[id][4])}">${esc(M[id][0])}${M[id][3] ? ' (lower is better)' : ''}</span>`).join('')}</div>`).join('')}
    <h3 style="margin:20px 0 8px">Roles</h3>
    <div class="roles">${p.roles.map(r => `<div class="role"><b>${esc(r[0])}</b><p>${esc(r[1])}</p><div class="tags">${r[2].map(k => `<span>${esc(M[k][1])}</span>`).join('')}</div></div>`).join('')}</div>
    <h3 style="margin:20px 0 0">Common traps</h3>
    <ul class="traps">${p.traps.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    <button class="btn" id="p-go">Compare the top 10 ${esc(p.name.toLowerCase())}s</button>`;
}

// ---------- explore ----------
function renderExplore() {
  const p = posOf(st.pos);
  if (!p.metrics.includes(st.x)) st.x = roleKeys()[0];
  if (!p.metrics.includes(st.y) || st.y === st.x) st.y = roleKeys().find(k => k !== st.x) || p.metrics[1];
  $('e-chips').innerHTML = chips(st.pos);
  const mo = cur => p.metrics.map(id => `<option value="${id}"${id === cur ? ' selected' : ''}>${esc(M[id][0])}</option>`).join('');
  $('e-x').innerHTML = mo(st.x); $('e-y').innerHTML = mo(st.y);
  $('e-season').innerHTML = seasonOpts();
  const others = st.sel.filter(id => fIdx(id) < 0).length;
  $('e-legend').innerHTML = `<span style="--c:var(--dot)">Other ${esc(p.name.toLowerCase())}s (min. ${stats(st.pos, st.season).minMin} minutes)</span>` +
    (others ? `<span style="--c:var(--ink)">In your comparison (${others})</span>` : '') +
    st.focus.map((id, i) => byId(id) ? `<span style="--c:var(--s${i})">${esc(byId(id).name)}</span>` : '').join('');
  drawScatter();
}
function drawScatter() {
  const svg = $('scatter'), w = svg.clientWidth;
  if (!w) return;
  const S = stats(st.pos, st.season), X = st.x, Y = st.y;
  if (!M[X] || !M[Y]) return;
  const h = Math.min(560, Math.max(320, w * 0.62)), m = { l: 56, r: 16, t: 16, b: 52 };
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('height', h);
  const shown = S.all.filter(x => x.seasons[st.season].min >= S.minMin || st.sel.includes(x.id));
  const val = (x, id) => x.seasons[st.season].v[id];
  const ext = id => { const v = shown.map(x => val(x, id)); const lo = Math.min(...v), hi = Math.max(...v), pd = (hi - lo) * .06 || 1; return [lo - pd, hi + pd]; };
  const [x0, x1] = ext(X), [y0, y1] = ext(Y);
  const sx = v => { const t = (v - x0) / (x1 - x0); return m.l + (M[X][3] ? 1 - t : t) * (w - m.l - m.r); };
  const sy = v => { const t = (v - y0) / (y1 - y0); return h - m.b - (M[Y][3] ? 1 - t : t) * (h - m.t - m.b); };
  const med = id => { const a = S.pool.map(x => val(x, id)).sort((p, q) => p - q); return a[a.length >> 1]; };
  let o = '';
  for (let i = 0; i <= 4; i++) {
    const vx = x0 + (x1 - x0) * i / 4, vy = y0 + (y1 - y0) * i / 4;
    o += `<text x="${sx(vx)}" y="${h - m.b + 18}" font-size="12" text-anchor="middle" style="fill:var(--mute)">${fmt(X, vx, S.dec[X])}</text>`;
    o += `<text x="${m.l - 8}" y="${sy(vy)}" font-size="12" text-anchor="end" dominant-baseline="central" style="fill:var(--mute)">${fmt(Y, vy, S.dec[Y])}</text>`;
  }
  o += `<line x1="${m.l}" y1="${h - m.b}" x2="${w - m.r}" y2="${h - m.b}" stroke="var(--line)"/><line x1="${m.l}" y1="${m.t}" x2="${m.l}" y2="${h - m.b}" stroke="var(--line)"/>`;
  const mx = sx(med(X)), my = sy(med(Y));
  o += `<line x1="${mx}" y1="${m.t}" x2="${mx}" y2="${h - m.b}" stroke="var(--mute)" stroke-dasharray="4 5" opacity=".6"/><line x1="${m.l}" y1="${my}" x2="${w - m.r}" y2="${my}" stroke="var(--mute)" stroke-dasharray="4 5" opacity=".6"/>`;
  o += `<text x="${w - m.r - 4}" y="${m.t + 12}" text-anchor="end" font-size="13" font-weight="600" style="fill:var(--acc)">Above median on both</text>`;
  o += `<text x="${(m.l + w - m.r) / 2}" y="${h - 10}" text-anchor="middle" font-size="13" font-weight="600">${esc(M[X][0])}${M[X][3] ? ' (lower is better, axis flipped)' : ''} →</text>`;
  o += `<text transform="translate(14 ${(m.t + h - m.b) / 2}) rotate(-90)" text-anchor="middle" font-size="13" font-weight="600">${esc(M[Y][0])}${M[Y][3] ? ' (flipped)' : ''} →</text>`;
  const dot = (x, fill, r) => {
    const t = `${x.name} (${x.club}): ${M[X][1]} ${fmt(X, val(x, X), S.dec[X])}, ${M[Y][1]} ${fmt(Y, val(x, Y), S.dec[Y])}.${st.sel.includes(x.id) ? ' In your comparison.' : ' Tap to add to Compare.'}`;
    return `<circle cx="${sx(val(x, X))}" cy="${sy(val(x, Y))}" r="${r}" fill="${fill}" stroke="var(--panel)" stroke-width="2"/><circle cx="${sx(val(x, X))}" cy="${sy(val(x, Y))}" r="12" fill="transparent" style="cursor:pointer" data-tip="${esc(t)}" data-pick="${x.id}"/>`;
  };
  shown.filter(x => !st.sel.includes(x.id)).forEach(x => { o += dot(x, 'var(--dot)', 5); });
  shown.filter(x => st.sel.includes(x.id) && fIdx(x.id) < 0).forEach(x => { o += dot(x, 'var(--ink)', 6); });
  shown.filter(x => fIdx(x.id) >= 0).forEach(x => {
    const i = fIdx(x.id), cx = sx(val(x, X)), cy = sy(val(x, Y)), right = cx < w - 140;
    o += dot(x, `var(--s${i})`, 7);
    o += `<text x="${cx + (right ? 11 : -11)}" y="${cy - 10}" text-anchor="${right ? 'start' : 'end'}" font-size="13" font-weight="700" paint-order="stroke" stroke="var(--panel)" stroke-width="4">${esc(x.name)}</text>`;
  });
  svg.innerHTML = o;
}

// ---------- glossary ----------
function renderGlossary() {
  const q = st.q.trim().toLowerCase();
  const rows = Object.keys(M).map(metric).filter(m => !q || (m.name + ' ' + m.short + ' ' + m.def).toLowerCase().includes(q));
  $('gl').innerHTML = rows.length ? rows.map(m => `<article><h3>${esc(m.name)}</h3><div>${esc(m.def)}${m.low ? ' <b>Lower is better.</b>' : ''}</div>
    <div class="tags">${P.filter(p => p.metrics.includes(m.id)).map(p => `<span>${p.id}</span>`).join('')}</div></article>`).join('') : '<p class="mute">No metric matches that search.</p>';
}
addEventListener('claude:export', e => e.detail.setRows('#gl', Object.keys(M).map(metric).map(m => ({
  Metric: m.name, Definition: m.def, 'Lower is better': m.low ? 'Yes' : 'No', Positions: P.filter(p => p.metrics.includes(m.id)).map(p => p.id).join(', ') }))));

// ---------- routing & render ----------
function view() { const h = location.hash.slice(1); return VIEWS.includes(h) ? h : 'compare'; }
function render() {
  const v = view();
  VIEWS.forEach(n => { $('v-' + n).classList.toggle('on', n === v); const a = $('n-' + n); n === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  if (v === 'compare') renderCompare();
  if (v === 'positions') renderPositions();
  if (v === 'explore') renderExplore();
  if (v === 'glossary') renderGlossary();
  window.claude?.hot?.snapshot?.(() => st);
}
addEventListener('hashchange', () => { tip.style.display = 'none'; render(); });

// ---------- events ----------
document.addEventListener('click', e => {
  const t = e.target.closest('[data-pos],[data-add],[data-pick],[data-guide],[data-focus],[data-rm],[data-sort],#p-go,#c-top,#c-clear,#c-show-pct,#c-show-val');
  if (!t || t.disabled) return;
  const d = t.dataset;
  if (d.pos) return setPos(d.pos);
  if (d.add) { const r = addPlayer(d.add); say(r === 'full' ? `Comparison is full (${MAX} players). Remove one first.` : ''); }
  else if (d.pick) {
    const x = byId(d.pick), r = addPlayer(d.pick);
    render();
    $('toast').textContent = r === 'ok' ? x.name + ' added to Compare.' : r === 'dup' ? x.name + ' is already in Compare.' : `Compare is full (${MAX} players). Remove one there first.`;
    return;
  }
  else if (d.focus) { say(toggleFocus(d.focus) ? '' : 'The radar overlays three players at most. Turn one off first.'); }
  else if (d.rm) { removePlayer(d.rm); say(''); }
  else if (d.sort) st.sort = d.sort;
  else if (d.guide) st.guide = d.guide;
  else if (t.id === 'p-go') { st.pos = st.guide; st.role = 0; st.sort = 'fit'; resetSel(MAX); location.hash = 'compare'; return; }
  else if (t.id === 'c-top') { resetSel(MAX); say(''); }
  else if (t.id === 'c-clear') { st.sel = []; st.focus = [null, null, null]; say(''); }
  else if (t.id === 'c-show-pct') st.show = 'pct';
  else if (t.id === 'c-show-val') st.show = 'val';
  render();
});
document.addEventListener('keydown', e => {
  const g = e.target.closest?.('[data-guide]');
  if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); st.guide = g.dataset.guide; render(); document.querySelector(`[data-guide="${st.guide}"]`)?.focus(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'c-add') { if (!t.value) return; const r = addPlayer(t.value); say(r === 'full' ? `Comparison is full (${MAX} players).` : ''); }
  else if (t.id === 'c-role') { st.role = +t.value; st.sort = 'fit'; }
  else if (t.id === 'c-season' || t.id === 'e-season') st.season = t.value;
  else if (t.id === 'e-x') st.x = t.value;
  else if (t.id === 'e-y') st.y = t.value;
  else return;
  render();
});
$('g-q').addEventListener('input', e => { st.q = e.target.value; renderGlossary(); window.claude?.hot?.snapshot?.(() => st); });

const roR = new ResizeObserver(() => drawRadar()); roR.observe($('radar'));
const roS = new ResizeObserver(() => drawScatter()); roS.observe($('scatter'));

function start(d) {
  if (d && d.pos && posOf(d.pos) && Array.isArray(d.focus)) st = { ...st, ...d };
  st.sel = st.sel.filter(byId).slice(0, MAX);
  if (!st.sel.length) resetSel(6);
  $('g-q').value = st.q || '';
  render();
}
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
}

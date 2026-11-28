// Iron Meridian — all artwork is drawn here in SVG (no image files needed).
(function () {
  const { CITIES, ROUTES, cityById } = window.MERIDIAN;
  const NS = 'http://www.w3.org/2000/svg';
  // Where each city's name sits: b(elow, default), t(op), l(eft), r(ight)
  const LABELS = {};

  const HEX = {
    red: '#d62839', orange: '#f08a24', yellow: '#f4c430', green: '#2a9d5c', blue: '#2563eb',
    purple: '#8b3fd1', black: '#2b2d42', white: '#f4f1e8', gray: '#b9b3a6', wild: '#ffffff',
  };

  // ---------- geometry for a route ----------
  function routePath(r) {
    const A = cityById[r.a], B = cityById[r.b];
    const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
    const nx = -dy / d, ny = dx / d;
    const off = r.side * 5.5;
    const ax = A.x + nx * off, ay = A.y + ny * off, bx = B.x + nx * off, by = B.y + ny * off;
    const curve = r.curve || 0;
    const cx = (ax + bx) / 2 + nx * curve * d, cy = (ay + by) / 2 + ny * curve * d;
    const pt = (t) => curve
      ? [(1 - t) * (1 - t) * ax + 2 * (1 - t) * t * cx + t * t * bx, (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * cy + t * t * by]
      : [ax + (bx - ax) * t, ay + (by - ay) * t];
    // arc length table
    const N = 120, table = [0]; let prev = pt(0);
    for (let i = 1; i <= N; i++) { const p = pt(i / N); table.push(table[i - 1] + Math.hypot(p[0] - prev[0], p[1] - prev[1])); prev = p; }
    const total = table[N];
    const at = (s) => { // point + angle at arc length s
      let i = 1; while (i < N && table[i] < s) i++;
      const t0 = (i - 1) / N, t1 = i / N, f = (s - table[i - 1]) / (table[i] - table[i - 1] || 1);
      const t = t0 + (t1 - t0) * f;
      const p = pt(t), q = pt(Math.min(1, t + 0.01)), o = pt(Math.max(0, t - 0.01));
      return { x: p[0], y: p[1], angle: Math.atan2(q[1] - o[1], q[0] - o[0]) * 180 / Math.PI };
    };
    const margin = 12, gap = 3;
    const usable = total - margin * 2;
    const seg = (usable - gap * (r.length - 1)) / r.length;
    const segs = [];
    for (let i = 0; i < r.length; i++) segs.push({ ...at(margin + i * (seg + gap) + seg / 2), len: seg });
    return { segs, mid: at(total / 2) };
  }
  const geometry = {};
  ROUTES.forEach((r) => (geometry[r.id] = routePath(r)));

  // ---------- background terrain ----------
  function terrain() {
    const GEO = window.GEO;
    const rand = mulberry(7);
    const P = GEO.project;
    const smooth = (pts) => { // closed Catmull-Rom path for a hand-drawn look
      const n = pts.length; let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
      for (let i = 0; i < n; i++) {
        const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
        const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
        d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
      }
      return d + 'Z';
    };
    const landPaths = Object.values(GEO.projected).map(smooth);
    let s = `
    <defs>
      <radialGradient id="sea" cx="45%" cy="45%" r="80%"><stop offset="0" stop-color="#8fcde0"/><stop offset="1" stop-color="#3f7fa6"/></radialGradient>
      <linearGradient id="land" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9e1c4"/><stop offset=".6" stop-color="#e2d6a8"/><stop offset="1" stop-color="#d6c690"/></linearGradient>
      <pattern id="waves" width="46" height="22" patternUnits="userSpaceOnUse"><path d="M2 12 q 5 -6 10 0 t 10 0" fill="none" stroke="#ffffff" stroke-opacity=".25" stroke-width="1.3"/></pattern>
      <pattern id="paper" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".6" fill="#8a7b4f" fill-opacity=".12"/></pattern>
      <filter id="shadow" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#0b2233" flood-opacity=".35"/></filter>
      <clipPath id="landclip">${landPaths.map((d) => `<path d="${d}"/>`).join('')}</clipPath>
    </defs>
    <rect width="1200" height="780" fill="url(#sea)"/>
    <rect width="1200" height="780" fill="url(#waves)" class="waves"/>
    <g fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="7">${landPaths.map((d) => `<path d="${d}"/>`).join('')}</g>
    <g filter="url(#shadow)">${landPaths.map((d) => `<path d="${d}" fill="url(#land)" stroke="#8f7d4a" stroke-width="1.6"/>`).join('')}</g>
    <rect width="1200" height="780" fill="url(#paper)" clip-path="url(#landclip)" pointer-events="none"/>`;
    // rivers (decorative, freehand)
    const rivers = [
      [[47.6, 8.0], [48.6, 8.2], [49.9, 8.3], [50.6, 7.3], [51.5, 6.6], [51.9, 5.5]], // Rhine-ish
      [[48.0, 9.0], [48.4, 11.5], [48.3, 14.5], [48.0, 17.3], [47.6, 19.0], [46.0, 18.9], [44.8, 20.5], [44.6, 22.5], [43.7, 24.5], [44.0, 27.0], [45.2, 28.7]], // Danube-ish
      [[47.0, 4.5], [47.5, 2.0], [47.3, 0.5], [47.2, -1.5]], // Loire-ish
      [[50.5, 30.5], [49.0, 32.0], [47.5, 34.0], [46.6, 32.5]], // Dnieper-ish
      [[52.5, 21.0], [53.0, 19.0], [54.2, 18.8]], // Vistula-ish
      [[45.6, 7.5], [45.1, 9.0], [45.0, 11.0], [44.9, 12.3]], // Po-ish
    ];
    s += `<g fill="none" stroke="#6aaecb" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity=".8" clip-path="url(#landclip)">${rivers.map((r) => `<polyline points="${r.map(([a, b]) => P(a, b).map((v) => v.toFixed(0)).join(',')).join(' ')}"/>`).join('')}</g>`;
    // mountains
    GEO.MOUNTAINS.forEach(([la, lo, n]) => {
      const [mx, my] = P(la, lo);
      for (let i = 0; i < n; i++) {
        const x = mx + (rand() - 0.5) * 70, y = my + (rand() - 0.5) * 30, h = 15 + rand() * 12, w = h * 0.9;
        s += `<g class="mtn"><path d="M${x - w} ${y + h / 2} L${x} ${y - h / 2} L${x + w} ${y + h / 2}Z" fill="#b3a27a" stroke="#7a6b4b" stroke-width="1"/>
          <path d="M${x - w * .28} ${y - h * .2} L${x} ${y - h / 2} L${x + w * .28} ${y - h * .2} L${x + w * .1} ${y - h * .12} L${x} ${y - h * .22} L${x - w * .12} ${y - h * .1}Z" fill="#fbfaf5"/>
          <path d="M${x} ${y - h / 2} L${x + w} ${y + h / 2} L${x + w * .25} ${y + h / 2}Z" fill="#000" opacity=".12"/></g>`;
      }
    });
    GEO.FORESTS.forEach(([la, lo, n]) => {
      const [fx, fy] = P(la, lo);
      for (let i = 0; i < n; i++) {
        const x = fx + (rand() - 0.5) * 70, y = fy + (rand() - 0.5) * 40, r = 4.5 + rand() * 3;
        s += `<g class="tree"><rect x="${x - 1}" y="${y}" width="2" height="${r}" fill="#6b4f2a"/><circle cx="${x}" cy="${y - 1}" r="${r}" fill="#6aa35e"/><circle cx="${x - r * .3}" cy="${y - r * .4}" r="${r * .45}" fill="#86c477"/></g>`;
      }
    });
    s += `<g class="sea-names">${GEO.SEAS.map(([n, la, lo]) => { const [x, y] = P(la, lo); return `<text x="${x}" y="${y}" text-anchor="middle">${n}</text>`; }).join('')}</g>`;
    s += `
    <g transform="translate(60 735)" class="compass"><circle r="24" fill="#f6efd8" stroke="#7a6b4b" stroke-width="2"/>
      <path d="M0 -22 L5 0 L0 22 L-5 0Z" fill="#c0392b"/><path d="M-22 0 L0 5 L22 0 L0 -5Z" fill="#34495e"/>
      <text y="-28" text-anchor="middle" font-size="12" font-weight="700" fill="#f6efd8">N</text></g>
    <g transform="translate(150 470)"><g class="ship"><path d="M-16 0 L16 0 L10 7 L-10 7Z" fill="#6b4f2a"/><path d="M0 -20 L0 0 M0 -18 L12 -4 L0 -4Z" stroke="#4a3a20" stroke-width="1.6" fill="#f6efd8"/></g></g>
    <g class="title-cartouche" transform="translate(330 756)">
      <rect x="-150" y="-17" width="300" height="32" rx="16" fill="#1d3557" stroke="#f1c453" stroke-width="2"/>
      <text text-anchor="middle" y="6" font-size="14" font-weight="800" letter-spacing="2" fill="#f1c453">IRON MERIDIAN · EUROPA</text></g>`;
    return s;
  }

  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function buildMap(container) {
    let s = `<svg class="map" viewBox="0 0 1200 780" xmlns="${NS}">${terrain()}<g id="routes">`;
    ROUTES.forEach((r) => {
      const g = geometry[r.id];
      s += `<g class="route ${r.sea ? 'sea' : ''}" data-id="${r.id}" data-color="${r.color}">`;
      if (r.sea) { const f = g.segs[0], l = g.segs[g.segs.length - 1]; s += `<line class="sea-lane" x1="${f.x.toFixed(1)}" y1="${f.y.toFixed(1)}" x2="${l.x.toFixed(1)}" y2="${l.y.toFixed(1)}"/>`; }
      g.segs.forEach((p) => {
        s += `<rect class="slot" x="${-p.len / 2}" y="-4.5" width="${p.len}" height="9" rx="2" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.angle.toFixed(1)})" fill="${HEX[r.color]}" />`;
      });
      s += `<g class="cars"></g></g>`;
    });
    s += `</g><g id="cities">`;
    CITIES.forEach((c) => {
      const lp = LABELS[c.id] || 'b';
      const lx = lp === 'r' ? 11 : lp === 'l' ? -11 : 0, ly = lp === 'b' ? 21 : lp === 't' ? -13 : 4;
      const anchor = lp === 'r' ? 'start' : lp === 'l' ? 'end' : 'middle';
      s += `<g class="city ${c.boom ? 'boom' : ''}" data-id="${c.id}" transform="translate(${c.x} ${c.y})">
        <circle class="pulse" r="14"/>
        ${c.boom
          ? `<path class="star" d="${starPath(0, 0, 12, 5.5, 5)}"/>`
          : `<circle class="dot" r="7"/><circle r="2.6" fill="#1d3557"/>`}
        <text class="label" x="${lx}" y="${ly}" text-anchor="${anchor}">${c.name}</text>
      </g>`;
    });
    s += `</g><g id="fx"></g></svg>`;
    container.innerHTML = s;
    return container.querySelector('svg');
  }

  function starPath(cx, cy, R, r, n) {
    let d = '';
    for (let i = 0; i < n * 2; i++) {
      const rad = i % 2 ? r : R, a = Math.PI / n * i - Math.PI / 2;
      d += (i ? 'L' : 'M') + (cx + rad * Math.cos(a)).toFixed(1) + ' ' + (cy + rad * Math.sin(a)).toFixed(1);
    }
    return d + 'Z';
  }

  // Place a player's train cars on a route. animate=true makes them drop in.
  function placeCars(svg, routeId, color, initial, animate) {
    const g = svg.querySelector(`.route[data-id="${routeId}"] .cars`);
    if (!g || g.childNodes.length) return;
    geometry[routeId].segs.forEach((p, i) => {
      const el = document.createElementNS(NS, 'g');
      el.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.angle.toFixed(1)})`);
      const w = p.len;
      el.innerHTML = `<g class="car ${animate ? 'drop' : ''}" style="animation-delay:${i * 110}ms">
        <rect x="${-w / 2}" y="-5.5" width="${w}" height="11" rx="2.5" fill="${color}" stroke="#fff" stroke-width="1.6"/>
        <rect x="${-w / 2 + 3}" y="-2.5" width="${Math.max(2, w / 2 - 5)}" height="5" rx="1" fill="#ffffff" opacity=".55"/>
        <rect x="${2}" y="-2.5" width="${Math.max(2, w / 2 - 5)}" height="6" rx="1" fill="#ffffff" opacity=".55"/>
        ${i === 0 ? `<text y="3.5" x="0" text-anchor="middle" font-size="8" font-weight="800" fill="#fff" stroke="${color}" stroke-width="2" paint-order="stroke">${initial}</text>` : ''}
      </g>`;
      g.appendChild(el);
    });
    svg.querySelector(`.route[data-id="${routeId}"]`).classList.add('claimed');
  }

  function floatText(svg, routeId, text, color) {
    const m = geometry[routeId].mid;
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', m.x); t.setAttribute('y', m.y - 8);
    t.setAttribute('class', 'float-pts'); t.setAttribute('fill', color);
    t.textContent = text;
    svg.querySelector('#fx').appendChild(t);
    setTimeout(() => t.remove(), 1900);
    // steam puffs
    for (let i = 0; i < 6; i++) {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', m.x + (Math.random() - .5) * 30); c.setAttribute('cy', m.y);
      c.setAttribute('r', 5 + Math.random() * 5); c.setAttribute('class', 'puff');
      c.style.animationDelay = (i * 90) + 'ms';
      svg.querySelector('#fx').appendChild(c);
      setTimeout(() => c.remove(), 1800);
    }
  }

  // ---------- cards ----------
  const LOCO = `<svg viewBox="0 0 64 40" class="loco"><path d="M6 30h50v4H6z" fill="currentColor" opacity=".55"/>
    <rect x="10" y="12" width="26" height="16" rx="3" fill="currentColor"/><rect x="36" y="6" width="16" height="22" rx="2" fill="currentColor"/>
    <rect x="39" y="9" width="10" height="7" rx="1" fill="#fff" opacity=".7"/><rect x="14" y="4" width="6" height="8" fill="currentColor"/>
    <circle cx="17" cy="31" r="5" fill="currentColor"/><circle cx="31" cy="31" r="5" fill="currentColor"/><circle cx="46" cy="31" r="5" fill="currentColor"/>
    <circle cx="17" cy="31" r="2" fill="#fff" opacity=".6"/><circle cx="31" cy="31" r="2" fill="#fff" opacity=".6"/><circle cx="46" cy="31" r="2" fill="#fff" opacity=".6"/>
    <path d="M4 28 L10 20 L10 28Z" fill="currentColor"/></svg>`;
  const COMET = `<svg viewBox="0 0 64 40" class="loco"><defs><linearGradient id="tail" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>
    <path d="M2 34 L40 16 L44 24Z" fill="url(#tail)"/><path d="${starPath(46, 18, 14, 6, 5)}" fill="#fff" stroke="#f1c453" stroke-width="2"/></svg>`;

  function cardHTML(color, extra = '') {
    const name = window.MERIDIAN.COLOR_NAMES[color];
    return `<div class="card card-${color} ${extra}" data-color="${color}"><div class="card-inner">
      <div class="card-name">${name}</div>${color === 'wild' ? COMET : LOCO}<div class="card-foot">${color === 'wild' ? 'any colour' : 'freight'}</div></div></div>`;
  }
  function cardBackHTML(label) {
    return `<div class="card card-back"><div class="card-inner"><div class="back-emblem">IM</div><div class="card-foot">${label || ''}</div></div></div>`;
  }

  function miniMap(a, b, done) {
    let s = `<svg viewBox="0 0 1200 780" class="mini">`;
    s += `<rect width="1200" height="780" rx="40" fill="#e9dfbf"/>`;
    CITIES.forEach((c) => (s += `<circle cx="${c.x}" cy="${c.y}" r="14" fill="#a89874"/>`));
    const A = cityById[a], B = cityById[b];
    s += `<line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" stroke="${done ? '#2a9d5c' : '#d62839'}" stroke-width="16" stroke-dasharray="40 26" stroke-linecap="round"/>`;
    s += `<circle cx="${A.x}" cy="${A.y}" r="34" fill="#1d3557"/><circle cx="${B.x}" cy="${B.y}" r="34" fill="#1d3557"/></svg>`;
    return s;
  }
  function contractHTML(c, opts = {}) {
    return `<div class="contract ${c.done ? 'done' : ''} ${opts.selectable ? 'selectable' : ''}" data-id="${c.id}" data-a="${c.a}" data-b="${c.b}">
      ${miniMap(c.a, c.b, c.done)}
      <div class="contract-text"><div class="contract-cities">${cityById[c.a].name}<br><span>→</span>${cityById[c.b].name}</div>
      <div class="contract-pts">${c.points}</div></div>${c.done ? '<div class="stamp">DELIVERED</div>' : ''}</div>`;
  }

  window.ART = { HEX, buildMap, placeCars, floatText, cardHTML, cardBackHTML, contractHTML, geometry, starPath };
})();

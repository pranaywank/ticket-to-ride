// Iron Meridian — rules engine. Pure game logic, no networking.
const M = require('./shared/map.js');
const { ROUTES, CONTRACTS, CARD_COLORS, ROUTE_POINTS, RULES, cityById } = M;
const routeById = {};
ROUTES.forEach((r) => (routeById[r.id] = r));

const PLAYER_COLORS = ['#ff4f9a', '#14b8a6', '#b8682f', '#4f46e5', '#84cc16'];

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function newGame(members) {
  const deck = [];
  CARD_COLORS.forEach((c) => { for (let i = 0; i < RULES.cardsPerColor; i++) deck.push(c); });
  for (let i = 0; i < RULES.wildCards; i++) deck.push('wild');
  shuffle(deck);
  const contracts = shuffle(CONTRACTS.map((c) => c.id));
  const players = shuffle(members.slice()).map((m, i) => ({
    id: m.id, name: m.name, color: PLAYER_COLORS[i],
    hand: {}, contracts: [], offered: [], trains: RULES.trainsPerPlayer,
    score: 0, ready: false, boomBonus: 0,
  }));
  const g = {
    phase: 'setup', players, deck, discard: [], market: [], contractDeck: contracts,
    claims: {}, boomClaimed: {}, turn: 0, pending: null, finalTurns: null,
    log: [], results: null, turnNumber: 1, lastEvent: null, mapVersion: 'europe-1',
  };
  players.forEach((p) => {
    for (let i = 0; i < RULES.startingCards; i++) addCard(p, drawFromDeck(g));
    p.offered = g.contractDeck.splice(0, RULES.contractsOfferedStart);
  });
  refillMarket(g);
  log(g, 'The rails are laid. Each conductor chooses at least 2 contracts.');
  return g;
}

function log(g, text) {
  g.log.push({ t: Date.now(), text });
  if (g.log.length > 80) g.log.shift();
}

function addCard(p, c) { if (c) p.hand[c] = (p.hand[c] || 0) + 1; }

function drawFromDeck(g) {
  if (!g.deck.length) {
    if (!g.discard.length) return null;
    g.deck = shuffle(g.discard);
    g.discard = [];
  }
  return g.deck.pop();
}

function refillMarket(g) {
  for (let guard = 0; guard < 5; guard++) {
    while (g.market.length < RULES.marketSize) {
      const c = drawFromDeck(g);
      if (!c) break;
      g.market.push(c);
    }
    const wilds = g.market.filter((c) => c === 'wild').length;
    const totalLeft = g.deck.length + g.discard.length;
    if (wilds >= RULES.marketSweepComets && totalLeft >= RULES.marketSize) {
      g.discard.push(...g.market);
      g.market = [];
      log(g, 'Four Comets in the market! The market is swept and redealt.');
    } else break;
  }
}

function current(g) { return g.players[g.turn]; }

class RuleError extends Error {}
function fail(msg) { throw new RuleError(msg); }

function nextTurn(g) {
  const p = current(g);
  g.pending = null;
  if (g.finalTurns !== null) {
    g.finalTurns--;
    if (g.finalTurns <= 0) return endGame(g);
  } else if (p.trains <= RULES.endTrigger) {
    g.finalTurns = g.players.length; // everyone, including the trigger, plays once more
    log(g, `${p.name} has only ${p.trains} trains left — every conductor gets one final turn!`);
  }
  g.turn = (g.turn + 1) % g.players.length;
  g.turnNumber++;
}

// ---------- actions ----------
function act(g, userId, a) {
  const before = g.lastEvent;
  const out = actInner(g, userId, a);
  if (g.lastEvent && g.lastEvent !== before) g.lastEvent.seq = g.seq = (g.seq || 0) + 1;
  return out;
}

function actInner(g, userId, a) {
  const me = g.players.find((p) => p.id === userId);
  if (!me) fail('You are not in this game.');
  if (g.phase === 'ended') fail('The game is over.');

  if (g.phase === 'setup') {
    if (a.type !== 'keepContracts') fail('Choose your starting contracts first.');
    if (me.ready) fail('You already chose.');
    keepContracts(g, me, a.keep, RULES.contractsKeepStart);
    me.ready = true;
    if (g.players.every((p) => p.ready)) {
      g.phase = 'play';
      log(g, `All aboard! ${current(g).name} takes the first turn.`);
    }
    return;
  }

  if (current(g).id !== userId) fail('It is not your turn.');

  switch (a.type) {
    case 'drawDeck': {
      if (g.pending && g.pending !== 'drew1') fail('Finish choosing contracts first.');
      const c = drawFromDeck(g);
      if (!c) fail('The draw pile is empty.');
      addCard(me, c);
      g.lastEvent = { type: 'draw', player: me.id, from: 'deck', card: null };
      if (g.pending === 'drew1') { log(g, `${me.name} drew 2 cards.`); nextTurn(g); }
      else {
        g.pending = 'drew1';
        if (!g.deck.length && !g.discard.length && g.market.every((m) => m === 'wild')) nextTurn(g);
      }
      return { card: c };
    }
    case 'drawMarket': {
      if (g.pending && g.pending !== 'drew1') fail('Finish choosing contracts first.');
      const i = a.index;
      const c = g.market[i];
      if (!c) fail('No card there.');
      if (c === 'wild' && g.pending === 'drew1') fail('A face-up Comet can only be taken as your first draw.');
      g.market.splice(i, 1);
      addCard(me, c);
      refillMarket(g);
      g.lastEvent = { type: 'draw', player: me.id, from: 'market', index: i, card: c };
      if (c === 'wild') { log(g, `${me.name} took a face-up Comet.`); nextTurn(g); }
      else if (g.pending === 'drew1') { log(g, `${me.name} drew 2 cards.`); nextTurn(g); }
      else {
        g.pending = 'drew1';
        // If nothing more can be drawn, end the turn.
        if (!g.deck.length && !g.discard.length && g.market.every((m) => m === 'wild')) nextTurn(g);
      }
      return { card: c };
    }
    case 'drawContracts': {
      if (g.pending) fail('You already started another action this turn.');
      if (!g.contractDeck.length) fail('No contracts left.');
      me.offered = g.contractDeck.splice(0, RULES.contractsOffered);
      g.pending = 'contracts';
      return;
    }
    case 'keepContracts': {
      if (g.pending !== 'contracts') fail('You have no contracts to choose from.');
      const n = keepContracts(g, me, a.keep, RULES.contractsKeep);
      log(g, `${me.name} took ${n} new contract${n > 1 ? 's' : ''}.`);
      nextTurn(g);
      return;
    }
    case 'claim': return claim(g, me, a.routeId, a.color);
    default: fail('Unknown action.');
  }
}

function keepContracts(g, p, keep, min) {
  keep = Array.isArray(keep) ? keep.filter((id) => p.offered.includes(id)) : [];
  keep = [...new Set(keep)];
  if (keep.length < Math.min(min, p.offered.length)) fail(`Keep at least ${min} contract${min > 1 ? 's' : ''}.`);
  p.contracts.push(...keep);
  const back = p.offered.filter((id) => !keep.includes(id));
  g.contractDeck.push(...back); // returned to the bottom
  p.offered = [];
  return keep.length;
}

function canPay(p, route, color) {
  const wild = p.hand.wild || 0;
  if (color === 'wild') return wild >= route.length;
  if (route.color !== 'gray' && color !== route.color) return false;
  return (p.hand[color] || 0) + wild >= route.length && (p.hand[color] || 0) > 0;
}

function claim(g, me, routeId, color) {
  if (g.pending) fail('You already started another action this turn.');
  const r = routeById[routeId];
  if (!r) fail('Unknown route.');
  if (g.claims[r.id]) fail('That route is already taken.');
  if (r.twin) {
    const owner = g.claims[r.twin];
    if (owner === me.id) fail('You cannot claim both tracks of a double route.');
    if (owner && g.players.length < 4) fail('In 2–3 player games only one track of a double route can be used.');
  }
  if (me.trains < r.length) fail('Not enough trains left.');
  if (!canPay(me, r, color)) fail('You do not have the right cards for that route.');
  let need = r.length;
  const spent = [];
  if (color !== 'wild') {
    const use = Math.min(me.hand[color] || 0, need);
    me.hand[color] -= use; need -= use;
    for (let i = 0; i < use; i++) spent.push(color);
  }
  me.hand.wild = (me.hand.wild || 0) - need;
  for (let i = 0; i < need; i++) spent.push('wild');
  g.discard.push(...spent);
  me.trains -= r.length;
  const pts = ROUTE_POINTS[r.length];
  me.score += pts;
  g.claims[r.id] = me.id;
  const msgs = [`${me.name} claimed ${cityById[r.a].name} – ${cityById[r.b].name} for ${pts} pts.`];
  let bonus = 0;
  [r.a, r.b].forEach((cid) => {
    if (cityById[cid].boom && !g.boomClaimed[cid]) {
      g.boomClaimed[cid] = me.id;
      me.score += RULES.boomTownBonus; me.boomBonus += RULES.boomTownBonus; bonus += RULES.boomTownBonus;
      msgs.push(`${me.name} is first into boomtown ${cityById[cid].name}: +${RULES.boomTownBonus}!`);
    }
  });
  msgs.forEach((m) => log(g, m));
  g.lastEvent = { type: 'claim', player: me.id, route: r.id, points: pts + bonus };
  nextTurn(g);
}

// ---------- scoring helpers ----------
function playerEdges(g, pid) { return ROUTES.filter((r) => g.claims[r.id] === pid); }

function connected(edges, a, b) {
  const adj = {};
  edges.forEach((r) => { (adj[r.a] = adj[r.a] || []).push(r.b); (adj[r.b] = adj[r.b] || []).push(r.a); });
  const seen = { [a]: true }; const st = [a];
  while (st.length) {
    const u = st.pop();
    if (u === b) return true;
    (adj[u] || []).forEach((v) => { if (!seen[v]) { seen[v] = true; st.push(v); } });
  }
  return false;
}

function longestLine(edges) {
  const adj = {};
  edges.forEach((r, i) => {
    (adj[r.a] = adj[r.a] || []).push([r.b, i]);
    (adj[r.b] = adj[r.b] || []).push([r.a, i]);
  });
  let best = 0;
  const used = new Array(edges.length).fill(false);
  function dfs(u, len) {
    if (len > best) best = len;
    (adj[u] || []).forEach(([v, i]) => {
      if (!used[i]) { used[i] = true; dfs(v, len + edges[i].length); used[i] = false; }
    });
  }
  Object.keys(adj).forEach((c) => dfs(c, 0));
  return best;
}

function contractStatus(g, p) {
  const edges = playerEdges(g, p.id);
  return p.contracts.map((id) => {
    const c = CONTRACTS.find((x) => x.id === id);
    return { ...c, done: connected(edges, c.a, c.b) };
  });
}

function endGame(g) {
  g.phase = 'ended';
  const lines = g.players.map((p) => longestLine(playerEdges(g, p.id)));
  const maxLine = Math.max(...lines);
  g.results = g.players.map((p, i) => {
    const cs = contractStatus(g, p);
    const plus = cs.filter((c) => c.done).reduce((s, c) => s + c.points, 0);
    const minus = cs.filter((c) => !c.done).reduce((s, c) => s + c.points, 0);
    const routePts = p.score - p.boomBonus;
    const longest = maxLine > 0 && lines[i] === maxLine ? RULES.longestLineBonus : 0;
    const total = p.score + plus - minus + longest;
    return {
      id: p.id, name: p.name, color: p.color, routePts, boom: p.boomBonus,
      contractsDone: cs.filter((c) => c.done).length, contractsTotal: cs.length,
      plus, minus, longestLen: lines[i], longest, total, contracts: cs,
    };
  }).sort((a, b) => b.total - a.total || b.contractsDone - a.contractsDone);
  g.players.forEach((p) => { p.final = g.results.find((r) => r.id === p.id).total; });
  log(g, `Final whistle! ${g.results[0].name} wins with ${g.results[0].total} points.`);
}

// What a given user is allowed to see.
function view(g, userId) {
  return {
    phase: g.phase, turn: g.turn, pending: current(g).id === userId ? g.pending : null,
    finalTurns: g.finalTurns, turnNumber: g.turnNumber,
    market: g.market, deckCount: g.deck.length, discardCount: g.discard.length,
    contractDeckCount: g.contractDeck.length, claims: g.claims, boomClaimed: g.boomClaimed,
    log: g.log.slice(-40), results: g.results, lastEvent: g.lastEvent,
    players: g.players.map((p) => {
      const mine = p.id === userId;
      const handCount = Object.values(p.hand).reduce((s, n) => s + n, 0);
      return {
        id: p.id, name: p.name, color: p.color, trains: p.trains, score: p.final !== undefined ? p.final : p.score,
        handCount, contractCount: p.contracts.length, ready: p.ready,
        hand: mine ? p.hand : undefined,
        contracts: mine ? contractStatus(g, p) : undefined,
        offered: mine ? p.offered.map((id) => CONTRACTS.find((c) => c.id === id)) : undefined,
      };
    }),
  };
}

module.exports = { newGame, act, view, RuleError, longestLine, connected, PLAYER_COLORS };

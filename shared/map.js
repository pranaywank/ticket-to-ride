// Iron Meridian — Europe edition.
// Shared by the server (rules) and the browser (drawing). Works in Node and the browser.
(function (root) {
  // Real European cities, placed with a stretched map projection (see shared/geo.js).
  const CITIES = [
    { id: 'dublin', name: 'Dublin', x: 127, y: 271 },
    { id: 'glasgow', name: 'Glasgow', x: 180, y: 198 },
    { id: 'manchester', name: 'Manchester', x: 232, y: 267 },
    { id: 'london', name: 'London', x: 287, y: 324 },
    { id: 'lisbon', name: 'Lisbon', x: 52, y: 695 },
    { id: 'porto', name: 'Porto', x: 66, y: 625 },
    { id: 'seville', name: 'Seville', x: 134, y: 734 },
    { id: 'madrid', name: 'Madrid', x: 194, y: 646 },
    { id: 'valencia', name: 'Valencia', x: 280, y: 673 },
    { id: 'barcelona', name: 'Barcelona', x: 346, y: 618 },
    { id: 'bordeaux', name: 'Bordeaux', x: 275, y: 518 },
    { id: 'toulouse', name: 'Toulouse', x: 327, y: 554 },
    { id: 'nantes', name: 'Nantes', x: 250, y: 449 },
    { id: 'paris', name: 'Paris', x: 351, y: 401 },
    { id: 'lyon', name: 'Lyon', x: 416, y: 491, boom: true },
    { id: 'marseille', name: 'Marseille', x: 430, y: 562 },
    { id: 'brussels', name: 'Brussels', x: 403, y: 343 },
    { id: 'cologne', name: 'Cologne', x: 471, y: 341 },
    { id: 'hamburg', name: 'Hamburg', x: 550, y: 265, boom: true },
    { id: 'zurich', name: 'Zurich', x: 512, y: 444 },
    { id: 'milan', name: 'Milan', x: 529, y: 500, boom: true },
    { id: 'florence', name: 'Florence', x: 583, y: 549 },
    { id: 'rome', name: 'Rome', x: 615, y: 603 },
    { id: 'naples', name: 'Naples', x: 661, y: 633 },
    { id: 'palermo', name: 'Palermo', x: 637, y: 713 },
    { id: 'munich', name: 'Munich', x: 591, y: 422 },
    { id: 'prague', name: 'Prague', x: 665, y: 366, boom: true },
    { id: 'berlin', name: 'Berlin', x: 638, y: 295 },
    { id: 'copenhagen', name: 'Copenhagen', x: 617, y: 203 },
    { id: 'oslo', name: 'Oslo', x: 570, y: 81 },
    { id: 'gothenburg', name: 'Gothenburg', x: 601, y: 144 },
    { id: 'stockholm', name: 'Stockholm', x: 760, y: 97 },
    { id: 'helsinki', name: 'Helsinki', x: 938, y: 73 },
    { id: 'riga', name: 'Riga', x: 917, y: 166 },
    { id: 'gdansk', name: 'Gdańsk', x: 775, y: 242 },
    { id: 'warsaw', name: 'Warsaw', x: 836, y: 303, boom: true },
    { id: 'krakow', name: 'Kraków', x: 808, y: 366 },
    { id: 'vienna', name: 'Vienna', x: 716, y: 420 },
    { id: 'budapest', name: 'Budapest', x: 785, y: 441, boom: true },
    { id: 'zagreb', name: 'Zagreb', x: 705, y: 490 },
    { id: 'belgrade', name: 'Belgrade', x: 822, y: 519 },
    { id: 'bucharest', name: 'Bucharest', x: 969, y: 530 },
    { id: 'sofia', name: 'Sofia', x: 896, y: 580 },
    { id: 'thessaloniki', name: 'Thessaloniki', x: 886, y: 639 },
    { id: 'athens', name: 'Athens', x: 907, y: 717 },
    { id: 'istanbul', name: 'Istanbul', x: 1043, y: 629 },
    { id: 'odesa', name: 'Odesa', x: 1089, y: 470 },
    { id: 'kyiv', name: 'Kyiv', x: 1084, y: 355 },
    { id: 'minsk', name: 'Minsk', x: 1007, y: 255 },
    { id: 'vilnius', name: 'Vilnius', x: 947, y: 232 },
    { id: 'lviv', name: 'Lviv', x: 915, y: 373 },
  ];

  // Iron Meridian's own route network: [from, to, colour, secondColour (double track) | null, options]
  const R = [
    ['dublin', 'manchester', 'gray', null, { sea: true }],
    ['glasgow', 'dublin', 'gray', null, { sea: true }],
    ['london', 'brussels', 'gray'],
    ['helsinki', 'stockholm', 'gray', null, { sea: true }],
    ['helsinki', 'riga', 'yellow'],
    ['naples', 'palermo', 'gray', null, { sea: true }],
    ['copenhagen', 'gothenburg', 'gray', null, { sea: true }],
    ['oslo', 'gothenburg', 'orange'],
    ['oslo', 'stockholm', 'red'],
    ['barcelona', 'marseille', 'gray', null, { sea: true }],
    ['istanbul', 'athens', 'gray', null, { sea: true }],
    ['lisbon', 'seville', 'black'],
    ['lisbon', 'madrid', 'green'],
    ['palermo', 'rome', 'gray', null, { sea: true }],
    ['rome', 'naples', 'gray'],
    ['zurich', 'milan', 'purple'],
    ['sofia', 'thessaloniki', 'white'],
    ['florence', 'rome', 'blue'],
    ['bordeaux', 'toulouse', 'purple', 'white'],
    ['minsk', 'vilnius', 'black'],
    ['barcelona', 'toulouse', 'blue'],
    ['brussels', 'cologne', 'orange'],
    ['warsaw', 'krakow', 'yellow'],
    ['vienna', 'zagreb', 'orange', 'gray'],
    ['lisbon', 'porto', 'purple'],
    ['vienna', 'budapest', 'white', 'black'],
    ['lyon', 'marseille', 'blue'],
    ['riga', 'vilnius', 'green'],
    ['milan', 'florence', 'red'],
    ['bordeaux', 'nantes', 'yellow'],
    ['prague', 'vienna', 'green'],
    ['prague', 'berlin', 'purple', 'blue'],
    ['paris', 'brussels', 'white'],
    ['krakow', 'budapest', 'orange', 'red'],
    ['manchester', 'london', 'black'],
    ['thessaloniki', 'athens', 'yellow'],
    ['zurich', 'munich', 'green', 'black'],
    ['valencia', 'barcelona', 'gray', null, { sea: true }],
    ['gdansk', 'warsaw', 'gray'],
    ['budapest', 'belgrade', 'blue'],
    ['glasgow', 'manchester', 'white'],
    ['bucharest', 'sofia', 'purple'],
    ['madrid', 'valencia', 'gray'],
    ['hamburg', 'copenhagen', 'gray', null, { sea: true }],
    ['munich', 'prague', 'orange'],
    ['hamburg', 'berlin', 'red'],
    ['budapest', 'zagreb', 'gray'],
    ['berlin', 'copenhagen', 'gray', null, { sea: true }],
    ['belgrade', 'sofia', 'yellow'],
    ['milan', 'munich', 'blue'],
    ['london', 'paris', 'purple', 'orange'],
    ['toulouse', 'marseille', 'black', 'green'],
    ['warsaw', 'lviv', 'white', 'red'],
    ['seville', 'madrid', 'yellow'],
    ['krakow', 'vienna', 'blue'],
    ['lyon', 'zurich', 'white'],
    ['krakow', 'lviv', 'green'],
    ['toulouse', 'lyon', 'gray'],
    ['cologne', 'hamburg', 'black'],
    ['cologne', 'zurich', 'gray'],
    ['paris', 'lyon', 'red', 'yellow'],
    ['nantes', 'paris', 'green'],
    ['lyon', 'milan', 'gray'],
    ['odesa', 'kyiv', 'gray'],
    ['marseille', 'milan', 'orange', 'gray'],
    ['zagreb', 'belgrade', 'purple'],
    ['bucharest', 'istanbul', 'black', 'white'],
    ['munich', 'vienna', 'purple'],
    ['kyiv', 'minsk', 'orange'],
    ['riga', 'minsk', 'blue', 'red'],
    ['florence', 'munich', 'yellow'],
    ['valencia', 'toulouse', 'orange'],
    ['gdansk', 'krakow', 'white'],
    ['porto', 'madrid', 'black'],
    ['london', 'nantes', 'blue'],
    ['warsaw', 'vilnius', 'gray'],
    ['munich', 'zagreb', 'red'],
    ['paris', 'cologne', 'blue'],
    ['bucharest', 'odesa', 'green'],
    ['belgrade', 'thessaloniki', 'black'],
    ['bordeaux', 'paris', 'black'],
    ['prague', 'krakow', 'black', 'purple'],
    ['bordeaux', 'lyon', 'orange', 'green'],
    ['vilnius', 'lviv', 'yellow'],
    ['budapest', 'lviv', 'gray'],
    ['berlin', 'gdansk', 'yellow', 'orange'],
    ['belgrade', 'bucharest', 'red', 'orange'],
    ['minsk', 'lviv', 'purple', 'white'],
    ['madrid', 'bordeaux', 'gray'],
    ['sofia', 'istanbul', 'blue'],
    ['thessaloniki', 'istanbul', 'gray', null, { sea: true }],
    ['seville', 'valencia', 'white'],
    ['riga', 'warsaw', 'purple'],
    ['riga', 'gdansk', 'black'],
    ['madrid', 'toulouse', 'gray'],
    ['istanbul', 'odesa', 'gray', null, { sea: true }],
    ['bucharest', 'lviv', 'blue'],
    ['cologne', 'berlin', 'green'],
  ];

  const cityById = {};
  CITIES.forEach((c) => (cityById[c.id] = c));

  const ROUTES = [];
  R.forEach(([a, b, color, color2, opts]) => {
    const curve = 0; const sea = !!(opts && opts.sea);
    const A = cityById[a], B = cityById[b];
    const dist = Math.hypot(A.x - B.x, A.y - B.y) * (curve ? 1 + Math.abs(curve) * 0.6 : 1);
    const length = Math.max(1, Math.min(6, Math.round(dist / 38)));
    const base = a + '-' + b;
    if (color2 !== undefined && color2 !== null) {
      ROUTES.push({ id: base + '-1', a, b, color, length, twin: base + '-2', side: -1, sea });
      ROUTES.push({ id: base + '-2', a, b, color: color2, length, twin: base + '-1', side: 1, sea });
    } else {
      ROUTES.push({ id: base, a, b, color, length, twin: null, side: 0, curve: 0, sea });
    }
  });

  const CARD_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'black', 'white'];
  const COLOR_NAMES = {
    red: 'Ruby', orange: 'Amber', yellow: 'Saffron', green: 'Jade', blue: 'Cobalt',
    purple: 'Violet', black: 'Onyx', white: 'Pearl', wild: 'Comet', gray: 'Any colour',
  };
  const ROUTE_POINTS = { 1: 1, 2: 3, 3: 5, 4: 8, 5: 11, 6: 14 };

  // Shortest path (by route length) — used to price contracts fairly.
  function shortest(from, to) {
    const dist = {}; const done = {};
    CITIES.forEach((c) => (dist[c.id] = Infinity));
    dist[from] = 0;
    for (;;) {
      let u = null;
      for (const id in dist) if (!done[id] && (u === null || dist[id] < dist[u])) u = id;
      if (u === null || dist[u] === Infinity) break;
      if (u === to) return dist[u];
      done[u] = true;
      ROUTES.forEach((r) => {
        const v = r.a === u ? r.b : r.b === u ? r.a : null;
        if (v && dist[u] + r.length < dist[v]) dist[v] = dist[u] + r.length;
      });
    }
    return dist[to];
  }

  const CONTRACT_PAIRS = [
    ['dublin', 'rome'], ['lisbon', 'warsaw'], ['glasgow', 'athens'], ['seville', 'helsinki'], ['porto', 'kyiv'],
    ['london', 'istanbul'], ['oslo', 'naples'], ['madrid', 'minsk'], ['nantes', 'bucharest'], ['stockholm', 'marseille'],
    ['barcelona', 'riga'], ['paris', 'odesa'], ['manchester', 'zurich'], ['bordeaux', 'prague'], ['brussels', 'budapest'],
    ['cologne', 'krakow'], ['copenhagen', 'vienna'], ['hamburg', 'milan'], ['valencia', 'lyon'], ['toulouse', 'florence'],
    ['munich', 'belgrade'], ['gdansk', 'zagreb'], ['berlin', 'lviv'], ['vilnius', 'sofia'], ['helsinki', 'warsaw'],
    ['gothenburg', 'prague'], ['palermo', 'milan'], ['thessaloniki', 'budapest'], ['kyiv', 'istanbul'], ['minsk', 'krakow'],
    ['london', 'cologne'], ['paris', 'zurich'], ['madrid', 'barcelona'], ['rome', 'zagreb'], ['vienna', 'belgrade'],
    ['riga', 'minsk'], ['oslo', 'copenhagen'], ['sofia', 'istanbul'], ['marseille', 'milan'], ['lisbon', 'toulouse'],
  ];
  const CONTRACTS = CONTRACT_PAIRS.map(([a, b], i) => ({
    id: 'c' + i, a, b, points: shortest(a, b),
  }));

  const RULES = {
    trainsPerPlayer: 40,
    cardsPerColor: 11,
    wildCards: 12,
    startingCards: 5,
    marketSize: 6,
    marketSweepComets: 4,
    contractsOfferedStart: 4,
    contractsKeepStart: 2,
    contractsOffered: 4,
    contractsKeep: 1,
    longestLineBonus: 8,
    boomTownBonus: 4,
    endTrigger: 3,
    minPlayers: 2,
    maxPlayers: 5,
  };

  const api = { CITIES, ROUTES, CONTRACTS, CARD_COLORS, COLOR_NAMES, ROUTE_POINTS, RULES, cityById };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MERIDIAN = api;
})(typeof window !== 'undefined' ? window : globalThis);

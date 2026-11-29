// Multi-deck Hi-Lo decisions from the Playmaker charts.
// A cell is the basic play, an optional count departure, and an optional surrender.
// "Rh@0/S>=4" means surrender at a true count of 0 or higher; if you cannot
// surrender, stand at +4. The true count passed in here is already truncated.

const HIT = { base: "H", dev: null, surrender: null };
const STAND = { base: "S", dev: null, surrender: null };

const hardH17 = load([
  ["H", "H", "H", "H", "H>=2Dh", "H", "H", "H", "H", "H"],
  ["H>=1Dh", "Dh", "Dh", "Dh", "Dh", "H>=3Dh", "H", "H", "H", "H"],
  ["Dh", "Dh", "Dh", "Dh", "Dh", "Dh", "Dh", "Dh", "H>=4Dh", "H>=3Dh"],
  ["Dh", "Dh", "Dh", "Dh", "Dh", "Dh", "Dh", "Dh", "Dh", "Dh"],
  ["H>=3S", "H>=2S", "S<=0H", "S", "S", "H", "H", "H", "H", "H"],
  ["S<=-1H", "S", "S", "S", "S", "H", "H", "H", "H", "H"],
  ["S", "S", "S", "S", "S", "H", "H", "H", "H", "H"],
  ["S", "S", "S", "S", "S", "H", "H", "H", "Rh@0/S>=4", "Rh@-1/S>=5"],
  ["S", "S", "S", "S", "S", "H", "Rh@4", "Rh@0/S>=4", "Rh/S>=0", "Rh/S>=3"],
  ["S", "S", "S", "S", "S", "S", "S", "S", "S", "Rs"],
]);

const hardS17 = clone(hardH17);
hardS17[2][9] = parse("H>=4Dh");
hardS17[3][9] = parse("H>=1Dh");
hardS17[7][9] = parse("H");
hardS17[8][9] = parse("Rh");
hardS17[9][9] = parse("S");

const softH17 = load([
  ["H", "H", "H", "Dh", "Dh", "H", "H", "H", "H", "H"],
  ["H", "H", "H", "Dh", "Dh", "H", "H", "H", "H", "H"],
  ["H", "H", "Dh", "Dh", "Dh", "H", "H", "H", "H", "H"],
  ["H", "H", "Dh", "Dh", "Dh", "H", "H", "H", "H", "H"],
  ["H>=1Dh", "Dh", "Dh", "Dh", "Dh", "H", "H", "H", "H", "H"],
  ["Ds", "Ds", "Ds", "Ds", "Ds", "S", "S", "H", "H", "H"],
  ["S", "S", "S>=3Ds", "S>=1Ds", "Ds<0S", "S", "S", "S", "S", "S"],
  ["S", "S", "S", "S", "S", "S", "S", "S", "S", "S"],
]);

const softS17 = clone(softH17);
softS17[5][0] = parse("S");
softS17[6][4] = parse("S>=1Ds");

const splitsH17 = load([
  ["Ph", "Ph", "P", "P", "P", "P", "H", "H", "H", "H"],
  ["Ph", "Ph", "P", "P", "P", "P", "H", "H", "H", "H"],
  ["H", "H", "H", "Ph", "Ph>=2Dh", "H", "H", "H", "H", "H"],
  ["Dh", "Dh", "Dh", "Dh", "Dh", "Dh", "Dh", "Dh", "H>=4Dh", "H>=3Dh"],
  ["Ph>=3S", "P", "P", "P", "P", "H", "H", "H", "H", "H"],
  ["P", "P", "P", "P", "P", "P", "H", "H", "H", "H"],
  ["P", "P", "P", "P", "P", "P", "P", "P", "P", "Rp"],
  ["P", "P", "P", "P", "P", "S", "P", "P", "S", "S"],
  ["S", "S", "S>=6P", "S>=5P", "S>=4P", "S", "S", "S", "S", "S"],
  ["P", "P", "P", "P", "P", "P", "P", "P", "P", "P"],
]);

const splitsS17 = clone(splitsH17);
splitsS17[3][9] = parse("H>=4Dh");
splitsS17[6][9] = parse("P");

const NAMES = { H: "Hit", S: "Stand", D: "Double", P: "Split", R: "Surrender" };

export function tag(rank) {
  if ("23456".includes(rank)) return 1;
  if ("TJQKA".includes(rank)) return -1;
  return 0;
}

export function total(cards) {
  let sum = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.rank === "A") {
      aces += 1;
      sum += 11;
    } else if ("TJQK".includes(card.rank)) {
      sum += 10;
    } else {
      sum += Number(card.rank);
    }
  }
  while (sum > 21 && aces > 0) {
    sum -= 10;
    aces -= 1;
  }
  return { sum, soft: aces > 0, bust: sum > 21 };
}

export function isPair(cards) {
  return cards.length === 2 && pip(cards[0]) === pip(cards[1]);
}

export function insuranceCall(tc) {
  const take = tc >= 3;
  const move = take ? "Take insurance" : "Decline insurance";
  const kind = take ? "deviation" : "basic";
  const info = "The index is +3.";
  const text = `${move} insurance. ${info} True count is ${signed(tc)}.`;
  return { take, text, move, kind, info, tc };
}

export function recommend(cards, upRank, tc, rules, flags) {
  const hand = total(cards);
  if (hand.bust || hand.sum >= 21) {
    const info = hand.bust ? "Bust." : "21.";
    return { action: "S", text: info, deviation: false, move: "Stand", kind: "basic", info, tc };
  }

  let cell;
  if (cards.length === 2 && isPair(cards) && !flags.aceSplit && flags.handCount < 4) {
    const row = pip(cards[0]) === 11 ? 9 : pip(cards[0]) === 10 ? 8 : pip(cards[0]) - 2;
    cell = (rules.s17 ? splitsS17 : splitsH17)[row][column(upRank)];
  } else if (hand.soft) {
    const other = hand.sum - 11;
    const soft = rules.s17 ? softS17 : softH17;
    cell = other >= 2 && other <= 9 ? soft[other - 2][column(upRank)] : STAND;
  } else if (hand.sum <= 7) {
    cell = HIT;
  } else if (hand.sum >= 18) {
    cell = STAND;
  } else {
    cell = (rules.s17 ? hardS17 : hardH17)[hand.sum - 8][column(upRank)];
  }

  const picked = resolve(cell, tc, rules, flags);
  const told = explain(cards, upRank, tc, cell, picked);
  return { action: picked.action, deviation: told.kind === "deviation", ...told };
}

function resolve(cell, tc, rules, flags) {
  if (cell.base === "Ph" && rules.das && flags.canSplit) {
    return { action: "P", why: "basic" };
  }
  if (flags.canSurrender && cell.surrender && tc >= cell.surrender.min) {
    return { action: "R", why: "surrender" };
  }
  let action = cell.base;
  let why = "basic";
  if (cell.dev && compares(tc, cell.dev)) {
    action = cell.dev.play;
    why = "index";
  }
  if (action === "Dh") action = flags.canDouble ? "D" : "H";
  else if (action === "Ds") action = flags.canDouble ? "D" : "S";
  else if (action === "Ph" || (action === "P" && !flags.canSplit)) action = "H";
  else if (action === "D" && !flags.canDouble) action = "H";
  return { action, why };
}

function explain(cards, upRank, tc, cell, picked) {
  const spot = `${handName(cards)} against ${face(upRank)}.`;
  const move = NAMES[picked.action];
  const indexedSurrender = picked.why === "surrender" && cell.surrender && cell.surrender.min > -99;
  const kind = picked.why === "index" || indexedSurrender ? "deviation" : "basic";
  const departure = picked.why === "index" ? ` Departure ${cell.dev.op} ${signed(cell.dev.n)}.` : "";
  const surrenderAt = indexedSurrender ? ` Surrender at ${signed(cell.surrender.min)} or higher.` : "";
  const info = `${spot}${departure}${surrenderAt}`;
  const count = `True count is ${signed(tc)}.`;
  const text = kind === "deviation"
    ? `${move}. ${info} ${count}`
    : `${move}. Basic strategy. ${spot} ${count}`;
  return { text, move, kind, info, tc };
}

function handName(cards) {
  if (cards.length === 2 && isPair(cards)) {
    const name = pip(cards[0]) === 11 ? "aces" : pip(cards[0]) === 10 ? "tens" : `${cards[0].rank}s`;
    return `Pair of ${name}`;
  }
  const hand = total(cards);
  return `${hand.soft ? "Soft" : "Hard"} ${hand.sum}`;
}

function compares(tc, dev) {
  if (dev.op === ">=") return tc >= dev.n;
  if (dev.op === "<=") return tc <= dev.n;
  return tc < dev.n;
}

function column(rank) {
  if (rank === "A") return 9;
  if ("TJQK".includes(rank)) return 8;
  return Number(rank) - 2;
}

function pip(card) {
  if (card.rank === "A") return 11;
  if ("TJQK".includes(card.rank)) return 10;
  return Number(card.rank);
}

function face(rank) {
  if (rank === "A") return "an ace";
  if (rank === "T" || "JQK".includes(rank)) return "a ten";
  if (rank === "8") return "an 8";
  return `a ${rank}`;
}

function signed(n) {
  return n > 0 ? `+${n}` : String(n);
}

function load(rows) {
  return rows.map((row) => {
    if (row.length !== 10) throw new Error(`strategy row has ${row.length} cells`);
    return row.map(parse);
  });
}

function clone(grid) {
  return grid.map((row) => row.map((cell) => ({
    base: cell.base,
    dev: cell.dev ? { ...cell.dev } : null,
    surrender: cell.surrender ? { ...cell.surrender } : null,
  })));
}

function parse(spec) {
  const parts = spec.split("/");
  let body = parts[0];
  const extra = parts[1] || null;
  let surrender = null;
  if (body[0] === "R") {
    const fallback = body[1] === "h" ? "H" : body[1] === "s" ? "S" : "P";
    const at = body.indexOf("@");
    surrender = { min: at === -1 ? -99 : Number(body.slice(at + 1)), fallback };
    body = fallback;
  }
  if (extra) {
    const match = extra.match(/^([A-Za-z]+)(>=|<=|<)(-?\d+)$/);
    if (!match) throw new Error(`bad departure ${spec}`);
    return { base: body, dev: { op: match[2], n: Number(match[3]), play: match[1] }, surrender };
  }
  const match = body.match(/^([A-Za-z]+)(>=|<=|<)(-?\d+)([A-Za-z]+)$/);
  if (match) {
    return { base: match[1], dev: { op: match[2], n: Number(match[3]), play: match[4] }, surrender };
  }
  return { base: body, dev: null, surrender };
}

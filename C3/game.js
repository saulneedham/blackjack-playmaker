import { insuranceCall, isPair, recommend, tag, total } from "./strategy.js?v=4";

const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K"];
const SUITS = ["s", "h", "d", "c"];

export function createSession(options) {
  return {
    rules: {
      s17: options.s17,
      das: options.das,
      surrender: options.surrender,
    },
    decks: options.decks,
    seatsWanted: options.seats,
    seconds: options.seconds,
    mode: options.mode === "all" || options.mode === "online" || options.mode === "ai" ? options.mode : "ai",
    bank: 100,
    running: 0,
    shoe: [],
    cut: 0,
    seats: [],
    dealer: [],
    hole: "down",
    phase: "idle",
    clock: 0,
    coach: null,
    note: "",
    pending: null,
    seatIndex: 0,
    handCursor: 0,
    settled: 0,
    quizDue: false,
    quizAt: 0,
    quizEvery: 20 + Math.floor(Math.random() * 21),
    showTotals: options.totals !== false,
    showCount: !!options.count,
    quizKind: options.count ? "true" : (Math.random() < 0.5 ? "running" : "true"),
    discarded: 0,
    popup: false,
    heldPhase: null,
    heldDeal: false,
    aiStyle: options.aiStyle === "cc" ? "cc" : "n",
    sat: null,
    floats: [],
    floatSeq: 0,
    stats: { plays: 0, right: 0, counts: 0, countsRight: 0 },
    rev: 0,
    dealt: 0,
    seenDealt: 0,
    flight: 0,
  };
}

export function deal(session) {
  if (session.shoe.length <= session.cut) shuffle(session);
  else session.note = "";
  const seats = [];
  const playAll = session.mode === "all";
  if (session.sat == null) session.sat = seatSpot(session);
  for (let i = 0; i < session.seatsWanted; i++) {
    seats.push({
      you: playAll || i === session.sat,
      hands: [],
      handIndex: 0,
      insurance: 0,
    });
  }
  session.seats = seats;
  session.dealer = [];
  session.hole = "down";
  session.pending = null;

  for (let pass = 0; pass < 2; pass++) {
    for (const seat of seats) {
      if (pass === 0) seat.hands.push(newHand(1));
      seat.hands[0].cards.push(draw(session));
    }
    session.dealer.push(draw(session, { hidden: pass === 1 }));
  }
  session.bank -= seats.filter((seat) => seat.you).length;

  for (const seat of seats) {
    const hand = seat.hands[0];
    if (total(hand.cards).sum === 21) hand.status = "bj";
  }

  if (session.dealer[0].rank === "A") {
    pose(session, "insurance");
    return;
  }
  peek(session);
}

export function act(session, action, forced = false) {
  if (session.phase !== "act" && session.phase !== "working") return;
  const seat = session.seats[session.seatIndex];
  const hand = seat.hands[session.handCursor];
  const flags = flagsFor(session, seat, hand);
  if (!forced && !legal(action, flags)) return;
  const chosen = forced ? session.pending.action : action;
  const index = session.handCursor;
  hold(session, "act", () => {
    const right = session.pending.action;
    grade(session, forced ? false : chosen === right, forced, session.pending.text);
    if (session.pending.deviation && chosen === right) noteDeviation(session, session.seatIndex);
    apply(session, seat, index, chosen);
    session.popup = true;
    continueHero(session, seat);
  });
}

export function dismiss(session) {
  if (!session.popup) return;
  session.popup = false;
  session.coach = null;
  const phase = session.heldPhase;
  const dealNext = session.heldDeal;
  session.heldPhase = null;
  session.heldDeal = false;
  session.rev += 1;
  if (phase) pose(session, phase);
  else if (dealNext) afterPause(session);
}

export function answerInsurance(session, take, forced = false) {
  if (session.phase !== "insurance" && session.phase !== "working") return;
  const call = insuranceCall(trueCount(session));
  const taking = forced ? call.take : take;
  hold(session, "insurance", () => {
    grade(session, forced ? false : taking === call.take, forced, call.text);
    session.coach.move = call.move;
    session.coach.kind = call.kind;
    session.coach.info = forced ? `Played for you. ${call.info}` : call.info;
    session.coach.tc = call.tc;
    if (taking) {
      for (const seat of session.seats) {
        if (!seat.you) continue;
        session.bank -= 0.5;
        seat.insurance = 0.5;
      }
    }
    if (taking && call.take) noteDeviation(session, session.seatIndex);
    session.popup = true;
    peek(session);
  });
}

export function answerQuiz(session, raw) {
  if (session.phase !== "quiz" && session.phase !== "working") return;
  const text = String(raw ?? "").trim();
  const guess = Number(text);
  const running = session.running;
  const truth = trueCount(session);
  const askingTrue = session.quizKind === "true";
  const actual = askingTrue ? truth : running;
  const ok = text !== "" && guess === actual;
  session.stats.counts += 1;
  if (ok) session.stats.countsRight += 1;
  const decksLeft = Math.max((session.shoe.length + (session.hole === "down" ? 1 : 0)) / 52, 0.25);
  session.coach = {
    ok,
    title: ok ? "Count is right" : "Count is off",
    move: "",
    kind: "",
    info: askingTrue
      ? `True count is ${signed(truth)}. Running count ${signed(running)} divided by ${decksLeft.toFixed(1)} decks left.`
      : `Running count is ${signed(running)}.`,
    tc: truth,
  };
  session.quizAt = session.dealt;
  session.quizEvery = 20 + Math.floor(Math.random() * 21);
  session.quizKind = session.showCount ? "true" : (Math.random() < 0.5 ? "running" : "true");
  session.popup = true;
  session.heldDeal = true;
  session.phase = "feedback";
  session.rev += 1;
}

export function tick(session, dt) {
  ageFloats(session, dt);
  if (session.flight > 0) {
    session.flight -= dt;
    return;
  }
  if (session.phase === "pause") {
    session.wait -= dt;
    if (session.wait <= 0) {
      const run = session.queued;
      session.queued = null;
      session.phase = "working";
      run();
    }
    return;
  }
  if (session.phase === "ai") {
    session.wait -= dt;
    if (session.wait <= 0) playAiOnce(session);
    return;
  }
  if (session.phase === "show") {
    session.clock -= dt;
    if (session.clock <= 0) afterPause(session);
    return;
  }
  if (session.phase === "act" || session.phase === "insurance" || session.phase === "quiz") {
    session.clock -= dt;
    if (session.clock <= 0) expire(session);
  }
}

export function trueCount(session) {
  const unseen = session.shoe.length + (session.hole === "down" ? 1 : 0);
  const decks = Math.max(unseen / 52, 0.25);
  return Math.trunc(session.running / decks);
}

function hold(session, from, run) {
  session.pauseFrom = from;
  session.phase = "pause";
  session.wait = 1.5;
  session.queued = run;
  session.rev += 1;
}

function expire(session) {
  const phase = session.phase;
  session.phase = "working";
  if (phase === "quiz") answerQuiz(session, "");
  else if (phase === "insurance") answerInsurance(session, false, true);
  else act(session, session.pending.action, true);
}

function afterPause(session) {
  if (session.popup) {
    session.heldDeal = true;
    session.phase = "feedback";
    session.rev += 1;
    return;
  }
  if (session.quizDue) {
    session.quizDue = false;
    pose(session, "quiz");
    return;
  }
  deal(session);
}

function peek(session) {
  const up = session.dealer[0];
  const hole = session.dealer[1];
  if ((up.rank === "A" || "TJQK".includes(up.rank)) && total([up, hole]).sum === 21) {
    session.hole = "seen";
    session.running += tag(hole.rank);
    session.dealerBj = true;
    if (up.rank !== "A") {
      session.coach = {
        ok: true,
        title: "Dealer blackjack",
        move: "",
        kind: "",
        info: "The hole card makes blackjack. No play on this hand.",
        tc: trueCount(session),
      };
      session.popup = true;
    }
    settle(session);
    return;
  }
  session.dealerBj = false;
  session.seatIndex = 0;
  session.handCursor = 0;
  advance(session);
}

function advance(session) {
  while (session.seatIndex < session.seats.length) {
    const seat = session.seats[session.seatIndex];
    if (!seat.you) {
      if (nextLiveHand(session, seat)) {
        beginAi(session);
        return;
      }
      session.seatIndex += 1;
      session.handCursor = 0;
      continue;
    }
    while (session.handCursor < seat.hands.length && seat.hands[session.handCursor].status !== "play") {
      session.handCursor += 1;
    }
    if (session.handCursor >= seat.hands.length) {
      session.seatIndex += 1;
      session.handCursor = 0;
      continue;
    }
    pose(session, "act");
    return;
  }
  playDealer(session);
  settle(session);
}

function continueHero(session, seat) {
  const hand = seat.hands[session.handCursor];
  if (hand && hand.status === "play") {
    pose(session, "act");
    return;
  }
  session.handCursor += 1;
  advance(session);
}

function nextLiveHand(session, seat) {
  while (session.handCursor < seat.hands.length && seat.hands[session.handCursor].status !== "play") {
    session.handCursor += 1;
  }
  return session.handCursor < seat.hands.length;
}

function beginAi(session) {
  session.phase = "ai";
  session.wait = 1 + Math.random() * 2;
  markFlight(session);
  session.rev += 1;
}

function playAiOnce(session) {
  const seat = session.seats[session.seatIndex];
  const index = session.handCursor;
  const hand = seat.hands[index];
  const choice = aiChoice(session, seat, hand);
  apply(session, seat, index, choice.action);
  if (choice.deviation) noteDeviation(session, session.seatIndex);
  if (hand.status === "play") {
    beginAi(session);
    return;
  }
  session.handCursor += 1;
  advance(session);
}

function aiChoice(session, seat, hand) {
  const flags = flagsFor(session, seat, hand);
  if (session.aiStyle === "cc") {
    return recommend(hand.cards, session.dealer[0].rank, trueCount(session), session.rules, flags);
  }
  return casualPlay(hand.cards, session.dealer[0].rank);
}

function casualPlay(cards, upRank) {
  const hand = total(cards);
  if (hand.bust || hand.sum >= 21) return { action: "S", deviation: false };
  const standAt = "23456".includes(upRank) ? 13 : 17;
  return { action: hand.sum >= standAt ? "S" : "H", deviation: false };
}

function noteDeviation(session, index) {
  session.floats.push({ id: session.floatSeq += 1, index, left: 2.6 });
}

function ageFloats(session, dt) {
  for (const floater of session.floats) floater.left -= dt;
  session.floats = session.floats.filter((floater) => floater.left > 0);
}

function playDealer(session) {
  const live = session.seats.some((seat) => seat.hands.some(inPlay));
  if (!live) {
    session.hole = "mucked";
    return;
  }
  session.hole = "seen";
  session.running += tag(session.dealer[1].rank);
  while (dealerHits(session)) session.dealer.push(draw(session));
}

function settle(session) {
  const dealerBj = session.dealerBj;
  const dealer = session.hole === "seen" ? total(session.dealer) : null;
  for (const seat of session.seats) {
    if (seat.you && seat.insurance && dealerBj) session.bank += seat.insurance * 3;
    for (const hand of seat.hands) {
      if (seat.you) session.bank += returned(hand, dealer, dealerBj);
      hand.outcome = outcome(hand, dealer, dealerBj);
    }
  }
  session.bank = roundMoney(session.bank);
  if (session.bank < 1) session.bank = 100;
  session.settled += 1;
  session.discarded += cardsOnTable(session);
  if (session.dealt - session.quizAt >= session.quizEvery) session.quizDue = true;
  session.phase = "show";
  session.clock = 1.7;
  session.pending = null;
  markFlight(session);
  session.rev += 1;
}

function returned(hand, dealer, dealerBj) {
  if (hand.status === "surrender") return hand.bet / 2;
  if (hand.status === "bj") return dealerBj ? hand.bet : hand.bet * 2.5;
  if (dealerBj || hand.status === "bust") return 0;
  if (!dealer) return 0;
  const player = total(hand.cards).sum;
  if (dealer.bust || player > dealer.sum) return hand.bet * 2;
  if (player === dealer.sum) return hand.bet;
  return 0;
}

function outcome(hand, dealer, dealerBj) {
  if (hand.status === "surrender") return "Surrender";
  if (hand.status === "bj") return dealerBj ? "Push" : "Blackjack";
  if (hand.status === "bust") return "Bust";
  if (dealerBj) return "Lose";
  if (!dealer) return "";
  const player = total(hand.cards).sum;
  if (dealer.bust || player > dealer.sum) return "Win";
  if (player === dealer.sum) return "Push";
  return "Lose";
}

function inPlay(hand) {
  return hand.status !== "bust" && hand.status !== "surrender" && hand.status !== "bj";
}

function dealerHits(session) {
  const hand = total(session.dealer);
  if (hand.sum < 17) return true;
  return hand.sum === 17 && hand.soft && !session.rules.s17;
}

function pose(session, phase) {
  if (session.popup && phase !== "quiz") {
    session.heldPhase = phase;
    session.phase = "feedback";
    markFlight(session);
    session.rev += 1;
    return;
  }
  session.phase = phase;
  session.clock = phase === "quiz" ? Math.max(session.seconds, 8) : session.seconds;
  if (phase === "insurance") {
    session.seatIndex = session.seats.findIndex((seat) => seat.you);
  }
  if (phase === "act") {
    const seat = session.seats[session.seatIndex];
    const hand = seat.hands[session.handCursor];
    const flags = flagsFor(session, seat, hand);
    const choice = recommend(hand.cards, session.dealer[0].rank, trueCount(session), session.rules, flags);
    session.pending = { ...choice, legal: legalMap(flags) };
  } else {
    session.pending = null;
  }
  markFlight(session);
  session.rev += 1;
}

function apply(session, seat, index, action) {
  const hand = seat.hands[index];
  if (action === "H") {
    hand.cards.push(draw(session));
    const handTotal = total(hand.cards);
    hand.status = handTotal.bust ? "bust" : handTotal.sum === 21 ? "stand" : "play";
  } else if (action === "S") {
    hand.status = "stand";
  } else if (action === "D") {
    if (seat.you) session.bank -= hand.bet;
    hand.bet *= 2;
    hand.cards.push(draw(session));
    hand.status = total(hand.cards).bust ? "bust" : "stand";
  } else if (action === "R") {
    hand.status = "surrender";
  } else if (action === "P") {
    split(session, seat, index);
  }
}

function split(session, seat, index) {
  const hand = seat.hands[index];
  const moved = hand.cards.pop();
  const ace = hand.cards[0].rank === "A";
  const twin = newHand(hand.bet);
  twin.cards.push(moved);
  twin.split = true;
  twin.aceSplit = ace;
  hand.split = true;
  hand.aceSplit = ace;
  if (seat.you) session.bank -= hand.bet;
  hand.cards.push(draw(session));
  twin.cards.push(draw(session));
  if (ace) {
    hand.status = "stand";
    twin.status = "stand";
  }
  seat.hands.splice(index + 1, 0, twin);
}

function flagsFor(session, seat, hand) {
  const two = hand.cards.length === 2;
  return {
    canSplit: two && !hand.aceSplit && seat.hands.length < 4 && isPair(hand.cards),
    canDouble: two && !hand.aceSplit && (!hand.split || session.rules.das),
    canSurrender: session.rules.surrender && two && !hand.split,
    aceSplit: !!hand.aceSplit,
    handCount: seat.hands.length,
  };
}

function legal(action, flags) {
  if (action === "H" || action === "S") return true;
  if (action === "D") return flags.canDouble;
  if (action === "P") return flags.canSplit;
  if (action === "R") return flags.canSurrender;
  return false;
}

function legalMap(flags) {
  return { H: true, S: true, D: flags.canDouble, P: flags.canSplit, R: flags.canSurrender };
}

function grade(session, ok, forced, detail) {
  session.stats.plays += 1;
  if (ok) session.stats.right += 1;
  const pending = session.pending;
  const info = pending?.info || detail;
  session.coach = {
    ok: forced ? false : ok,
    title: forced ? "Time" : ok ? "Correct" : "Not this one",
    move: pending?.move || "",
    kind: pending?.kind || "",
    info: forced && pending?.info ? `Played for you. ${pending.info}` : info,
    tc: pending?.tc ?? null,
  };
}

function seatSpot(session) {
  return Math.floor(Math.random() * session.seatsWanted);
}

function shuffle(session) {
  const cards = [];
  for (let deck = 0; deck < session.decks; deck++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) cards.push({ rank, suit });
    }
  }
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  session.shoe = cards;
  session.cut = Math.floor(cards.length * 0.25);
  session.running = 0;
  session.discarded = 0;
  session.note = "New shoe. Running count is zero.";
}

function cardsOnTable(session) {
  let n = session.dealer.length;
  for (const seat of session.seats) {
    for (const hand of seat.hands) n += hand.cards.length;
  }
  return n;
}

function draw(session, options = {}) {
  const card = session.shoe.pop();
  session.dealt += 1;
  card.dealt = session.dealt;
  if (!options.hidden) session.running += tag(card.rank);
  return card;
}

function markFlight(session) {
  const n = session.dealt - session.seenDealt;
  session.seenDealt = session.dealt;
  if (n > 0) session.flight = (n - 1) * 0.16 + 0.42;
}

function newHand(bet) {
  return { cards: [], bet, status: "play", split: false, aceSplit: false, outcome: "" };
}

function roundMoney(n) {
  return Math.round(n * 100) / 100;
}

function signed(n) {
  return n > 0 ? `+${n}` : String(n);
}

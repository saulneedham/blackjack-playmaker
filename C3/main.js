import { act, answerInsurance, answerQuiz, createSession, deal, dismiss, tick, trueCount } from "./game.js?v=22";
import { total } from "./strategy.js?v=4";

const lobby = document.querySelector("#lobby");
const room = document.querySelector("#room");
const form = document.querySelector("#sit");
const felt = document.querySelector("#felt");
const popup = document.querySelector("#popup");
const popupTitle = document.querySelector("#popup-title");
const popupDetail = document.querySelector("#popup-detail");
const popupExtra = document.querySelector("#popup-extra");
const popupNext = document.querySelector("#popup-next");
const popupLines = document.querySelector("#popup-lines");
const popupCount = document.querySelector("#popup-count");
const peek = document.querySelector("#peek");
const peekPanel = document.querySelector("#peek-panel");
const peekValue = document.querySelector("#peek-value");
const actions = document.querySelector("#actions");
const clock = document.querySelector("#clock");
const countLive = document.querySelector("#count-live");
const note = document.querySelector("#note");
const join = document.querySelector("#join");

const SUIT = { s: "♠", h: "♥", d: "♦", c: "♣" };

const ICONS = {
  tick: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M7.5 12.4l3 3 6-6.4"/></svg>`,
  note: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3.5h8a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z"/><path d="M9.5 8.5h5M9.5 12h5M9.5 15.5h3"/></svg>`,
  dev: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V9"/><path d="M12 11L6 5M12 11l6-6"/><path d="M4.5 5H8M16 5h3.5"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6.5 6.8 12 6.8 21.5 12 21.5 12 17.5 17.2 12 17.2 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.3"/></svg>`,
};

const DEAL_GAP = 160;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const flown = new Set();

let session = null;
let seen = -1;
let last = 0;
let frame = 0;
let actionsLocked = null;

form.addEventListener("submit", (event) => {
  event.preventDefault();
  sit(readForm());
});

const timeValue = document.querySelector("#time-value");
const whoPlays = document.querySelector("#who-plays");
const aiStyle = document.querySelector("#ai-style");
const floats = document.querySelector("#floats");
const floatNodes = new Map();
let table = "offline";
let handMode = "ai";

form.elements.seconds.addEventListener("input", () => {
  timeValue.textContent = `${form.elements.seconds.value}s`;
});

form.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-table], button[data-mode], button[data-seats], button[data-style]");
  if (!button) return;
  const kind = button.dataset.style ? "style" : button.dataset.mode ? "mode" : button.dataset.seats ? "seats" : "table";
  const group = button.closest(kind === "style" ? ".ai-style" : ".choice");
  for (const peer of group.querySelectorAll(`button[data-${kind}]`)) {
    peer.setAttribute("aria-pressed", peer === button ? "true" : "false");
  }
  if (button.dataset.table) table = button.dataset.table;
  if (button.dataset.mode) handMode = button.dataset.mode;
  if (button.dataset.seats) form.elements.seats.value = button.dataset.seats;
  if (button.dataset.style) form.elements.aiStyle.value = button.dataset.style;
  applyMode();
});

applyMode();

document.querySelector("#leave").addEventListener("click", () => {
  cancelAnimationFrame(frame);
  session = null;
  peekPanel.hidden = true;
  room.hidden = true;
  lobby.hidden = false;
});

peek.addEventListener("click", () => {
  if (!session || session.phase === "quiz") return;
  peekPanel.hidden = !peekPanel.hidden;
  if (!peekPanel.hidden) showPeek("running");
});

peekPanel.addEventListener("click", (event) => {
  const kind = event.target.dataset.peek;
  if (kind) showPeek(kind);
});

popupNext.addEventListener("click", () => {
  if (session) dismiss(session);
});

popup.addEventListener("submit", (event) => {
  event.preventDefault();
  submitCount();
});

actions.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || !session) return;
  if (button.dataset.act === "count") {
    submitCount();
    return;
  }
  press(button.dataset.act);
});

actions.addEventListener("submit", (event) => {
  event.preventDefault();
  submitCount();
});

document.addEventListener("keydown", (event) => {
  if (session?.popup && session.phase !== "quiz" && (event.key === "Enter" || event.key === "Escape")) {
    event.preventDefault();
    dismiss(session);
    return;
  }
  if (!session || event.target instanceof HTMLInputElement) {
    if (event.key === "Enter" && session?.phase === "quiz") submitCount();
    return;
  }
  const key = event.key.toLowerCase();
  const map = { h: "H", s: "S", d: "D", p: "P", r: "R", y: "I", n: "N" };
  if (map[key]) press(map[key]);
});

function sit(options) {
  if (options.mode === "online") return;
  session = createSession(options);
  seen = -1;
  actionsLocked = null;
  flown.clear();
  for (const node of floatNodes.values()) node.remove();
  floatNodes.clear();
  lobby.hidden = true;
  room.hidden = false;
  deal(session);
  last = performance.now();
  frame = requestAnimationFrame(loop);
}

function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (reduceMotion) session.flight = 0;
  tick(session, dt);
  render();
  frame = requestAnimationFrame(loop);
}

function press(action) {
  if (session.popup || session.flight > 0 || session.phase === "pause" || session.phase === "feedback") return;
  if (session.phase === "insurance") {
    if (action === "I" || action === "N") answerInsurance(session, action === "I");
    return;
  }
  if (session.phase === "act") act(session, action);
}

function submitCount() {
  const field = popup.querySelector("input");
  if (!field) return;
  answerQuiz(session, field.value.trim());
}

function render() {
  const flying = session.flight > 0;
  const cover = session.popup || session.phase === "feedback";
  const timed = !flying && !cover && (session.phase === "act" || session.phase === "insurance" || session.phase === "quiz" || session.phase === "pause");
  clock.textContent = timed ? String(Math.max(0, Math.ceil(session.clock))) : "";
  clock.classList.toggle("urgent", timed && session.clock <= 2);
  countLive.hidden = !session.showCount;
  if (session.showCount) {
    const n = session.running;
    countLive.textContent = n > 0 ? `Count +${n}` : `Count ${n}`;
  }
  peek.disabled = !session || session.phase === "quiz";
  const locked = flying || session.phase === "pause" || cover;
  if (session.rev !== seen) {
    seen = session.rev;
    const asking = session.phase === "insurance" || (session.phase === "pause" && session.pauseFrom === "insurance");
    note.textContent = asking ? "Insurance?" : session.note;
    drawFelt();
    drawPopup();
    drawActions();
    if (!peekPanel.hidden) showPeek(peekPanel.querySelector("[aria-pressed='true']")?.dataset.peek || "running");
  } else if (locked !== actionsLocked) {
    drawActions();
  }
  actionsLocked = locked;
  placeFloats();
}

function placeFloats() {
  if (!session) return;
  const box = document.querySelector("#table").getBoundingClientRect();
  const seats = felt.querySelectorAll(".seat");
  const live = new Set();
  for (const floater of session.floats) {
    live.add(floater.id);
    const seat = seats[floater.index];
    if (!seat) continue;
    let node = floatNodes.get(floater.id);
    if (!node) {
      node = document.createElement("div");
      node.className = "float-note";
      node.textContent = "Deviation";
      floats.append(node);
      floatNodes.set(floater.id, node);
    }
    const name = seat.querySelector(".seat-name").getBoundingClientRect();
    node.style.left = `${name.left + name.width / 2 - box.left}px`;
    node.style.top = `${name.top - box.top}px`;
  }
  for (const [id, node] of floatNodes) {
    if (!live.has(id)) {
      node.remove();
      floatNodes.delete(id);
    }
  }
}

function showPeek(kind) {
  for (const button of peekPanel.querySelectorAll("[data-peek]")) {
    button.setAttribute("aria-pressed", button.dataset.peek === kind ? "true" : "false");
  }
  const n = kind === "true" ? trueCount(session) : session.running;
  const label = kind === "true" ? "True count" : "Running count";
  peekValue.textContent = `${label} ${n > 0 ? `+${n}` : n}`;
}

function drawFelt() {
  const dealerSeen = session.hole === "seen";
  const dealerCards = session.dealer.map((card, index) => {
    const hidden = index === 1 && !dealerSeen;
    return cardHtml(card, hidden);
  }).join("");
  const dealerValue = dealerSeen ? session.dealer : session.dealer.slice(0, 1);
  const layout = seatLayout(session.seats.length);
  const seats = session.seats.map((seat, index) => {
    const place = layout(index);
    const hands = seat.hands.map((hand) => {
      const cards = hand.cards.map((card) => cardHtml(card, false)).join("");
      return `<div class="hand"><div class="cards">${cards}</div>${tallyHtml(hand.cards, hand.status, hand.outcome)}</div>`;
    }).join("");
    const alone = session.seats.filter((item) => item.you).length === 1;
    const name = seat.you && alone ? "You" : `Seat ${index + 1}`;
    const acting = session.phase === "ai" || session.phase === "act" || session.phase === "insurance"
      || (session.phase === "pause" && (session.pauseFrom === "act" || session.pauseFrom === "insurance"));
    const turn = acting && index === session.seatIndex;
    const yours = turn && seat.you;
    const classes = ["seat", seat.you ? "you" : "", turn ? "turn" : "", yours ? "you-turn" : ""].filter(Boolean).join(" ");
    return `<div class="${classes}" data-angle="${place.angle}" style="--angle:${place.angle}deg;--drop:${place.drop}px"><div class="seat-name">${name}</div><div class="hands">${hands}</div></div>`;
  }).join("");
  felt.innerHTML = `${trayHtml()}${shoeHtml()}<div class="dealer" data-angle="0"><div class="seat-name">Dealer</div><div class="hand"><div class="cards">${dealerCards}</div>${dealerValue.length ? tallyHtml(dealerValue, "", "") : ""}</div></div><div class="seats" style="--n:${session.seats.length}">${seats}</div>`;
  flyNewCards();
}

function seatLayout(count) {
  const span = { 2: 10, 3: 16, 4: 22, 5: 26, 6: 30 }[count] || 0;
  const step = count > 1 ? span / (count - 1) : 0;
  const mid = (count - 1) / 2;
  return (index) => {
    const fromCenter = index - mid;
    const angle = count > 1 ? -fromCenter * step : 0;
    const depth = mid > 0 ? Math.abs(fromCenter) / mid : 0;
    const drop = Math.round((1 - depth) * 14);
    return { angle: Math.round(angle * 10) / 10, drop };
  };
}

function shoeHtml() {
  const left = session.shoe.length;
  const thick = Math.max(12, Math.round(52 * left / (session.decks * 52)));
  return `<div class="shoe"><div class="shoe-stack" id="shoe-stack" style="height:${thick}px"></div><span class="shoe-count">${left}</span></div>`;
}

function trayHtml() {
  const decks = session.decks;
  const full = decks * 52;
  const fill = full ? Math.min(100, (session.discarded / full) * 100) : 0;
  const marks = [];
  for (let deck = decks; deck >= 1; deck -= 1) {
    marks.push(`<i style="bottom:${(deck / decks) * 100}%"><b>${deck}</b></i>`);
  }
  return `<div class="tray" role="img" aria-label="Discard tray for a ${decks}-deck shoe"><div class="tray-box"><div class="tray-cap"></div><div class="tray-window"><div class="tray-stack" style="height:${fill}%"></div><div class="tray-marks">${marks.join("")}</div></div><div class="tray-notch"></div></div></div>`;
}

function flyNewCards() {
  const fresh = [...felt.querySelectorAll("[data-dealt]")]
    .filter((el) => !flown.has(el.dataset.dealt))
    .sort((a, b) => Number(a.dataset.dealt) - Number(b.dataset.dealt));
  if (reduceMotion) {
    for (const el of fresh) flown.add(el.dataset.dealt);
    return;
  }
  const stack = felt.querySelector("#shoe-stack");
  if (!stack) return;
  const origin = stack.getBoundingClientRect();
  const ox = origin.left + origin.width / 2;
  const oy = origin.top + origin.height / 2;
  fresh.forEach((el, i) => {
    const box = el.getBoundingClientRect();
    const dx = ox - (box.left + box.width / 2);
    const dy = oy - (box.top + box.height / 2);
    const angle = Number(el.closest("[data-angle]")?.dataset.angle || 0) * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    el.style.setProperty("--dx", `${dx * cos + dy * sin}px`);
    el.style.setProperty("--dy", `${-dx * sin + dy * cos}px`);
    el.style.animationDelay = `${i * DEAL_GAP}ms`;
    el.classList.add("dealing");
    flown.add(el.dataset.dealt);
  });
}

function drawPopup() {
  const quiz = session.phase === "quiz";
  const open = quiz || (session.popup && session.coach);
  popup.hidden = !open;
  popupExtra.innerHTML = "";
  popupLines.innerHTML = "";
  popupCount.hidden = true;
  if (!open) return;
  popupNext.hidden = quiz;
  if (quiz) {
    popupTitle.textContent = session.quizKind === "true" ? "What's the true count?" : "What's the running count?";
    popupTitle.className = "";
    popupDetail.hidden = false;
    popupDetail.textContent = "Every card that has come out counts. Use the shoe and the discard tray.";
    const form = document.createElement("form");
    form.innerHTML = `<input name="count" inputmode="numeric" autocomplete="off" aria-label="Count">`;
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "Answer";
    form.append(submit);
    popupExtra.append(form);
    form.elements.count.focus();
    return;
  }
  const coach = session.coach;
  popupTitle.textContent = coach.title;
  popupTitle.className = coach.ok ? "ok" : "bad";
  popupDetail.hidden = true;
  if (coach.move) {
    popupLines.append(coachLine("tick", coach.move, "move"));
    popupLines.append(coach.kind === "deviation"
      ? coachLine("dev", "Deviation", "kind dev")
      : coachLine("note", "Basic strategy", "kind basic"));
  }
  if (coach.info) popupLines.append(coachLine("eye", coach.info, "info"));
  if (coach.tc != null) {
    popupCount.hidden = false;
    popupCount.textContent = `TC ${coach.tc > 0 ? `+${coach.tc}` : coach.tc}`;
  }
}

function coachLine(icon, label, className) {
  const row = document.createElement("div");
  row.className = `coach-line ${className}`;
  row.innerHTML = ICONS[icon];
  const text = document.createElement("span");
  text.textContent = label;
  row.append(text);
  return row;
}

function drawActions() {
  actions.innerHTML = "";
  const waiting = session.phase === "pause" || session.flight > 0;
  const deciding = session.phase === "pause" ? session.pauseFrom : session.phase;
  if (deciding === "insurance") {
    const ask = document.createElement("p");
    ask.className = "ask";
    ask.textContent = "Insurance?";
    actions.append(ask, button("Take", "I", waiting), button("Decline", "N", waiting));
    return;
  }
  if (deciding === "act") {
    const legal = session.pending.legal;
    actions.append(
      button("Hit", "H", waiting || !legal.H),
      button("Stand", "S", waiting || !legal.S),
      button("Double", "D", waiting || !legal.D),
      button("Split", "P", waiting || !legal.P),
      button("Surrender", "R", waiting || !legal.R),
    );
    return;
  }
}

function button(label, action, disabled = false) {
  const node = document.createElement("button");
  node.type = "button";
  node.dataset.act = action;
  node.textContent = label;
  node.disabled = disabled;
  return node;
}

function tallyHtml(cards, status, outcomeText) {
  if (outcomeText) {
    const bad = outcomeText === "Bust" || outcomeText === "Lose";
    return `<span class="tally${bad ? " bad" : " end"}">${outcomeText}</span>`;
  }
  const value = total(cards);
  if (status === "bust" || value.bust) return `<span class="tally bad">Bust</span>`;
  if (!session.showTotals) return "";
  return `<span class="tally">${value.sum}</span>`;
}

function cardHtml(card, hidden) {
  const dealt = card && card.dealt ? ` data-dealt="${card.dealt}"` : "";
  if (hidden || !card) return `<div class="card back"${dealt}></div>`;
  const red = card.suit === "h" || card.suit === "d";
  const rank = card.rank === "T" ? "10" : card.rank;
  return `<div class="card${red ? " red" : ""}"${dealt}><b>${rank}</b><i>${SUIT[card.suit]}</i></div>`;
}

function readForm() {
  const data = new FormData(form);
  const chosen = data.get("mode");
  const mode = chosen === "all" || chosen === "online" || chosen === "ai" ? chosen : "ai";
  return {
    decks: 6,
    s17: true,
    das: true,
    surrender: true,
    seats: clamp(Number(data.get("seats")), 1, 6),
    seconds: clamp(Number(data.get("seconds")), 3, 15),
    mode,
    aiStyle: data.get("aiStyle") === "cc" ? "cc" : "n",
    totals: form.elements.totals.checked,
    count: form.elements.count.checked,
  };
}

function applyMode() {
  const multi = Number(form.elements.seats.value) > 1;
  const offline = table === "offline";
  const ai = offline && multi && handMode === "ai";
  const open = offline && multi;
  whoPlays.classList.toggle("open", open);
  aiStyle.toggleAttribute("aria-hidden", !ai);
  for (const button of whoPlays.querySelectorAll("button")) {
    const tucked = button.dataset.style && !ai;
    button.tabIndex = open && !tucked ? 0 : -1;
  }
  join.disabled = !offline;
  join.textContent = offline ? "Sit down" : "Coming soon";
  if (!offline) {
    form.elements.mode.value = "online";
    return;
  }
  form.elements.mode.value = !multi || handMode === "all" ? "all" : "ai";
}

function clamp(n, lo, hi) {
  if (Number.isNaN(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

function money(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

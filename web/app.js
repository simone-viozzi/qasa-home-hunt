"use strict";
// Everything shown comes from /api/state (web/view.py). Lanes are defined in tools/listings.
let DATA, LANES = [], PRIO = [], CONTACT = [], AWAY = [], REJECTED, homes = [], byId = {};
const laneName = k => LANES.find(l => l[0] === k)?.[1] ?? k;
function take(state) {
  DATA = state;
  LANES = state.lanes.map(l => [l.key, l.name, l.hint]);
  const kind = k => state.lanes.filter(l => l.kind === k).map(l => l.key);
  PRIO = kind("prio"); CONTACT = kind("contact"); AWAY = [...kind("rejected"), ...kind("gone")]; REJECTED = kind("rejected")[0];
  homes = state.homes; byId = Object.fromEntries(homes.map(h => [h.id, h]));
}

const store = { get(k, d) { try { return JSON.parse(localStorage["homes." + k]) ?? d } catch { return d } },
                set(k, v) { try { localStorage["homes." + k] = JSON.stringify(v) } catch {} } };
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt() + ";");
const mins = n => n == null ? "trip unknown" : n + " min";
const kr = n => n == null ? "?" : n.toLocaleString("en-US") + " kr";
const day = d => { const [y, m, dd] = d.slice(0, 10).split("-").map(Number);
  return dd + " " + "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[m - 1] + (y === new Date().getFullYear() ? "" : " " + y) };
const time = d => day(d) + (d.length > 10 ? " " + d.slice(11, 16) : "");
const pt = n => (n < 0 ? "−" : "") + Math.abs(n).toFixed(1);
const room = r => ({ living: "living room", dining: "dining area", floorplan: "floor plan", other: "" })[r] ?? r ?? "";
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
const changes = n => n === 0 ? "direct" : n == null ? "?" : plural(n, "change");
/* the trip to work and back: the numbers, a bar with each step as wide as it is long, then the steps */
let way = "there";  // which way the box shows: there | back
const stepLook = s => s.kind === "metro" ? "metro l" + s.line : s.kind;
function steps({ route, gap }) {
  const foot = (text, min) => `<li class="foot"><i></i><span>${text}</span><span>${min}</span></li>`;
  const wait = (text, min) => `<li class="foot"><i class="none"></i><span>${text}</span><span>at most ${min} min</span></li>`;
  const first = route.find(s => s.line);  // for the first ride: the longest gap between trips
  return route.map(s => s.kind === "walk" ? foot("Walk", s.min + " min")
    : (s === first ? (gap ? wait("Wait, if you just miss it", gap) : "") : s.wait ? wait("Wait", s.wait) : "")
      + `<li><i class="ride ${esc(stepLook(s))}">${esc(s.line)}</i><span>${esc(s.kind[0].toUpperCase() + s.kind.slice(1))}${s.stops ? ` <span class="soft">${plural(s.stops, "stop")}</span>` : ""}</span><b>${s.min == null ? "?" : s.min + " min"}</b></li>`).join("");
}
function workBox(h) {
  const t = h[way] || h.there || h.back;
  const tab = (k, name) => h[k] ? `<button data-way="${k}" aria-pressed="${h[k] === t}">${name} <b>${h[k].mid} min</b></button>` : "";
  return `<section class="box work"><h2>Work and back</h2>${!t ? `<p class="soft">No trips found.</p>` : `
      <div class="ways">${tab("there", "To work")}${tab("back", "Back home")}</div>
      <div class="nums"><div><b>${t.mid} min</b><span>usually</span></div><div><b>${t.max} min</b><span>at worst</span></div><div><b>${t.changes ?? "?"}</b><span>${t.changes === 1 ? "change" : "changes"}</span></div></div>
      <div class="tripbar" aria-hidden="true">${t.route.map(s => `<i class="${esc(stepLook(s))}" style="flex-grow:${s.min || 1}"></i>`).join("")}</div>
      <ol class="steps">${steps(t)}</ol>
      <p class="small soft">Leaving ${t === h.back ? "work " + DATA.config.work.leave_work.join("–") : "home " + DATA.config.work.leave_home.join("–")}. ${t.walk} min of walking in all.${t.changesMax > t.changes ? ` Some trips in that hour need ${plural(t.changesMax, "change")}.` : ""}</p>`}
      <p class="small"><a href="https://www.google.com/maps?q=${h.lat},${h.lon}" target="_blank" rel="noopener">See it on Google Maps</a> <span class="soft">within about 50 m</span></p></section>`;
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-way]"), box = b?.closest(".work");
  if (!box) return;
  way = b.dataset.way;
  const h = byId[location.hash.split("/")[1]];
  if (!h) return;
  box.outerHTML = workBox(h);
  $(`[data-way="${way}"]`)?.focus();
});
const src = (h, p) => `/photos/${h.id}/${p.f}.jpg?${p.v}`;
// the two that weigh most in the score; on equal points, what matters most to them comes first
const FIRST = [/^Possible scam/, /^No end date/, /^Glazed balcony/, /^A second room/, /^Too short/, /change/, /^Small/, /^Rent /, /shower/i];
const weight = t => { const i = FIRST.findIndex(r => r.test(t)); return i < 0 ? 99 : i; };
const heaviest = (l, d) => [...l].sort((a, b) => d * (b[1] - a[1]) || weight(a[0]) - weight(b[0])).slice(0, 2).map((p, i) => i ? p[0][0].toLowerCase() + p[0].slice(1) : p[0]).join(", ");
const best = h => heaviest(h.plus, 1);
const worst = h => heaviest(h.minus.filter(m => !/^Possible scam/.test(m[0])), -1);     // scams have their own red box
const moveIn = h => h.start ? day(h.start) : "now";
const order = (a, b) => (a.flags.length > 0) - (b.flags.length > 0) || b.score - a.score;
const inLane = k => homes.filter(h => h.lane === k).sort(order);

/* ---------- moving homes, and undo ---------- */
let busy = 0;       // changes on their way: news from before them is old
async function send(path, body) {
  busy++;
  try {
    const res = await fetch("/api/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const out = await res.json();
    if (out.state) take(out.state);
    if (!res.ok) throw Error(out.error);
    return out;
  } catch (e) {
    say(e instanceof TypeError ? "Not saved: the page's server isn't running. Start it with: homes start" : "Not saved: " + e.message);
    return null;
  } finally { busy--; news++; }
}
const nameOf = ids => ids.length > 1 ? plural(ids.length, "home") : byId[ids[0]]?.name ?? "1 home";
async function move(ids, to) {
  ids = [ids].flat().filter(i => byId[i].lane !== to);
  if (!ids.length) return;
  const from = byId[ids[0]].lane, expect = Object.fromEntries(ids.map(i => [i, byId[i].lane]));
  const rank = k => LANES.findIndex(l => l[0] === k);
  const lower = to === REJECTED || to === PRIO.at(-1) || (PRIO.includes(from) && PRIO.includes(to) && rank(to) > rank(from));
  const out = await send("move", { ids, to, expect });
  if (out?.at) {
    // an empty box about an earlier move of the same home has nothing left to say
    boxes.filter(b => !b.text && !b.chips.length && b.ids.every(i => ids.includes(i))).forEach(b => dropWhy(b.at));
    const done = { at: out.at, ids, to, title: nameOf(ids) + " → " + laneName(to),
      hint: to === REJECTED && CONTACT.includes(from) ? `You've written to ${byId[ids[0]].landlord}. Ask Claude if you want to let them know.` : "" };
    if (lower) openWhy({ ...done, chips: unsaid[ids[0]]?.chips ?? [], text: unsaid[ids[0]]?.text ?? "" });
    else say("", done);
  }
  render();
}
async function undo(at) {
  at ??= DATA.undo?.at;
  if (!at) return;
  const ids = DATA.undo?.at === at ? DATA.undo.ids : boxes.find(x => x.at === at)?.ids ?? info?.ids;
  if (await send("undo", { at })) { const b = boxes.find(x => x.at === at); if (b?.text || b?.chips.length) b.ids.forEach(i => unsaid[i] = b); dropWhy(at); say(ids ? `Undone: ${nameOf(ids)} back in ${laneName(byId[ids[0]].lane)}` : "Undone"); }
  drawBoxes(); render();
}

/* ---------- the boxes at the bottom right ----------
   A "why" box stays until it's saved or closed, whatever happens on the page, and is kept in the browser too, so a reload
   doesn't lose it. The page never redraws them while someone types. */
const WHY = ["too small", "too far", "too expensive", "don't like the look", "old furniture", "bad layout"];
const boxes = Object.keys(localStorage).filter(k => k.startsWith("homes.why.")).sort().map(k => JSON.parse(localStorage[k]));
let shown = boxes.at(-1)?.at, info = null, infoTimer;
const unsaid = {};      // reasons typed for a move that was then undone: back if the home is moved down again
const keepWhy = b => store.set("why." + b.at, b);
function openWhy(b) {
  if (!boxes.some(x => x.at === b.at)) boxes.push(b);
  keepWhy(b); shown = b.at; drawBoxes();
}
function dropWhy(at) {
  const i = boxes.findIndex(b => b.at === at);
  if (i >= 0) boxes.splice(i, 1);
  localStorage.removeItem("homes.why." + at);
  if (shown === at) shown = boxes.at(-1)?.at;
}
async function saveWhy(at) {
  const b = boxes.find(x => x.at === at), why = [...b.chips, b.text.trim()].filter(Boolean).join(", ");
  if (await send("why", { ids: b.ids, at, why })) { dropWhy(at); say(why ? "Saved: " + why : "Saved without a reason"); }
  drawBoxes(); render();
}
function say(text, done = null) {
  info = { text, ...done };
  clearTimeout(infoTimer);
  infoTimer = setTimeout(() => { info = null; drawBoxes(); }, /^Not saved/.test(text) ? 15000 : 6000);
  drawBoxes();
}
function drawBoxes() {
  const old = document.activeElement?.id === "whytext" ? document.activeElement : null, caret = old && [old.dataset.at, old.selectionStart, old.selectionEnd];
  $("#toast").innerHTML = (info ? `<div class="toast" role="status"><div class="row"><b class="${/^Not saved/.test(info.text) ? "bad" : ""}">${esc(info.text || info.title)}</b><span class="sp"></span>${info.at ? `<button class="btn" data-undo="${info.at}">Undo</button>` : ""}</div></div>` : "")
    + boxes.map(b => b.at !== shown ? `<button class="toast slim" data-showwhy="${b.at}"><b>${esc(b.title)}</b> <span class="soft">${b.text || b.chips.length ? "reason not saved yet" : "say why?"}</span></button>`
    : `<div class="toast"><div class="row"><b>${esc(b.title)}</b><span class="sp"></span><button class="btn" data-undo="${b.at}">Undo</button></div>
      <div class="why">${WHY.map(w => `<button class="btn ${b.chips.includes(w) ? "on" : ""}" data-why="${esc(w)}" aria-pressed="${b.chips.includes(w)}">${esc(w)}</button>`).join("")}</div>
      <textarea id="whytext" data-at="${b.at}" rows="3" maxlength="1500" aria-label="Why" placeholder="Why? Optional, it helps Claude search better">${esc(b.text)}</textarea>
      ${b.hint ? `<p class="small soft">${esc(b.hint)}</p>` : ""}
      <div class="row"><button class="btn on" data-savewhy="${b.at}">Save reason</button><button class="btn" data-closewhy="${b.at}">Close without a reason</button></div></div>`).join("");
  if (caret && $("#whytext")?.dataset.at === caret[0]) { $("#whytext").focus(); $("#whytext").setSelectionRange(caret[1], caret[2]); }
}

/* ---------- pieces ---------- */
const where = h => esc(h.name === h.street ? h.area : h.street + ", " + h.area);
const pic = (h, inner = "") => `<div class="pic">${h.cover ? `<img src="${src(h, h.cover)}" alt="" draggable="false" loading="lazy">` : `<div class="nopic">No photos in the ad</div>`}${inner}</div>`;
const cmpBtn = (h, cls = "cmp") => `<button class="${cls} ${cmp.includes(h.id) ? "on" : ""}" data-cmp="${h.id}" aria-pressed="${cmp.includes(h.id)}">${cmp.includes(h.id) ? "Comparing" : "Compare"}</button>`;
const moveSel = h => `<select data-move="${h.id}" aria-label="Move ${esc(h.name)} to">${LANES.map(([k, n]) => `<option value="${k}" ${h.lane === k ? "selected" : ""}>${n}</option>`).join("")}</select>`;
const btn = (h, to, label) => `<button class="btn ${to === REJECTED ? "rej" : ""} ${h.lane === to ? "on" : ""}" data-to="${to}" data-id="${h.id}">${label}</button>`;
function acts(h) {
  if (AWAY.includes(h.lane)) return `<div class="acts">${btn(h, LANES[0][0], "Back to " + LANES[0][1])}</div>`;
  if (h.lane === "waiting") return `<div class="acts">${btn(h, "talking", "They answered")}${btn(h, REJECTED, "Reject")}</div>`;
  if (CONTACT.includes(h.lane)) return `<div class="acts">${btn(h, REJECTED, "Reject")}</div>`;
  return `<div class="acts">${PRIO.map(k => btn(h, k, laneName(k))).join("")}${btn(h, REJECTED, "Reject")}</div>`;
}
const lastMsg = h => { const m = h.msgs.at(-1); return m ? (m.from === "us" ? "You wrote " : h.landlord + " wrote ") + day(m.date) + (m.read ? ", read" : "") : "" };
const lastWhy = h => h.moves.at(-1)?.why;
const alerts = h => (h.flags.length ? `<div class="warn">Possible scam: ${esc(h.flags[0])}</div>` : "") + (h.fails.length ? `<div class="warn">${esc(h.fails[0])}</div>` : "");
function card(h) {
  const contact = CONTACT.includes(h.lane);
  return `<article class="card" draggable="true" data-home="${h.id}">
  ${pic(h, `<span class="score" title="Score">${pt(h.score)}</span>${isNew(h) ? `<span class="tag new">new</span>` : ""}${cmpBtn(h)}`)}
  <div class="body">
    <div class="name"><a draggable="false" href="#home/${h.id}">${esc(h.name)}</a></div>
    <div class="soft small where">${where(h)}</div>
    <div class="nums"><div><b>${kr(h.rent)}</b><span>${h.m2} m², ${plural(h.rooms, "room")}</span></div>
      <div><b>${mins(h.trip)}</b><span>${changes(h.changes)}</span></div>
      <div><b>${moveIn(h)}</b><span>move-in</span></div></div>
    ${alerts(h)}
    ${contact ? `<div class="next">${esc(lastMsg(h))}${h.prio ? ` <span class="tag">${laneName(h.prio)}</span>` : ""}${h.draft || h.wa ? `<br>${draftTag(h)}` : nextCall(h) ? `<br><b>${kindOf(nextCall(h))}: ${callWhen(nextCall(h))}</b>` : h.due ? `<br>Look again on ${day(h.due)}` : ""}</div>` : draftTag(h)}
    ${h.gone ? `<div class="next">${esc(h.gone)}</div>` : ""}
    ${(PRIO.includes(h.lane) || h.lane === REJECTED) && lastWhy(h) ? `<div class="next">${h.moves.at(-1).by === "us" ? "You" : "Claude"} said: ${esc(lastWhy(h))}</div>` : ""}
    <div class="pm"><b class="good">+</b><span>${esc(best(h))}</span>${worst(h) ? `<b class="bad">−</b><span>${esc(worst(h))}</span>` : ""}</div>
    ${h.note ? `<div class="next mynote">${esc(h.note)}</div>` : ""}
    <span class="small soft">${plural(h.asks.length, "thing")} to ask</span>
    ${acts(h)}
  </div></article>`;
}

/* ---------- screens ---------- */
let route = [], queue = [], photo = 0, onlyDiff = false, showOg = false, openAway = store.get("away", false);
let cmp = [];
const cmpHash = () => "#compare" + (cmp.length ? "/" + cmp.join(",") : "");   // so the address says which homes
// "new" = Claude put it in To decide after your last visit. A visit ends after half an hour without looking at the page.
let since = store.get("since", 0);
function visit() {
  const now = Date.now(), last = store.get("seen", now);
  if (!since || now - last > 18e5) { since = last; store.set("since", since); }
  store.set("seen", now);
}
const toCheck = h => (h.wa && !h.wa.no) || (h.draft && !h.draft.ok && !h.draft.no);
const draftTag = h => h.draft || h.wa ? `<span class="tag ${toCheck(h) ? "todo" : ""}">${toCheck(h) ? "draft to check" : h.draft?.no || h.wa?.no ? "draft rejected" : "message approved"}</span>` : "";
const isNew = h => h.lane === LANES[0][0] && h.arrived && new Date(h.arrived.length > 10 ? h.arrived : h.arrived + "T00:00") > since;
const counts = () => Object.fromEntries(LANES.map(([k]) => [k, homes.filter(h => h.lane === k).length]));

function head() {
  const n = counts(), v = route[0], lane = v === "cards" ? route[1] : null;
  const nCalls = allCalls().filter(([, c]) => !c.done).length;
  const last = DATA.undo, todo = homes.filter(toCheck);
  $("#head").innerHTML = `<div class="bar"><h1>Homes</h1>
    <nav class="seg">${[["cards/" + homeLane(), "Cards"], ["lanes", "Lanes"], ["table", "Table"], ["calls", "Calls" + (nCalls ? ` ${nCalls}` : "")]].map(([u, t]) => `<a href="#${u}" class="${u.startsWith(v) ? "on" : ""}">${t}</a>`).join("")}</nav>
    <button class="btn" data-undo="${last?.at || ""}" ${last ? "" : "disabled"}>${last ? "Undo: " + esc(nameOf(last.ids) + " → " + laneName(last.to)) : "Undo"}</button>
    <span class="sp"></span>
    ${todo.length ? `<a class="tag todo" href="#home/${todo[0].id}">${plural(todo.length, "home")} with drafts to check</a>` : ""}
    <span class="small soft">${DATA.unreviewed} not reviewed yet, ${DATA.unopened} search results not opened</span></div>
    ${offline ? `<div class="offline">Can't reach the page's server, so nothing can be saved right now. Start it with <b>homes start</b> in the project's terminal.</div>` : ""}
    ${v === "cards" || v === "home" ? `<nav class="lanes">${LANES.map(([k, t]) => `<a href="#cards/${k}" data-lane="${k}" class="${lane === k || (v === "home" && byId[route[1]]?.lane === k) ? "on" : ""} ${AWAY.includes(k) ? "away" : ""}">${t}<b>${n[k]}</b></a>`).join("")}</nav>` : ""}`;
  document.documentElement.style.setProperty("--top", $("#head").offsetHeight + "px");
}

function cardsView(k) {
  const all = inLane(k), fails = k === LANES[0][0] ? all.filter(h => h.fails.length) : [], ok = all.filter(h => !fails.includes(h));
  if (CONTACT.includes(k)) ok.sort((a, b) => (a.due || "9").localeCompare(b.due || "9") || order(a, b));
  queue = [...ok, ...fails].map(h => h.id);
  const [, , hint] = LANES.find(l => l[0] === k);
  return `<p class="hint">${hint}${PRIO.includes(k) || k === LANES[0][0] ? " Use the buttons, or drag a card onto a lane above." : ""}${k === "gone" ? ` ${DATA.goneUnreviewed} more went before anyone reviewed them.` : ""}</p>
  ${ok.length ? `<div class="grid">${ok.map(card).join("")}</div>` : `<div class="empty">${!homes.length ? `No homes yet. In Claude Code, write ${DATA.config.example ? "<b>set up the project</b>, and then " : ""}<b>find new homes</b>.` : k === LANES[0][0] ? "Nothing left to decide." : "Nothing here yet."}</div>`}
  ${fails.length ? `<details class="fold" ${foldOpen ? "open" : ""}><summary>${plural(fails.length, "home")} that ${fails.length > 1 ? "fail" : "fails"} a must</summary>
    ${fails.map(h => `<div class="failrow">${h.cover ? `<img src="${src(h, h.cover)}" alt="">` : `<span class="nopic small">no photos</span>`}
      <div style="flex:1"><a href="#home/${h.id}"><b>${esc(h.name)}, ${h.m2} m²</b></a> <span class="soft">${where(h)}, ${kr(h.rent)}, ${mins(h.trip)}, score ${pt(h.score)}</span><br><span class="bad">${esc(h.fails.join(". "))}</span></div>
      ${btn(h, PRIO.at(-1), "Keep in " + laneName(PRIO.at(-1)))}${btn(h, REJECTED, "Reject")}</div>`).join("")}
    ${fails.length > 1 ? `<div class="failrow"><span class="sp"></span><button class="btn rej" data-rejectall="${fails.map(h => h.id)}">Reject all ${fails.length}</button></div>` : ""}</details>` : ""}`;
}
let foldOpen = false;

const mini = h => `<div class="mini" draggable="true" data-home="${h.id}">${pic(h, `<span class="score">${pt(h.score)}</span>`)}
  <div class="in"><a draggable="false" href="#home/${h.id}">${esc(h.name)}</a><span class="soft">${where(h)}</span><br>${kr(h.rent)}, ${h.m2} m²<br><span class="soft">${mins(h.trip)}, ${changes(h.changes)}</span>
  ${h.fails.length ? `<br><span class="tag r">fails a must</span>` : ""}${h.flags.length ? `<br><span class="tag r">possible scam</span>` : ""}
  ${CONTACT.includes(h.lane) ? `<br><span class="soft">${esc(lastMsg(h))}</span>` : ""}${CONTACT.includes(h.lane) && h.prio ? ` <span class="tag">${laneName(h.prio)}</span>` : ""}${h.draft || h.wa ? "<br>" + draftTag(h) : ""}</div></div>`;
function lanesView() {
  queue = [];
  return `<div class="board">${LANES.map(([k, t]) => {
    let hs = inLane(k).sort((a, b) => (a.fails.length > 0) - (b.fails.length > 0) || order(a, b));
    const away = AWAY.includes(k);
    if (away && !openAway) return `<button class="col shut" data-lane="${k}" data-openaway title="Show ${t}"><h2>${t}<b>${hs.length}</b></h2></button>`;
    return `<section class="col" data-lane="${k}"><h2><a href="#cards/${k}" style="color:inherit;text-decoration:none">${t}</a><span>${hs.length}${away ? ` <button class="link small" data-openaway>hide</button>` : ""}</span></h2>
      ${hs.map(mini).join("") || `<div class="drop">Drag a home here</div>`}</section>`;
  }).join("")}</div>`;
}

/* table */
const laneIdx = h => LANES.findIndex(l => l[0] === h.lane);
const toDay = d => d ? Date.parse(d.slice(0, 10)) / 864e5 : null, isoDay = n => new Date(n * 864e5).toISOString().slice(0, 10);
// type says which filter the column gets: "set" ticked values, "num" and "date" a range, "text" a search. val is what's filtered
const text = (k, l, get) => ({ k, l, get, val: get, type: "text" });
const cat = (k, l, val = h => h[k] ?? "?") => ({ k, l, val, get: h => val(h) === "?" ? null : val(h), type: "set" });
const num = (k, l, opts = {}) => ({ k, l, get: h => h[k], val(h) { return this.get(h) }, type: "num", n: 1, step: 1, ...opts });
const date = (k, l, opts) => ({ k, l, val: h => toDay(h[k]), type: "date", step: 1, ...opts });
const COLS = [
  text("street", "Home", h => [h.name, h.street, h.area, h.note].join(" ")), cat("area", "Area"),
  { ...cat("lane", "Lane", h => h.lane), get: laneIdx },
  num("score", "Score", { down: 1, step: .1 }), num("rent", "Rent", { show: h => kr(h.rent), step: 100 }), num("extra", "Est. extras", { show: h => h.extra == null ? null : h.extra ? "~" + kr(h.extra) : "none", step: 100 }),
  num("m2", "m²", { down: 1 }), num("rooms", "Rooms", { down: 1, step: .5 }), num("trip", "Trip, min"), { ...cat("changes", "Changes", h => String(h.changes ?? "?")), get: h => h.changes, n: 1 }, num("gap", "Trip every, min"), num("walk", "Walk, min"),
  date("start", "Move-in", { get: h => h.start || "0", show: moveIn, none: "available now" }), date("ends", "Until", { get: h => h.ends || (h.tempText ? "9998" : "9999"), show: h => h.ends ? day(h.ends) : h.tempText ? "temporary (text)" : "no end date", none: "no end date" }),
  cat("reg", "Folkbokföring"), cat("dish", "Dishwasher"), cat("laundry", "Laundry"), cat("balcony", "Balcony"), cat("bath", "Bathroom"), cat("study", "Second room"),
  cat("storage", "Storage"), cat("cond", "Condition"), cat("furn", "Furnished"), cat("el", "Electricity"), cat("heat", "Heating"), cat("water", "Water"), cat("net", "Internet"), cat("plan", "Floor plan in the ad"),
  num("asks", "To ask", { get: h => h.asks.length }), num("deposit", "Deposit", { show: h => kr(h.deposit), step: 500 }), num("floor", "Floor"), num("built", "Built"),
  num("applicants", "Applicants"), text("landlord", "Landlord", h => h.landlord), date("checked", "Last checked", { get: h => h.checked, show: h => day(h.checked), down: 1 }),
];
const col = k => COLS.find(c => c.k === k);
const DEFCOLS = ["street", "area", "lane", "score", "rent", "m2", "rooms", "trip", "changes", "start", "dish", "laundry", "balcony", "bath", "asks"];
const DEFSORT = [["lane", 1], ["score", -1]];
let T, openPop = null;
// T.f: ticked values ({only: true, v} shows just v, {only: false, v} hides v, so values that turn up later are shown)
// T.r: ranges ({lo, hi, unk}; null = no limit), T.q: searches
const usualLanes = () => ({ only: false, v: [...AWAY] });
function loadTable() {
  T = store.get("table2", null);
  T ??= { cols: DEFCOLS, sort: DEFSORT, f: { lane: usualLanes() }, r: {}, q: {} };
}
const saveT = () => store.set("table2", T);
const flabel = (k, v) => k === "lane" ? laneName(v) : k === "changes" && v === "0" ? "none" : v === "?" ? "ask" : v;
const plain = s => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const ticked = (k, v) => !T.f[k] || T.f[k].v.includes(v) === T.f[k].only;
function passes(h, skip) {
  for (const k in T.f) if (k !== skip && !ticked(k, col(k).val(h))) return false;
  for (const k in T.r) { const { lo, hi, unk } = T.r[k], x = col(k).val(h);
    if (x == null ? !unk : (lo != null && x < lo) || (hi != null && x > hi)) return false; }
  for (const k in T.q) if (!plain(col(k).get(h)).includes(plain(T.q[k].trim()))) return false;
  return true;
}
function rows() {
  return homes.filter(h => passes(h)).sort((a, b) => {
    for (const [k, d] of T.sort) {
      const g = col(k).get, x = g(a), y = g(b);
      if (x == null || y == null) { if (x == null && y == null) continue; return x == null ? 1 : -1; }   // unknown always last
      const r = typeof x === "string" ? x.localeCompare(y) : x - y;
      if (r) return r * d;
    }
    return 0;
  });
}
const filtered = k => k in T.f || k in T.r || k in T.q;
// the values to tick: the ones homes have now, and any that are ticked or unticked by name
function values(k) {
  const vs = [...new Set(homes.map(col(k).val).concat(T.f[k]?.v ?? []))];
  if (k === "lane") return LANES.map(l => l[0]).filter(v => vs.includes(v));
  return vs.sort((a, b) => (a === "?") - (b === "?") || a.localeCompare(b, "en", { numeric: true }));
}
function setValues(k, only, v) {
  const f = { only, v };
  if (only ? values(k).every(x => v.includes(x)) : !v.length) delete T.f[k]; else T.f[k] = f;
}
function tick(k, vals, on) {
  const f = T.f[k] ?? { only: false, v: [] }, add = f.only === on;
  setValues(k, f.only, add ? [...new Set([...f.v, ...vals])] : f.v.filter(v => !vals.includes(v)));
}
function summary(k) {
  const c = col(k);
  if (c.type === "text") return `“${T.q[k]}”`;
  if (c.type === "set") { const { only, v } = T.f[k], names = v.map(x => flabel(k, x)).join(", ");
    return only ? (v.length > 2 ? v.length + " picked" : names || "nothing ticked") : "not " + (v.length > 2 ? v.length + " of them" : names); }
  const { lo, hi, unk } = T.r[k], s = x => c.type === "date" ? day(isoDay(x)) : k === "rent" || k === "deposit" || k === "extra" ? kr(x) : String(x);
  const range = lo != null && hi != null ? s(lo) + " to " + s(hi) : lo != null ? (c.type === "date" ? "from " : "≥ ") + s(lo) : hi != null ? (c.type === "date" ? "until " : "≤ ") + s(hi) : "";
  return range + (unk ? "" : (range ? ", " : "") + "without " + (c.none ? `“${c.none}”` : "unknown"));
}
const unfilter = k => { delete T.f[k]; delete T.r[k]; delete T.q[k]; };

const FUNNEL = `<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M.5 1h11L7.5 6v5l-3-1.500V6z" fill="currentColor"/></svg>`;
function results() {
  const rs = rows(), cs = COLS.filter(c => T.cols.includes(c.k)), on = COLS.filter(c => filtered(c.k));
  queue = rs.map(h => h.id);
  const sheet = $("#sorts .sheet")?.scrollTop;
  $("#sorts").innerHTML = `<b class="count">${rs.length} of ${plural(homes.length, "home")}</b><span class="soft">sorted by</span>` + T.sort.map(([k, d], i) =>
    `<span class="chip"><i>${i + 1}</i><button data-flip="${k}" title="Turn around">${col(k).l} ${d > 0 ? "↑" : "↓"}</button>${i ? `<button data-up="${k}" title="Sort by this earlier" aria-label="Move ${col(k).l} earlier">‹</button>` : ""}<button data-unsort="${k}" aria-label="Stop sorting by ${col(k).l}">×</button></span>`).join("")
    + `<select data-addsort aria-label="Add a sort" title="Or Shift-click a column"><option value="">+ then by…</option>${COLS.filter(c => !T.sort.some(s => s[0] === c.k)).map(c => `<option value="${c.k}">${c.l}</option>`).join("")}</select><span class="sp"></span>
    <details class="pop" data-pop="cols" ${openPop === "cols" ? "open" : ""}><summary class="btn">Columns</summary><div class="sheet right">${COLS.slice(1).map(c => `<label><input type="checkbox" data-col="${c.k}" ${T.cols.includes(c.k) ? "checked" : ""}>${c.l}</label>`).join("")}<button class="link" data-defcols>Back to the usual ones</button></div></details>`;
  if (sheet) $("#sorts .sheet").scrollTop = sheet;
  $("#fchips").innerHTML = `<span class="soft">Filters</span>` + (on.map(c => `<span class="chip on"><button data-filter="${c.k}" title="Change">${c.l}: <b>${esc(summary(c.k))}</b></button><button data-unfilter="${c.k}" aria-label="Clear the ${c.l} filter" title="Clear">×</button></span>`).join("") || `<span class="soft">none</span>`)
    + (on.length ? `<button class="link" data-clearf>Clear all</button>` : "")
    + (!T.f.lane && homes.some(h => AWAY.includes(h.lane)) ? `<button class="link" data-usual>Hide rejected and gone</button>` : "");
  $("#res").innerHTML = `<table><thead><tr>${cs.map(c => { const i = T.sort.findIndex(s => s[0] === c.k);
    return `<th class="${c.n ? "n" : ""}" aria-sort="${i < 0 ? "none" : T.sort[i][1] > 0 ? "ascending" : "descending"}"><div class="hd"><button data-sort="${c.k}" title="Sort. Shift-click to add to the sorting">${c.l}${i >= 0 ? ` <span class="tag">${T.sort.length > 1 ? i + 1 : ""}${T.sort[i][1] > 0 ? "↑" : "↓"}</span>` : ""}</button><button class="fbtn ${filtered(c.k) ? "on" : ""}" data-filter="${c.k}" aria-label="Filter ${c.l}" title="Filter">${FUNNEL}</button></div></th>`; }).join("")}</tr></thead>
  <tbody>${rs.map(h => `<tr data-open="${h.id}">${cs.map(c => `<td class="${c.n ? "n" : c.type === "date" ? "d" : ""}">${cell(h, c)}</td>`).join("")}</tr>`).join("")}</tbody></table>${rs.length ? "" : `<p class="empty" style="border:0">No home matches. <button class="link" data-clearf>Clear all filters</button></p>`}`;
}

/* the filter menu of one column. It lives outside the table, so redrawing the table leaves it open and as it is */
let F = null;       // { k, anchor, slider, dragging }
const fpop = document.body.appendChild(Object.assign(document.createElement("div"), { id: "fpop", className: "sheet", hidden: true }));
function closeFilter() {
  if (!F) return;
  F.slider?.destroy(); F = null; fpop.hidden = true; fpop.innerHTML = "";
}
function openFilter(k, from) {
  const again = F?.k === k;
  closeFilter();
  if (again) return;
  const c = col(k), range = c.type === "num" || c.type === "date", kind = c.type === "date" ? "date" : "number";
  F = { k, inChips: !!from.closest("#fchips") };
  fpop.setAttribute("role", "dialog"); fpop.setAttribute("aria-label", "Filter " + c.l);
  fpop.innerHTML = `<div class="name"><b>${c.l}</b><button class="link small" data-fclear>Clear</button></div>` + (
    c.type === "text" ? `<input type="search" id="ftext" placeholder="Contains…" aria-label="Search ${c.l}" value="${esc(T.q[k] ?? "")}">`
    : range ? `<div id="fslider"></div><div class="range"><label>From<input type="${kind}" id="flo" step="any"></label><label>To<input type="${kind}" id="fhi" step="any"></label></div><label><input type="checkbox" id="funk"><span id="funktext"></span></label>`
    : `${values(k).length > 8 ? `<input type="search" id="fsearch" placeholder="Search…" aria-label="Search the values">` : ""}<div class="allnone"><button class="link small" data-fall>Select all</button><button class="link small" data-fnone>Select none</button></div><div id="flist"></div>`);
  fpop.className = "sheet " + c.type;
  fpop.hidden = false;
  fillFilter();
  (fpop.querySelector("input[type=search]") || fpop.querySelector("button")).focus();    // so Tab goes through the menu
}
function fillFilter() {
  if (!F) return;
  const { k } = F, c = col(k);
  if (c.type === "set") {
    const list = $("#flist"), y = list.scrollTop, had = document.activeElement?.closest("#flist") && document.activeElement.value;
    const others = homes.filter(h => passes(h, k)), q = plain($("#fsearch")?.value ?? "");
    list.innerHTML = values(k).filter(v => plain(flabel(k, v)).includes(q)).map(v => { const n = others.filter(h => c.val(h) === v).length;
      return `<label class="${n ? "" : "soft"}"><input type="checkbox" value="${esc(v)}" ${ticked(k, v) ? "checked" : ""}>${esc(flabel(k, v))}<span class="soft small">${n}</span></label>`; }).join("") || `<p class="soft">Nothing like that</p>`;
    list.scrollTop = y;
    if (had) [...list.querySelectorAll("input")].find(i => i.value === had)?.focus();
  } else if (c.type === "text") {
    if (document.activeElement !== $("#ftext")) $("#ftext").value = T.q[k] ?? "";
  } else fillRange(c);
  placeFilter();
}
function fillRange(c) {
  const r = T.r[c.k] ?? { lo: null, hi: null, unk: true }, known = homes.map(h => c.val(h)).filter(v => v != null);
  const tidy = v => +v.toFixed(2), date = c.type === "date";
  const min = known.length ? tidy(Math.floor(tidy(Math.min(...known) / c.step)) * c.step) : 0, max = known.length ? tidy(Math.ceil(tidy(Math.max(...known) / c.step)) * c.step) : 0;
  const el = $("#fslider");
  el.hidden = !(max > min);
  if (max > min && !F.dragging) {
    const at = [r.lo ?? min, r.hi ?? max];
    if (!F.slider) {
      F.slider = noUiSlider.create(el, { start: at, connect: true, step: c.step, range: { min, max } });
      F.slider.on("start", () => F.dragging = true);
      F.slider.on("end", () => F.dragging = false);
      F.slider.on("slide", (_, __, [a, b]) => {
        const { min: lo, max: hi } = F.slider.options.range;
        setRange(c.k, { lo: tidy(a) <= lo ? null : tidy(a), hi: tidy(b) >= hi ? null : tidy(b) });
      });
      el.querySelectorAll(".noUi-handle").forEach((h, i) => h.setAttribute("aria-label", c.l + (i ? ", at most" : ", at least")));
    } else {
      F.slider.updateOptions({ range: { min, max } }, false);
      F.slider.set(at, false);
    }
  }
  for (const [id, v, end] of [["#flo", r.lo, min], ["#fhi", r.hi, max]]) {
    const i = $(id), show = x => date ? isoDay(x) : x;
    if (document.activeElement !== i) i.value = v == null ? "" : show(v);
    if (!date) i.placeholder = show(end);
  }
  const unknown = homes.filter(h => c.val(h) == null).length;
  $("#funk").checked = r.unk;
  $("#funktext").textContent = `Include ${c.none ? `“${c.none}”` : "unknown"} (${unknown})`;
}
function setRange(k, part) {
  const r = { lo: null, hi: null, unk: true, ...T.r[k], ...part };
  if (r.lo == null && r.hi == null && r.unk) delete T.r[k]; else T.r[k] = r;
  drawTable();
}
function placeFilter() {
  if (!F) return;
  const th = $(`#res [data-filter="${F.k}"]`), chip = $(`#fchips [data-filter="${F.k}"]`);
  const a = (F.inChips ? chip || th : th || chip)?.getBoundingClientRect();
  if (a) F.at = { x: a.left - 8, y: a.bottom + 5 };    // cleared from a chip that's now gone: stay where it was
  if (!F.at) return;
  const top = Math.max(8, Math.min(F.at.y, innerHeight - 260));
  fpop.style.left = Math.max(8, Math.min(F.at.x, document.documentElement.clientWidth - fpop.offsetWidth - 8)) + "px";
  fpop.style.top = top + "px";
  fpop.style.maxHeight = innerHeight - top - 8 + "px";
}
fpop.addEventListener("input", e => {
  const { k } = F, c = col(k), t = e.target;
  if (t.id === "fsearch") return fillFilter();
  if (t.id === "ftext") { if (t.value.trim()) T.q[k] = t.value; else delete T.q[k]; drawTable(); }
  else if (t.id === "funk") setRange(k, { unk: t.checked });
  else if (t.id === "flo" || t.id === "fhi") {
    if (t.validity.badInput) return;
    const v = t.value === "" ? null : c.type === "date" ? toDay(t.value) : +t.value;
    if (c.type === "date" && v != null && +t.value.slice(0, 4) < 2000) return;      // the year is still being typed
    setRange(k, { [t.id === "flo" ? "lo" : "hi"]: v });
  } else if (t.type === "checkbox") { tick(k, [t.value], t.checked); drawTable(); }
});
fpop.addEventListener("click", e => {
  const d = e.target.dataset, k = F?.k;
  if ("fclear" in d) { unfilter(k); if ($("#fsearch")) $("#fsearch").value = ""; if ($("#ftext")) $("#ftext").value = ""; if ($("#flo")) $("#flo").value = $("#fhi").value = ""; drawTable(); }
  else if ("fall" in d || "fnone" in d) {
    const on = "fall" in d, shown = [...fpop.querySelectorAll("#flist input")].map(i => i.value);
    if ($("#fsearch")?.value) tick(k, shown, on);       // with a search, only what it found
    else if (on) delete T.f[k]; else setValues(k, true, []);
    drawTable();
  }
});
document.addEventListener("pointerdown", e => { if (F && !e.target.closest("#fpop,[data-filter]")) closeFilter(); }, true);
addEventListener("scroll", e => { if (!fpop.contains(e.target)) placeFilter(); }, true);
addEventListener("resize", placeFilter);

function cell(h, c) {
  if (c.k === "street") return `<div class="th">${h.cover ? `<img src="${src(h, h.cover)}" alt="" loading="lazy">` : `<span class="nopic">no photo</span>`}<div><a href="#home/${h.id}" style="color:inherit"><b>${esc(h.name)}</b></a>${h.name !== h.street ? `<div class="soft small">${esc(h.street)}${T.cols.includes("area") ? "" : ", " + esc(h.area)}</div>` : ""}<div class="marks">${isNew(h) ? `<span class="tag">new</span>` : ""}${h.fails.length ? `<span class="tag r" title="${esc(h.fails[0])}">fails a must</span>` : ""}${h.flags.length ? `<span class="tag r" title="${esc(h.flags[0])}">possible scam</span>` : ""}</div></div></div>`;
  if (c.k === "lane") return moveSel(h);
  const v = c.show ? c.show(h) : c.get(h);
  return v == null || v === "?" ? `<span class="q">ask</span>` : c.k === "score" ? `<b>${pt(v)}</b>` : esc(v);
}
const tableView = () => `<div class="sorts" id="sorts"></div><div class="sorts fchips" id="fchips"></div><div class="wrap" id="res"></div>`;
const drawTable = () => { results(); fillFilter(); saveT(); };

/* one home */
const musts = h => {
  const f = [];
  const add = (st, t) => f.push([st, t]);
  if (DATA.config.musts.furnished) add(h.furn === "?" ? "ask" : h.furn === "no" ? "no" : "ok", h.furn === "?" ? "Furnished: listed as unfurnished but flexible, would they furnish it?" : h.furn === "partly" ? "Furnished, but only partly" : "Furnished");
  const worst = Math.max(h.trip, h.back?.max || 0);
  const C = DATA.config, most = w => w?.changes === 0 ? C.commute.max_minutes_direct : C.commute.max_minutes;
  const far = w => w && w.max > most(w), limit = most(worst > h.trip ? h.back : h.there);
  if (C.musts.commute) add(!worst ? "ask" : far(h.there) || far(h.back) ? "no" : "ok", !worst ? "Trip to work: not known" : `${worst > h.trip ? "Back home" : "To work"}: the slowest trip takes ${worst} min (your limit is ${limit}${limit > C.commute.max_minutes ? " without changes" : ""})`);
  if (C.musts.registration) add(h.reg === "yes" ? "ok" : h.reg === "no" ? "no" : "ask", "Folkbokföring: " + (h.reg === "yes" ? "you can register there" : h.reg === "no" ? "not allowed" : "can you register there?"));
  if (C.musts.dishwasher) add(h.dish === "yes" ? "ok" : h.dish === "no" ? "no" : "ask", "Dishwasher" + ({ "?": ": nobody has confirmed it", no: ": there isn't one" }[h.dish] || ""));
  if (C.musts.laundry) add(["in the flat", "shared room"].includes(h.laundry) ? "ok" : h.laundry === "?" ? "ask" : "no", "Laundry: " + (h.laundry === "?" ? "washer and dryer, or a shared room?" : h.laundry === "in the flat" ? "washer and dryer in the flat" : h.laundry));
  const months = h.ends ? (new Date(h.ends) - new Date(h.start && h.start > C.leaseFrom ? h.start : C.leaseFrom)) / 864e5 / 30.4 : 99;
  add(months < C.minLease - 0.2 ? "no" : "ok", `At least ${plural(C.minLease, "month")}: ` + (h.ends ? "until " + day(h.ends) : "no end date on Qasa" + (h.tempText ? ", but the text says it's temporary" : "")));
  if (!h.photos.length) add("no", "Photos: there are none");
  add(h.forSale ? "no" : "ok", h.forSale ? "It's for sale" : "Not for sale, as far as the ad says");
  return f;
};
const ST = { ok: "ok", ask: "ask", no: "no" };
const row = (k, v) => v == null || v === "" ? "" : `<dt>${k}</dt><dd>${v}</dd>`;
const qq = v => v === "?" ? `<span class="q">ask</span>` : esc(v);
let zoom = false;       // the home's photo fills the screen
function setZoom(on) {
  zoom = on; document.body.style.overflow = on ? "hidden" : "";
  const h = byId[route[1]];
  if (h && $("#photos")) $("#photos").innerHTML = bigPhoto(h);
  $(on ? "#photos .zoomout" : "#photos [data-zoom]")?.focus({ preventScroll: true });
}
function bigPhoto(h) {
  const p = h.photos[photo];
  return p ? `<div class="big ${zoom ? "zoom" : ""}"><img src="${src(h, p)}" alt="${esc(p.room || "photo")}" data-zoom role="button" tabindex="0" title="${zoom ? "Close (Esc)" : "Full screen"}">${zoom ? `<button class="zoomout" data-zoom>Close</button>` : ""}
    ${h.photos.length > 1 ? `<button style="left:0" data-ph="-1" aria-label="Previous photo">‹</button><button style="right:0" data-ph="1" aria-label="Next photo">›</button>` : ""}
    <span class="cap">${photo + 1} of ${h.photos.length}${room(p.room) ? ", " + room(p.room) : ""}</span></div>
    <div class="thumbs">${h.photos.map((p, i) => `<button class="${i === photo ? "on" : ""}" data-goto="${i}" aria-label="Photo ${i + 1}"><img src="${src(h, p)}" alt="" loading="lazy"></button>`).join("")}</div>`
    : `<div class="empty" style="margin-bottom:20px">No photos in the ad</div>`;
}
/* the name is edited in place, with the pencil: Enter or a click elsewhere saves, Esc leaves it. Empty: the review's name again */
let naming = null;
const PENCIL = `<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M11.300 1.700l3 3L5 14l-3.700.700.700-3.700z" fill="none" stroke="currentColor" stroke-width="1.400" stroke-linejoin="round"/></svg>`;
const nameHead = h => naming === h.id
  ? `<input id="oname" class="nameedit" maxlength="60" value="${esc(h.name)}" placeholder="${esc(h.nick)}" aria-label="Name of this home">`
  : `<h1 style="font-size:23px">${esc(h.name)} <button class="pencil" data-rename="${h.id}" title="Rename" aria-label="Rename ${esc(h.name)}">${PENCIL}</button></h1>`;
function rename(id) { naming = id; render(); const i = $("#oname"); i?.focus(); i?.select(); }
async function endRename(save) {
  if (!naming) return;
  const h = byId[naming], v = $("#oname")?.value.trim();
  naming = null;
  if (save && h && v != null && v !== h.name) await send("ours", { id: h.id, name: v === h.nick ? "" : v });
  render();
}
document.addEventListener("focusout", e => { if (e.target.id === "oname") endRename(true); });
/* the user's own notes on a home: saved while typing, and kept in the browser until the server has them */
let drafts = store.get("drafts", {}), draftTimer = 0;
const mineOf = h => ({ note: h.note, ...drafts[h.id] });
const oursBox = h => `<section class="box" id="ours"><h2>Your notes</h2>
    <textarea id="onote" data-ours="${h.id}" rows="4" maxlength="5000" aria-label="Your notes" placeholder="Anything worth remembering. Claude reads this too.">${esc(mineOf(h).note)}</textarea>
    <span class="small soft" id="osaved" role="status">${drafts[h.id] ? "Not saved yet" : ""}</span></section>`;
function keepDraft(t) {
  drafts[t.dataset.ours] = { note: t.value };
  store.set("drafts", drafts); $("#osaved").textContent = "Saving…";
  clearTimeout(draftTimer); draftTimer = setTimeout(saveDrafts, 800);
}
let savingDrafts = null;
async function saveDrafts() {
  clearTimeout(draftTimer);
  if (savingDrafts) await savingDrafts;
  for (const [id, d] of Object.entries(drafts)) {
    savingDrafts = send("ours", { id, ...d });
    const ok = await savingDrafts; savingDrafts = null;
    if (ok && drafts[id] === d) { delete drafts[id]; store.set("drafts", drafts); }
    const s = $("#osaved"); if (s && route[1] === id) s.textContent = drafts[id] ? (ok ? "Saving…" : "Not saved yet") : "Saved";
  }
  if (!document.activeElement?.dataset?.ours) render();
}
document.addEventListener("input", e => { if (e.target.id === "onote") keepDraft(e.target); });
document.addEventListener("focusout", e => { if (e.target.dataset.ours) setTimeout(() => Object.keys(drafts).length ? saveDrafts() : document.activeElement?.dataset?.ours || render()); });
/* messages Claude wrote, to change: "draft" is for Qasa (they approve it, Claude sends it), "wa" for WhatsApp (they send it).
   Kept in the browser too until the server has them, under "<home>|<kind>" */
let letters = store.get("letters", {}), letterTimer = 0, sendingLetter = null;
const letterAt = key => { const [id, kind] = key.split("|"); return byId[id]?.[kind]; };
const letterOf = (key, d) => letters[key]?.at === d.at ? letters[key].text : d.text;      // typed on an older draft: that one is gone
const letterState = (key, d) => letterOf(key, d) !== d.text ? "Not saved yet" : d.no ? "Rejected. Say why in [brackets] if you like: Claude writes a new one." : d.ok ? "Approved. Tell Claude in the chat to send it." : d.edited ? "Saved, not sent yet" : "Not sent yet";
const phoneText = p => p.replace(/^(\+46)(\d\d)(\d{3})(\d\d)(\d\d)$/, "$1 $2 $3 $4 $5");
const lengthText = t => t.length > 1500 ? `${t.length} of 2,000 characters` : "";      // only when it starts to matter
const openedWa = new Set();      // opened in WhatsApp just now: the next thing to press is "I sent it"
const copyRow = (label, value, copy = value) => `<button class="copyrow" data-copy="${esc(copy)}"><span class="soft">${label}</span><b>${esc(value)}</b><span class="cp">Copy</span></button>`;
function letterPart(h, kind, step) {
  const d = h[kind], key = h.id + "|" + kind, wa = kind === "wa", text = letterOf(key, d), ok = d.ok && text === d.text, opened = openedWa.has(key);
  const title = wa ? "Send it on WhatsApp" : step ? "Tell them on Qasa" : "Reply on Qasa";
  return `<section class="step ${ok ? "ok" : d.no ? "no" : ""}" data-box="${key}">
    <div class="name"><h3>${step ? `<i>${step}</i>` : ""}${title}</h3>${wa ? `<button class="link small" data-copytext="${key}">Copy text</button>` : ok ? `<span class="tag">approved</span>` : d.no ? `<span class="tag r">rejected</span>` : ""}</div>
    ${wa || !step ? "" : `<p class="small soft">Claude sends this one, after your WhatsApp message.</p>`}
    ${d.note ? `<p class="small soft">${esc(d.note)}</p>` : ""}
    <textarea data-ours="${h.id}" data-letter="${key}" maxlength="2000" aria-label="${wa ? "WhatsApp" : "Qasa"} message to ${esc(h.landlord)}">${esc(text)}</textarea>
    <div class="foot"><span class="small soft"><span class="saved" role="status">${letterState(key, d)}</span> <span class="count">${lengthText(text)}</span></span>${ok ? "" : `<button class="btn ${d.no ? "" : "rej"}" data-noletter="${key}">${d.no ? "Take it back" : "Reject"}</button>`}${d.no ? "" : wa
      ? `<a class="btn ${opened ? "" : "on"}" data-openwa="${key}" href="https://wa.me/${esc(d.phone.slice(1))}" target="_blank" rel="noopener noreferrer">${opened ? "Open again" : "Open in WhatsApp"}</a><button class="btn ${opened ? "on" : ""}" data-sentwa="${key}">I sent it</button>`
      : `<button class="btn ${ok ? "" : "on"}" data-okletter="${key}">${ok ? "Take back the approval" : "Approve"}</button>`}</div></section>`;
}
function replyCard(h) {
  if (!h.draft && !h.wa) return "";
  let n = h.wa ? 1 : 0;
  return `<div class="reply" aria-label="Your reply to ${esc(h.landlord)}">
    ${h.wa ? `<section class="step"><div class="name"><h3><i>${n++}</i>Save the contact</h3></div>
      <div class="contact"><div><p class="small soft">Scan the code with your phone's camera and it offers to add the contact.</p>
        <div class="copyrows">${copyRow("Name", h.contact.name)}${copyRow("Number", phoneText(h.contact.phone), h.contact.phone)}</div>
        <a class="small" href="/contact/${h.id}.vcf" download>Download as a contact file (.vcf)</a></div>
        <img src="/contact/${h.id}.svg?${encodeURIComponent(h.contact.name + h.contact.phone)}" width="160" height="160" alt="QR code to add ${esc(h.landlord)} to your contacts"></div></section>` : ""}
    ${h.wa ? letterPart(h, "wa", n++) : ""}${h.draft ? letterPart(h, "draft", n) : ""}</div>`;
}
const letterBox = key => document.querySelector(`[data-box="${key}"]`);
function keepLetter(t) {
  const key = t.dataset.letter, d = letterAt(key);
  if (!d) return;
  letters[key] = { at: d.at, text: t.value };
  store.set("letters", letters);
  const b = letterBox(key); b.querySelector(".saved").textContent = "Saving…"; b.querySelector(".count").textContent = lengthText(t.value);
  clearTimeout(letterTimer); letterTimer = setTimeout(saveLetters, 800);
}
async function sendLetter(key, more) {
  const [id, kind] = key.split("|");
  sendingLetter = send("draft", { id, kind, ...more });
  const ok = await sendingLetter; sendingLetter = null;
  return ok;
}
async function saveLetters() {
  clearTimeout(letterTimer);
  while (sendingLetter) await sendingLetter;
  for (const [key, l] of Object.entries(letters)) {
    if (letterAt(key)?.at !== l.at) { delete letters[key]; continue; }
    const ok = await sendLetter(key, { text: l.text });
    if (ok && letters[key] === l) delete letters[key];
    const s = letterBox(key)?.querySelector(".saved"), d = letterAt(key);
    if (s && d) s.textContent = letters[key] ? (ok ? "Saving…" : "Not saved yet") : letterState(key, d);
  }
  store.set("letters", letters);
}
async function finishLetter(key, more) {      // approve, or say it was sent: always with the text on the screen
  const text = $(`[data-letter="${key}"]`)?.value;
  if (!letterAt(key) || text == null) return;
  clearTimeout(letterTimer);
  while (sendingLetter) await sendingLetter;
  if (await sendLetter(key, { text, ...more(letterAt(key), text) })) { delete letters[key]; store.set("letters", letters); }
  render();
}
document.addEventListener("input", e => { if (e.target.dataset.letter) keepLetter(e.target); });
document.addEventListener("focusout", e => { if (e.target.dataset.letter && letters[e.target.dataset.letter]) saveLetters(); });
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-copy],[data-copytext]");
  if (!b) return;
  const label = b.querySelector(".cp") || b, was = b.dataset.was ??= label.textContent;
  try { await navigator.clipboard.writeText(b.dataset.copy ?? $(`[data-letter="${b.dataset.copytext}"]`).value); label.textContent = "Copied"; }
  catch { label.textContent = "Couldn't copy"; }
  setTimeout(() => { label.textContent = was; }, 1500);
});
document.addEventListener("click", e => {
  const b = e.target.closest("[data-noletter],[data-okletter],[data-sentwa],[data-openwa]"), d = b?.dataset;
  if (!b) return;
  if (d.noletter) finishLetter(d.noletter, l => ({ no: !l.no }));
  else if (d.okletter) finishLetter(d.okletter, (l, text) => ({ ok: !(l.ok && text === l.text) }));
  else if (d.sentwa) finishLetter(d.sentwa, () => ({ sent: true }));
  else { b.href = b.href.split("?")[0] + "?text=" + encodeURIComponent($(`[data-letter="${d.openwa}"]`).value); openedWa.add(d.openwa); setTimeout(render, 300); }      // WhatsApp opens with the text; they press send
});
/* calls and viewings: the next ones with what to ask, and what was said in the past ones */
const allCalls = () => homes.flatMap(h => h.calls.map(c => [h, c])).sort((a, b) => a[1].at.localeCompare(b[1].at));
const nextCall = h => h.calls.filter(c => !c.done).sort((a, b) => a.at.localeCompare(b.at))[0];
const callDay = at => {
  const d = new Date(at), days = Math.round((new Date(d.toDateString()) - new Date(new Date().toDateString())) / 864e5);
  return (days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday" : d.toLocaleDateString("en-GB", { weekday: "long" })) + ", " + d.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
};
const callWhen = c => callDay(c.at) + " at " + c.at.slice(11, 16), kindOf = c => c.kind === "viewing" ? "Viewing" : "Call";
let said = store.get("said", {}), saidTimer = 0, sendingSaid = null;      // typed, and not on the server yet: "<home>|<call>|<question or notes>" -> text
const saidIn = (h, c, field, saved) => said[[h.id, c.key, field].join("|")] ?? saved;
const answer = (h, c, field, saved, label) => `<textarea rows="1" data-ours="${h.id}" data-said="${h.id}|${c.key}|${field}" maxlength="5000" aria-label="${esc(label)}" placeholder="${field === "notes" ? "Anything else they said" : "Their answer"}">${esc(saidIn(h, c, field, saved))}</textarea>`;
function callCard([h, c]) {
  const left = c.ask.filter((q, i) => !saidIn(h, c, i, q.a)).length;
  const ask = c.ask.map((q, i) => [q, i]), group = (title, qs) => qs.length ? `<h3>${title}</h3><ol class="qs">${qs.map(([q, i]) => `<li><div><b>${esc(q.q)}</b>${q.why ? `<span class="small soft">${esc(q.why)}</span>` : ""}</div>${answer(h, c, i, q.a, q.q)}</li>`).join("")}</ol>` : "";
  const list = (title, xs) => xs.length ? `<h3>${title}</h3><ul class="asks">${xs.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
  return `<article class="box call" id="call-${c.key}"><div class="callhead">${h.cover ? `<img src="${src(h, h.cover)}" alt="">` : ""}
      <div><span class="soft">${kindOf(c)} with ${esc(h.landlord)}${c.how ? ", on " + esc(c.how) : ""}${c.phone ? " " + esc(phoneText(c.phone)) : ""}</span><h2>${callWhen(c)}</h2><a href="#home/${h.id}">${esc(h.name)}</a> <span class="soft">${where(h)}</span></div>
      <div class="acts2">${c.phone ? `<button class="btn" data-copy="${esc(c.phone)}">Copy number</button>` : ""}<button class="btn ${c.done ? "" : "on"}" data-calldone="${h.id}|${c.key}">${c.done ? "Not done yet" : kindOf(c) + " is done"}</button></div></div>
    ${c.goal ? `<p class="next">${esc(c.goal)}</p>` : ""}
    <div class="brief"><div>${group("Ask these first", ask.filter(([q]) => q.must))}${group("Then, if there's time", ask.filter(([q]) => !q.must))}
        <h3>Notes</h3>${answer(h, c, "notes", c.notes, "Notes")}<p class="small soft" data-saidstate role="status">${left ? `${left} of ${plural(c.ask.length, "question")} without an answer` : "Every question has an answer"}</p></div>
      <div>${list("Good to know", c.know)}${c.say.length ? `<h3>If they ask you</h3><dl class="say">${c.say.map(([q, t]) => `<dt>${esc(q)}</dt><dd>${esc(t)}</dd>`).join("")}</dl>` : ""}${list("Before you hang up", c.end)}</div></div></article>`;
}
function callsView() {
  const all = allCalls(), next = all.filter(([, c]) => !c.done), past = all.filter(([, c]) => c.done).reverse();
  return `<div class="calls"><h2>Next</h2>${next.length ? next.map(callCard).join("") : `<div class="empty">No calls or viewings planned. Tell Claude when one is booked.</div>`}
    ${past.length ? `<h2>Done</h2>${past.map(([h, c]) => `<details class="fold" data-past="${c.key}" ${openPast.has(c.key) ? "open" : ""}><summary>${callWhen(c)}: ${esc(h.landlord)}, ${esc(h.name)}</summary>${callCard([h, c])}</details>`).join("")}` : ""}</div>`;
}
const openPast = new Set();
document.addEventListener("toggle", e => { const k = e.target.dataset?.past; if (k && e.target.isConnected) openPast[e.target.open ? "add" : "delete"](k); }, true);
async function saveSaid() {
  clearTimeout(saidTimer);
  while (sendingSaid) await sendingSaid;
  for (const [k, text] of Object.entries(said)) {
    const [id, key, field] = k.split("|");
    if (!byId[id]?.calls.some(c => c.key === key)) { delete said[k]; continue; }
    sendingSaid = send("call", { id, key, field, text });
    const ok = await sendingSaid; sendingSaid = null;
    if (ok && said[k] === text) delete said[k];
    const s = document.querySelector(`#call-${key} [data-saidstate]`); if (s) s.textContent = said[k] != null ? (ok ? "Saving…" : "Not saved yet") : "Saved";
  }
  store.set("said", said);
}
document.addEventListener("input", e => {
  const k = e.target.dataset.said;
  if (!k) return;
  said[k] = e.target.value; store.set("said", said);
  const s = e.target.closest(".call")?.querySelector("[data-saidstate]"); if (s) s.textContent = "Saving…";
  clearTimeout(saidTimer); saidTimer = setTimeout(saveSaid, 700);
});
document.addEventListener("focusout", e => { if (e.target.dataset.said && Object.keys(said).length) saveSaid(); });
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-calldone]");
  if (!b) return;
  const [id, key] = b.dataset.calldone.split("|"), c = byId[id]?.calls.find(x => x.key === key);
  if (!c) return;
  await saveSaid();
  if (!c.done) openPast.add(key);
  await send("call", { id, key, done: !c.done });
  render();
});
function homeView(id) {
  const h = byId[id];
  if (!h) return `<div class="empty">This home isn't here, or it hasn't been reviewed yet.</div>`;
  if (!queue.includes(id)) queue = inLane(h.lane).map(x => x.id);
  const i = queue.indexOf(id), prev = queue[i - 1], nxt = queue[i + 1];
  const call = h.asks.filter(a => a.call), write = h.asks.filter(a => !a.call);
  const pts = [...h.plus, ...h.minus].sort((a, b) => b[1] - a[1]);
  const mine = h.moves.at(-1), hist = h.moves.map(s => `<p>${time(s.at)}: ${s.by === "claude" ? "Claude, " : ""}${laneName(s.to)}${s.why ? `, “${esc(s.why)}”` : ""}</p>`).join("");
  const conv = h.msgs.length || h.draft || h.wa ? `<section class="box" style="margin-bottom:16px" id="chat"><div class="name"><h2>Messages with ${esc(h.landlord)}</h2>${h.conv ? `<a href="${esc(h.conv)}" target="_blank" rel="noopener">Open on Qasa</a>` : ""}</div>
    ${h.msgs.map(m => `<div class="msg ${m.from}">${esc(m.text)}</div><div class="when ${m.from}">${m.from === "us" ? "You" : esc(h.landlord)}, ${day(m.date)} ${m.date.slice(11)}${m.on ? ", on " + esc(m.on) : ""}${m.read ? ", read" : ""}</div>`).join("")}
    ${replyCard(h)}
    ${h.next && !h.draft && !h.wa ? `<p class="next" style="margin-top:14px"><b>Next${h.due ? ", by " + day(h.due) : ""}:</b> ${esc(h.next)}</p>` : ""}</section>` : "";
  const asks = `<section class="box" id="asks"><h2>Still to ask</h2>${call.length ? `<b>On the call</b><ul class="asks">${call.map(a => `<li>${esc(a.t)}</li>`).join("")}</ul>${write.length ? `<b style="display:block;margin-top:10px">Any time</b>` : ""}` : ""}
    <ul class="asks">${write.map(a => `<li>${esc(a.t)}</li>`).join("")}</ul></section>`;
  const talk = CONTACT.includes(h.lane);
  return `<div class="dtop"><a class="btn" style="text-decoration:none" href="#${backTo}">← Back</a><span class="sp"></span>
    ${i >= 0 ? `<span class="soft small">${i + 1} of ${queue.length}</span>` : ""}
    <button class="btn" data-gohome="${prev || ""}" ${prev ? "" : "disabled"}>Previous home</button><button class="btn" data-gohome="${nxt || ""}" ${nxt ? "" : "disabled"}>Next home</button></div>
  <div class="detail"><div><div id="photos">${bigPhoto(h)}</div>
    ${talk || h.draft || h.wa ? conv : ""}
    <div class="two"><section class="box"><h2>Why ${pt(h.score)}</h2><div class="pts"><span class="soft">Every home starts at</span><b class="soft">5</b>
      ${pts.map(([t, p]) => `<span>${esc(t)}</span><b class="${p > 0 ? "good" : "bad"}">${p > 0 ? "+" + p : "−" + -p}</b>`).join("")}</div><div class="pts sum"><span>Score</span><b>${pt(h.score)}</b></div></section>
    <div style="display:grid;gap:16px"><section class="box"><h2>Musts</h2><div class="must">${musts(h).map(([s, t]) => `<span class="st ${s}">${ST[s]}</span><span>${esc(t)}</span>`).join("")}</div></section>${asks}</div></div>
    <div class="two"><section class="box"><h2>Costs</h2><dl class="kv">${row("Rent", kr(h.rentOnly))}${row("Qasa's fee", kr(h.fee))}${row("<b>Every month</b>", `<b>${kr(h.rent)}</b>`)}
      ${h.extra ? row("Extras, estimated", "~" + kr(h.extra)) + row("With extras", "~" + kr(h.rent + h.extra)) : ""}
      ${row("Electricity", qq(h.el))}${row("Heating", qq(h.heat))}${row("Water", qq(h.water))}${row("Internet", qq(h.net))}${row("Deposit", kr(h.deposit))}${row("Similar homes", h.similar && esc(h.similar.replace(/\s*SEK\s*/g, "")) + " kr")}</dl></section>
    <section class="box"><h2>The home</h2><dl class="kv">${row("Size", `${h.m2} m², ${plural(h.rooms, "room")}${h.beds ? ", " + plural(h.beds, "bedroom") : ""}`)}${row("Floor", h.floor)}${row("Built", h.built)}${row("Furnished", qq(h.furn))}${row("Second room", qq(h.study))}
      ${row("Balcony", qq(h.balcony))}${row("Bathroom", qq(h.bath))}${row("Laundry", qq(h.laundry))}${row("Dishwasher", qq(h.dish))}${row("Storage", qq(h.storage))}${row("Condition", qq(h.cond))}</dl></section></div>
    ${h.notes ? `<section class="box" style="margin-bottom:16px"><h2>What Claude saw</h2><p class="prose">${esc(h.notes)}</p></section>` : ""}
    <section class="box" style="margin-bottom:16px"><div class="name"><h2>The ad</h2>${h.text.og && h.text.en ? `<span class="small soft">${showOg ? "Swedish original" : `Translated from Swedish by ${h.text.by}`} · <button class="link" data-og>${showOg ? "Show the translation" : "Show the original"}</button></span>` : h.text.og ? `<span class="small soft">In Swedish, not translated yet</span>` : ""}</div>
      <p class="prose">${esc((showOg && h.text.og) || h.text.en || h.text.og)}</p></section>
    ${talk || h.draft || h.wa ? "" : conv}
  </div>
  <aside class="side"><section class="box">
      <div class="name"><div>${nameHead(h)}<span class="soft">${where(h)}</span>${isNew(h) ? ` <span class="tag">new</span>` : ""}</div><b style="font-size:32px;line-height:1" title="Score">${pt(h.score)}</b></div>
      <div class="nums" style="margin-top:12px"><div><b>${kr(h.rent)}</b><span>a month</span></div><div><b>${h.m2} m²</b><span>${plural(h.rooms, "room")}</span></div><div><b>${moveIn(h)}</b><span>move-in</span></div></div>
      <div style="margin:8px 0;display:grid;gap:6px">${alerts(h)}</div>
      <div class="name" style="margin-top:6px"><span class="soft">Now in <b style="color:var(--ink)">${laneName(h.lane)}</b>${talk && h.prio ? ` <span class="tag">${laneName(h.prio)}</span>` : ""}</span><label class="soft small">Move to ${moveSel(h)}</label></div>
      ${nextCall(h) ? `<p class="next">${kindOf(nextCall(h))}: <b>${callWhen(nextCall(h))}</b><br><a href="#calls">What to ask</a></p>` : h.calls.length ? `<p class="next"><a href="#calls">What was said on the ${h.calls.at(-1).kind}</a></p>` : ""}
      ${acts(h)}
      <div class="acts">${cmpBtn(h, "btn")}<a class="btn" style="text-decoration:none" href="${esc(h.url)}" target="_blank" rel="noopener">Open on Qasa</a></div></section>
    ${oursBox(h)}
    ${workBox(h)}
    <section class="box small"><dl class="kv">${row("Landlord", esc(h.landlord))}${row("Why they rent it out", h.reason && esc(h.reason))}${row("Applicants", h.applicants)}${row("On Qasa since", day(h.published))}${row("Last checked", day(h.checked))}</dl>
      <p style="margin-top:10px"><b>Moves</b></p>${hist}${mine?.by === "us" ? `<button class="link" data-editwhy="${h.id}">${mine.why ? "Change the reason" : "Say why"}</button>` : ""}</section>
  </aside></div>`;
}

/* compare */
const CMP = [["Score", h => h.score, 1, h => pt(h.score)], ["Rent a month", h => h.rent, -1, h => kr(h.rent)], ["Extras, estimate", h => h.extra, -1, h => h.extra ? "~" + kr(h.extra) : h.extra === 0 ? "none" : "?"],
  ["Deposit", h => h.deposit, -1, h => kr(h.deposit)], ["Size", h => h.m2, 1, h => h.m2 + " m²"], ["Rooms", h => h.rooms, 1], ["Trip to work", h => h.trip, -1, h => h.trip == null ? "?" : h.trip + " min at worst"], ["Changes", h => h.changes, -1, h => changes(h.changes)],
  ["Trip back home", h => h.back?.max, -1, h => h.back ? `${h.back.max} min at worst, ${changes(h.back.changes)}` : "?"],
  ["Between trips", h => h.gap, -1, h => h.gap == null ? "?" : "up to " + h.gap + " min"], ["Walking", h => h.walk, -1, h => mins(h.walk)], ["Move-in", moveIn], ["Until", h => h.ends ? day(h.ends) : h.tempText ? "no end date, but temporary in the text" : "no end date"],
  ["Folkbokföring", h => h.reg], ["Dishwasher", h => h.dish], ["Laundry", h => h.laundry], ["Balcony", h => h.balcony], ["Bathroom", h => h.bath], ["Second room", h => h.study], ["Storage", h => h.storage], ["Condition", h => h.cond],
  ["Furnished", h => h.furn], ["Electricity", h => h.el], ["Heating", h => h.heat], ["Water", h => h.water], ["Internet", h => h.net], ["Floor plan in the ad", h => h.plan]];
function compareView() {
  const hs = cmp.map(i => byId[i]);
  if (!hs.length) return `<div class="empty">Pick up to three homes with their Compare button.</div>`;
  queue = [...cmp];
  let same = 0;
  const body = CMP.map(([l, get, dir, show]) => {
    const vs = hs.map(get), diff = new Set(vs).size > 1;
    if (!diff) { same++; if (onlyDiff && hs.length > 1) return ""; }
    const known = vs.filter(v => v != null), top = dir && diff ? (dir > 0 ? Math.max(...known) : Math.min(...known)) : NaN;
    return `<tr class="${diff ? "diff" : ""}"><th scope="row">${l}</th>${hs.map((h, i) => { const s = show ? show(h) : vs[i]; return `<td class="${vs[i] === top ? "best" : ""}">${s === "?" || s == null ? `<span class="q">ask</span>` : esc(s)}</td>`; }).join("")}</tr>`;
  }).join("");
  return `<div class="dtop"><a class="btn" style="text-decoration:none" href="#${backTo}">← Back</a><h2>Comparing ${plural(hs.length, "home")}</h2><span class="sp"></span>
    <label><input type="checkbox" data-onlydiff ${onlyDiff ? "checked" : ""}> Only what's different <span class="soft">(${same} the same)</span></label></div>
  <table class="cmpt" cellspacing="0"><tr><th></th>${hs.map(h => `<td>${pic(h)}<div class="name"><a href="#home/${h.id}">${esc(h.name)}</a><button class="link small" data-cmp="${h.id}">Remove</button></div><div class="soft small where">${where(h)}</div>${alerts(h)}${acts(h)}</td>`).join("")}</tr>
  ${body}
  <tr><th scope="row">Best things</th>${hs.map(h => `<td>${[...h.plus].sort((a, b) => b[1] - a[1]).slice(0, 3).map(p => esc(p[0])).join("<br>")}</td>`).join("")}</tr>
  <tr><th scope="row">Worst things</th>${hs.map(h => `<td>${[...h.minus].sort((a, b) => a[1] - b[1]).slice(0, 3).map(p => esc(p[0])).join("<br>")}</td>`).join("")}</tr></table>
  <p class="hint" style="margin-top:12px">Yellow rows are different. Green is the best number.</p>${photoRows(hs)}`;
}

/* compare: the same room of each home side by side. A home without a photo of it says so, and no more than that */
const ROWS = [["floorplan", "Floor plan", ["floorplan"]], ["living", "Living room", ["living", "dining"]], ["kitchen", "Kitchen", ["kitchen"]],
  ["bedroom", "Bedrooms", ["bedroom"]], ["study", "Study", ["study"]], ["bathroom", "Bathroom", ["bathroom", "toilet", "laundry"]],
  ["balcony", "Balcony", ["balcony"]], ["hall", "Hall and storage", ["hall", "storage"]], ["exterior", "Outside", ["exterior", "view"]],
  ["other", "Other", ["screenshot", "other"]]];
const rowOf = p => (ROWS.find(r => r[2].includes(p.room)) ?? ROWS.at(-1))[0];
const SHOWS = { whole: 0, part: 1, detail: 2 };
// screenshots last, then the ones that show most of the room, then living before dining and so on
function roomPhotos(h, row) {
  const rooms = ROWS.find(r => r[0] === row)[2], key = p => [+!!p.overlay, SHOWS[p.shows] ?? 1, rooms.indexOf(p.room), +p.f];
  return h.photos.filter(p => rowOf(p) === row).sort((a, b) => { const x = key(a), y = key(b); return x.reduce((d, v, i) => d || v - y[i], 0); });
}
const at = {};      // which photo each cell is on: "home:row" -> number
let full = null;    // the full screen view: { row, id: the home the arrow keys flip }
const current = (h, row, ps = roomPhotos(h, row)) => Math.min(at[h.id + ":" + row] ?? 0, ps.length - 1);
const noPhoto = row => `<div class="nophoto">${row === "other" ? "Nothing else" : "No photo: ask"}</div>`;
const flips = (h, row) => `<button style="left:0" data-flipph="-1" data-h="${h.id}" data-row="${row}" aria-label="Previous photo of ${esc(h.name)}">‹</button><button style="right:0" data-flipph="1" data-h="${h.id}" data-row="${row}" aria-label="Next photo of ${esc(h.name)}">›</button>`;
function photoCell(h, row) {
  const ps = roomPhotos(h, row), i = current(h, row, ps), p = ps[i];
  if (!p) return noPhoto(row);
  return `<div class="shot"><button class="open" data-full="${row}" data-h="${h.id}" aria-label="Full screen"><img src="${src(h, p)}" alt="${esc(room(p.room) || "photo")}" loading="lazy"></button>${ps.length > 1 ? flips(h, row) : ""}
    <span class="cap">${i + 1} of ${ps.length} · ${esc(h.name)}</span></div>
    <div class="under"><div class="thumbs">${ps.length > 1 ? ps.map((p, j) => `<button class="${j === i ? "on" : ""}" data-pick="${j}" data-h="${h.id}" data-row="${row}" aria-label="Photo ${j + 1}"><img src="${src(h, p)}" alt="" loading="lazy"></button>`).join("") : ""}</div>
    <select data-room="${p.sha}" data-h="${h.id}" aria-label="Move this photo to another room"><option value="">Move to…</option>${ROWS.filter(r => r[0] !== row).map(r => `<option value="${r[0]}">${r[1]}</option>`).join("")}</select></div>`;
}
const rowsWithPhotos = hs => ROWS.filter(([k]) => hs.some(h => h.photos.some(p => rowOf(p) === k)));
function photoRows(hs) {
  const rows = rowsWithPhotos(hs);
  if (!rows.length) return "";
  return `<nav class="jump" aria-label="Jump to a room"><b>Photos</b>${rows.map(([k, l]) => `<button class="btn" data-jump="${k}">${l}</button>`).join("")}</nav>
  <table class="cmpt photos" cellspacing="0">${rows.map(([k, l]) => `<tr id="room-${k}"><th scope="row">${l}</th>${hs.map(h => `<td data-cell="${h.id}:${k}">${photoCell(h, k)}</td>`).join("")}</tr>`).join("")}</table>`;
}
function flip(id, row, to, step) {
  const h = byId[id], n = roomPhotos(h, row).length;
  if (!n) return;
  at[id + ":" + row] = step ? (current(h, row) + step + n) % n : to;
  const td = $(`[data-cell="${id}:${row}"]`);
  if (td) { td.innerHTML = photoCell(h, row); drawn = null; }
  if (full) { full.id = id; drawFull(); }
}
const fullBox = document.body.appendChild(Object.assign(document.createElement("div"), { id: "full", hidden: true }));
function drawFull() {
  const hs = cmp.map(i => byId[i]).filter(Boolean), rows = full && route[0] === "compare" ? rowsWithPhotos(hs) : [];
  if (!rows.length) { full = null; fullBox.hidden = true; fullBox.innerHTML = ""; document.body.style.overflow = ""; return; }
  if (!rows.some(r => r[0] === full.row)) full.row = rows[0][0];
  if (!hs.some(h => h.id === full.id)) full.id = hs[0].id;
  const r = rows.findIndex(x => x[0] === full.row), had = fullBox.contains(document.activeElement) && document.activeElement.getAttribute("aria-label");
  fullBox.hidden = false; document.body.style.overflow = "hidden";
  fullBox.setAttribute("role", "dialog"); fullBox.setAttribute("aria-label", "Photos side by side");
  fullBox.innerHTML = `<div class="top"><b>${rows[r][1]}</b><button data-froom="-1" ${r ? "" : "disabled"} aria-label="Previous room">↑ ${rows[r - 1]?.[1] ?? ""}</button><button data-froom="1" ${r < rows.length - 1 ? "" : "disabled"} aria-label="Next room">↓ ${rows[r + 1]?.[1] ?? ""}</button>
    <span class="sp"></span><span class="keys">← → flip the outlined home, ↑ ↓ change room, Esc closes</span><button data-fclose aria-label="Close">Close</button></div>
    <div class="cols">${hs.map(h => { const ps = roomPhotos(h, full.row), i = current(h, full.row, ps), p = ps[i];
      return `<figure class="${h.id === full.id ? "on" : ""}" data-fhome="${h.id}"><figcaption><b>${esc(h.name)}</b>${p ? `<span>${i + 1} of ${ps.length}</span>` : ""}</figcaption>
        <div class="pane">${p ? `<img src="${src(h, p)}" alt="${esc(room(p.room) || "photo")}">${ps.length > 1 ? flips(h, full.row) : ""}` : noPhoto(full.row)}</div></figure>`; }).join("")}</div>`;
  (had && fullBox.querySelector(`[aria-label="${CSS.escape(had)}"]:not(:disabled)`) || fullBox.querySelector("[data-fclose]")).focus();
}
function fullRoom(step) {
  const rows = rowsWithPhotos(cmp.map(i => byId[i])), r = rows[rows.findIndex(x => x[0] === full.row) + step];
  if (r) { full.row = r[0]; drawFull(); }
}
function closeFull() {
  const { row, id } = full;
  full = null; drawFull();
  $(`[data-cell="${id}:${row}"] .open`)?.focus({ preventScroll: true });
}
fullBox.addEventListener("click", e => {
  const t = e.target.closest("button"), f = e.target.closest("[data-fhome]");
  if (!t) { if (f) { full.id = f.dataset.fhome; drawFull(); } return; }
  if ("fclose" in t.dataset) closeFull();
  else if ("froom" in t.dataset) fullRoom(+t.dataset.froom);
  else if ("flipph" in t.dataset) flip(t.dataset.h, t.dataset.row, 0, +t.dataset.flipph);
  e.stopPropagation();
});
async function moveRoom(id, sha, row) {
  if (await send("room", { id, sha, room: row })) {
    at[id + ":" + row] = Math.max(0, roomPhotos(byId[id], row).findIndex(p => p.sha === sha));
    say("Photo moved to " + ROWS.find(r => r[0] === row)[1]);
  }
  render();
}
function drawTray() {
  $("#tray").innerHTML = cmp.length && route[0] !== "compare" ? `<div class="tray">${cmp.map(i => esc(byId[i].name)).join(", ")}
    ${cmp.length > 1 ? `<a class="btn on" style="text-decoration:none" href="${cmpHash()}">Compare ${cmp.length}</a>` : `<span>pick one or two more</span>`}<button class="link" data-clearcmp>Clear</button></div>` : "";
}

/* ---------- drawing and routing ---------- */
let backTo = "", drawn = null;
// quiet = the data changed by itself: keep what's being typed, scrolled or read as it is
function render(quiet) {
  head();
  const [v, a] = route, m = $("#main");
  if (v === "table") {
    const w = $("#res"), pos = w && [w.scrollLeft, w.scrollTop];
    if (!w) m.innerHTML = tableView();
    drawn = null;
    drawTable();
    if (pos) $("#res").scrollTo(...pos);
  } else {
    const html = v === "lanes" ? lanesView() : v === "home" ? homeView(a) : v === "compare" ? compareView() : v === "calls" ? callsView() : cardsView(a);
    if (html !== drawn) {
      const side = $(".side")?.scrollTop, y = scrollY;
      m.innerHTML = drawn = html;
      if (side) $(".side")?.scrollTo(0, side);
      scrollTo(0, y);
    }
  }
  drawTray();
  if (full) drawFull();
}
const homeLane = () => { const k = store.get("lane"); return LANES.some(l => l[0] === k) ? k : LANES[0][0]; };

/* ---------- news: what Claude changes shows up by itself ---------- */
let news = 0, offline = false, waiting = false;
const inTheWay = () => dragId || F?.dragging || naming || document.activeElement?.dataset?.ours || $("select:open");      // redrawing now would drop a dragged card or shut an open menu
async function look() {
  const mark = news;
  let res;
  try { res = await fetch("/api/state?v=" + DATA.version); } catch { }
  if (offline !== !res?.ok) { offline = !res?.ok; head(); }
  if (res?.status === 200) {
    const state = await res.json();
    if (mark === news && !busy) {
      take(state);
      cmp = cmp.filter(i => byId[i]);
      waiting = true;
    }
  }
  if (waiting && !inTheWay()) { waiting = false; render(true); }
}
async function watch() {
  if (!document.hidden) { visit(); await look(); }
  setTimeout(watch, 1200);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && DATA) { visit(); look(); } });

const scrolls = {};
function keepCmp() {      // the address follows, without a new step in the history
  history.replaceState(null, "", cmpHash()); route = cmpHash().slice(1).split("/"); drawn = null;
}
function go() {
  const old = route.join("/");
  if (old) scrolls[old] = scrollY;
  let r = (location.hash.slice(1) || "cards/" + LANES[0][0]).split("/");
  if (!["cards", "lanes", "table", "calls", "home", "compare"].includes(r[0]) || (r[0] === "cards" && !LANES.some(l => l[0] === r[1]))) r = ["cards", LANES[0][0]];
  if (old && !["home", "compare"].includes(route[0])) backTo = old;
  route = r;
  if (r[0] === "cards") store.set("lane", r[1]);
  drawn = null;
  closeFilter();
  full = null; drawFull();
  zoom = false; naming = null;
  if (r[0] === "compare") {
    if (r[1]) cmp = [...new Set(r[1].split(","))].filter(i => byId[i]).slice(0, 3);
    keepCmp();
  }
  if (r[0] === "home") { showOg = false; const h = byId[r[1]]; photo = h ? Math.max(0, h.photos.findIndex(p => p.f === h.cover?.f)) : 0; }
  render();
  scrollTo(0, ["home", "compare"].includes(r[0]) ? 0 : scrolls[r.join("/")] || 0);
}
const turn = d => { const h = byId[route[1]]; if (!h?.photos.length) return; photo = (photo + d + h.photos.length) % h.photos.length; $("#photos").innerHTML = bigPhoto(h); };
function setSort(k, add) {
  const i = T.sort.findIndex(s => s[0] === k), first = col(k).down ? -1 : 1;
  if (add) i < 0 ? T.sort = [...T.sort, [k, first]] : T.sort = T.sort.map(s => s[0] === k ? [k, -s[1]] : s);
  else T.sort = i >= 0 && T.sort.length === 1 ? [[k, -T.sort[0][1]]] : [[k, first]];
  drawTable();
}

document.addEventListener("click", e => {
  const t = e.target.closest("[data-to],[data-undo],[data-savewhy],[data-closewhy],[data-showwhy],[data-editwhy],[data-why],[data-cmp],[data-clearcmp],[data-rejectall],[data-openaway],[data-sort],[data-flip],[data-up],[data-unsort],[data-filter],[data-unfilter],[data-usual],[data-clearf],[data-defcols],[data-ph],[data-goto],[data-zoom],[data-rename],[data-gohome],[data-og],[data-full],[data-flipph],[data-pick],[data-jump]");
  if (!e.target.closest(".pop")) { openPop = null; document.querySelectorAll(".pop[open]").forEach(p => p.open = false); }
  if (t) {
    const d = t.dataset;
    if ("to" in d) move(d.id, d.to);
    else if ("undo" in d) undo(d.undo);
    else if ("savewhy" in d) saveWhy(d.savewhy);
    else if ("closewhy" in d) { dropWhy(d.closewhy); drawBoxes(); }
    else if ("showwhy" in d) { shown = d.showwhy; drawBoxes(); }
    else if ("editwhy" in d) { const h = byId[d.editwhy], m = h.moves.at(-1), said = (m.why || "").split(", "), chips = WHY.filter(w => said.includes(w));
      openWhy({ at: m.at, ids: [h.id], to: m.to, title: h.name + " → " + laneName(m.to), hint: "", chips, text: said.filter(w => !chips.includes(w)).join(", ") }); $("#whytext")?.focus(); }
    else if ("why" in d) { const b = boxes.find(x => x.at === shown), on = !b.chips.includes(d.why); b.chips = on ? [...b.chips, d.why] : b.chips.filter(w => w !== d.why); keepWhy(b); t.classList.toggle("on", on); t.setAttribute("aria-pressed", on); }
    else if ("cmp" in d) { if (cmp.includes(d.cmp)) cmp = cmp.filter(i => i !== d.cmp); else cmp = [...cmp, d.cmp].slice(-3); if (route[0] === "compare") keepCmp(); render(); }
    else if ("clearcmp" in d) { cmp = []; if (route[0] === "compare") keepCmp(); render(); }
    else if ("rejectall" in d) move(d.rejectall.split(","), REJECTED);
    else if ("openaway" in d) { openAway = !openAway; store.set("away", openAway); render(); }
    else if ("sort" in d) setSort(d.sort, e.shiftKey);
    else if ("flip" in d) setSort(d.flip, true);
    else if ("up" in d) { const i = T.sort.findIndex(s => s[0] === d.up), s = [...T.sort]; [s[i - 1], s[i]] = [s[i], s[i - 1]]; T.sort = s; drawTable(); }
    else if ("unsort" in d) { T.sort = T.sort.filter(s => s[0] !== d.unsort); drawTable(); }
    else if ("filter" in d) openFilter(d.filter, t);
    else if ("unfilter" in d) { unfilter(d.unfilter); drawTable(); }
    else if ("usual" in d) { T.f.lane = usualLanes(); drawTable(); }
    else if ("clearf" in d) { T.f = {}; T.r = {}; T.q = {}; closeFilter(); drawTable(); }
    else if ("defcols" in d) { T.cols = DEFCOLS; drawTable(); }
    else if ("full" in d) { full = { row: d.full, id: d.h }; drawFull(); }
    else if ("flipph" in d) { const l = t.getAttribute("aria-label"), td = t.closest("td"); flip(d.h, d.row, 0, +d.flipph); td.querySelector(`[aria-label="${CSS.escape(l)}"]`)?.focus({ preventScroll: true }); }
    else if ("pick" in d) flip(d.h, d.row, +d.pick);
    else if ("jump" in d) $("#room-" + d.jump).scrollIntoView({ behavior: "smooth", block: "start" });
    else if ("rename" in d) rename(d.rename);
    else if ("zoom" in d) setZoom(!zoom);
    else if ("ph" in d) turn(+d.ph);
    else if ("goto" in d) { photo = +d.goto; turn(0); }
    else if ("gohome" in d) location.hash = "home/" + d.gohome;
    else if ("og" in d) { showOg = !showOg; const y = scrollY; render(); scrollTo(0, y); }
    return;
  }
  if (e.target.closest("a,button,select,input,label,summary")) return;
  const c = e.target.closest("[data-home],[data-open]");
  if (c && !String(getSelection())) location.hash = "home/" + (c.dataset.home || c.dataset.open);
});
document.addEventListener("change", e => {
  const d = e.target.dataset;
  if (d.move) move(d.move, e.target.value);
  else if (d.room && e.target.value) moveRoom(d.h, d.room, e.target.value);
  else if (d.col) { T.cols = COLS.map(c => c.k).filter(k => k === d.col ? e.target.checked : T.cols.includes(k)); drawTable(); }
  else if ("addsort" in d && e.target.value) setSort(e.target.value, true);
  else if ("onlydiff" in d) { onlyDiff = e.target.checked; render(); }
});
document.addEventListener("input", e => { if (e.target.id === "whytext") { const b = boxes.find(x => x.at === e.target.dataset.at); if (b) { b.text = e.target.value; keepWhy(b); } } });
document.addEventListener("toggle", e => {
  if (e.target.matches?.(".fold")) foldOpen = e.target.open;
  if (e.target.matches?.(".pop") && e.target.isConnected && e.target.open) { openPop = e.target.dataset.pop; document.querySelectorAll(".pop[open]").forEach(p => { if (p !== e.target) p.open = false; }); }
  else if (e.target.matches?.(".pop") && e.target.isConnected && openPop === e.target.dataset.pop) openPop = null;
}, true);
document.addEventListener("keydown", e => {
  if (full) {       // full screen takes the arrows and Esc
    const k = { ArrowLeft: () => flip(full.id, full.row, 0, -1), ArrowRight: () => flip(full.id, full.row, 0, 1),
      ArrowUp: () => fullRoom(-1), ArrowDown: () => fullRoom(1), Escape: closeFull }[e.key];
    if (k) { e.preventDefault(); k(); }
    return;
  }
  if (e.target.id === "oname" && ["Enter", "Escape"].includes(e.key)) { e.preventDefault(); return endRename(e.key === "Enter"); }
  if (zoom && e.key === "Escape") { e.preventDefault(); return setZoom(false); }
  if (e.target.matches?.("img[data-zoom]") && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); return setZoom(!zoom); }
  if (e.target.id === "whytext" && e.key === "Enter" && (e.ctrlKey || e.metaKey)) return saveWhy(e.target.dataset.at);
  if (e.key === "Escape" && F) { const k = F.k; closeFilter(); return $(`#res [data-filter="${k}"]`)?.focus(); }
  if (e.target.matches?.("input,select,textarea")) return;
  if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); undo(); }
  else if (route[0] === "home" && e.key === "ArrowRight") turn(1);
  else if (route[0] === "home" && e.key === "ArrowLeft") turn(-1);
  else if (e.key === "Escape" && ["home", "compare"].includes(route[0])) location.hash = backTo;
});
let dragId = null;
document.addEventListener("dragstart", e => { const c = e.target.closest?.("[data-home]"); if (!c) return; dragId = c.dataset.home; e.dataTransfer.setData("text/plain", dragId); e.dataTransfer.effectAllowed = "move"; c.classList.add("dragging"); });
document.addEventListener("dragend", () => { dragId = null; document.querySelectorAll(".dragging,.over").forEach(x => x.classList.remove("dragging", "over")); });
document.addEventListener("dragover", e => {
  const l = dragId && e.target.closest("[data-lane]");
  document.querySelectorAll(".over").forEach(x => x !== l && x.classList.remove("over"));
  if (l) { e.preventDefault(); l.classList.add("over"); }
});
document.addEventListener("drop", e => { const l = dragId && e.target.closest("[data-lane]"); if (l) { e.preventDefault(); const i = dragId; dragId = null; move(i, l.dataset.lane); } });
addEventListener("hashchange", go);
(async () => {
  for (;;) {
    try { const res = await fetch("/api/state"); if (!res.ok) throw 0; take(await res.json()); break; }
    catch { $("#main").innerHTML = `<div class="empty">Can't reach the page's server. Start it with <b>homes start</b> in the project's terminal.</div>`; await new Promise(r => setTimeout(r, 1500)); }
  }
  backTo = "cards/" + LANES[0][0];
  visit(); loadTable(); drawBoxes(); go(); watch();
  if (Object.keys(drafts).length) saveDrafts();
  if (Object.keys(letters).length) saveLetters();
  if (Object.keys(said).length) saveSaid();
})();

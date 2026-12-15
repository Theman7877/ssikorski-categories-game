import { connect, esc, snow } from "./net.js";
import { startsOk, avHtml } from "./shared.js";
import { openHelp } from "./help.js";

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-help]")) openHelp();
});
const HELPBTN = `<button class="hbtn" data-help aria-label="How to play">?</button>`;

snow(document.getElementById("snow"));
const root = document.getElementById("root");
const AVATARS = ["🎅", "🤶", "🦌", "⛄", "🎄", "🎁", "🧑‍🎄", "🔔", "⭐", "🍪", "stocking", "❄️", "grinch", "sleigh"];

const params = new URLSearchParams(location.search);
let room = (params.get("r") || params.get("room") || "").toUpperCase();
const store = {
  get: (k, d) => {
    try {
      return JSON.parse(localStorage.getItem("sc_" + k)) ?? d;
    } catch {
      return d;
    }
  },
  set: (k, v) => localStorage.setItem("sc_" + k, JSON.stringify(v)),
};

let pid = store.get("pid", null);
if (!pid) {
  pid = crypto.randomUUID();
  store.set("pid", pid);
}
let profile = store.get("profile", { name: "", avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)] });

let net = null;
let S = null;
let welcomed = false;
let rejected = null;
let myAnswers = [];
let formKey = null;
let sendTimer = null;
let toastTimer = null;
let doneSent = false;
let editing = false;

// ---------- join screen ----------
const CODE_LETTERS = "ABCDEFGHJKLMNPRSTWXYZ";
const newCode = () => Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join("");

function qrSvg(text) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  const m = 2;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges" style="width:100%;display:block"><path d="${d}" fill="#0b2e22"/></svg>`;
}

function showJoin(msg) {
  formKey = null;
  root.innerHTML = `
    <div class="top"><div class="logo">Christmas Categories</div>${HELPBTN}</div>
    <div class="card">
      <h2>${room ? "Join the party 🎄" : "Let's play 🎄"}</h2>
      ${room ? `<p class="dim">Room <b class="gold">${esc(room)}</b></p>` : ""}
      <input id="nm" class="field" maxlength="14" placeholder="Your name" value="${esc(profile.name)}" autocomplete="off" />
      <div class="avgrid">${AVATARS.map((a) => `<button type="button" data-a="${a}" class="${a === profile.avatar ? "sel" : ""}">${avHtml(a)}</button>`).join("")}</div>
      ${room ? "" : `<input id="rc" class="field" maxlength="4" placeholder="Room code (to join a game)" autocapitalize="characters" autocomplete="off" style="margin-bottom:10px;text-transform:uppercase;text-align:center;letter-spacing:.3em" />`}
      <div class="err" id="err">${esc(msg || "")}</div>
      <button class="btn green" id="go">Join game</button>
      ${room ? "" : `<p class="dim" style="text-align:center;margin:12px 0 8px">— or —</p><button class="btn gold" id="new">🎁 Start a new game</button>
        <p class="dim" style="text-align:center;margin:14px 0 0;font-size:.9em">On a TV, monitor or tablet? <a href="/?tv=1" style="color:var(--gold)">Use this device as the big screen instead</a></p>`}
      <button class="btn back" id="backstart">← Back to start</button>
    </div>`;
  root.querySelector("#backstart").onclick = () => {
    store.set("room", "");
    location.href = "/";
  };
  root.querySelectorAll(".avgrid button").forEach((b) => {
    b.onclick = () => {
      profile.avatar = b.dataset.a;
      root.querySelectorAll(".avgrid button").forEach((x) => x.classList.toggle("sel", x === b));
    };
  });
  const err = (t) => (root.querySelector("#err").textContent = t);
  const go = (isNew) => {
    const name = root.querySelector("#nm").value.trim();
    if (!name) return err("Please enter your name.");
    if (isNew) {
      room = newCode();
      history.replaceState(null, "", "/play?r=" + room);
    } else if (!room) {
      const c = root.querySelector("#rc").value.trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(c)) return err("Enter the 4-letter room code, or start a new game.");
      room = c;
      history.replaceState(null, "", "/play?r=" + room);
    }
    profile.name = name;
    store.set("profile", profile);
    start();
  };
  root.querySelector("#go").onclick = () => go(false);
  const nw = root.querySelector("#new");
  if (nw) nw.onclick = () => go(true);
  root.querySelector("#nm").onkeydown = (e) => {
    if (e.key === "Enter") go(false);
  };
}

function start() {
  store.set("room", room);
  root.innerHTML = `<div class="card"><h2>Connecting…</h2></div>`;
  net = connect({
    room,
    hello: () => ({ t: "hello", role: "player", id: pid, name: profile.name, avatar: profile.avatar }),
    onStatus: (ok) => {
      if (!ok) welcomed = false;
    },
    onMessage: onMsg,
  });
}

function onMsg(m) {
  if (m.t === "welcome") {
    welcomed = true;
    rejected = null;
    if (m.answers) myAnswers = m.answers.slice();
    return;
  }
  if (m.t === "rejected") {
    rejected = m.reason;
    return;
  }
  if (m.t === "err") return toast(m.msg);
  if (m.t === "state") {
    S = m;
    render();
  }
}

function toast(msg) {
  document.querySelector(".toast")?.remove();
  const d = document.createElement("div");
  d.className = "toast";
  d.textContent = msg;
  document.body.appendChild(d);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => d.remove(), 3000);
}

const me = () => S.players.find((p) => p.id === pid);
const fmt = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const remaining = () => Math.max(0, S.deadline - net.now());

function header() {
  const m = me();
  return `<div class="top"><div class="logo">Categories</div><div class="right">${m ? `<div class="me"><span class="av">${avHtml(m.avatar)}</span>${esc(m.name)} · <b class="gold">${m.score}</b></div>` : ""}${HELPBTN}</div></div>`;
}

function board(showRound) {
  const sorted = [...S.players].sort((a, b) => b.score - a.score);
  return `<div class="card">${sorted
    .map(
      (p, i) => `<div class="lead ${p.id === pid ? "me" : ""}"><span class="rk">${i + 1}</span><span>${avHtml(p.avatar)}</span><span class="nm">${esc(p.name)}</span>${showRound ? `<span class="rp">+${S.roundPoints[p.id] || 0}</span>` : ""}<span class="sc">${p.score}</span></div>`
    )
    .join("")}</div>`;
}

// ---------- render ----------
function render() {
  if (!S) return;
  if (rejected) return renderSpectator();
  if (!welcomed || !me()) return;
  if (S.phase !== "lobby") editing = false;
  if (editing) return;

  if (S.phase === "intro" || S.phase === "lobby") myAnswers = [];
  const key = { lobby: "lobby", countdown: "countdown", intro: "intro" + S.round, play: "play" + S.round, review: `rv${S.round}-${S.rev}`, roundEnd: "end" + S.round, final: "final" }[S.phase];
  if (S.phase === "play") {
    if (formKey !== key) {
      formKey = key;
      doneSent = false;
      buildPlay();
    }
    return updatePlay();
  }
  if (S.phase === "review" && formKey === key) return updateReview();
  if (S.phase === "roundEnd" && formKey === key) return updateRoundEnd();
  formKey = key;
  const m = me();
  switch (S.phase) {
    case "lobby": {
      const n = S.players.filter((p) => p.connected).length;
      const share = `<div class="card" style="text-align:center;margin-top:12px"><div class="dim">Room code</div>
          <div class="display gold" style="font-size:2.8em;letter-spacing:.15em;line-height:1.1">${esc(room)}</div>
          <div style="background:#fff;border-radius:14px;padding:8px;width:170px;margin:10px auto">${qrSvg(inviteUrl())}</div>
          <p class="dim" style="font-size:.85em;margin-bottom:10px">Invite friends: have them scan this, or open <b>${esc(location.host)}/play</b> and type the code.<br>Got a TV? Open <b>${esc(location.host)}</b> on it, choose <b>Join game</b> and enter the code.</p>
          <button class="vbtn" id="share" style="width:100%">📤 Share invite</button></div>`;
      const ready = `<button class="btn green" id="ready" ${n < 2 ? "disabled" : ""}>✅ ALL PLAYERS READY</button>
        <p class="dim" style="text-align:center">${n < 2 ? "Waiting for at least 2 players…" : `${n} players joined. This locks the game for everyone!`}</p>`;
      root.innerHTML = `${header()}
        <div class="card"><h2>You're in! 🎅</h2>
          <p>${n < 2 ? "You're the first one here. <b>Waiting for others to join</b> — share the room code or QR code below." : "Waiting for everyone else to join. When <b>everyone</b> is here, tap the big button — the game locks and runs itself."}</p>
          <div class="plist">${S.players.map((p) => `<div class="pl ${p.connected ? "" : "off"}"><span class="av">${avHtml(p.avatar)}</span><span>${esc(p.name)}</span></div>`).join("")}</div>
          <button class="vbtn" id="edit" style="margin-top:12px;width:100%;font-size:.95em">✏️ Change my name / elf</button></div>
        ${n < 2 ? share + ready : ready + share}`;
      root.querySelector("#share").onclick = shareInvite;
      root.querySelector("#edit").onclick = showEdit;
      const rb = root.querySelector("#ready");
      let armed = false;
      rb.onclick = () => {
        if (armed) return net.send({ t: "ready" });
        armed = true;
        rb.textContent = "🔒 Tap again to LOCK the game";
        setTimeout(() => {
          if (!armed || S.phase !== "lobby") return;
          armed = false;
          rb.textContent = "✅ ALL PLAYERS READY";
        }, 4000);
      };
      break;
    }
    case "countdown":
      root.innerHTML = `${header()}<div class="card" style="text-align:center"><h2>🔒 Game locked!</h2><p>Get ready — here we go!</p></div>`;
      break;
    case "intro":
      root.innerHTML = `${header()}<div class="card" style="text-align:center"><div class="dim">Round ${S.round} of ${S.rounds}</div><div class="big-letter"><div class="bauble">${esc(S.letter)}</div></div><p>Every answer must start with <b class="gold">${esc(S.letter)}</b></p></div>`;
      break;
    case "review":
      buildReview();
      break;
    case "roundEnd":
      root.innerHTML = `${header()}<h2>Round ${S.round} complete!</h2>${board(true)}<p class="dim" id="rewait" style="text-align:center"></p><button class="btn" id="nx"></button>`;
      root.querySelector("#nx").onclick = () => net.send({ t: "next" });
      updateRoundEnd();
      break;
    case "final": {
      const sorted = [...S.players].sort((a, b) => b.score - a.score);
      const win = sorted.filter((p) => p.score === sorted[0].score);
      const iWon = win.some((p) => p.id === pid);
      root.innerHTML = `${header()}<div class="card" style="text-align:center"><h2>${iWon ? "🏆 You won!" : "Game over!"}</h2><p>${win.map((w) => avHtml(w.avatar) + " " + esc(w.name)).join(" & ")} ${win.length > 1 ? "tie" : "wins"} with <b class="gold">${sorted[0].score}</b> points</p></div>${board(false)}<button class="btn gold" id="again">🎁 PLAY AGAIN</button>`;
      root.querySelector("#again").onclick = () => net.send({ t: "again" });
      break;
    }
  }
}

const inviteUrl = () => `${location.origin}/play?r=${room}`;
async function shareInvite() {
  const data = { title: "Christmas Categories", text: `Join my Christmas Categories game! Room code: ${room}`, url: inviteUrl() };
  try {
    if (navigator.share) return await navigator.share(data);
    await navigator.clipboard.writeText(inviteUrl());
    toast("Invite link copied!");
  } catch {}
}

function showEdit() {
  editing = true;
  const m = me();
  const taken = new Set(S.players.filter((p) => p.id !== pid).map((p) => p.avatar));
  let av = m.avatar;
  root.innerHTML = `${header()}<div class="card"><h2>Change name / elf</h2>
    <input id="nm" class="field" maxlength="14" value="${esc(m.name)}" autocomplete="off" />
    <div class="avgrid">${AVATARS.map((a) => `<button type="button" data-a="${a}" class="${a === av ? "sel" : ""}" ${taken.has(a) ? "disabled style=\"opacity:.25\"" : ""}>${avHtml(a)}</button>`).join("")}</div>
    <button class="btn green" id="save" style="font-size:1.1em;padding:14px">Save</button></div>`;
  root.querySelectorAll(".avgrid button").forEach((b) => {
    b.onclick = () => {
      av = b.dataset.a;
      root.querySelectorAll(".avgrid button").forEach((x) => x.classList.toggle("sel", x === b));
    };
  });
  const save = () => {
    const name = root.querySelector("#nm").value.trim();
    if (!name) return;
    profile = { name, avatar: av };
    store.set("profile", profile);
    net.send({ t: "rename", name, avatar: av });
    editing = false;
    formKey = null;
    render();
  };
  root.querySelector("#save").onclick = save;
  root.querySelector("#nm").onkeydown = (e) => {
    if (e.key === "Enter") save();
  };
}

function renderSpectator() {
  const msg = rejected === "full" ? "This room is full." : "This game has already started and is locked.";
  const label = { lobby: "Waiting for players", countdown: "Starting…", intro: "Round starting", play: "Round in progress", review: "Reviewing answers", roundEnd: "Between rounds", final: "Game over" }[S.phase];
  root.innerHTML = `${header()}<div class="card"><h2>👀 Spectating</h2><p>${msg} Watch along — you can join the next game once it's back in the lobby.</p><p class="gold">${label}${S.letter ? ` · Letter ${esc(S.letter)}` : ""}</p>${S.phase === "lobby" ? `<button class="btn green" id="rj">Join now</button>` : ""}</div>${S.players.length ? board(false) : ""}`;
  const rj = root.querySelector("#rj");
  if (rj) rj.onclick = () => location.reload();
}

// ---------- play ----------
function buildPlay() {
  const m = me();
  if (!Array.isArray(myAnswers) || myAnswers.length !== S.categories.length) myAnswers = S.categories.map((_, i) => (myAnswers && myAnswers[i]) || "");
  root.innerHTML = `${header()}
    <div class="sticky"><div class="bauble small">${esc(S.letter)}</div><div class="dim" style="font-size:.9em">Round ${S.round} of ${S.rounds}</div><div class="tm" id="tm"></div></div>
    <div id="banner"></div>
    ${S.categories
      .map(
        (c, i) => `<label class="qrow"><div class="ql"><span class="n">${i + 1}</span><span>${esc(c)}</span></div>
        <input class="field" data-i="${i}" maxlength="60" autocomplete="off" autocorrect="off" enterkeyhint="${i === S.categories.length - 1 ? "done" : "next"}" placeholder="${esc(S.letter)}…" value="${esc(myAnswers[i] || "")}" />
        <div class="warn" id="w${i}"></div></label>`
      )
      .join("")}
    <button class="btn gold" id="done" disabled>I'm finished! (starts a ${Math.round(15)}s countdown for everyone)</button>
    <p class="dim" style="text-align:center;font-size:.85em">Answers save automatically. Matching answers score 0!</p>`;
  const inputs = [...root.querySelectorAll("input.field")];
  inputs.forEach((inp) => {
    inp.addEventListener("input", () => {
      myAnswers[+inp.dataset.i] = inp.value;
      checkInput(inp);
      queueSend();
      updateDoneBtn();
    });
    inp.addEventListener("blur", flush);
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const nx = inputs[+inp.dataset.i + 1];
        nx ? nx.focus() : inp.blur();
      }
    });
    checkInput(inp);
  });
  root.querySelector("#done").onclick = () => {
    flush();
    net.send({ t: "done" });
    doneSent = true;
    updateDoneBtn();
  };
  updateDoneBtn();
}

function checkInput(inp) {
  const i = +inp.dataset.i;
  const v = inp.value.trim();
  const ok = !v || startsOk(v, S.letter);
  inp.classList.toggle("bad", !ok);
  inp.classList.toggle("good", !!v && ok);
  root.querySelector("#w" + i).textContent = ok ? "" : `Needs to start with ${S.letter}`;
}

function allFilled() {
  return myAnswers.length === S.categories.length && myAnswers.every((a) => a && a.trim());
}
function updateDoneBtn() {
  const b = root.querySelector("#done");
  if (!b) return;
  const m = me();
  const ended = remaining() <= 0;
  b.disabled = !allFilled() || doneSent || m.done || ended;
  b.textContent = m.done || doneSent ? "✅ Finished — waiting for others" : allFilled() ? `I'm finished! (hurries everyone to ${Math.round(15)}s)` : "Fill in every category to finish";
}

function queueSend() {
  clearTimeout(sendTimer);
  sendTimer = setTimeout(flush, 350);
}
function flush() {
  clearTimeout(sendTimer);
  if (net && S && S.phase === "play") net.send({ t: "answers", a: myAnswers });
}

function updatePlay() {
  const m = me();
  const b = S.banner;
  const el = root.querySelector("#banner");
  if (el) el.innerHTML = b && !m.done && Date.now() - b.at < 20000 ? `<div class="card" style="text-align:center;background:var(--red)">${esc(b.text)} — hurry up!</div>` : "";
  updateDoneBtn();
  tick();
}

let ended = false;
function tick() {
  if (!S || !net) return;
  if (S.phase === "play") {
    const ms = remaining();
    const tm = root.querySelector("#tm");
    if (tm) {
      tm.textContent = fmt(ms);
      tm.className = "tm " + (ms <= 10000 ? "crit" : ms <= 30000 ? "low" : "");
    }
    const over = ms <= 0;
    if (over && !ended) {
      ended = true;
      flush();
      root.querySelectorAll("input.field").forEach((i) => (i.disabled = true));
      updateDoneBtn();
    }
    if (!over) ended = false;
  }
  if (S.phase === "review") {
    const t = root.querySelector("#rt");
    if (t) t.textContent = fmt(remaining());
  }
}
setInterval(tick, 200);

// ---------- review ----------
const STAT = { ok: "✓ +1 point", dupe: "Same as someone else — 0", wrong_letter: "Wrong letter — 0", vetoed: "Vetoed by the group — 0", blank: "No answer" };

function buildReview() {
  const m = me();
  const i = S.rev;
  root.innerHTML = `${header()}
    <div class="sticky"><div class="bauble small">${esc(S.letter)}</div><div class="dim">Category ${i + 1} of ${S.categories.length}</div><div class="tm" id="rt"></div></div>
    <h2 style="font-size:1.6em">${i + 1}. ${esc(S.categories[i])}</h2>
    <p class="dim" style="margin-top:0">Tap 👎 on answers that don't fit the category (majority vetoes).</p>
    <div id="rlist"></div>
    <button class="btn" id="nx">⏭ Ready for next</button>`;
  root.querySelector("#nx").onclick = () => net.send({ t: "next" });
  updateReview();
}

function updateReview() {
  const r = S.review;
  if (!r) return;
  const list = root.querySelector("#rlist");
  list.innerHTML = [...S.players.filter((p) => p.id === pid), ...S.players.filter((p) => p.id !== pid)]
    .map((p) => {
      const e = r.entries[p.id] || { raw: "", status: "blank", vetoes: 0 };
      const mine = p.id === pid;
      const voted = (r.vetoes[p.id] || []).includes(pid);
      return `<div class="rcard ${e.status} ${mine ? "mine" : ""}">
        <span class="av">${avHtml(p.avatar)}</span>
        <div class="mid"><div class="nm">${esc(p.name)}${mine ? " (you)" : ""}</div><div class="a">${e.raw ? esc(e.raw) : "—"}</div><div class="st">${STAT[e.status]}${e.vetoes ? ` · 👎 ${e.vetoes}` : ""}</div></div>
        ${mine || !e.raw ? "" : `<button class="vbtn ${voted ? "on" : ""}" data-v="${p.id}">👎</button>`}
      </div>`;
    })
    .join("");
  list.querySelectorAll(".vbtn").forEach((b) => (b.onclick = () => net.send({ t: "veto", target: b.dataset.v })));
  const nx = root.querySelector("#nx");
  const m = me();
  if (nx) {
    nx.disabled = m.next;
    nx.textContent = m.next ? "Waiting for others…" : "⏭ Ready for next";
  }
  tick();
}

function updateRoundEnd() {
  const nx = root.querySelector("#nx");
  if (!nx) return;
  const conn = S.players.filter((p) => p.connected);
  const n = conn.filter((p) => p.next).length;
  const m = me();
  nx.disabled = !!m.next;
  nx.textContent = m.next ? "Waiting for others…" : S.round < S.rounds ? "▶ Ready for next round" : "🏆 Ready for final results";
  root.querySelector("#rewait").textContent = `${n} of ${conn.length} ready — the game continues when everyone is ready.`;
}

// ---------- boot ----------
if (room && /^[A-Z]{4}$/.test(room) && profile.name && store.get("room", "") === room) start();
else showJoin();

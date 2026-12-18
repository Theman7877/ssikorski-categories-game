import { connect, esc, snow } from "./net.js";
import { avHtml } from "./shared.js";

snow(document.getElementById("snow"));

// ---------- room ----------
const CODE_LETTERS = "ABCDEFGHJKLMNPRSTWXYZ";
const newCode = () => Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join("");
const params = new URLSearchParams(location.search);
// The room is remembered only so that REFRESHING this tab keeps the game going.
// Opening the site any other way (typing the address, a bookmark, a link, history
// autocomplete, restarting the browser) always starts at Host / Join / Play.
let saved = {};
try {
  saved = JSON.parse(sessionStorage.getItem("tv") || "{}");
} catch {}
const navType = (performance.getEntriesByType("navigation")[0] || {}).type || "navigate";
const resumable = navType === "reload" && saved.code && Date.now() - (saved.at || 0) < 2 * 3600e3;
if (!resumable) {
  saved = {};
  sessionStorage.removeItem("tv");
}
if (params.has("room")) history.replaceState(null, "", "/"); // old ?room= links are ignored
const room = saved.code || "";
const hasRoom = /^[A-Z]{4}$/.test(room);
const goRoom = (code, j) => {
  sessionStorage.setItem("tv", JSON.stringify({ code, j, at: Date.now() }));
  history.replaceState(null, "", "/");
  location.reload(); // a reload is what lets the saved room be resumed
};
const leaveRoom = () => {
  sessionStorage.removeItem("tv");
  location.href = "/";
};
// A phone that opens the main page is a player, not a TV: send it to the phone flow.
// (Add ?tv=1 to force the big-screen page on any device.)
const isPhone = navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 700;
if (isPhone && params.get("tv") !== "1") {
  location.replace(hasRoom ? `/play?r=${room}` : "/play");
}
const joinMode = !!saved.j; // this screen joined a game that a phone started
const joinUrl = `${location.origin}/play?r=${room}`;

const $ = (id) => document.getElementById(id);
const main = $("main");
const nr = $("newroom");
nr.textContent = "Back to start";
nr.onclick = leaveRoom;

function landing() {
  const bad = params.get("err") === "noroom";
  main.innerHTML = `
    <div class="splash"><div class="kicker">${bad ? `😕 No game found with code ${esc((params.get("code") || "").toUpperCase())}` : "Welcome!"}</div></div>
    <div class="landing">
      <div class="lcard"><h2>Host game</h2>
        <div class="intro"><p>Start a brand-new game. Pick how this device takes part.</p></div>
        <div class="opt"><button class="btn" id="host">📺 Host as Leaderboard</button>
          <div class="dim note">Big screen with the QR code, timer and answers. Players join on their phones.</div></div>
        <div class="opt"><button class="btn gold" id="playhere">🎮 Host as Player</button>
          <div class="dim note">Play from this device. You'll get a room code and QR to share.</div></div></div>
      <div class="lcard"><h2>Join game</h2>
        <div class="intro"><p>Game already started on a phone? Enter its room code, then choose how this device joins.</p>
          <input id="jc" class="field" maxlength="4" placeholder="ABCD" autocomplete="off" /><div class="err" id="jerr"></div></div>
        <div class="opt"><button class="btn" id="joinb">📺 Join as Leaderboard</button>
          <div class="dim note">Show the board for a game already running.</div></div>
        <div class="opt"><button class="btn gold" id="joinp">🎮 Join as Player</button>
          <div class="dim note">Play from this device in that game.</div></div></div>
    </div>`;
  $("playhere").onclick = () => (location.href = "/play");
  $("host").onclick = () => goRoom(newCode(), false);
  const go = () => {
    const c = $("jc").value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(c)) return ($("jerr").textContent = "Enter the 4-letter room code.");
    goRoom(c, true);
  };
  $("joinb").onclick = go;
  $("joinp").onclick = () => {
    const c = $("jc").value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(c)) return ($("jerr").textContent = "Enter the 4-letter room code.");
    location.href = "/play?r=" + c;
  };
  $("jc").onkeydown = (e) => {
    if (e.key === "Enter") go();
  };
}

function qrSvg(text) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  const m = 2;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges"><path d="${d}" fill="#0b2e22"/></svg>`;
}

// ---------- state ----------
let S = null;
let curKey = null;
let net;
let totalMs = 1;
let revealed = false;

if (hasRoom) $("roomcode").textContent = room;
else landing();
if (hasRoom) net = connect({
  room,
  hello: () => ({ t: "hello", role: "tv", join: joinMode }),
  onStatus: (ok) => ($("off").hidden = ok),
  onMessage: (m) => {
    if (m.t === "noroom") {
      sessionStorage.removeItem("tv");
      location.href = `/?err=noroom&code=${room}`;
    }
    if (m.t === "state") {
      S = m;
      render();
    }
  },
});

const remaining = () => Math.max(0, S.deadline - net.now());
const fmt = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function render() {
  if (!S) return;
  const rc = $("roundchip");
  rc.hidden = !S.round;
  rc.textContent = `Round ${S.round} of ${S.rounds}`;
  nr.hidden = S.phase !== "lobby";

  const key = { lobby: "lobby", countdown: "countdown", intro: "intro" + S.round, play: "play" + S.round, review: `rv${S.round}-${S.rev}`, roundEnd: "end" + S.round, final: "final" }[S.phase];
  if (key !== curKey) {
    curKey = key;
    totalMs = Math.max(1, remaining());
    revealed = false;
    BUILD[S.phase](S);
  }
  UPDATE[S.phase](S);
}

const avatarPill = (p) => `<div class="pl ${p.connected ? "" : "off"}"><span class="av">${avHtml(p.avatar)}</span><span>${esc(p.name)}</span></div>`;

// ---------- phases ----------
const BUILD = {
  lobby() {
    main.innerHTML = `
      <div class="lobby">
        <div class="qrbox">${qrSvg(joinUrl)}<div class="qrcap">📱 Scan to join!</div></div>
        <div>
          <h2>Grab your phone &amp; join the party!</h2>
          <div class="steps">
            1. Point your phone camera at the QR code<br>
            2. Pick your name and elf<br>
            3. When everyone's in, <b class="gold">anyone</b> taps <b class="gold">ALL PLAYERS READY</b> — the game then runs itself!
            <div class="dim" style="margin-top:.6em">3 rounds · 8 categories · 2 minutes each · matching answers score nothing</div>
            <div class="url dim" style="margin-top:.4em">${esc(joinUrl.replace(/^https?:\/\//, ""))}</div>
          </div>
          <div class="roster" id="roster"></div>
          <div class="waiting" id="wait"></div>
        </div>
      </div>`;
  },
  countdown() {
    main.innerHTML = `<div class="splash"><div class="kicker">🔒 Game locked in!</div><div class="big" id="cd">5</div><div class="kicker">Get ready…</div><div class="roster" id="roster" style="justify-content:center;margin-top:1.2em"></div></div>`;
  },
  intro() {
    main.innerHTML = `<div class="splash"><div class="kicker">Round ${S.round} of ${S.rounds}</div><div class="bauble">${esc(S.letter)}</div><div class="kicker">Every answer must start with <span class="gold">${esc(S.letter)}</span></div></div>`;
  },
  play() {
    main.innerHTML = `
      <div class="play">
        <div class="cats">${S.categories.map((c, i) => `<div class="cat" style="animation-delay:${i * 70}ms"><span class="n">${i + 1}</span><span>${esc(c)}</span></div>`).join("")}</div>
        <div class="side">
          <div class="lettertag"><span>Letter</span><div class="bauble small">${esc(S.letter)}</div></div>
          <div class="timer" id="timer"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="52"/><circle class="fg" id="ring" cx="60" cy="60" r="52" stroke-dasharray="326.7" stroke-dashoffset="0"/></svg><div class="num" id="tnum"></div></div>
          <div id="banner"></div>
          <div class="prog" id="prog"></div>
        </div>
      </div>`;
  },
  review() {
    const total = S.categories.length;
    main.innerHTML = `
      <div class="rv-top">
        <div class="bauble small">${esc(S.letter)}</div>
        <div class="q"><div class="num">Category ${S.rev + 1} of ${total}</div><div class="qt">${S.rev + 1}. ${esc(S.categories[S.rev])}</div></div>
      </div>
      <div class="bar"><i id="bar"></i></div>
      <div class="entries" id="entries">${S.players
        .map(
          (p, i) => `<div class="entry blank pending" id="e_${p.id}" style="animation-delay:${i * 220}ms">
            <div class="who"><span class="av">${avHtml(p.avatar)}</span><span>${esc(p.name)}</span></div>
            <div class="ans"></div><span class="badge" style="animation-delay:${i * 220 + 900}ms"></span><div class="vt"></div></div>`
        )
        .join("")}</div>
      <div class="rv-foot"><div class="dots">${S.categories.map((_, i) => `<i class="${i < S.rev ? "past" : i === S.rev ? "cur" : ""}">${i + 1}</i>`).join("")}</div><div id="nextinfo"></div></div>`;
    setTimeout(() => {
      revealed = true;
      if (S && S.phase === "review") UPDATE.review(S);
    }, S.players.length * 220 + 900);
  },
  roundEnd() {
    main.innerHTML = `<div class="splash" style="margin-bottom:1em"><div class="kicker">Round ${S.round} complete</div><div class="display gold" style="font-size:3.6em">Scoreboard</div></div><div class="board" id="board"></div><div class="hint" id="rehint"></div>`;
  },
  final() {
    main.innerHTML = `<div class="winner" id="win"></div><div class="podium" id="podium"></div><div class="board" id="board"></div><div class="hint">🎁 Tap <b class="gold">PLAY AGAIN</b> on your phone to start another game</div>`;
    confetti();
  },
};

const UPDATE = {
  lobby(s) {
    $("roster").innerHTML = s.players.map(avatarPill).join("");
    const n = s.players.filter((p) => p.connected).length;
    $("wait").textContent = n < 2 ? `🎄 ${n} joined — waiting for at least 2 players…` : `🎄 ${n} players in — waiting for someone to tap ALL PLAYERS READY…`;
  },
  countdown(s) {
    $("roster").innerHTML = s.players.map(avatarPill).join("");
    $("cd").textContent = Math.max(1, Math.ceil(remaining() / 1000));
  },
  intro() {},
  play(s) {
    totalMs = Math.max(totalMs, remaining());
    $("prog").innerHTML = s.players
      .map((p) => `<div class="row ${p.done ? "done" : ""} ${p.connected ? "" : "off"}"><span>${avHtml(p.avatar)}</span><span class="nm">${esc(p.name)}</span><span class="ct">${p.done ? "✅" : `${p.filled}/${s.categories.length}`}</span></div>`)
      .join("");
    const b = s.banner;
    $("banner").innerHTML = b && Date.now() - b.at < 20000 && s.phase === "play" ? `<div class="banner">${esc(b.text)} Hurry up!</div>` : "";
    tick();
  },
  review(s) {
    const r = s.review;
    for (const p of s.players) {
      const el = $("e_" + p.id);
      if (!el) continue;
      const e = r.entries[p.id] || { raw: "", status: "blank", vetoes: 0 };
      const st = revealed ? e.status : "pending";
      el.className = `entry ${e.status === "blank" ? "blank" : ""} ${revealed ? e.status : "pending"}`;
      el.querySelector(".ans").textContent = e.raw || "— no answer —";
      el.querySelector(".badge").textContent = { ok: "+1 ✓", dupe: "Same answer! 0", wrong_letter: `Not a ${s.letter}!`, vetoed: "Vetoed 🚫" }[e.status] || "";
      el.querySelector(".vt").textContent = e.vetoes ? `👎 ×${e.vetoes}` : "";
      if (!revealed) el.querySelector(".badge").style.visibility = "hidden";
      else el.querySelector(".badge").style.visibility = "";
    }
    soundVetoes(Object.values(r.entries).reduce((n, e) => n + (e.vetoes || 0), 0), `${s.round}-${s.rev}`);
    const conn = s.players.filter((p) => p.connected);
    const nx = conn.filter((p) => p.next).length;
    $("nextinfo").textContent = `⏭ ${nx}/${conn.length} ready for next · phones can 👎 veto bad answers`;
    tick();
  },
  roundEnd(s) {
    board(s, true);
    const conn = s.players.filter((p) => p.connected);
    const n = conn.filter((p) => p.next).length;
    $("rehint").textContent = `📱 Tap "Ready" on your phone to continue — ${n} of ${conn.length} ready`;
  },
  final(s) {
    board(s, false);
    const sorted = [...s.players].sort((a, b) => b.score - a.score);
    const top = sorted[0]?.score ?? 0;
    const winners = sorted.filter((p) => p.score === top);
    $("win").innerHTML = winners.length > 1 ? `🏆 It's a tie! ${winners.map((w) => esc(w.name)).join(" & ")}` : `🏆 ${esc(winners[0].name)} wins!`;
    const pods = sorted.slice(0, 3);
    const order = pods.length === 3 ? [1, 0, 2] : pods.length === 2 ? [1, 0] : [0];
    $("podium").innerHTML = order
      .map((i) => `<div class="pod p${i + 1}" style="animation-delay:${(2 - i) * 350}ms"><div class="av">${avHtml(pods[i].avatar)}</div><div class="nm">${esc(pods[i].name)}</div><div class="pts">${pods[i].score} pts</div><div class="blk">${i + 1}</div></div>`)
      .join("");
  },
};

function board(s, showRound) {
  const sorted = [...s.players].sort((a, b) => b.score - a.score);
  $("board").innerHTML = sorted
    .map(
      (p, i) => `<div class="brow ${i === 0 ? "first" : ""}" style="animation-delay:${i * 120}ms"><span class="rk">${i + 1}</span><span class="av">${avHtml(p.avatar)}</span><span class="nm">${esc(p.name)}</span>${showRound ? `<span class="rp">+${s.roundPoints[p.id] || 0}</span>` : ""}<span class="sc">${p.score}</span></div>`
    )
    .join("");
}

// ---------- keep the TV awake ----------
let wake = null;
async function keepAwake() {
  try {
    if ("wakeLock" in navigator && document.visibilityState === "visible" && !wake) {
      wake = await navigator.wakeLock.request("screen");
      wake.addEventListener("release", () => (wake = null));
    }
  } catch {}
}
keepAwake();
document.addEventListener("visibilitychange", keepAwake);
document.addEventListener("click", keepAwake);

// ---------- sounds (WebAudio, no files) ----------
// Browsers only allow audio after a tap/click/key on the TV page, so the first one unlocks it.
let actx = null;
let muted = localStorage.getItem("tvMuted") === "1";
const unlock = () => {
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === "suspended") actx.resume();
  } catch {}
};
["pointerdown", "keydown", "touchstart"].forEach((ev) => addEventListener(ev, unlock, { passive: true }));
function beep(freq, dur = 0.12, vol = 0.25, type = "square", delay = 0) {
  if (muted || !actx || actx.state !== "running") return;
  const t = actx.currentTime + delay;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(actx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
const sfx = {
  tick: (left) => beep(left <= 3 ? 1100 : 800, 0.09, left <= 3 ? 0.35 : 0.22), // last 10s: one tick a second, higher for the last 3
  buzzer: () => (beep(220, 0.5, 0.35, "sawtooth"), beep(165, 0.6, 0.35, "sawtooth", 0.05)),
  veto: () => (beep(330, 0.14, 0.3, "sawtooth"), beep(220, 0.28, 0.3, "sawtooth", 0.13)),
};
let lastTickSec = null;
let lastVetoTotal = null;
let lastReviewKey = null;
function soundTick(ms) {
  if (S.phase !== "play") return (lastTickSec = null);
  const sec = Math.ceil(ms / 1000);
  if (sec === lastTickSec) return;
  const prev = lastTickSec;
  lastTickSec = sec;
  if (sec >= 1 && sec <= 10 && (prev === null || prev > sec)) sfx.tick(sec);
  if (ms <= 0 && prev !== null && prev > 0) sfx.buzzer();
}
function soundVetoes(total, key) {
  if (key === lastReviewKey && lastVetoTotal !== null && total > lastVetoTotal) sfx.veto();
  lastReviewKey = key;
  lastVetoTotal = total;
}
const mb = document.createElement("button");
mb.id = "mute";
mb.style.cssText = "position:fixed;right:10px;bottom:10px;z-index:50;opacity:.55;font-size:1.3em;background:#0008;border:0;border-radius:50%;width:2.2em;height:2.2em;cursor:pointer";
const paintMute = () => (mb.textContent = muted ? "🔇" : "🔊");
mb.onclick = () => {
  unlock();
  muted = !muted;
  localStorage.setItem("tvMuted", muted ? "1" : "0");
  paintMute();
};
paintMute();
document.body.appendChild(mb);

// ---------- ticking ----------
const CORNER = { countdown: "Starting", intro: "Round starts", play: "Time left", review: "Next answer", roundEnd: "Next round" };
function tick() {
  if (!S) return;
  const cn = $("corner");
  if (CORNER[S.phase] && S.deadline) {
    const ms = remaining();
    cn.hidden = false;
    cn.textContent = `⏱ ${CORNER[S.phase]} ${fmt(ms)}`;
    cn.className = S.phase !== "play" ? "" : ms <= 10000 ? "crit" : ms <= 30000 ? "low" : "";
  } else cn.hidden = true;
  if (S.deadline) soundTick(remaining());
  if (S.phase === "countdown" && $("cd")) $("cd").textContent = Math.max(1, Math.ceil(remaining() / 1000));
  if (S.phase === "play" && $("tnum")) {
    const ms = remaining();
    $("tnum").textContent = fmt(ms);
    $("ring").style.strokeDashoffset = 326.7 * (1 - Math.min(1, ms / totalMs));
    const t = $("timer");
    t.classList.toggle("low", ms <= 30000 && ms > 10000);
    t.classList.toggle("crit", ms <= 10000);
  }
  if (S.phase === "review" && $("bar")) {
    $("bar").style.width = Math.min(100, (remaining() / totalMs) * 100) + "%";
  }
}
setInterval(tick, 150);

// ---------- confetti ----------
function confetti() {
  const c = $("confetti");
  const ctx = c.getContext("2d");
  c.width = innerWidth;
  c.height = innerHeight;
  const cols = ["#c8102e", "#f6c945", "#3ddc84", "#4fd1ff", "#fff8e7"];
  const bits = Array.from({ length: 160 }, () => ({ x: Math.random() * c.width, y: -Math.random() * c.height, w: 6 + Math.random() * 8, h: 10 + Math.random() * 10, v: 2 + Math.random() * 4, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: cols[Math.floor(Math.random() * cols.length)] }));
  (function frame() {
    if (!S || S.phase !== "final") return ctx.clearRect(0, 0, c.width, c.height);
    ctx.clearRect(0, 0, c.width, c.height);
    for (const b of bits) {
      b.y += b.v;
      b.r += b.vr;
      b.x += Math.sin(b.r) * 1.2;
      if (b.y > c.height) b.y = -20;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.r);
      ctx.fillStyle = b.c;
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  })();
}

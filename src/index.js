import { DurableObject } from "cloudflare:workers";
import { CATEGORIES, LETTERS, AVATARS } from "./data.js";
import { ROUNDS, CATS_PER_ROUND, MAX_PLAYERS, startsOk, dupKey } from "../public/shared.js";

const GRACE = 1200; // accept late answer syncs for a moment after the buzzer
const GC_MS = 6 * 3600 * 1000; // idle rooms are wiped after 6 hours

function timings(fast) {
  return fast
    ? { countdown: 1500, intro: 1500, play: 12000, review: 2500, roundEnd: 2000, hurry: 4000 }
    : { countdown: 6000, intro: 5000, play: 120000, review: 60000, roundEnd: 120000, hurry: 15000 };
}

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/ws") {
      const code = (url.searchParams.get("room") || "").toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) return new Response("Bad room code", { status: 400 });
      if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
      return env.ROOM.get(env.ROOM.idFromName(code)).fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.T = timings(!!env.FAST);
    this.S = null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      this.S = (await ctx.storage.get("S")) || this.fresh();
    });
  }

  fresh(keep) {
    return {
      code: keep?.code || "",
      phase: "lobby", // lobby | countdown | intro | play | review | roundEnd | final
      locked: false,
      players: keep?.players || {},
      order: keep?.order || [],
      round: 0,
      letter: null,
      categories: [],
      usedLetters: [],
      usedCats: [],
      deadline: 0,
      answers: {},
      done: [],
      rev: 0,
      vetoes: {},
      nextVotes: [],
      results: [],
      roundPoints: {},
      banner: null,
    };
  }

  // ---------- plumbing ----------
  async fetch(request) {
    const code = (new URL(request.url).searchParams.get("room") || "").toUpperCase();
    if (!this.S.code) {
      this.S.code = code;
      await this.save();
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  save() {
    return this.ctx.storage.put("S", this.S);
  }

  live() {
    return this.ctx.getWebSockets().filter((w) => w.readyState === 1);
  }

  connectedIds() {
    const ids = new Set();
    for (const w of this.live()) {
      const a = w.deserializeAttachment();
      if (a && a.role === "player") ids.add(a.id);
    }
    return ids;
  }

  send(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {}
  }

  broadcast() {
    const msg = JSON.stringify(this.view());
    for (const w of this.live()) {
      try {
        w.send(msg);
      } catch {}
    }
  }

  dueTime() {
    const S = this.S;
    if (S.phase === "play") return S.deadline + GRACE;
    if (S.phase === "lobby" || S.phase === "final") return Date.now() + GC_MS;
    return S.deadline;
  }

  async schedule() {
    await this.ctx.storage.setAlarm(this.dueTime());
  }

  async commit() {
    await this.save();
    this.broadcast();
    await this.schedule();
  }

  // ---------- view ----------
  view() {
    const S = this.S;
    const conn = this.connectedIds();
    const inPlay = S.phase === "play";
    return {
      t: "state",
      now: Date.now(),
      code: S.code,
      phase: S.phase,
      locked: S.locked,
      round: S.round,
      rounds: ROUNDS,
      letter: S.letter,
      categories: S.categories,
      deadline: S.deadline,
      rev: S.rev,
      banner: S.banner,
      players: S.order.map((id) => {
        const p = S.players[id];
        const ans = S.answers[id] || [];
        return {
          id,
          name: p.name,
          avatar: p.avatar,
          score: p.score,
          connected: conn.has(id),
          done: S.done.includes(id),
          filled: inPlay ? ans.filter((x) => x && x.trim()).length : 0,
          next: S.nextVotes.includes(id),
        };
      }),
      roundPoints: S.roundPoints,
      review: S.phase === "review" ? { entries: this.evaluate(S.rev), vetoes: S.vetoes } : null,
      results: S.phase === "roundEnd" ? S.results : null,
    };
  }

  // Score one category (index ci) from current answers + vetoes.
  evaluate(ci) {
    const S = this.S;
    const conn = this.connectedIds();
    const out = {};
    for (const pid of S.order) {
      const raw = clean((S.answers[pid] || [])[ci], 60);
      let status = !raw ? "blank" : !startsOk(raw, S.letter) ? "wrong_letter" : "ok";
      const voters = (S.vetoes[pid] || []).filter((v) => v !== pid && S.players[v]);
      const others = S.order.filter((p) => p !== pid && conn.has(p)).length;
      if (status === "ok" && others > 0 && voters.length * 2 > others) status = "vetoed";
      out[pid] = { raw, status, vetoes: voters.length, pts: 0 };
    }
    const groups = {};
    for (const pid of S.order) {
      if (out[pid].status === "ok") (groups[dupKey(out[pid].raw)] ||= []).push(pid);
    }
    for (const g of Object.values(groups)) {
      for (const pid of g) {
        if (g.length > 1) out[pid].status = "dupe";
        else out[pid].pts = 1;
      }
    }
    return out;
  }

  // ---------- game flow ----------
  lockGame() {
    const S = this.S;
    const conn = this.connectedIds();
    for (const id of [...S.order]) {
      if (!conn.has(id)) {
        delete S.players[id];
        S.order = S.order.filter((x) => x !== id);
      }
    }
    for (const id of S.order) S.players[id].score = 0;
    S.locked = true;
    S.phase = "countdown";
    S.deadline = Date.now() + this.T.countdown;
  }

  startRound() {
    const S = this.S;
    S.round++;
    const letters = LETTERS.filter((l) => !S.usedLetters.includes(l));
    S.letter = shuffle(letters.length ? letters : LETTERS)[0];
    S.usedLetters.push(S.letter);
    let pool = CATEGORIES.filter((c) => !S.usedCats.includes(c));
    if (pool.length < CATS_PER_ROUND) pool = CATEGORIES;
    S.categories = shuffle(pool).slice(0, CATS_PER_ROUND);
    S.usedCats.push(...S.categories);
    S.answers = {};
    S.done = [];
    S.results = [];
    S.roundPoints = {};
    S.banner = null;
    S.phase = "intro";
    S.deadline = Date.now() + this.T.intro;
  }

  startPlay() {
    this.S.phase = "play";
    this.S.deadline = Date.now() + this.T.play;
  }

  startReview() {
    const S = this.S;
    S.phase = "review";
    S.rev = 0;
    S.vetoes = {};
    S.nextVotes = [];
    S.banner = null;
    S.deadline = Date.now() + this.T.review;
  }

  finishCategory() {
    const S = this.S;
    const ev = this.evaluate(S.rev);
    for (const pid of S.order) {
      S.players[pid].score += ev[pid].pts;
      S.roundPoints[pid] = (S.roundPoints[pid] || 0) + ev[pid].pts;
    }
    S.results[S.rev] = ev;
    if (S.rev + 1 < S.categories.length) {
      S.rev++;
      S.vetoes = {};
      S.nextVotes = [];
      S.deadline = Date.now() + this.T.review;
    } else {
      S.phase = "roundEnd";
      S.nextVotes = [];
      S.deadline = Date.now() + this.T.roundEnd;
    }
  }

  toFinal() {
    this.S.phase = "final";
    this.S.deadline = 0;
  }

  // Advance early when every connected player has finished / voted.
  maybeEarly() {
    const S = this.S;
    const conn = [...this.connectedIds()];
    if (!conn.length) return false;
    if (S.phase === "play" && conn.every((id) => S.done.includes(id))) {
      this.startReview();
      return true;
    }
    if (S.phase === "review" && conn.every((id) => S.nextVotes.includes(id))) {
      this.finishCategory();
      return true;
    }
    if (S.phase === "roundEnd" && conn.every((id) => S.nextVotes.includes(id))) {
      if (S.round < ROUNDS) this.startRound();
      else this.toFinal();
      return true;
    }
    return false;
  }

  async alarm() {
    const S = this.S;
    if (Date.now() < this.dueTime() - 200 && S.phase !== "lobby" && S.phase !== "final") {
      return this.schedule();
    }
    switch (S.phase) {
      case "countdown":
        this.startRound();
        break;
      case "intro":
        this.startPlay();
        break;
      case "play":
        this.startReview();
        break;
      case "review":
        this.finishCategory();
        break;
      case "roundEnd":
        if (S.round < ROUNDS) this.startRound();
        else this.toFinal();
        break;
      default:
        // lobby / final: garbage-collect if nobody is connected
        if (!this.live().length) {
          await this.ctx.storage.deleteAll();
          this.S = this.fresh();
          return;
        }
    }
    await this.commit();
  }

  // ---------- messages ----------
  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 4000) return;
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (m.t === "hello") return this.hello(ws, m);
    const att = ws.deserializeAttachment() || {};
    if (att.role !== "player") return;
    const S = this.S;
    const id = att.id;
    if (!S.players[id]) return;

    switch (m.t) {
      case "ready": {
        if (S.phase !== "lobby") return;
        if (this.connectedIds().size < 2) {
          return this.send(ws, { t: "err", msg: "You need at least 2 players to start." });
        }
        this.lockGame();
        return this.commit();
      }
      case "answers": {
        if (S.phase !== "play" || Date.now() > S.deadline + GRACE || !Array.isArray(m.a)) return;
        const before = (S.answers[id] || []).filter((x) => x && x.trim()).length;
        const arr = S.categories.map((_, i) => clean(m.a[i], 60));
        S.answers[id] = arr;
        const after = arr.filter(Boolean).length;
        await this.save();
        if (after !== before) this.broadcast();
        return;
      }
      case "done": {
        if (S.phase !== "play" || Date.now() > S.deadline) return;
        const a = S.answers[id] || [];
        if (S.done.includes(id) || a.filter(Boolean).length < S.categories.length) return;
        S.done.push(id);
        if (!this.maybeEarly()) {
          S.banner = { text: `${["stocking", "grinch", "sleigh"].includes(S.players[id].avatar) ? "🎄" : S.players[id].avatar} ${S.players[id].name} finished!`, at: Date.now() };
          if (S.deadline - Date.now() > this.T.hurry) S.deadline = Date.now() + this.T.hurry;
        }
        return this.commit();
      }
      case "veto": {
        if (S.phase !== "review") return;
        const t = String(m.target || "");
        if (!S.players[t] || t === id) return;
        const list = (S.vetoes[t] ||= []);
        const i = list.indexOf(id);
        if (i >= 0) list.splice(i, 1);
        else list.push(id);
        await this.save();
        return this.broadcast();
      }
      case "next": {
        if (S.phase !== "review" && S.phase !== "roundEnd") return;
        if (!S.nextVotes.includes(id)) S.nextVotes.push(id);
        this.maybeEarly();
        return this.commit();
      }
      case "rename": {
        if (S.phase !== "lobby") return;
        const p = S.players[id];
        const name = clean(m.name, 14);
        if (name) p.name = name;
        const taken = S.order.some((o) => o !== id && S.players[o].avatar === m.avatar);
        if (AVATARS.includes(m.avatar) && !taken) p.avatar = m.avatar;
        return this.commit();
      }
      case "again": {
        if (S.phase !== "final") return;
        const conn = this.connectedIds();
        const players = {};
        const order = S.order.filter((p) => conn.has(p));
        for (const p of order) players[p] = { ...S.players[p], score: 0 };
        this.S = this.fresh({ code: S.code, players, order });
        return this.commit();
      }
    }
  }

  async hello(ws, m) {
    const S = this.S;
    if (m.role !== "player") {
      if (m.join && !S.order.length && S.phase === "lobby") {
        this.send(ws, { t: "noroom" });
        return ws.close(1000, "noroom");
      }
      ws.serializeAttachment({ role: "tv" });
      this.send(ws, this.view());
      return this.schedule();
    }
    let id = String(m.id || "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40);
    if (id.length < 8) id = crypto.randomUUID();
    if (!S.players[id]) {
      if (S.locked || S.phase !== "lobby") {
        ws.serializeAttachment({ role: "spectator" });
        this.send(ws, { t: "rejected", reason: "locked" });
        return this.send(ws, this.view());
      }
      if (S.order.length >= MAX_PLAYERS) {
        ws.serializeAttachment({ role: "spectator" });
        this.send(ws, { t: "rejected", reason: "full" });
        return this.send(ws, this.view());
      }
      const taken = new Set(S.order.map((p) => S.players[p].avatar));
      const avatar = AVATARS.includes(m.avatar) && !taken.has(m.avatar) ? m.avatar : AVATARS.find((a) => !taken.has(a)) || "🎄";
      S.players[id] = { id, name: clean(m.name, 14) || `Elf ${S.order.length + 1}`, avatar, score: 0 };
      S.order.push(id);
    }
    ws.serializeAttachment({ role: "player", id });
    this.send(ws, { t: "welcome", id, answers: S.answers[id] || null });
    this.maybeEarly();
    return this.commit();
  }

  async webSocketClose(ws) {
    try {
      ws.close();
    } catch {}
    this.maybeEarly();
    await this.commit();
  }

  async webSocketError() {
    this.maybeEarly();
    await this.commit();
  }
}

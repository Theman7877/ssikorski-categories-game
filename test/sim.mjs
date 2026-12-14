// End-to-end simulation: run `npm run dev:fast` first, then `npm test`.
// Plays a full game with 3 bot players against a local dev server.
const BASE = process.env.BASE || "ws://localhost:8787";
const room = Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPRSTW"[Math.floor(Math.random() * 18)]).join("");
const log = (...a) => console.log(...a);

function client(role, name) {
  const id = role === "tv" ? null : "bot-" + name + "-" + Math.random().toString(36).slice(2, 10);
  const ws = new WebSocket(`${BASE}/ws?room=${room}`);
  const c = { ws, id, state: null, name, messages: [] };
  ws.onopen = () => ws.send(JSON.stringify({ t: "hello", role, id, name }));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    c.messages.push(m);
    if (m.t === "state") c.state = m;
    c.onmsg && c.onmsg(m);
  };
  c.send = (o) => ws.send(JSON.stringify(o));
  return c;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (fn()) return;
    await sleep(50);
  }
  throw new Error("timeout waiting: " + fn);
};

const tv = client("tv");
const bots = ["Ann", "Bob", "Cy"].map((n) => client("player", n));
await until(() => tv.state && tv.state.players.length === 3);
log("lobby ok:", tv.state.players.map((p) => p.avatar + p.name).join(", "));

const late = client("player", "Late");
bots.forEach((b) => (b.onmsg = (m) => m.t === "state" && drive(b, m)));

const seenPhases = [];
tv.onmsg = (m) => {
  if (m.t !== "state") return;
  const tag = m.phase + (m.phase === "review" ? m.rev : "");
  if (seenPhases[seenPhases.length - 1] !== tag) seenPhases.push(tag);
};

const typed = new Set();
function drive(b, s) {
  const key = s.phase + s.round;
  if (s.phase === "play" && !typed.has(b.name + key)) {
    typed.add(b.name + key);
    const L = s.letter;
    const a = s.categories.map((_, i) => {
      if (b.name === "Ann") return `${L}ommon${i}`; // same as Bob => dupes
      if (b.name === "Bob") return `${L}ommon${i}`;
      return i === 0 ? "zzz" : `${L}unique${i}`; // first one wrong letter
    });
    b.send({ t: "answers", a });
    setTimeout(() => b.name === "Cy" && b.send({ t: "done" }), 100);
  }
  if (s.phase === "review" && s.review) {
    if (b.name === "Ann" && s.rev === 1 && !typed.has("veto" + s.round)) {
      typed.add("veto" + s.round);
      b.send({ t: "veto", target: s.players.find((p) => p.name === "Cy").id });
    }
  }
  if (s.phase === "final" && b.name === "Ann" && !typed.has("again")) {
    typed.add("again");
  }
}

log("late joiner before lock is allowed:", late.name);
await sleep(200);
bots[0].send({ t: "ready" });
await until(() => tv.state.locked);
log("locked; players:", tv.state.players.length);
const rejoin = client("player", "TooLate");
await until(() => rejoin.messages.some((m) => m.t === "rejected"));
log("post-lock join rejected: ok");

await until(() => tv.state.phase === "final", 90000);
log("phases:", seenPhases.join(" > "));
const final = [...tv.state.players].sort((a, b) => b.score - a.score);
log("final:", final.map((p) => `${p.name}=${p.score}`).join(" "));
if (!seenPhases.some((p) => p === "review7")) throw new Error("did not walk through all 8 categories");

bots[1].send({ t: "again" });
await until(() => tv.state.phase === "lobby");
log("play again -> lobby, players kept:", tv.state.players.length, "scores reset:", tv.state.players.every((p) => p.score === 0));
log("PASS");
process.exit(0);

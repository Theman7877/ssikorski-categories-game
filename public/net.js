// Tiny WebSocket client with auto-reconnect and server-clock sync.
export function connect({ room, hello, onMessage, onStatus }) {
  let ws = null;
  let backoff = 500;
  let offset = 0; // serverTime - localTime
  let timer = null;

  function open() {
    clearTimeout(timer);
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}/ws?room=${room}`);
    ws.onopen = () => {
      backoff = 500;
      onStatus && onStatus(true);
      ws.send(JSON.stringify(hello()));
    };
    ws.onmessage = (e) => {
      if (e.data === "pong") return;
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.now) offset = m.now - Date.now();
      onMessage(m);
    };
    ws.onclose = () => {
      onStatus && onStatus(false);
      timer = setTimeout(open, backoff);
      backoff = Math.min(backoff * 1.6, 5000);
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {}
    };
  }

  setInterval(() => {
    if (ws && ws.readyState === 1) ws.send("ping");
  }, 20000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) open();
  });
  window.addEventListener("online", open);
  open();

  return {
    send(obj) {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
    },
    now: () => Date.now() + offset,
  };
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Falling snow background
export function snow(canvas) {
  const ctx = canvas.getContext("2d");
  let w, h, flakes;
  function resize() {
    w = canvas.width = innerWidth;
    h = canvas.height = innerHeight;
    flakes = Array.from({ length: Math.min(140, Math.floor((w * h) / 14000)) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 2.6 + 0.6,
      v: Math.random() * 0.8 + 0.3,
      d: Math.random() * Math.PI * 2,
    }));
  }
  resize();
  addEventListener("resize", resize);
  (function tick() {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,.75)";
    for (const f of flakes) {
      f.y += f.v;
      f.d += 0.01;
      f.x += Math.sin(f.d) * 0.4;
      if (f.y > h + 5) {
        f.y = -5;
        f.x = Math.random() * w;
      }
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, 7);
      ctx.fill();
    }
    requestAnimationFrame(tick);
  })();
}

(function () {
  const rush = document.getElementById("rushCanvas");
  const classic = document.getElementById("gameCanvas");
  if (!rush) return;
  const ctx = rush.getContext("2d");
  const W = rush.width, H = rush.height;
  const CX = W / 2, HORIZON = 170, GROUND_Y = 500, K = 0.05;
  const LANE_PX = 104, Z_SPAWN = 110, Z_NEAR = -3, SP = 14;

  const TRAINS = [
    { front: "#2a9d8f", side: "#1d7469", top: "#5fd3c4" },
    { front: "#e76f51", side: "#b4533b", top: "#f4a58f" },
    { front: "#6d5bd0", side: "#4c3fa0", top: "#9b8cf0" },
    { front: "#3b82f6", side: "#2459b8", top: "#7db0fb" }
  ];
  const BUILD = [
    { front: "#3b2f63", side: "#2b2250", top: "#4b3f7a" },
    { front: "#4a2c59", side: "#361f43", top: "#5d3a70" },
    { front: "#2c3e6b", side: "#1f2c4f", top: "#3d5290" }
  ];

  let best = 0;
  try { best = Number(localStorage.getItem("best_rush") || 0); } catch (e) {}

  const game = {
    state: "ready", t: 0, dist: 0, speed: 28, lane: 0, targetLane: 0,
    jumpY: 0, vy: 0, air: false, roll: 0, rollQueued: false,
    obs: [], coins: [], coinCount: 0, spawnLeft: 0, safeLane: 0, overAt: 0
  };

  const skyline = [];
  for (let x = -10; x < W; x += 24) skyline.push({ x, w: 18 + Math.random() * 16, h: 10 + Math.random() * 55 });

  function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  function P(z) { return 1 / (1 + Math.max(z, Z_NEAR) * K); }
  function GY(p) { return HORIZON + (GROUND_Y - HORIZON) * p; }
  function poly(pts) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath(); ctx.fill();
  }
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); ctx.fill(); }
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function fade(z) { return Math.min(1, Math.max(0, (Z_SPAWN + 2 - z) / 16)); }
  function shuffle(a) { return a.slice().sort(() => Math.random() - 0.5); }

  function drawBox(x, w, z0, z1, y0, y1, c) {
    const p0 = P(z0), p1 = P(z1);
    const g0 = GY(p0), g1 = GY(p1);
    const xl0 = CX + (x - w / 2) * p0, xr0 = CX + (x + w / 2) * p0;
    const xl1 = CX + (x - w / 2) * p1, xr1 = CX + (x + w / 2) * p1;
    const b0 = g0 - y0 * p0, t0 = g0 - y1 * p0;
    const b1 = g1 - y0 * p1, t1 = g1 - y1 * p1;
    ctx.fillStyle = c.top;
    poly([[xl0, t0], [xr0, t0], [xr1, t1], [xl1, t1]]);
    ctx.fillStyle = c.side;
    if (x > 8) poly([[xl0, t0], [xl0, b0], [xl1, b1], [xl1, t1]]);
    else if (x < -8) poly([[xr0, t0], [xr0, b0], [xr1, b1], [xr1, t1]]);
    ctx.fillStyle = c.front;
    ctx.fillRect(xl0, t0, xr0 - xl0, b0 - t0);
    return { xl: xl0, xr: xr0, top: t0, bot: b0 };
  }

  function wquad(xin, za, zb, ha, hb) {
    const pa = P(za), pb = P(zb);
    const xa = CX + xin * pa, xb = CX + xin * pb;
    const ga = GY(pa), gb = GY(pb);
    poly([[xa, ga - ha * pa], [xb, gb - ha * pb], [xb, gb - hb * pb], [xa, ga - hb * pa]]);
  }

  function drawBuilding(zn, idx, side) {
    const hh = 140 + hash(idx * 2 + (side > 0 ? 1 : 0)) * 220;
    const col = BUILD[Math.floor(hash(idx * 3 + side) * BUILD.length)];
    const len = SP * 0.85;
    if (zn + len < -2.5) return;
    ctx.globalAlpha = fade(zn);
    drawBox(side * 210, 120, zn, zn + len, 0, hh, col);
    const cols = [[0.1, 0.4], [0.58, 0.88]];
    const rows = Math.floor((hh - 30) / 40);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 2; c++) {
        const lit = hash(idx * 31 + r * 7 + c * 3 + side) > 0.45;
        ctx.fillStyle = lit ? "#fde68a" : "#1b1740";
        wquad(side * 150, zn + len * cols[c][0], zn + len * cols[c][1], 24 + r * 40, 44 + r * 40);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawTrain(o) {
    const c = TRAINS[o.c];
    ctx.globalAlpha = fade(o.z);
    const f = drawBox(o.lane * LANE_PX, 84, o.z, o.z + o.len, 0, 105, c);
    const w = f.xr - f.xl, h = f.bot - f.top;
    ctx.fillStyle = "rgba(15,23,42,0.85)"; ctx.fillRect(f.xl + w * 0.1, f.top + h * 0.1, w * 0.8, h * 0.34);
    ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.fillRect(f.xl + w * 0.1, f.top + h * 0.1, w * 0.8, h * 0.06);
    ctx.fillStyle = "#1e293b"; ctx.fillRect(f.xl, f.bot - h * 0.14, w, h * 0.14);
    ctx.fillStyle = "#fde68a";
    circle(f.xl + w * 0.2, f.bot - h * 0.3, w * 0.06);
    circle(f.xl + w * 0.8, f.bot - h * 0.3, w * 0.06);
    ctx.globalAlpha = 1;
  }

  function drawLow(o) {
    ctx.globalAlpha = fade(o.z);
    const f = drawBox(o.lane * LANE_PX, 86, o.z, o.z + o.len, 0, 26, { front: "#f97316", side: "#c2570f", top: "#fdba74" });
    const w = f.xr - f.xl, h = f.bot - f.top;
    ctx.fillStyle = "#fff7ed";
    for (let i = 0; i < 8; i += 2) ctx.fillRect(f.xl + (w * i) / 8, f.top, w / 8, h);
    ctx.globalAlpha = 1;
  }

  function drawHigh(o) {
    const x = o.lane * LANE_PX;
    ctx.globalAlpha = fade(o.z);
    const post = { front: "#64748b", side: "#475569", top: "#94a3b8" };
    drawBox(x - 42, 7, o.z, o.z + o.len, 0, 70, post);
    drawBox(x + 42, 7, o.z, o.z + o.len, 0, 70, post);
    const f = drawBox(x, 92, o.z, o.z + o.len, 44, 70, { front: "#ef4444", side: "#b91c1c", top: "#fca5a5" });
    const w = f.xr - f.xl, h = f.bot - f.top;
    ctx.fillStyle = "#fff";
    for (let i = 0; i < 10; i += 2) ctx.fillRect(f.xl + (w * i) / 10, f.top, w / 10, h);
    ctx.globalAlpha = 1;
  }

  function drawCoin(c) {
    const p = P(c.z), g = GY(p);
    const sx = CX + c.lane * LANE_PX * p, sy = g - c.y * p, r = 11 * p;
    const sq = Math.abs(Math.cos(game.t * 5 + c.z * 0.3)) * 0.7 + 0.3;
    ctx.globalAlpha = fade(c.z);
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath(); ctx.ellipse(sx, sy, Math.max(0.5, r * sq), Math.max(0.5, r), 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#b45309"; ctx.lineWidth = Math.max(1, 2 * p); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawPlayer() {
    const x = CX + game.lane * LANE_PX;
    const gy = GROUND_Y - game.jumpY;
    const run = game.t * 14;
    const sh = 1 - Math.min(0.6, game.jumpY / 160);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath(); ctx.ellipse(x, GROUND_Y + 4, 22 * sh, 6 * sh, 0, 0, Math.PI * 2); ctx.fill();
    if (game.roll > 0 && !game.air) {
      ctx.fillStyle = "#7c3aed"; ctx.beginPath(); ctx.ellipse(x, gy - 16, 24, 16, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f59e0b"; ctx.beginPath(); ctx.ellipse(x, gy - 14, 14, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f1c27d"; circle(x, gy - 30, 9);
      ctx.fillStyle = "#fb923c"; ctx.beginPath(); ctx.arc(x, gy - 32, 10, Math.PI, 0); ctx.fill();
      return;
    }
    const swing = game.air ? 0 : Math.sin(run) * 8;
    const legUp1 = game.air ? 6 : Math.max(0, swing) * 0.7;
    const legUp2 = game.air ? 6 : Math.max(0, -swing) * 0.7;
    ctx.fillStyle = "#0f766e";
    ctx.fillRect(x - 13, gy - 26 - legUp1, 10, 26 - (game.air ? 6 : 0));
    ctx.fillRect(x + 3, gy - 26 - legUp2, 10, 26 - (game.air ? 6 : 0));
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(x - 14, gy - 6 - legUp1, 12, 6);
    ctx.fillRect(x + 2, gy - 6 - legUp2, 12, 6);
    ctx.fillStyle = "#6d28d9";
    ctx.fillRect(x - 25, gy - 62 + swing * 0.4, 8, 24);
    ctx.fillRect(x + 17, gy - 62 - swing * 0.4, 8, 24);
    ctx.fillStyle = "#7c3aed"; rr(x - 17, gy - 66, 34, 42, 10); ctx.fill();
    ctx.fillStyle = "#f59e0b"; rr(x - 11, gy - 60, 22, 28, 6); ctx.fill();
    ctx.fillStyle = "#b45309"; ctx.fillRect(x - 11, gy - 46, 22, 3);
    ctx.fillStyle = "#f1c27d"; circle(x, gy - 76, 12);
    ctx.fillStyle = "#fb923c"; ctx.beginPath(); ctx.arc(x, gy - 78, 13, Math.PI, 0); ctx.fill();
    ctx.fillStyle = "#ea580c"; ctx.fillRect(x - 13, gy - 79, 26, 5);
    ctx.fillStyle = "#fde68a"; circle(x, gy - 92, 4);
  }

  function drawScene() {
    const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
    sky.addColorStop(0, "#312e81"); sky.addColorStop(0.6, "#fb7185"); sky.addColorStop(1, "#fdba74");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, HORIZON + 2);
    ctx.fillStyle = "rgba(254,240,138,0.9)"; circle(CX + 60, HORIZON - 34, 32);
    ctx.fillStyle = "#1f1b3a";
    for (const b of skyline) ctx.fillRect(b.x, HORIZON - b.h, b.w, b.h + 2);
    ctx.fillStyle = "#2a2740"; ctx.fillRect(0, HORIZON, W, H - HORIZON);

    const pn = 1.2, pf = P(Z_SPAWN + 20);
    ctx.fillStyle = "#3b3652";
    poly([[CX - 160 * pn, GY(pn)], [CX + 160 * pn, GY(pn)], [CX + 160 * pf, GY(pf)], [CX - 160 * pf, GY(pf)]]);
    ctx.fillStyle = "#5b4b3a";
    const off = game.dist % 4;
    for (let z = -off; z < Z_SPAWN + 20; z += 4) {
      const p = P(z);
      ctx.fillRect(CX - 155 * p, GY(p), 310 * p, Math.max(1, 3 * p));
    }
    ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 2.5;
    for (const lx of [-LANE_PX, 0, LANE_PX]) {
      for (const dx of [-22, 22]) {
        ctx.beginPath();
        ctx.moveTo(CX + (lx + dx) * pn, GY(pn));
        ctx.lineTo(CX + (lx + dx) * pf, GY(pf));
        ctx.stroke();
      }
    }

    const items = [];
    const base = Math.floor(game.dist / SP), frac = game.dist % SP;
    const n = Math.ceil((Z_SPAWN + 10) / SP) + 1;
    for (let i = 0; i < n; i++) {
      const zn = i * SP - frac, idx = base + i;
      items.push({ z: zn, f: () => drawBuilding(zn, idx, -1) });
      items.push({ z: zn, f: () => drawBuilding(zn, idx, 1) });
    }
    for (const o of game.obs) {
      items.push({ z: o.z, f: () => (o.type === "train" ? drawTrain(o) : o.type === "low" ? drawLow(o) : drawHigh(o)) });
    }
    for (const c of game.coins) if (!c.got) items.push({ z: c.z, f: () => drawCoin(c) });
    items.sort((a, b) => b.z - a.z);
    for (const it of items) it.f();
    drawPlayer();
  }

  function score() { return Math.floor(game.dist / 2) + game.coinCount * 5; }

  function drawHud() {
    ctx.fillStyle = "rgba(15,23,42,0.65)";
    rr(W - 130, 10, 120, 30, 10); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "bold 15px sans-serif"; ctx.textAlign = "right";
    ctx.fillText("السكور: " + score(), W - 20, 31);
    ctx.fillStyle = "rgba(15,23,42,0.65)";
    rr(W - 130, 44, 120, 28, 10); ctx.fill();
    ctx.fillStyle = "#fbbf24"; circle(W - 24, 58, 8);
    ctx.fillStyle = "#fff"; ctx.font = "bold 14px sans-serif"; ctx.fillText(String(game.coinCount), W - 38, 63);
    ctx.textAlign = "left"; ctx.fillStyle = "#fde047"; ctx.font = "bold 13px sans-serif";
    ctx.fillText("الأعلى: " + best, 12, 24);
  }

  function drawOverlay() {
    if (game.state === "playing") return;
    ctx.fillStyle = "rgba(11,15,26,0.72)"; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff"; ctx.font = "bold 24px sans-serif";
    ctx.fillText(game.state === "ready" ? "Rail Rush — جري القطارات" : "اصطدمت!", CX, H / 2 - 40);
    ctx.fillStyle = "#67e8f9"; ctx.font = "14px sans-serif";
    if (game.state === "ready") {
      ctx.fillText("اسحب يمين/يسار لتغيير المسار", CX, H / 2 - 6);
      ctx.fillText("لفوق للقفز — لتحت للتزحلق", CX, H / 2 + 16);
      ctx.fillStyle = "#fde047"; ctx.font = "bold 16px sans-serif";
      ctx.fillText("اضغط للبدء", CX, H / 2 + 52);
    } else {
      ctx.fillText("سكورك: " + score() + "  |  فلوس: " + game.coinCount, CX, H / 2 - 6);
      ctx.fillStyle = "#fde047"; ctx.font = "bold 16px sans-serif";
      ctx.fillText("اضغط لإعادة اللعب", CX, H / 2 + 30);
    }
  }

  function draw() {
    ctx.save();
    if (game.state === "gameover" && game.t - game.overAtT < 0.3) {
      ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    }
    ctx.clearRect(0, 0, W, H);
    drawScene();
    if (game.state === "gameover" && game.t - game.overAtT < 0.25) {
      ctx.fillStyle = "rgba(239,68,68,0.35)"; ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
    drawHud();
    drawOverlay();
  }

  function resetGame() {
    game.state = "playing"; game.dist = 0; game.speed = 28;
    game.lane = 0; game.targetLane = 0; game.jumpY = 0; game.vy = 0;
    game.air = false; game.roll = 0; game.rollQueued = false;
    game.obs = []; game.coins = []; game.coinCount = 0;
    game.spawnLeft = 8; game.safeLane = 0;
  }

  function startGame() {
    if (game.state === "gameover" && performance.now() - game.overAt < 450) return;
    resetGame();
  }
  function moveLane(d) { game.targetLane = Math.max(-1, Math.min(1, game.targetLane + d)); }
  function jump() { if (!game.air && game.roll <= 0) { game.vy = 560; game.air = true; } }
  function roll() {
    if (game.air) { game.vy = -900; game.rollQueued = true; }
    else game.roll = 0.55;
  }

  function spawnRow() {
    const z = Z_SPAWN;
    const opts = [-1, 0, 1].filter((l) => Math.abs(l - game.safeLane) <= 1);
    const ns = opts[Math.floor(Math.random() * opts.length)];
    game.safeLane = ns;
    const others = [-1, 0, 1].filter((l) => l !== ns);
    const lvl = Math.min(1, game.dist / 1500);
    const r = Math.random();
    let len = 3;
    if (r < 0.4) {
      len = 14 + Math.floor(Math.random() * 10);
      const n = Math.random() < 0.3 + 0.3 * lvl ? 2 : 1;
      shuffle(others).slice(0, n).forEach((l) =>
        game.obs.push({ type: "train", lane: l, z, len, c: Math.floor(Math.random() * TRAINS.length) }));
      for (let i = 0; i < 6; i++) game.coins.push({ lane: ns, z: z + 2 + i * 3, y: 34 });
    } else if (r < 0.65) {
      len = 2;
      const cnt = 1 + Math.floor(Math.random() * 3);
      const lanes = cnt === 3 ? [-1, 0, 1] : shuffle([-1, 0, 1]).slice(0, cnt);
      lanes.forEach((l) => game.obs.push({ type: "low", lane: l, z, len }));
      const cl = lanes[0];
      for (let i = 0; i < 5; i++) game.coins.push({ lane: cl, z: z - 6 + i * 2.5, y: 34 + Math.sin((i / 4) * Math.PI) * 40 });
    } else if (r < 0.85) {
      len = 2;
      const cnt = 1 + Math.floor(Math.random() * 3);
      const lanes = cnt === 3 ? [-1, 0, 1] : shuffle([-1, 0, 1]).slice(0, cnt);
      lanes.forEach((l) => game.obs.push({ type: "high", lane: l, z, len }));
      for (let i = 0; i < 4; i++) game.coins.push({ lane: lanes[0], z: z - 4 + i * 2.5, y: 24 });
    } else {
      len = 26;
      for (let i = 0; i < 8; i++) game.coins.push({ lane: ns, z: z + i * 3, y: 34 });
    }
    game.spawnLeft = len + Math.max(24, game.speed * 0.75);
  }

  function crash() {
    game.state = "gameover";
    game.overAt = performance.now();
    game.overAtT = game.t;
    const s = score();
    if (s > best) { best = s; try { localStorage.setItem("best_rush", String(best)); } catch (e) {} }
    if (typeof window.submitChallengeScore === "function") window.submitChallengeScore(s);
  }

  function update(dt) {
    game.t += dt;
    game.lane += (game.targetLane - game.lane) * Math.min(1, dt * 14);
    if (game.state !== "playing") {
      if (game.state === "ready") game.dist += 6 * dt;
      return;
    }
    game.speed = Math.min(62, game.speed + dt * 0.55);
    const d = game.speed * dt;
    game.dist += d;
    if (game.air) {
      game.vy -= 1700 * dt;
      game.jumpY += game.vy * dt;
      if (game.jumpY <= 0) {
        game.jumpY = 0; game.vy = 0; game.air = false;
        if (game.rollQueued) { game.roll = 0.5; game.rollQueued = false; }
      }
    }
    if (game.roll > 0) game.roll -= dt;
    game.spawnLeft -= d;
    if (game.spawnLeft <= 0) spawnRow();
    for (const o of game.obs) o.z -= d;
    for (const c of game.coins) c.z -= d;

    for (const o of game.obs) {
      if (o.z > 1.5 || o.z + o.len < -1.5) continue;
      if (Math.abs(game.lane - o.lane) > 0.62) continue;
      let hit = false;
      if (o.type === "train") hit = true;
      else if (o.type === "low") hit = game.jumpY < 26;
      else hit = game.roll <= 0 && game.jumpY < 70;
      if (hit) { crash(); break; }
    }
    for (const c of game.coins) {
      if (c.got || c.z > 2.5 || c.z < -2.5) continue;
      if (Math.abs(game.lane - c.lane) < 0.55 && Math.abs(c.y - (game.jumpY + 32)) < 42) { c.got = true; game.coinCount++; }
    }
    game.obs = game.obs.filter((o) => o.z + o.len > Z_NEAR - 2);
    game.coins = game.coins.filter((c) => c.z > -4 && !c.got);
  }

  let active = false, rafId = 0, lastT = 0;
  function loop(now) {
    if (!active) return;
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    update(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }
  function activate() {
    if (active) return;
    active = true;
    game.state = "ready";
    if (classic) classic.style.display = "none";
    rush.style.display = "block";
    lastT = performance.now();
    rafId = requestAnimationFrame(loop);
  }
  function deactivate() {
    if (!active) return;
    active = false;
    cancelAnimationFrame(rafId);
    rush.style.display = "none";
    if (classic) classic.style.display = "";
  }

  document.querySelectorAll(".game-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.game === "rush") activate(); else deactivate();
    });
  });

  window.addEventListener("keydown", (e) => {
    if (!active) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    const k = e.key;
    const L = k === "ArrowLeft" || k === "a" || k === "A";
    const R = k === "ArrowRight" || k === "d" || k === "D";
    const U = k === "ArrowUp" || k === "w" || k === "W" || k === " ";
    const D = k === "ArrowDown" || k === "s" || k === "S";
    if (!(L || R || U || D)) return;
    e.preventDefault();
    if (game.state !== "playing") { startGame(); return; }
    if (L) moveLane(-1); else if (R) moveLane(1); else if (U) jump(); else roll();
  });

  let ptr = null;
  rush.addEventListener("pointerdown", (e) => {
    ptr = { x: e.clientX, y: e.clientY, done: false };
    try { rush.setPointerCapture(e.pointerId); } catch (err) {}
  });
  rush.addEventListener("pointermove", (e) => {
    if (!ptr || ptr.done || game.state !== "playing") return;
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
    if (Math.hypot(dx, dy) < 24) return;
    ptr.done = true;
    if (Math.abs(dx) > Math.abs(dy)) moveLane(dx > 0 ? 1 : -1);
    else if (dy < 0) jump(); else roll();
  });
  rush.addEventListener("pointerup", () => {
    if (!ptr) return;
    const p = ptr; ptr = null;
    if (p.done) return;
    if (game.state !== "playing") startGame(); else jump();
  });
  rush.addEventListener("pointercancel", () => { ptr = null; });
})();

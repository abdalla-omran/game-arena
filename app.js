(function () {
  const firebaseConfig = {
    apiKey: "AIzaSyB_dHc9XhEoKpRBXsWKaX7jukohgkZbILw",
    authDomain: "game-hub-eg.firebaseapp.com",
    databaseURL: "https://game-hub-eg-default-rtdb.firebaseio.com",
    projectId: "game-hub-eg",
    storageBucket: "game-hub-eg.firebasestorage.app",
    messagingSenderId: "847275197475",
    appId: "1:847275197475:web:a356e9de930178566b1d96",
    measurementId: "G-NJ0WMB3459"
  };

  let auth = null;
  let db = null;
  let firebaseReady = false;
  let currentChallengeId = null;
  let challengeListenerRef = null;
  let globalChatStarted = false;
  let lastBoardHtml = "";
  let activeGame = "subway";

  function setStatus(text, color) {
    const el = document.getElementById("net-status");
    if (!el) return;
    el.textContent = text;
    if (color) el.style.color = color;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  try {
    if (window.firebase) {
      if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
      }
      auth = firebase.auth();
      db = firebase.database();
      firebaseReady = true;
      setStatus("متصل بـ Firebase — الألعاب والدردشة جاهزة", "#4ade80");
    } else {
      setStatus("وضع اللعب المحلي شغال (تعذر تحميل Firebase)", "#fbbf24");
    }
  } catch (err) {
    console.error("Firebase init error:", err);
    setStatus("وضع اللعب المحلي شغال (راجع إعدادات Firebase)", "#fbbf24");
  }

  function ensureGuestUser() {
    if (!firebaseReady || !auth) return Promise.reject(new Error("Firebase غير متاح حالياً"));
    if (auth.currentUser) return Promise.resolve(auth.currentUser);
    return auth.signInAnonymously().then((cred) => cred.user);
  }

  function listenToGlobalChat() {
    const box = document.getElementById("global-chat-messages");
    if (!box || !firebaseReady || !db || globalChatStarted) return;
    globalChatStarted = true;

    try {
      db.ref("global_chat").limitToLast(50).on("child_added", (snap) => {
        const msg = snap.val();
        if (!msg) return;
        const user = auth && auth.currentUser;
        const isMe = user && msg.senderId === user.uid;
        const row = document.createElement("div");
        row.style.cssText = `margin-bottom:6px;padding:5px 8px;border-radius:6px;background:${isMe ? "#153a4a" : "#22293d"};`;
        row.innerHTML = `<span style="color:#67e8f9;font-weight:bold;">${escapeHtml(msg.senderName || "ضيف")}:</span> <span>${escapeHtml(msg.text || "")}</span>`;
        box.appendChild(row);
        box.scrollTop = box.scrollHeight;
      });
    } catch (err) {
      console.error("Chat listener error:", err);
    }
  }

  function sendGlobalMessage() {
    const input = document.getElementById("global-chat-input");
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;

    ensureGuestUser()
      .then((user) => {
        const guestName = `ضيف ${user.uid.slice(0, 4)}`;
        return db.ref("global_chat").push({
          senderId: user.uid,
          senderName: guestName,
          text,
          time: Date.now()
        });
      })
      .then(() => {
        input.value = "";
      })
      .catch((e) => alert(e.message || "تعذر إرسال الرسالة"));
  }

  function generateCode() {
    return Math.random().toString(36).substring(2, 7).toUpperCase();
  }

  function listenToChallenge(code) {
    if (!firebaseReady || !db) return;
    if (challengeListenerRef) {
      challengeListenerRef.off();
      challengeListenerRef = null;
    }
    challengeListenerRef = db.ref(`challenges/${code}/players`);
    challengeListenerRef.on("value", (snap) => {
      const players = snap.val();
      const board = document.getElementById("challenge-board");
      if (!board) return;
      if (!players) {
        lastBoardHtml = "";
        board.innerHTML = "";
        return;
      }
      const sorted = Object.values(players).sort((a, b) => (b.score || 0) - (a.score || 0));
      const html = sorted
        .map(
          (p, i) =>
            `<div style="padding:4px 0;border-bottom:1px solid #2b3550;">${i === 0 ? "🏆 " : `${i + 1}. `}<b>${escapeHtml(p.name || "ضيف")}</b>: ${p.score || 0}</div>`
        )
        .join("");
      if (html !== lastBoardHtml) {
        lastBoardHtml = html;
        board.innerHTML = html;
      }
    });
  }

  function createChallenge() {
    ensureGuestUser()
      .then((user) => {
        const code = generateCode();
        const name = `ضيف ${user.uid.slice(0, 4)}`;
        return db.ref(`challenges/${code}/players/${user.uid}`).set({ name, score: 0 }).then(() => code);
      })
      .then((code) => {
        currentChallengeId = code;
        const input = document.getElementById("challenge-input");
        const status = document.getElementById("challenge-status");
        if (input) input.value = code;
        if (status) status.innerText = `كود التحدي: ${code}`;
        listenToChallenge(code);
      })
      .catch((e) => alert(e.message || "تعذر إنشاء التحدي"));
  }

  function joinChallenge() {
    const input = document.getElementById("challenge-input");
    if (!input) return;
    const code = input.value.trim().toUpperCase();
    if (!code) return alert("اكتب الكود الأول");

    ensureGuestUser()
      .then((user) => {
        const name = `ضيف ${user.uid.slice(0, 4)}`;
        return db.ref(`challenges/${code}`).once("value").then((snap) => {
          if (!snap.exists()) {
            alert("الكود مش موجود!");
            return;
          }
          currentChallengeId = code;
          return db.ref(`challenges/${code}/players/${user.uid}`).update({ name }).then(() => {
            const status = document.getElementById("challenge-status");
            if (status) status.innerText = `منضم للتحدي: ${code}`;
            listenToChallenge(code);
          });
        });
      })
      .catch((e) => alert(e.message || "تعذر الدخول للتحدي"));
  }

  function submitChallengeScore(newScore) {
    const cleanScore = Math.max(0, Math.floor(Number(newScore) || 0));
    if (!firebaseReady || !db || !auth || !currentChallengeId || cleanScore <= 0) return;
    const user = auth.currentUser;
    if (!user) return;
    const ref = db.ref(`challenges/${currentChallengeId}/players/${user.uid}`);
    ref.once("value").then((snap) => {
      const oldScore = (snap.val() && snap.val().score) || 0;
      if (cleanScore > oldScore) {
        ref.update({ name: `ضيف ${user.uid.slice(0, 4)}`, score: cleanScore });
      }
    }).catch(() => {});
  }

  function startVoiceInput(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      input.focus();
      return;
    }
    const rec = new SR();
    rec.lang = "ar-EG";
    rec.interimResults = false;
    rec.onresult = (e) => {
      const t = e.results[0][0].transcript;
      input.value = input.value ? `${input.value} ${t}` : t;
      input.focus();
    };
    rec.onerror = () => input.focus();
    rec.start();
  }

  if (firebaseReady && auth) {
    auth.onAuthStateChanged((user) => {
      const label = document.getElementById("user-label");
      if (label) {
        label.textContent = user ? `ضيف | ${user.uid.slice(0, 6)}` : "ضيف";
      }
      if (user) listenToGlobalChat();
    });
    ensureGuestUser().catch((e) => {
      console.error(e);
      setStatus("تعذر دخول الضيف — فعّل Anonymous في Firebase Authentication", "#f87171");
    });
  }

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas ? canvas.getContext("2d") : null;
  const LANES = 3;
  const laneWidth = canvas ? canvas.width / LANES : 120;
  const groundY = canvas ? canvas.height - 55 : 305;

  function drawRoundedRect(x, y, w, h, r) {
    if (!ctx) return;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  const subway = {
    state: "ready", lane: 1, playerX: laneWidth * 1.5, playerY: groundY,
    vy: 0, isJumping: false, gravity: 2100, jumpForce: -720,
    obstacles: [], spawnTimer: 0.5, speed: 245, score: 0,
    best: Number(localStorage.getItem("best_subway") || 0),
    reset() {
      this.lane = 1; this.playerX = laneWidth * 1.5; this.playerY = groundY;
      this.vy = 0; this.isJumping = false; this.obstacles = [];
      this.spawnTimer = 0.5; this.speed = 245; this.score = 0; this.state = "playing";
    },
    moveLane(dir) {
      if (this.state !== "playing") { this.reset(); return; }
      this.lane = Math.max(0, Math.min(LANES - 1, this.lane + dir));
    },
    jump() {
      if (this.state !== "playing") { this.reset(); return; }
      if (!this.isJumping) { this.vy = this.jumpForce; this.isJumping = true; }
    },
    update(dt) {
      const targetX = this.lane * laneWidth + laneWidth / 2;
      this.playerX += (targetX - this.playerX) * Math.min(1, dt * 18);
      if (this.state !== "playing") return;
      this.speed = Math.min(550, this.speed + dt * 9);
      this.score += dt * 25;
      if (this.isJumping) {
        this.playerY += this.vy * dt;
        this.vy += this.gravity * dt;
        if (this.playerY >= groundY) { this.playerY = groundY; this.vy = 0; this.isJumping = false; }
      }
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const obsLane = Math.floor(Math.random() * LANES);
        const tall = Math.random() < 0.45;
        this.obstacles.push({ lane: obsLane, w: laneWidth * 0.52, h: tall ? 46 : 28, y: -50, color: tall ? "#ef4444" : "#f59e0b" });
        this.spawnTimer = Math.max(0.52, 1.2 - (this.speed - 245) / 450);
      }
      const pw = 26, ph = 34;
      const pLeft = this.playerX - pw / 2, pRight = this.playerX + pw / 2;
      const pTop = this.playerY - ph, pBottom = this.playerY - (this.isJumping ? 8 : 0);
      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const o = this.obstacles[i];
        o.y += this.speed * dt;
        const cx = o.lane * laneWidth + laneWidth / 2;
        if (pRight > cx - o.w / 2 && pLeft < cx + o.w / 2 && pBottom > o.y && pTop < o.y + o.h) {
          this.state = "gameover";
          const finalScore = Math.floor(this.score);
          if (finalScore > this.best) { this.best = finalScore; localStorage.setItem("best_subway", String(this.best)); }
          submitChallengeScore(finalScore);
          break;
        }
        if (o.y > canvas.height + 40) this.obstacles.splice(i, 1);
      }
    },
    draw() {
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < LANES; i++) {
        ctx.fillStyle = i % 2 === 0 ? "#162033" : "#1b273d";
        ctx.fillRect(i * laneWidth, 0, laneWidth, canvas.height);
      }
      ctx.fillStyle = "#25334d";
      ctx.fillRect(0, groundY + 4, canvas.width, canvas.height - groundY);
      for (const o of this.obstacles) {
        const cx = o.lane * laneWidth + laneWidth / 2;
        ctx.fillStyle = o.color;
        drawRoundedRect(cx - o.w / 2, o.y, o.w, o.h, 6);
        ctx.fill();
      }
      ctx.fillStyle = "#00e5ff";
      drawRoundedRect(this.playerX - 13, this.playerY - 34, 26, 34, 7);
      ctx.fill();
      ctx.fillStyle = "#fff"; ctx.font = "bold 15px sans-serif"; ctx.textAlign = "right";
      ctx.fillText(`السكور: ${Math.floor(this.score)}`, canvas.width - 12, 24);
      ctx.textAlign = "left"; ctx.fillStyle = "#fde047"; ctx.font = "bold 13px sans-serif";
      ctx.fillText(`الأعلى: ${this.best}`, 12, 23);
      if (this.state !== "playing") {
        ctx.fillStyle = "rgba(11, 15, 26, 0.72)"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = "bold 20px sans-serif";
        ctx.fillText(this.state === "ready" ? "Subway Runner — اضغط للبدء" : "انتهت الجولة!", canvas.width / 2, canvas.height / 2 - 12);
        ctx.fillStyle = "#67e8f9"; ctx.font = "13px sans-serif";
        ctx.fillText(this.state === "ready" ? "اسحب يمين/يسار أو لفوق للقفز" : `سكورك: ${Math.floor(this.score)} — اضغط لإعادة اللعب`, canvas.width / 2, canvas.height / 2 + 14);
      }
    }
  };

  const meteor = {
    state: "ready", px: 180, py: 322, targetX: 180, rocks: [], timer: 0, speed: 220, score: 0,
    best: Number(localStorage.getItem("best_meteor") || 0),
    reset() { this.px = 180; this.targetX = 180; this.rocks = []; this.timer = 0.35; this.speed = 220; this.score = 0; this.state = "playing"; },
    setX(x) { if (this.state !== "playing") { this.reset(); return; } this.targetX = Math.max(20, Math.min((canvas ? canvas.width : 360) - 20, x)); },
    update(dt) {
      this.px += (this.targetX - this.px) * Math.min(1, dt * 16);
      if (this.state !== "playing") return;
      this.speed = Math.min(500, this.speed + dt * 8); this.score += dt * 22; this.timer -= dt;
      if (this.timer <= 0) {
        const r = 14 + Math.random() * 10;
        this.rocks.push({ x: r + Math.random() * (360 - r * 2), y: -r, r });
        this.timer = Math.max(0.28, 0.78 - (this.speed - 220) / 500);
      }
      for (let i = this.rocks.length - 1; i >= 0; i--) {
        const rock = this.rocks[i]; rock.y += this.speed * dt;
        if (Math.hypot(rock.x - this.px, rock.y - this.py) < rock.r + 14) {
          this.state = "gameover";
          const finalScore = Math.floor(this.score);
          if (finalScore > this.best) { this.best = finalScore; localStorage.setItem("best_meteor", String(this.best)); }
          submitChallengeScore(finalScore);
          break;
        }
        if (rock.y > 400) this.rocks.splice(i, 1);
      }
    },
    draw() {
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#0d1322"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (const rock of this.rocks) { ctx.fillStyle = "#f97316"; ctx.beginPath(); ctx.arc(rock.x, rock.y, rock.r, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = "#38bdf8"; ctx.beginPath();
      ctx.moveTo(this.px, this.py - 16); ctx.lineTo(this.px - 15, this.py + 14); ctx.lineTo(this.px + 15, this.py + 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.font = "bold 15px sans-serif"; ctx.textAlign = "right";
      ctx.fillText(`السكور: ${Math.floor(this.score)}`, canvas.width - 12, 24);
      ctx.textAlign = "left"; ctx.fillStyle = "#fde047"; ctx.font = "bold 13px sans-serif";
      ctx.fillText(`الأعلى: ${this.best}`, 12, 23);
      if (this.state !== "playing") {
        ctx.fillStyle = "rgba(11, 15, 26, 0.72)"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = "bold 20px sans-serif";
        ctx.fillText(this.state === "ready" ? "تفادي النيازك — اضغط للبدء" : "اصطدمت بنيزك!", canvas.width / 2, canvas.height / 2 - 12);
        ctx.fillStyle = "#67e8f9"; ctx.font = "13px sans-serif";
        ctx.fillText(this.state === "ready" ? "حرّك إصبعك أو الأسهم يمين/يسار" : `سكورك: ${Math.floor(this.score)} — اضغط لإعادة اللعب`, canvas.width / 2, canvas.height / 2 + 14);
      }
    }
  };

  const reflex = {
    state: "ready", target: { x: 180, y: 180, r: 26 }, timeLeft: 1.4, score: 0,
    best: Number(localStorage.getItem("best_reflex") || 0),
    newTarget() {
      this.target.x = 45 + Math.random() * 270;
      this.target.y = 65 + Math.random() * 255;
      this.target.r = Math.max(18, 28 - Math.floor(this.score / 50));
      this.timeLeft = Math.max(0.65, 1.35 - this.score / 600);
    },
    reset() { this.score = 0; this.state = "playing"; this.newTarget(); },
    tap(x, y) {
      if (this.state !== "playing") { this.reset(); return; }
      if (Math.hypot(x - this.target.x, y - this.target.y) <= this.target.r + 10) { this.score += 10; this.newTarget(); }
      else { this.finish(); }
    },
    finish() {
      this.state = "gameover";
      if (this.score > this.best) { this.best = this.score; localStorage.setItem("best_reflex", String(this.best)); }
      submitChallengeScore(this.score);
    },
    update(dt) {
      if (this.state !== "playing") return;
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) this.finish();
    },
    draw() {
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#121a2d"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (this.state === "playing") {
        ctx.fillStyle = "#22c55e"; ctx.beginPath(); ctx.arc(this.target.x, this.target.y, this.target.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = "#fff"; ctx.font = "bold 15px sans-serif"; ctx.textAlign = "right";
      ctx.fillText(`السكور: ${this.score}`, canvas.width - 12, 24);
      ctx.textAlign = "left"; ctx.fillStyle = "#fde047"; ctx.font = "bold 13px sans-serif";
      ctx.fillText(`الأعلى: ${this.best}`, 12, 23);
      if (this.state !== "playing") {
        ctx.fillStyle = "rgba(11, 15, 26, 0.72)"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = "bold 20px sans-serif";
        ctx.fillText(this.state === "ready" ? "سرعة اللمس — اضغط للبدء" : "انتهى الوقت!", canvas.width / 2, canvas.height / 2 - 12);
        ctx.fillStyle = "#67e8f9"; ctx.font = "13px sans-serif";
        ctx.fillText(this.state === "ready" ? "اضغط الدائرة الخضراء بسرعة قبل ما تروح" : `سكورك: ${this.score} — اضغط لإعادة اللعب`, canvas.width / 2, canvas.height / 2 + 14);
      }
    }
  };

  function getCanvasPos(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return { x: ((clientX - rect.left) / rect.width) * canvas.width, y: ((clientY - rect.top) / rect.height) * canvas.height };
  }

  document.querySelectorAll(".game-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const gameKey = btn.dataset.game;
      activeGame = gameKey;
      document.querySelectorAll(".game-tab").forEach((b) => b.classList.toggle("active", b === btn));
      if (gameKey === "subway") subway.state = "ready";
      else if (gameKey === "meteor") meteor.state = "ready";
      else if (gameKey === "reflex") reflex.state = "ready";
    });
  });

  document.getElementById("btn-guest")?.addEventListener("click", () => ensureGuestUser().catch((e) => alert(e.message)));
  document.getElementById("btn-logout")?.addEventListener("click", () => auth && auth.signOut().catch((e) => alert(e.message)));
  document.getElementById("btn-send")?.addEventListener("click", sendGlobalMessage);
  document.getElementById("btn-voice")?.addEventListener("click", () => startVoiceInput("global-chat-input"));
  document.getElementById("btn-create-challenge")?.addEventListener("click", createChallenge);
  document.getElementById("btn-join-challenge")?.addEventListener("click", joinChallenge);
  document.getElementById("global-chat-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") sendGlobalMessage();
  });

  window.addEventListener("keydown", (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (activeGame === "subway") {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") subway.moveLane(-1);
      else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") subway.moveLane(1);
      else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W" || e.key === " ") { e.preventDefault(); subway.jump(); }
    } else if (activeGame === "meteor") {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") meteor.setX(meteor.targetX - 36);
      else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") meteor.setX(meteor.targetX + 36);
    }
  });

  if (canvas) {
    let touchStartX = null, touchStartY = null;
    let lastTouchAt = 0;
        canvas.addEventListener("touchstart", (e) => {
      lastTouchAt = Date.now();
      const t = e.touches[0];
      touchStartX = t.clientX; touchStartY = t.clientY;
      const pos = getCanvasPos(t.clientX, t.clientY);
      if (activeGame === "meteor") meteor.setX(pos.x);
      else if (activeGame === "reflex") reflex.tap(pos.x, pos.y);
    }, { passive: true });
    canvas.addEventListener("touchmove", (e) => {
      if (activeGame !== "meteor") return;
      const t = e.touches[0];
      meteor.setX(getCanvasPos(t.clientX, t.clientY).x);
    }, { passive: true });
    canvas.addEventListener("touchend", (e) => {
      if (activeGame !== "subway" || touchStartX === null || touchStartY === null) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStartX, dy = t.clientY - touchStartY;
      touchStartX = null; touchStartY = null;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 24) subway.moveLane(dx > 0 ? 1 : -1);
      else subway.jump();
    }, { passive: true });
    canvas.addEventListener("click", (e) => {
      if (Date.now() - lastTouchAt < 700) return;
      const pos = getCanvasPos(e.clientX, e.clientY);
      if (activeGame === "subway") subway.jump();
      else if (activeGame === "meteor") meteor.setX(pos.x);
      else if (activeGame === "reflex") reflex.tap(pos.x, pos.y);
    });
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    if (activeGame === "subway") { subway.update(dt); subway.draw(); }
    else if (activeGame === "meteor") { meteor.update(dt); meteor.draw(); }
    else if (activeGame === "reflex") { reflex.update(dt); reflex.draw(); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();

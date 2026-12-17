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

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.database();

let currentChallengeId = null;
let globalChatStarted = false;

auth.onAuthStateChanged((user) => {
  const label = document.getElementById("user-label");
  if (label) {
    label.textContent = user ? `ضيف | ${user.uid.slice(0, 6)}` : "غير مسجل";
  }
  listenToGlobalChat();
});

function ensureGuestUser() {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  return auth.signInAnonymously().then((cred) => cred.user);
}

function loginGuest() {
  ensureGuestUser().catch((e) => alert(e.message));
}

function logoutUser() {
  auth.signOut().catch((e) => alert(e.message));
}

// --- الدردشة العالمية لكل اللاعبين ---
function listenToGlobalChat() {
  const box = document.getElementById("global-chat-messages");
  if (!box || globalChatStarted) return;
  globalChatStarted = true;

  db.ref("global_chat").limitToLast(50).on("child_added", (snap) => {
    const msg = snap.val();
    if (!msg) return;
    const user = auth.currentUser;
    const isMe = user && msg.senderId === user.uid;
    const row = document.createElement("div");
    row.style.cssText = `margin-bottom:6px;padding:5px 8px;border-radius:6px;background:${isMe ? "#1b3b48" : "#26263a"};`;
    row.innerHTML = `<span style="color:#80deea;font-weight:bold;">${escapeHtml(msg.senderName || "ضيف")}:</span> <span>${escapeHtml(msg.text || "")}</span>`;
    box.appendChild(row);
    box.scrollTop = box.scrollHeight;
  });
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
    .catch((e) => alert(e.message));
}

// --- تحدي الأصدقاء بالـ ID ---
function generateCode() {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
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
    .catch((e) => alert(e.message));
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
    .catch((e) => alert(e.message));
}

let lastBoardHtml = "";

function listenToChallenge(code) {
  db.ref(`challenges/${code}/players`).on("value", (snap) => {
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
          `<div style="padding:4px 0;border-bottom:1px solid #333;">${i === 0 ? "🏆 " : `${i + 1}. `}<b>${escapeHtml(p.name || "ضيف")}</b>: ${p.score || 0}</div>`
      )
      .join("");
    if (html !== lastBoardHtml) {
      lastBoardHtml = html;
      board.innerHTML = html;
    }
  });
}

function submitChallengeScore(newScore) {
  if (!currentChallengeId) return;
  const user = auth.currentUser;
  if (!user) return;
  const ref = db.ref(`challenges/${currentChallengeId}/players/${user.uid}`);
  ref.once("value").then((snap) => {
    const oldScore = (snap.val() && snap.val().score) || 0;
    if (newScore > oldScore) {
      ref.update({ name: `ضيف ${user.uid.slice(0, 4)}`, score: newScore });
    }
  });
}

function finishRoundDemo() {
  submitChallengeScore(150);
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

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// --- لعبة Subway Runner داخل الـ Canvas (سلسة بدون تهنيج) ---
(function initSubwayRunner() {
  const canvas = document.getElementById("gameCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const LANES = 3;
  const laneWidth = canvas.width / LANES;
  const groundY = canvas.height - 55;

  let state = "ready";
  let lane = 1;
  let playerX = lane * laneWidth + laneWidth / 2;
  let playerY = groundY;
  let vy = 0;
  let isJumping = false;

  const gravity = 2100;
  const jumpForce = -720;

  let obstacles = [];
  let spawnTimer = 0;
  let speed = 240;
  let score = 0;
  let bestScore = Number(localStorage.getItem("subway_best") || 0);
  let lastTime = performance.now();

  function resetGame() {
    lane = 1;
    playerX = lane * laneWidth + laneWidth / 2;
    playerY = groundY;
    vy = 0;
    isJumping = false;
    obstacles = [];
    spawnTimer = 0.6;
    speed = 240;
    score = 0;
    state = "playing";
  }

  function moveLane(dir) {
    if (state === "ready") resetGame();
    if (state !== "playing") return;
    lane = Math.max(0, Math.min(LANES - 1, lane + dir));
  }

  function jump() {
    if (state === "ready" || state === "gameover") {
      resetGame();
      return;
    }
    if (!isJumping) {
      vy = jumpForce;
      isJumping = true;
    }
  }

  window.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") moveLane(-1);
    else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") moveLane(1);
    else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W" || e.key === " ") {
      e.preventDefault();
      jump();
    }
  });

  let touchStartX = null;
  let touchStartY = null;

  canvas.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    touchStartX = t.clientX;
    touchStartY = t.clientY;
  }, { passive: true });

  canvas.addEventListener("touchend", (e) => {
    if (touchStartX === null || touchStartY === null) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    touchStartX = null;
    touchStartY = null;

    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 24) {
      moveLane(dx > 0 ? 1 : -1);
    } else if (dy < -24 || state !== "playing") {
      jump();
    } else {
      jump();
    }
  }, { passive: true });

  function spawnObstacle() {
    const obsLane = Math.floor(Math.random() * LANES);
    const isTall = Math.random() < 0.45;
    obstacles.push({
      lane: obsLane,
      w: laneWidth * 0.52,
      h: isTall ? 46 : 28,
      y: -50,
      color: isTall ? "#ef4444" : "#f59e0b"
    });
  }

  function update(dt) {
    const targetX = lane * laneWidth + laneWidth / 2;
    playerX += (targetX - playerX) * Math.min(1, dt * 18);

    if (state !== "playing") return;

    speed = Math.min(540, speed + dt * 8);
    score += dt * 25;

    if (isJumping) {
      playerY += vy * dt;
      vy += gravity * dt;
      if (playerY >= groundY) {
        playerY = groundY;
        vy = 0;
        isJumping = false;
      }
    }

    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnObstacle();
      spawnTimer = Math.max(0.55, 1.25 - (speed - 240) / 450);
    }

    const playerW = 26;
    const playerH = 34;
    const pLeft = playerX - playerW / 2;
    const pRight = playerX + playerW / 2;
    const pTop = playerY - playerH;
    const pBottom = playerY - (isJumping ? 8 : 0);

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      o.y += speed * dt;

      const oCenterX = o.lane * laneWidth + laneWidth / 2;
      const oLeft = oCenterX - o.w / 2;
      const oRight = oCenterX + o.w / 2;
      const oTop = o.y;
      const oBottom = o.y + o.h;

      const hit =
        pRight > oLeft &&
        pLeft < oRight &&
        pBottom > oTop &&
        pTop < oBottom;

      if (hit) {
        state = "gameover";
        const finalScore = Math.floor(score);
        if (finalScore > bestScore) {
          bestScore = finalScore;
          localStorage.setItem("subway_best", String(bestScore));
        }
        submitChallengeScore(finalScore);
        break;
      }

      if (o.y > canvas.height + 40) {
        obstacles.splice(i, 1);
      }
    }
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < LANES; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#162033" : "#1b273d";
      ctx.fillRect(i * laneWidth, 0, laneWidth, canvas.height);

      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(i * laneWidth, 0);
      ctx.lineTo(i * laneWidth, canvas.height);
      ctx.stroke();
    }

    ctx.fillStyle = "#25334d";
    ctx.fillRect(0, groundY + 4, canvas.width, canvas.height - groundY);

    for (const o of obstacles) {
      const cx = o.lane * laneWidth + laneWidth / 2;
      ctx.fillStyle = o.color;
      drawRoundedRect(cx - o.w / 2, o.y, o.w, o.h, 6);
      ctx.fill();
    }

    const jumpScale = isJumping ? 1.12 : 1;
    const pw = 26 * jumpScale;
    const ph = 34 * jumpScale;
    ctx.fillStyle = "#00e5ff";
    drawRoundedRect(playerX - pw / 2, playerY - ph, pw, ph, 7);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 16px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`السكور: ${Math.floor(score)}`, canvas.width - 12, 26);

    ctx.textAlign = "left";
    ctx.fillStyle = "#ffd54f";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(`الأعلى: ${bestScore}`, 12, 24);

    if (state !== "playing") {
      ctx.fillStyle = "rgba(11, 15, 26, 0.72)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.font = "bold 22px sans-serif";
      ctx.fillText(
        state === "ready" ? "اضغط أو اسحب للبدء" : "انتهت الجولة!",
        canvas.width / 2,
        canvas.height / 2 - 14
      );

      ctx.font = "14px sans-serif";
      ctx.fillStyle = "#80deea";
      ctx.fillText(
        state === "ready"
          ? "يمين / يسار للتبديل • لفوق للقفز"
          : `سكورك: ${Math.floor(score)} — اضغط لإعادة اللعب`,
        canvas.width / 2,
        canvas.height / 2 + 16
      );
    }
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();

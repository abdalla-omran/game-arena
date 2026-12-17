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

// --- الدردشة العالمية ---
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
      document.getElementById("challenge-input").value = code;
      document.getElementById("challenge-status").innerText = `كود التحدي: ${code}`;
      listenToChallenge(code);
    })
    .catch((e) => alert(e.message));
}

function joinChallenge() {
  const code = document.getElementById("challenge-input").value.trim().toUpperCase();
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
          document.getElementById("challenge-status").innerText = `منضم للتحدي: ${code}`;
          listenToChallenge(code);
        });
      });
    })
    .catch((e) => alert(e.message));
}

function listenToChallenge(code) {
  db.ref(`challenges/${code}/players`).on("value", (snap) => {
    const players = snap.val();
    const board = document.getElementById("challenge-board");
    if (!players) return (board.innerHTML = "");
    const sorted = Object.values(players).sort((a, b) => (b.score || 0) - (a.score || 0));
    board.innerHTML = sorted
      .map(
        (p, i) =>
          `<div style="padding:4px 0;border-bottom:1px solid #333;">${i === 0 ? "🏆 " : `${i + 1}. `}<b>${escapeHtml(p.name || "ضيف")}</b>: ${p.score || 0}</div>`
      )
      .join("");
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

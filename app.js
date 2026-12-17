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
let chatRef = null;

auth.onAuthStateChanged((user) => {
  const label = document.getElementById("user-label");
  if (!label) return;
  if (user) {
    const name = user.displayName || "لاعب ضيف";
    label.textContent = `${name} | ID: ${user.uid.slice(0, 6)}`;
  } else {
    label.textContent = "غير مسجل";
  }
});

function loginGoogle() {
  const provider = new firebase.auth.GoogleAuthProvider();
  auth.signInWithPopup(provider).catch((err) => alert(err.message));
}

function loginGuest() {
  auth.signInAnonymously().catch((err) => alert(err.message));
}

function logoutUser() {
  auth.signOut().catch((err) => alert(err.message));
}

function generateCode() {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

function createChallenge() {
  const user = auth.currentUser;
  if (!user) return alert("سجل دخول الأول!");
  const code = generateCode();
  const name = user.displayName || "لاعب ضيف";

  db.ref(`challenges/${code}/players/${user.uid}`).set({ name, score: 0 }).then(() => {
    currentChallengeId = code;
    document.getElementById("challenge-input").value = code;
    document.getElementById("challenge-status").innerText = `كود التحدي: ${code}`;
    listenToChallenge(code);
    listenToChallengeChat(code);
  });
}

function joinChallenge() {
  const user = auth.currentUser;
  if (!user) return alert("سجل دخول الأول!");
  const code = document.getElementById("challenge-input").value.trim().toUpperCase();
  if (!code) return alert("اكتب الكود الأول");
  const name = user.displayName || "لاعب ضيف";

  db.ref(`challenges/${code}`).once("value").then((snap) => {
    if (!snap.exists()) return alert("الكود مش موجود!");
    currentChallengeId = code;
    db.ref(`challenges/${code}/players/${user.uid}`).update({ name });
    document.getElementById("challenge-status").innerText = `منضم للتحدي: ${code}`;
    listenToChallenge(code);
    listenToChallengeChat(code);
  });
}

function listenToChallenge(code) {
  db.ref(`challenges/${code}/players`).on("value", (snap) => {
    const players = snap.val();
    const board = document.getElementById("challenge-board");
    if (!players) return (board.innerHTML = "");
    const sorted = Object.values(players).sort((a, b) => (b.score || 0) - (a.score || 0));
    board.innerHTML = sorted.map((p, i) =>
      `<div style="padding:4px 0;border-bottom:1px solid #333;">${i === 0 ? "🏆 " : `${i + 1}. `}<b>${escapeHtml(p.name || "لاعب")}</b>: ${p.score || 0}</div>`
    ).join("");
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
      ref.update({ name: user.displayName || "لاعب ضيف", score: newScore });
    }
  });
}

function finishRoundDemo() {
  submitChallengeScore(150);
}

function listenToChallengeChat(code) {
  const box = document.getElementById("chat-messages");
  if (!box) return;
  if (chatRef) chatRef.off();
  chatRef = db.ref(`challenges/${code}/chat`).limitToLast(40);
  box.innerHTML = "";
  chatRef.on("child_added", (snap) => {
    const msg = snap.val();
    if (!msg) return;
    const user = auth.currentUser;
    const isMe = user && msg.senderId === user.uid;
    const line = document.createElement("div");
    line.style.cssText = `margin-bottom:6px;padding:5px 8px;border-radius:6px;background:${isMe ? "#1b3b48" : "#26263a"};`;
    line.innerHTML = `<span style="color:#80deea;font-weight:bold;">${escapeHtml(msg.senderName || "لاعب")}:</span> <span>${escapeHtml(msg.text || "")}</span>`;
    box.appendChild(line);
    box.scrollTop = box.scrollHeight;
  });
}

function sendChallengeMessage() {
  if (!currentChallengeId) return alert("ادخل أو أنشئ تحدي الأول!");
  const user = auth.currentUser;
  if (!user) return alert("سجل دخول الأول!");
  const input = document.getElementById("chat-input");
  const text = input.value.trim();
  if (!text) return;

  db.ref(`challenges/${currentChallengeId}/chat`).push({
    senderId: user.uid,
    senderName: user.displayName || "لاعب ضيف",
    text,
    time: Date.now()
  }).then(() => { input.value = ""; });
}

function startVoiceChatInput() {
  const input = document.getElementById("chat-input");
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { input.focus(); return; }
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
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

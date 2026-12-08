import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, where, writeBatch, serverTimestamp, Timestamp, arrayUnion, arrayRemove,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const root = document.getElementById("app");

let me = null;
let cleanups = [];
function cleanup() {
  cleanups.forEach((fn) => { try { fn(); } catch { /* yoksay */ } });
  cleanups = [];
}

/* ---------------- Küçük DOM yardımcıları ----------------
   Kullanıcıdan gelen hiçbir şey innerHTML'e girmez; hepsi metin düğümü olur. */
function el(tag, props, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "value" || k === "checked" || k === "disabled") node[k] = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  add(node, kids);
  return node;
}
function add(node, kids) {
  for (const kid of [kids].flat(Infinity)) {
    if (kid == null || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
}
function mount(node, ...kids) { node.replaceChildren(); add(node, kids); }

function toast(msg, bad) {
  const t = el("div", { class: "toast" + (bad ? " bad" : ""), role: "status" }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 3800);
}
// where: hatanın hangi adımda olduğu (ör. "Odaya katılırken"); sorunu bulmayı kolaylaştırır.
function fail(e, where) {
  console.error(where || "", e);
  const prefix = where ? where + ": " : "";
  toast(prefix + (e?.code === "permission-denied"
    ? "Bunun için iznin yok. (permission-denied)"
    : "Bir şeyler ters gitti: " + (e?.code || e?.message || e)), true);
}

/* ---------------- Zaman ---------------- */
const fmtDate = (d) => d.toLocaleString("tr-TR", {
  day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
});
function countdownText(ms) {
  if (ms <= 0) return "Açıldı!";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return `${d} gün ${h} sa ${m} dk ${s % 60} sn`;
}
const millis = (ts) => (ts && ts.toMillis ? ts.toMillis() : Date.now());

/* ---------------- Fotoğraf: tarayıcıda küçültüp metin olarak saklıyoruz ----------------
   Firebase Storage artık ücretli plan istediği için fotoğrafı JPEG'e çevirip
   (≈ en fazla 650 KB) notun içine koyuyoruz. Böylece Spark (ücretsiz) plan yeterli. */
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}
async function compressImage(file) {
  const img = await loadImage(file);
  for (const max of [1200, 900, 700]) {
    for (const quality of [0.82, 0.7, 0.6]) {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL("image/jpeg", quality);
      if (data.length < 650000) return data;
    }
  }
  throw new Error("Fotoğraf çok büyük");
}
const safePhoto = (p) => typeof p === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(p);

/* ---------------- Ağaç: çizim, sahne ve hazır süsler ---------------- */
const TREE_SVG = `<svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
<ellipse cx="200" cy="472" rx="215" ry="42" fill="#eef3ff"/>
<rect x="182" y="395" width="36" height="64" rx="4" fill="#7a4b2a"/>
<polygon points="62,412 338,412 200,232" fill="#2a8253"/>
<polygon points="88,318 312,318 200,150" fill="#309560"/>
<polygon points="120,222 280,222 200,72" fill="#38a86c"/>
</svg>`;

const SVG_HEAD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">';
const ball = (c, extra = "") => `${SVG_HEAD}<circle cx="50" cy="9" r="5" fill="none" stroke="#c9b26b" stroke-width="3"/><rect x="40" y="13" width="20" height="11" rx="3" fill="#d9c27a"/><circle cx="50" cy="60" r="36" fill="${c}"/>${extra}<ellipse cx="37" cy="46" rx="8" ry="12" fill="#fff" opacity=".4"/></svg>`;
const stripe = '<rect x="15" y="55" width="70" height="9" fill="#fff" opacity=".75"/>';
const STICKERS = {
  "ball-red": { svg: ball("#e2384d") },
  "ball-gold": { svg: ball("#f2b33d") },
  "ball-blue": { svg: ball("#3b82f6") },
  "ball-purple": { svg: ball("#8b5cf6") },
  "ball-pink": { svg: ball("#ff8fb1") },
  "ball-green": { svg: ball("#22a36a") },
  "stripe-red": { svg: ball("#e2384d", stripe) },
  "stripe-blue": { svg: ball("#3b82f6", stripe) },
  star: { svg: `${SVG_HEAD}<polygon points="50,5 61,38 96,38 68,59 79,93 50,72 21,93 32,59 4,38 39,38" fill="#ffd54f" stroke="#e0a800" stroke-width="3" stroke-linejoin="round"/></svg>` },
  gift: { svg: `${SVG_HEAD}<rect x="15" y="40" width="70" height="52" rx="4" fill="#e2384d"/><rect x="10" y="28" width="80" height="16" rx="4" fill="#c42a3e"/><rect x="44" y="28" width="12" height="64" fill="#ffd54f"/><path d="M50 28 C35 6 18 18 38 28 M50 28 C65 6 82 18 62 28" stroke="#ffd54f" stroke-width="6" fill="none"/></svg>` },
  heart: { svg: `${SVG_HEAD}<path d="M50 88 C10 60 5 30 28 18 C40 12 50 22 50 30 C50 22 60 12 72 18 C95 30 90 60 50 88Z" fill="#ff5c8a"/></svg>` },
  snow: { svg: `${SVG_HEAD}<g stroke="#e6f2ff" stroke-width="6" stroke-linecap="round" fill="none"><path d="M50 8V92M14 29L86 71M14 71L86 29"/><path d="M40 14L50 24L60 14M40 86L50 76L60 86"/></g></svg>` },
  cane: { svg: `${SVG_HEAD}<path d="M62 94V36a18 18 0 0 0-36 0" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round"/><path d="M62 94V36a18 18 0 0 0-36 0" fill="none" stroke="#e2384d" stroke-width="14" stroke-dasharray="9 9"/></svg>` },
  "e-bow": { emoji: "🎀" }, "e-bell": { emoji: "🔔" }, "e-sock": { emoji: "🧦" }, "e-snowman": { emoji: "☃️" },
  "e-deer": { emoji: "🦌" }, "e-cookie": { emoji: "🍪" }, "e-candle": { emoji: "🕯️" }, "e-sparkle": { emoji: "✨" },
  "e-cat": { emoji: "🐱" }, "e-onigiri": { emoji: "🍙" }, "e-sakura": { emoji: "🌸" }, "e-heart": { emoji: "💖" },
  "e-moon": { emoji: "🌙" }, "e-gift": { emoji: "🎁" }, "e-star": { emoji: "🌟" }, "e-ramen": { emoji: "🍜" },
};
const svgUrl = (s) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
const safeOrnImg = (p) => typeof p === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(p);
const round2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function trimCanvas(c) {
  const { width: w, height: h } = c;
  const d = c.getContext("2d").getImageData(0, 0, w, h).data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  minX = Math.max(0, minX - 4); minY = Math.max(0, minY - 4);
  maxX = Math.min(w - 1, maxX + 4); maxY = Math.min(h - 1, maxY + 4);
  const out = document.createElement("canvas");
  out.width = maxX - minX + 1; out.height = maxY - minY + 1;
  out.getContext("2d").drawImage(c, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}
function fitCanvas(src, max) {
  const s = Math.min(1, max / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(src.width * s));
  c.height = Math.max(1, Math.round(src.height * s));
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return c;
}
// Resim süsü: küçült, istenirse yuvarlak kes. Saydamlığı korumak için PNG.
async function imageOrnament(file, roundCut) {
  const img = await loadImage(file);
  let src = img;
  if (roundCut) {
    const side = Math.min(img.width, img.height);
    const c = document.createElement("canvas");
    c.width = c.height = side;
    const ctx = c.getContext("2d");
    ctx.beginPath(); ctx.arc(side / 2, side / 2, side / 2, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, side, side);
    src = c;
  }
  const keepAlpha = roundCut || /png|gif|webp|svg/.test(file.type);
  for (const max of [360, 280, 200, 150]) {
    const c = fitCanvas(src, max);
    const url = keepAlpha ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.85);
    if (url.length < 280000) return url;
  }
  throw new Error("Resim çok büyük");
}
function toLocalInput(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* ---------------- Yönlendirme ---------------- */
onAuthStateChanged(auth, (u) => { me = u; route(); });
window.addEventListener("hashchange", route);

function route() {
  cleanup();
  if (!me) return renderLogin();
  const m = location.hash.match(/^#\/oda\/([A-Za-z0-9]+)/);
  if (m) return renderRoom(m[1]);
  renderHome();
}

function topbar() {
  return el("header", { class: "topbar no-print" },
    el("a", { href: "#/", class: "logo" }, "📒 Yıllık"),
    el("div", { class: "me" },
      me.photoURL ? el("img", { src: me.photoURL, alt: "", class: "avatar", referrerpolicy: "no-referrer" }) : null,
      el("span", { class: "me-name" }, me.displayName || "Sen"),
      el("button", { class: "link", onclick: () => signOut(auth) }, "Çıkış")));
}

function memberProfile() {
  const name = (me.displayName || (me.email ? me.email.split("@")[0] : "") || "İsimsiz").trim().slice(0, 80) || "İsimsiz";
  const photo = me.photoURL || "";
  return {
    name,
    photoURL: photo.startsWith("https://") && photo.length <= 1000 ? photo : "",
    joinedAt: serverTimestamp(),
  };
}

/* ---------------- Giriş ---------------- */
// Instagram, Facebook, TikTok, LinkedIn gibi uygulamaların içindeki tarayıcılar
// Google girişini çoğu zaman engeller.
function inAppBrowser() {
  const ua = navigator.userAgent || "";
  return /Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok|musical_ly|BytedanceWebview|LinkedInApp|Snapchat|; wv\)/i.test(ua);
}

function renderLogin() {
  const invited = /^#\/oda\//.test(location.hash);
  const inApp = inAppBrowser();
  mount(root, el("main", { class: "login" },
    el("div", { class: "cover-card" },
      el("p", { class: "kicker" }, "HSD Cerrahpaşa · 2026"),
      el("h1", { class: "cover-title" }, "Yıllık"),
      el("p", { class: "lead" }, invited
        ? "Bir yıllık odasına davet edildin! Katılmak için giriş yap."
        : "Arkadaşlarınla bir oda kur, birbirinize not yazın, yılın ödüllerini oylayın. Hepsi yılbaşı gecesi açılsın."),
      inApp ? el("div", { class: "warn" },
        el("strong", {}, "Uygulamanın içinden açtın gibi görünüyor."),
        el("p", {}, "Google girişi burada çalışmayabilir. Sağ üstteki ⋯ menüsünden “Tarayıcıda aç” (Chrome/Safari) seçeneğine bas ya da linki kopyalayıp tarayıcına yapıştır."),
        el("button", { class: "btn ghost sm", onclick: copyLink }, "Linki kopyala")) : null,
      el("button", { class: "btn big", onclick: login }, "Google ile giriş yap"),
      el("p", { class: "privacy" },
        "Notların sadece yazdığın kişiye, o da açılışta görünür. Site yöneticileri teknik olarak veritabanına erişebilir, o yüzden hassas bilgi paylaşma."))));
}
async function copyLink() {
  try { await navigator.clipboard.writeText(location.href); toast("Link kopyalandı, tarayıcına yapıştır."); }
  catch { window.prompt("Bu linki kopyala:", location.href); }
}
const LOGIN_ERRORS = {
  "auth/popup-blocked": "Giriş penceresi engellendi. Tarayıcının açılır pencerelere izin vermesini sağla ya da Chrome/Safari'de aç.",
  "auth/operation-not-supported-in-this-environment": "Bu tarayıcıda Google girişi desteklenmiyor. Linki Chrome ya da Safari'de aç.",
  "auth/web-storage-unsupported": "Tarayıcın çerezleri engelliyor. Gizli sekme dışında, normal bir Chrome/Safari penceresinde dene.",
  "auth/network-request-failed": "İnternet bağlantısı kurulamadı. Bağlantını kontrol edip tekrar dene.",
  "auth/unauthorized-domain": "Bu adresten giriş yapılamıyor. Resmi linki kullan: yillik-2026-b842f.web.app",
  "auth/internal-error": "Google girişi şu an tamamlanamadı. Linki Chrome ya da Safari'de açıp tekrar dene.",
};
async function login() {
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) {
    if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
    console.error(e);
    toast(LOGIN_ERRORS[e.code] || "Giriş yapılamadı (" + (e.code || "bilinmeyen hata") + "). Chrome ya da Safari'de tekrar dene.", true);
  }
}

/* ---------------- Ana sayfa: odalarım + yeni oda ---------------- */
function renderHome() {
  const list = el("div", { class: "rooms" }, el("p", { class: "muted" }, "Yükleniyor…"));
  const nameIn = el("input", { placeholder: "Örn: Sınıf 2026, HSD Ekibi, Ev Arkadaşları…", maxlength: "60", required: true });
  const dateIn = el("input", { type: "datetime-local", value: "2027-01-01T00:00", required: true });
  const form = el("form", {
    class: "card",
    onsubmit: (e) => { e.preventDefault(); createRoom(nameIn.value.trim(), dateIn.value, form); },
  },
  el("h2", {}, "Yeni oda oluştur"),
  el("label", {}, "Oda adı", nameIn),
  el("label", {}, "Açılış zamanı", dateIn),
  el("p", { class: "hint" }, "Notlar ve oylama sonuçları bu anda açılır."),
  el("button", { class: "btn" }, "Odayı oluştur"));

  mount(root, topbar(), el("main", { class: "wrap grid2" },
    el("section", {}, el("h2", {}, "Odaların"), list), form));

  const q = query(collection(db, "rooms"), where("members", "array-contains", me.uid));
  cleanups.push(onSnapshot(q, (snap) => {
    const rooms = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
    if (!rooms.length) {
      return mount(list, el("p", { class: "muted" },
        "Henüz bir odan yok. Yandan bir tane kur ya da arkadaşından davet linki iste."));
    }
    mount(list, rooms.map((r) => el("a", { class: "room-card", href: "#/oda/" + r.id },
      el("strong", {}, r.name),
      el("span", { class: "muted small" }, `${r.members.length} kişi · ${fmtDate(r.revealAt.toDate())} açılır`),
      r.ownerUid === me.uid ? el("span", { class: "badge" }, "kurucu") : null)));
  }, (e) => fail(e, "Odaların yüklenirken")));
}

async function createRoom(name, dateStr, form) {
  if (!name) return;
  const date = new Date(dateStr);
  if (isNaN(date)) return toast("Geçerli bir tarih seç.", true);
  const btn = form.querySelector("button");
  btn.disabled = true;
  try {
    const ref = doc(collection(db, "rooms"));
    const b = writeBatch(db);
    b.set(ref, {
      name, ownerUid: me.uid, members: [me.uid],
      revealAt: Timestamp.fromDate(date), createdAt: serverTimestamp(),
    });
    b.set(doc(db, "rooms", ref.id, "members", me.uid), memberProfile());
    await b.commit();
    location.hash = "#/oda/" + ref.id;
  } catch (e) { fail(e); btn.disabled = false; }
}

/* ---------------- Oda ---------------- */
async function renderRoom(roomId) {
  mount(root, topbar(), el("main", { class: "wrap" }, el("p", { class: "muted" }, "Oda yükleniyor…")));
  let snap;
  try { snap = await getDoc(doc(db, "rooms", roomId)); } catch (e) { return fail(e, "Oda açılırken"); }
  if (!location.hash.includes(roomId)) return; // bu arada başka sayfaya geçildi
  if (!snap.exists()) {
    return mount(root, topbar(), el("main", { class: "wrap" }, el("div", { class: "card center" },
      el("h2", {}, "Oda bulunamadı"),
      el("p", {}, "Link yanlış olabilir ya da oda silinmiş."),
      el("a", { href: "#/", class: "btn" }, "Ana sayfa"))));
  }
  const data = snap.data();
  if (!data.members.includes(me.uid)) return renderJoin(roomId, data);
  roomView(roomId, data);
}

function renderJoin(roomId, data) {
  const btn = el("button", { class: "btn big" }, "Odaya katıl");
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    // 1) Odaya katıl. 2) Profili (isim + fotoğraf) kaydet. İkisi ayrı: profil takılsa bile katılım kalır.
    try {
      await updateDoc(doc(db, "rooms", roomId), { members: arrayUnion(me.uid) });
    } catch (e) {
      fail(e, "Odaya katılırken");
      btn.disabled = false;
      return;
    }
    try {
      await setDoc(doc(db, "rooms", roomId, "members", me.uid), memberProfile());
    } catch (e) { fail(e, "Profil kaydedilirken"); }
    route();
  });
  mount(root, topbar(), el("main", { class: "wrap" }, el("div", { class: "card center invite" },
    el("p", { class: "kicker" }, "Davetlisin"),
    el("h1", {}, data.name),
    el("p", {}, `${data.members.length} kişi bu odada. Notlar ve oylamalar ${fmtDate(data.revealAt.toDate())} tarihinde açılacak.`),
    btn)));
}

function roomView(roomId, initialRoom) {
  const R = (...p) => doc(db, "rooms", roomId, ...p);
  const C = (...p) => collection(db, "rooms", roomId, ...p);

  const S = {
    room: initialRoom,
    members: {},     // uid -> {name, photoURL}
    marks: [],       // [{id, toUid}]
    questions: [],
    sent: [],        // benim yazdığım notlar
    incoming: null,  // bana gelenler (açıldıktan sonra) | "locked"
    votes: {},       // qid -> {key, status, list}
    choice: {},      // qid -> "m:uid" | "c:metin"  (seçili ama henüz gönderilmemiş)
    optDraft: {},    // qid -> yazılmakta olan seçenek
    ornaments: [],   // ağaçtaki süsler
    settingsOpen: false,
    revealDraft: null,
    tab: sessionStorage.getItem("tab:" + roomId) || "notlar",
  };
  const revealAt = () => S.room.revealAt.toDate();
  const revealed = () => Date.now() >= revealAt().getTime();
  const isOwner = () => S.room.ownerUid === me.uid;
  const nameOf = (uid) => S.members[uid]?.name || "Biri";

  function avatar(uid, extra = "") {
    const m = S.members[uid];
    if (m?.photoURL && /^https:\/\//.test(m.photoURL)) {
      return el("img", { class: "avatar " + extra, src: m.photoURL, alt: "", referrerpolicy: "no-referrer" });
    }
    const letter = (m?.name || "?").trim().charAt(0).toLocaleUpperCase("tr-TR") || "?";
    return el("span", { class: "avatar initial " + extra, "aria-hidden": "true" }, letter);
  }

  const head = el("div", { class: "room-head" });
  const tabs = el("nav", { class: "tabs no-print" });
  const body = el("div", { class: "tab-body" });
  mount(root, topbar(), el("main", { class: "wrap" }, head, tabs, body));

  let refreshTab = () => {};
  let countdownEl = null;

  /* ---- Başlık: oda adı, geri sayım, davet, üyeler ---- */
  function renderHead() {
    countdownEl = el("span", { class: "countdown" });
    const counts = {};
    S.marks.forEach((m) => { counts[m.toUid] = (counts[m.toUid] || 0) + 1; });
    mount(head,
      el("div", { class: "title-row" },
        el("div", {},
          el("p", { class: "kicker" }, isOwner() ? "Senin odan" : "Oda"),
          el("h1", {}, S.room.name)),
        el("div", { class: "head-actions no-print" },
          isOwner() ? el("button", {
            class: "btn ghost", "aria-expanded": String(S.settingsOpen),
            onclick: () => { S.settingsOpen = !S.settingsOpen; renderHead(); },
          }, "⚙️ Ayarlar") : null,
          el("button", { class: "btn ghost", onclick: copyInvite }, "🔗 Davet linkini kopyala"))),
      isOwner() && S.settingsOpen ? settingsPanel() : null,
      el("p", { class: "reveal-line no-print" },
        revealed() ? "🎉 Oda açıldı!" : ["🔒 Açılışa ", countdownEl],
        el("span", { class: "muted" }, " · " + fmtDate(revealAt()))),
      el("div", { class: "chips no-print" }, S.room.members.map((uid) =>
        el("span", { class: "chip" + (uid === me.uid ? " me" : "") },
          avatar(uid), nameOf(uid),
          counts[uid] ? el("span", { class: "count", title: "Bu kişiye yazılmış not sayısı" }, "✉ " + counts[uid]) : null))));
    tick();
  }
  function settingsPanel() {
    const dateIn = el("input", {
      type: "datetime-local",
      value: S.revealDraft ?? toLocalInput(revealAt()),
      oninput: (e) => { S.revealDraft = e.target.value; },
    });
    const saveBtn = el("button", { class: "btn", type: "button" }, "Kaydet");
    saveBtn.addEventListener("click", async () => {
      const d = new Date(dateIn.value);
      if (isNaN(d)) return toast("Geçerli bir tarih seç.", true);
      saveBtn.disabled = true;
      try {
        await updateDoc(R(), { revealAt: Timestamp.fromDate(d) });
        S.revealDraft = null;
        S.settingsOpen = false;
        toast("Açılış zamanı güncellendi.");
      } catch (e) { fail(e); saveBtn.disabled = false; }
    });
    return el("div", { class: "card settings no-print" },
      el("h2", {}, "Oda ayarları"),
      el("label", {}, "Açılış zamanı", el("div", { class: "row" }, dateIn, saveBtn)),
      el("p", { class: "hint" }, "Geçmiş bir zaman seçersen oda hemen açılır; ileri bir zaman seçersen tekrar kilitlenir."),
      el("div", { class: "danger-zone" },
        el("div", {},
          el("strong", {}, "Odayı sil"),
          el("p", { class: "muted small" }, "Oda herkes için kaybolur: notlar, oylamalar ve ağaç da dahil. Geri alınamaz.")),
        el("button", { class: "btn danger", type: "button", onclick: deleteRoom }, "Odayı sil")));
  }
  async function deleteRoom() {
    const answer = window.prompt(`Bu işlem geri alınamaz. Silmek için odanın adını yaz:\n${S.room.name}`);
    if (answer == null) return;
    if (answer.trim() !== S.room.name.trim()) return toast("İsim eşleşmedi, oda silinmedi.", true);
    try {
      await deleteDoc(R());
      toast("Oda silindi.");
      location.hash = "#/";
    } catch (e) { fail(e); }
  }

  function tick() {
    const txt = countdownText(revealAt() - Date.now());
    if (countdownEl) countdownEl.textContent = txt;
    document.querySelectorAll(".big-countdown").forEach((n) => { n.textContent = txt; });
  }
  let wasRevealed = revealed();
  const timer = setInterval(() => {
    if (!wasRevealed && revealed()) { wasRevealed = true; route(); return; } // açılış anı: her şeyi yeniden yükle
    tick();
  }, 1000);
  cleanups.push(() => clearInterval(timer));

  async function copyInvite() {
    const url = location.origin + location.pathname + "#/oda/" + roomId;
    try { await navigator.clipboard.writeText(url); toast("Davet linki kopyalandı! Arkadaşlarına gönder."); }
    catch { window.prompt("Davet linki:", url); }
  }

  /* ---- Sekmeler ---- */
  const TABS = [["notlar", "✉ Notlar"], ["oylama", "🏆 Oylama"], ["agac", "🎄 Ağaç"], ["yillik", "📒 Yıllığım"]];
  function renderTabs() {
    mount(tabs, TABS.map(([key, label]) => el("button", {
      class: "tab" + (S.tab === key ? " on" : ""),
      onclick: () => {
        S.tab = key;
        sessionStorage.setItem("tab:" + roomId, key);
        renderTabs();
        renderBody();
      },
    }, label)));
  }
  function renderBody() {
    if (S.tab === "oylama") pollLayout();
    else if (S.tab === "agac") treeLayout();
    else if (S.tab === "yillik") yearbookLayout();
    else notesLayout();
  }

  /* ---- Canlı veriler ---- */
  cleanups.push(onSnapshot(R(), (s) => {
    if (!s.exists() || !s.data().members.includes(me.uid)) return route();
    S.room = s.data();
    // Kurucu açılış zamanını değiştirdiyse kilit durumu değişmiş olabilir: baştan yükle.
    if (revealed() !== wasRevealed) return route();
    renderHead(); refreshTab();
  }, (e) => fail(e, "Oda yüklenirken")));
  let profileTried = false;
  cleanups.push(onSnapshot(C("members"), (s) => {
    S.members = {};
    s.forEach((d) => { S.members[d.id] = d.data(); });
    if (!S.members[me.uid] && !profileTried && !s.metadata.fromCache) {
      profileTried = true; // odadayım ama profilim yok → bir kez oluşturmayı dene
      setDoc(R("members", me.uid), memberProfile()).catch((e) => fail(e, "Profil kaydedilirken"));
    }
    renderHead(); refreshTab();
  }, (e) => fail(e, "Üyeler yüklenirken")));
  cleanups.push(onSnapshot(C("marks"), (s) => {
    S.marks = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderHead(); refreshTab();
  }, (e) => fail(e, "Not sayaçları yüklenirken")));
  cleanups.push(onSnapshot(C("questions"), { includeMetadataChanges: true }, (s) => {
    // pending: oyumuz henüz sunucuya ulaşmadı → sonuçları istemek için bekle
    S.questions = s.docs.map((d) => ({ id: d.id, pending: d.metadata.hasPendingWrites, ...d.data() }))
      .sort((a, b) => millis(a.createdAt) - millis(b.createdAt));
    refreshTab();
  }, (e) => fail(e, "Sorular yüklenirken")));
  cleanups.push(onSnapshot(query(C("notes"), where("fromUid", "==", me.uid)), (s) => {
    S.sent = s.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
    refreshTab();
  }, (e) => fail(e, "Notların yüklenirken")));
  cleanups.push(onSnapshot(C("ornaments"), (s) => {
    S.ornaments = s.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => millis(a.createdAt) - millis(b.createdAt));
    refreshTab();
  }, (e) => fail(e, "Ağaç yüklenirken")));
  // Ağaç sekmesindeyken Ctrl+V ile yapıştırılan resim süs olur.
  const onPaste = (e) => {
    if (S.tab !== "agac") return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
    if (!item) return;
    e.preventDefault();
    addImageFile(item.getAsFile(), document.getElementById("round-cut")?.checked ?? true);
  };
  window.addEventListener("paste", onPaste);
  cleanups.push(() => window.removeEventListener("paste", onPaste));

  // Bilgisayarın saati sunucudan birkaç saniye ileride olabilir: sunucu henüz
  // "açılmadı" derse 2 saniyede bir yeniden dene.
  function subscribeIncoming(attempt) {
    const unsub = onSnapshot(query(C("notes"), where("toUid", "==", me.uid)), (s) => {
      S.incoming = s.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => millis(a.createdAt) - millis(b.createdAt));
      refreshTab();
    }, () => {
      S.incoming = "locked";
      refreshTab();
      if (attempt < 15) {
        const t = setTimeout(() => subscribeIncoming(attempt + 1), 2000);
        cleanups.push(() => clearTimeout(t));
      }
    });
    cleanups.push(unsub);
  }
  if (revealed()) subscribeIncoming(0);

  /* =============== NOTLAR =============== */
  function noteCard(n, mode, canDelete) {
    const who = mode === "from" ? n.fromUid : n.toUid;
    return el("article", { class: "note" },
      safePhoto(n.photo) ? el("div", { class: "polaroid" }, el("img", { src: n.photo, alt: "", loading: "lazy" })) : null,
      n.text ? el("p", { class: "hand" }, n.text) : null,
      el("footer", {},
        el("span", { class: "sign" }, mode === "from" ? "— " + nameOf(who) : "→ " + nameOf(who)),
        canDelete ? el("button", { class: "link danger", onclick: () => deleteNote(n) }, "Sil") : null));
  }
  async function deleteNote(n) {
    if (!window.confirm(`${nameOf(n.toUid)} için yazdığın not silinsin mi?`)) return;
    try {
      const b = writeBatch(db);
      b.delete(R("marks", n.id));
      b.delete(R("notes", n.id));
      await b.commit();
    } catch (e) { fail(e); }
  }

  function notesLayout() {
    const toSel = el("select", { required: true });
    const text = el("textarea", { rows: "6", maxlength: "3000", placeholder: "Bu yıl seninle…" });
    const preview = el("div", { class: "preview" });
    let photo = "";
    const fileIn = el("input", { type: "file", accept: "image/*" });
    const showPreview = () => mount(preview, photo ? [
      el("img", { src: photo, alt: "Seçilen fotoğraf" }),
      el("button", { type: "button", class: "link", onclick: () => { photo = ""; fileIn.value = ""; showPreview(); } }, "Fotoğrafı kaldır"),
    ] : null);
    fileIn.addEventListener("change", async () => {
      const f = fileIn.files[0];
      if (!f) return;
      mount(preview, el("span", { class: "muted small" }, "Fotoğraf hazırlanıyor…"));
      try { photo = await compressImage(f); } catch { photo = ""; toast("Bu fotoğraf okunamadı, başka bir tane dene.", true); }
      showPreview();
    });

    const sendBtn = el("button", { class: "btn", type: "submit" }, "Notu bırak");
    const form = el("form", { class: "card" },
      el("h2", {}, "Not yaz"),
      el("label", {}, "Kime?", toSel),
      el("label", {}, "Notun", text),
      el("label", { class: "file" }, "📷 Fotoğraf ekle (isteğe bağlı)", fileIn),
      preview,
      el("p", { class: "hint" }, revealed()
        ? "Oda açıldı; yazdığın not hemen görünür."
        : "Notu sadece o kişi okuyabilir, o da açılış zamanında. Açılışa kadar silebilirsin."),
      sendBtn);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const to = toSel.value;
      const t = text.value.trim();
      if (!to) return toast("Kime yazacağını seç.", true);
      if (!t && !photo) return toast("Bir şeyler yaz ya da fotoğraf ekle.", true);
      sendBtn.disabled = true;
      try {
        const ref = doc(C("notes"));
        const b = writeBatch(db);
        b.set(ref, { fromUid: me.uid, toUid: to, text: t, photo, createdAt: serverTimestamp() });
        b.set(R("marks", ref.id), { toUid: to });
        await b.commit();
        text.value = ""; photo = ""; fileIn.value = ""; showPreview();
        toast(revealed() ? `Notun ${nameOf(to)} için bırakıldı ✉` : `Notun ${nameOf(to)} için kilitli kutuya bırakıldı 🔒`);
      } catch (err) { fail(err); } finally { sendBtn.disabled = false; }
    });

    const inbox = el("section", { class: "card" });
    const sentBox = el("section", { class: "card" });
    mount(body, el("div", { class: "grid2" }, form, el("div", { class: "stack" }, inbox, sentBox)));

    refreshTab = () => {
      const cur = toSel.value;
      const others = S.room.members.filter((u) => u !== me.uid);
      mount(toSel,
        el("option", { value: "" }, others.length ? "Birini seç…" : "Önce arkadaşlarını davet et"),
        others.map((u) => el("option", { value: u }, nameOf(u))));
      toSel.value = others.includes(cur) ? cur : "";

      const waiting = S.marks.filter((m) => m.toUid === me.uid).length;
      if (!revealed() || S.incoming === "locked") {
        mount(inbox, el("h2", {}, "Sana gelenler"), el("div", { class: "locked" },
          el("div", { class: "lock-icon" }, "🔒"),
          el("p", {}, waiting ? `${waiting} not seni bekliyor.` : "Henüz sana not yazılmamış."),
          el("p", { class: "muted small" }, revealed() ? "Notlar açılıyor…" : "Açılış zamanında görebileceksin.")));
      } else {
        mount(inbox, el("h2", {}, "Sana gelenler"),
          S.incoming == null ? el("p", { class: "muted" }, "Yükleniyor…")
            : S.incoming.length ? el("div", { class: "notes" }, S.incoming.map((n) => noteCard(n, "from")))
              : el("p", { class: "muted" }, "Sana not yazılmamış."));
      }

      mount(sentBox, el("h2", {}, "Yazdıkların"),
        S.sent.length ? el("div", { class: "notes" }, S.sent.map((n) => noteCard(n, "to", !revealed())))
          : el("p", { class: "muted" }, "Henüz kimseye yazmadın."));
    };
    refreshTab();
  }

  /* =============== OYLAMA =============== */
  const allVoted = (q) => S.room.members.every((u) => q.voters.includes(u));
  const canSee = (q) => revealed() || (q.voters.includes(me.uid) && (q.done || allVoted(q)));
  const options = (q) => [
    ...S.room.members.map((u) => ({ kind: "m", value: u, label: nameOf(u) })),
    ...(q.customOptions || []).map((c) => ({ kind: "c", value: c, label: c })),
  ];

  function ensureVotes() {
    for (const q of S.questions) {
      if (!canSee(q) || q.pending) continue;
      const key = q.voters.join(",") + "|" + q.done;
      const cur = S.votes[q.id];
      if (cur && cur.key === key) continue;
      S.votes[q.id] = { key, status: "loading", list: cur?.list || [], tries: cur?.key === "retry" ? cur.tries : 0 };
      getDocs(C("questions", q.id, "votes"))
        .then((s) => { S.votes[q.id] = { key, status: "ok", list: s.docs.map((d) => ({ uid: d.id, ...d.data() })), tries: 0 }; refreshTab(); })
        .catch(() => {
          const tries = (S.votes[q.id]?.tries || 0) + 1;
          S.votes[q.id] = { key, status: "locked", list: [], tries };
          refreshTab();
          // Sunucu bir an geriden gelmiş olabilir: birkaç kez tekrar dene.
          if (tries < 8) {
            const t = setTimeout(() => {
              if (S.votes[q.id]?.status === "locked") { S.votes[q.id].key = "retry"; refreshTab(); }
            }, 1500 * tries);
            cleanups.push(() => clearTimeout(t));
          }
        });
    }
  }

  function tally(q) {
    const list = S.votes[q.id]?.list || [];
    const rows = options(q).map((o) => ({ ...o, voters: [] }));
    for (const v of list) {
      let row = rows.find((r) => r.kind === v.kind && r.value === v.value);
      if (!row) { // silinmiş seçenek ya da ayrılmış kişi
        row = { kind: v.kind, value: v.value, label: v.kind === "m" ? nameOf(v.value) : v.value, voters: [] };
        rows.push(row);
      }
      row.voters.push(v.uid);
    }
    return rows.filter((r) => r.voters.length).sort((a, b) => b.voters.length - a.voters.length);
  }

  function results(q) {
    const st = S.votes[q.id];
    if (!st || (st.status === "loading" && !st.list.length)) return el("p", { class: "muted small" }, "Sonuçlar yükleniyor…");
    if (st.status === "locked") return el("p", { class: "muted small" }, "🔒 Sonuçlar henüz açılmadı.");
    const rows = tally(q);
    if (!rows.length) return el("p", { class: "muted small" }, "Bu soruya oy verilmemiş.");
    const total = st.list.length;
    const top = rows[0].voters.length;
    return el("div", { class: "results" }, rows.map((r) => el("div", { class: "res" + (r.voters.length === top ? " win" : "") },
      el("div", { class: "res-label" },
        r.kind === "m" ? avatar(r.value) : el("span", { class: "avatar initial alt", "aria-hidden": "true" }, "✎"),
        el("strong", {}, r.label),
        el("span", { class: "muted small" }, ` · ${r.voters.length} oy`),
        r.voters.length === top ? el("span", { class: "crown" }, " 👑") : null),
      el("div", { class: "bar" }, el("span", { style: `width:${Math.round((r.voters.length / total) * 100)}%` })),
      el("p", { class: "muted small voters" }, r.voters.map(nameOf).join(", ")))));
  }

  async function addOption(q, t) {
    if (!t) return;
    if ((q.customOptions || []).includes(t)) return toast("Bu seçenek zaten var.", true);
    try {
      await updateDoc(R("questions", q.id), { customOptions: arrayUnion(t) });
      S.optDraft[q.id] = "";
      S.choice[q.id] = "c:" + t;
    } catch (e) { fail(e); }
  }
  async function removeOption(q, t) {
    if (!window.confirm(`"${t}" seçeneği kaldırılsın mı?`)) return;
    try { await updateDoc(R("questions", q.id), { customOptions: arrayRemove(t) }); } catch (e) { fail(e); }
  }
  async function deleteQuestion(q) {
    if (!window.confirm(`"${q.text}" sorusu silinsin mi?`)) return;
    try { await deleteDoc(R("questions", q.id)); } catch (e) { fail(e); }
  }
  async function castVote(q, btn) {
    const v = S.choice[q.id];
    if (!v) return toast("Önce bir seçenek seç.", true);
    const kind = v.charAt(0);
    const value = v.slice(2);
    btn.disabled = true;
    try {
      const everyoneAfter = S.room.members.every((u) => u === me.uid || q.voters.includes(u));
      const b = writeBatch(db);
      b.set(R("questions", q.id, "votes", me.uid), { kind, value, createdAt: serverTimestamp() });
      b.update(R("questions", q.id), everyoneAfter
        ? { voters: arrayUnion(me.uid), done: true }
        : { voters: arrayUnion(me.uid) });
      await b.commit();
      toast("Oyun kaydedildi ✓");
    } catch (e) { fail(e); btn.disabled = false; }
  }

  function voteForm(q) {
    const group = "q_" + q.id;
    const optIn = el("input", {
      placeholder: "Kendi cevabını ekle…", maxlength: "60", value: S.optDraft[q.id] || "",
      oninput: (e) => { S.optDraft[q.id] = e.target.value; },
    });
    const voteBtn = el("button", { class: "btn", type: "button" }, "Oyumu ver");
    voteBtn.addEventListener("click", () => castVote(q, voteBtn));
    return el("div", { class: "vote" },
      el("div", { class: "opts" }, options(q).map((o) => {
        const v = o.kind + ":" + o.value;
        return el("label", { class: "opt" },
          el("input", { type: "radio", name: group, checked: S.choice[q.id] === v, onchange: () => { S.choice[q.id] = v; } }),
          o.kind === "m" ? avatar(o.value) : el("span", { class: "avatar initial alt", "aria-hidden": "true" }, "✎"),
          el("span", {}, o.label + (o.kind === "m" && o.value === me.uid ? " (sen)" : "")),
          isOwner() && o.kind === "c"
            ? el("button", { type: "button", class: "x", title: "Seçeneği kaldır", onclick: (e) => { e.preventDefault(); removeOption(q, o.value); } }, "×")
            : null);
      })),
      el("div", { class: "row" }, optIn,
        el("button", { class: "btn ghost", type: "button", onclick: () => addOption(q, optIn.value.trim()) }, "Seçenek ekle")),
      voteBtn);
  }

  function questionCard(q) {
    const voted = q.voters.includes(me.uid);
    const pending = S.room.members.filter((u) => !q.voters.includes(u));
    return el("article", { class: "card q" },
      el("div", { class: "q-head" },
        el("h3", {}, q.text),
        isOwner() ? el("button", { class: "link danger", title: "Soruyu sil", onclick: () => deleteQuestion(q) }, "Sil") : null),
      el("p", { class: "muted small" }, `${nameOf(q.authorUid)} sordu · ${q.voters.length}/${S.room.members.length} kişi oy verdi`),
      !voted ? voteForm(q) : null,
      canSee(q) ? results(q)
        : voted ? el("div", { class: "locked small" },
          el("p", {}, "🔒 Oyun alındı. Sonuçlar herkes oy verince ya da açılışta görünecek."),
          pending.length ? el("p", { class: "muted small" }, "Beklenenler: " + pending.map(nameOf).join(", ")) : null)
          : null);
  }

  function pollLayout() {
    const qIn = el("input", { placeholder: "Örn: Yılın en çok geç kalanı kim?", maxlength: "200" });
    const addBtn = el("button", { class: "btn" }, "Ekle");
    const form = el("form", { class: "card add-q" },
      el("h2", {}, "Soru ekle"),
      el("div", { class: "row" }, qIn, addBtn),
      el("p", { class: "hint" }, "Seçenekler odadaki herkes; kendine de oy verebilirsin, soruya yeni cevap da ekleyebilirsin. Sonuçlar herkes oy verince ya da açılışta görünür."));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const t = qIn.value.trim();
      if (!t) return;
      addBtn.disabled = true;
      try {
        await setDoc(doc(C("questions")), {
          text: t, authorUid: me.uid, customOptions: [], voters: [], done: false, createdAt: serverTimestamp(),
        });
        qIn.value = "";
      } catch (err) { fail(err); } finally { addBtn.disabled = false; }
    });
    const list = el("div", { class: "stack" });
    mount(body, form, list);
    refreshTab = () => {
      ensureVotes();
      mount(list, S.questions.length ? S.questions.map(questionCard)
        : el("p", { class: "muted center" }, "Henüz soru yok. İlk soruyu sen ekle!"));
    };
    refreshTab();
  }

  /* =============== AĞAÇ =============== */
  let treeCtl = null; // açık olan ağacın kontrolü (yeni süsü seçmek için)

  function makeStage(extraClass = "") {
    const stage = el("div", { class: "tree-stage " + extraClass });
    stage.insertAdjacentHTML("afterbegin", TREE_SVG); // sabit, bizim yazdığımız SVG
    const layer = el("div", { class: "orn-layer" });
    stage.append(layer);
    return { stage, layer };
  }

  function makeOrn(o) {
    const st = o.kind === "sticker" ? STICKERS[o.src] : null;
    let inner = null;
    if (st?.svg) inner = el("img", { src: svgUrl(st.svg), alt: "", draggable: "false" });
    else if (st?.emoji) inner = el("span", { class: "orn-emoji" }, st.emoji);
    else if (o.kind !== "sticker" && safeOrnImg(o.src)) inner = el("img", { src: o.src, alt: "", draggable: "false" });
    if (!inner) return null;
    return el("div", { class: "orn" }, inner);
  }
  function placeOrn(n, o) {
    n.style.left = o.x + "%";
    n.style.top = o.y + "%";
    n.style.width = o.size + "%";
    n.style.setProperty("--s", o.size);
    n.title = nameOf(o.ownerUid) + " ekledi";
  }
  const canEditOrn = (o) => o.ownerUid === me.uid || isOwner();

  // interactive=false → yıllıktaki gibi sadece görüntü
  function bindTree(stage, layer, interactive) {
    const nodes = new Map();
    let selected = null;
    let dragging = null;
    const tools = interactive ? el("div", { class: "orn-tools" }) : null;

    function render() {
      const seen = new Set();
      S.ornaments.forEach((o, i) => {
        seen.add(o.id);
        let n = nodes.get(o.id);
        if (!n) {
          n = makeOrn(o);
          if (!n) return;
          nodes.set(o.id, n);
          layer.append(n);
          if (interactive) attach(n, o.id);
        }
        if (dragging?.id !== o.id) placeOrn(n, o);
        n.style.zIndex = String(i + 1);
        n.classList.toggle("mine", interactive && canEditOrn(o));
        n.classList.toggle("sel", interactive && selected === o.id);
      });
      for (const [id, n] of nodes) {
        if (!seen.has(id)) { n.remove(); nodes.delete(id); if (selected === id) selected = null; }
      }
      if (interactive) renderTools();
    }

    function attach(n, id) {
      n.addEventListener("pointerdown", (e) => {
        const o = S.ornaments.find((x) => x.id === id);
        if (!o) return;
        e.stopPropagation();
        selected = id;
        render();
        if (!canEditOrn(o)) return;
        e.preventDefault();
        n.setPointerCapture(e.pointerId);
        const rect = stage.getBoundingClientRect();
        dragging = { id, sx: e.clientX, sy: e.clientY, ox: o.x, oy: o.y, x: o.x, y: o.y, moved: false };
        const move = (ev) => {
          dragging.x = clamp(dragging.ox + ((ev.clientX - dragging.sx) / rect.width) * 100, 0, 100);
          dragging.y = clamp(dragging.oy + ((ev.clientY - dragging.sy) / rect.height) * 100, 0, 100);
          dragging.moved = true;
          n.style.left = dragging.x + "%";
          n.style.top = dragging.y + "%";
        };
        const up = async () => {
          n.removeEventListener("pointermove", move);
          n.removeEventListener("pointerup", up);
          n.removeEventListener("pointercancel", up);
          const d = dragging;
          dragging = null;
          if (!d?.moved) return;
          const cur = S.ornaments.find((x) => x.id === id);
          if (cur) { cur.x = round2(d.x); cur.y = round2(d.y); }
          try { await updateDoc(R("ornaments", id), { x: round2(d.x), y: round2(d.y) }); }
          catch (err) { fail(err); render(); }
        };
        n.addEventListener("pointermove", move);
        n.addEventListener("pointerup", up);
        n.addEventListener("pointercancel", up);
      });
    }

    if (interactive) {
      stage.addEventListener("pointerdown", () => { if (selected) { selected = null; render(); } });
    }

    async function resize(o, delta) {
      const size = clamp(o.size + delta, 4, 50);
      if (size === o.size) return;
      o.size = size;
      render();
      try { await updateDoc(R("ornaments", o.id), { size }); } catch (e) { fail(e); }
    }
    async function remove(o) {
      if (!window.confirm("Bu süs ağaçtan kaldırılsın mı?")) return;
      try { await deleteDoc(R("ornaments", o.id)); selected = null; } catch (e) { fail(e); }
    }

    function renderTools() {
      const o = S.ornaments.find((x) => x.id === selected);
      if (!o) {
        return mount(tools, el("p", { class: "muted small" },
          `${S.ornaments.length} süs asılı. Bir süse dokun ve kimin eklediğini gör. Kendi süslerini sürükleyerek taşıyabilirsin.`));
      }
      mount(tools,
        el("span", { class: "who" }, avatar(o.ownerUid), (o.ownerUid === me.uid ? "Sen" : nameOf(o.ownerUid)) + " ekledi"),
        canEditOrn(o) ? el("div", { class: "row tight" },
          el("button", { class: "btn ghost sm", "aria-label": "Küçült", onclick: () => resize(o, -2) }, "−"),
          el("button", { class: "btn ghost sm", "aria-label": "Büyüt", onclick: () => resize(o, 2) }, "+"),
          el("button", { class: "btn danger sm", onclick: () => remove(o) }, "Kaldır")) : null);
    }

    return {
      render,
      tools,
      select(id) { selected = id; render(); },
    };
  }

  async function addOrnament(kind, src, size = 12) {
    if (S.ornaments.length >= 150) return toast("Ağaç doldu! (en fazla 150 süs)", true);
    try {
      const ref = doc(C("ornaments"));
      await setDoc(ref, {
        ownerUid: me.uid, kind, src, size,
        x: round2(35 + Math.random() * 30), y: round2(30 + Math.random() * 40),
        createdAt: serverTimestamp(),
      });
      treeCtl?.select(ref.id);
      toast("Süs asıldı! Sürükleyerek yerini ayarla.");
    } catch (e) { fail(e); }
  }
  async function addImageFile(file, roundCut) {
    if (!file || !file.type.startsWith("image/")) return toast("Bu bir resim dosyası değil.", true);
    try { await addOrnament("image", await imageOrnament(file, roundCut), roundCut ? 12 : 18); }
    catch { toast("Bu resim okunamadı, başka bir tane dene.", true); }
  }

  function drawPad() {
    const SIZE = 480;
    const cv = el("canvas", { width: String(SIZE), height: String(SIZE), class: "pad", "aria-label": "Çizim alanı" });
    const ctx = cv.getContext("2d");
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const COLORS = ["#2b2340", "#e2384d", "#f2b33d", "#3fb573", "#3b82f6", "#8b5cf6", "#ff8fb1", "#ffffff", "#8b5a2b"];
    const SIZES = [["İnce", 6], ["Orta", 14], ["Kalın", 28]];
    let color = COLORS[1], width = 14, erasing = false, last = null;

    const pt = (e) => {
      const r = cv.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE];
    };
    const setStyle = () => {
      ctx.globalCompositeOperation = erasing ? "destination-out" : "source-over";
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width;
    };
    cv.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      cv.setPointerCapture(e.pointerId);
      last = pt(e);
      setStyle();
      ctx.beginPath(); ctx.arc(last[0], last[1], width / 2, 0, Math.PI * 2); ctx.fill();
    });
    cv.addEventListener("pointermove", (e) => {
      if (!last) return;
      const p = pt(e);
      setStyle();
      ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
      last = p;
    });
    const end = () => { last = null; };
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);

    const swatches = el("div", { class: "swatches" });
    const sizes = el("div", { class: "row tight" });
    const eraser = el("button", { class: "btn ghost sm", type: "button" }, "🧽 Silgi");
    function paintControls() {
      mount(swatches, COLORS.map((c) => el("button", {
        type: "button", class: "swatch" + (!erasing && c === color ? " on" : ""),
        style: `background:${c}`, "aria-label": "Renk " + c,
        onclick: () => { color = c; erasing = false; paintControls(); },
      })));
      mount(sizes, SIZES.map(([label, w]) => el("button", {
        type: "button", class: "btn ghost sm" + (w === width ? " on" : ""),
        onclick: () => { width = w; paintControls(); },
      }, label)));
      eraser.classList.toggle("on", erasing);
    }
    eraser.addEventListener("click", () => { erasing = !erasing; paintControls(); });
    paintControls();

    const hangBtn = el("button", { class: "btn", type: "button" }, "🎄 Ağaca as");
    hangBtn.addEventListener("click", async () => {
      const trimmed = trimCanvas(cv);
      if (!trimmed) return toast("Önce bir şey çiz.", true);
      let url = fitCanvas(trimmed, 320).toDataURL("image/png");
      if (url.length >= 280000) url = fitCanvas(trimmed, 220).toDataURL("image/png");
      hangBtn.disabled = true;
      await addOrnament("draw", url, 14);
      ctx.clearRect(0, 0, SIZE, SIZE);
      hangBtn.disabled = false;
    });

    return el("div", { class: "draw" },
      cv,
      swatches,
      el("div", { class: "row tight wrap" }, sizes, eraser,
        el("button", { class: "btn ghost sm", type: "button", onclick: () => ctx.clearRect(0, 0, SIZE, SIZE) }, "🗑 Temizle")),
      hangBtn);
  }

  function imagePane() {
    const roundBox = el("input", { type: "checkbox", id: "round-cut", checked: true });
    const fileIn = el("input", { type: "file", accept: "image/*" });
    fileIn.addEventListener("change", async () => {
      const f = fileIn.files[0];
      if (f) await addImageFile(f, roundBox.checked);
      fileIn.value = "";
    });
    const drop = el("div", { class: "dropzone" },
      el("p", {}, "📷 Galeriden ya da bilgisayarından bir resim seç"),
      fileIn,
      el("p", { class: "muted small" }, "İnternetten bir resim için: resme sağ tıkla → “Resmi kopyala”, sonra burada Ctrl+V. Resmi bu kutuya sürükleyip bırakmak da olur."));
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("over");
      const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith("image/"));
      if (f) addImageFile(f, roundBox.checked);
      else toast("Resim sürüklenemedi. “Resmi kopyala” + Ctrl+V dene.", true);
    });
    return el("div", { class: "stack" }, drop,
      el("label", { class: "check" }, roundBox, " Süs topu gibi yuvarlak kes"));
  }

  function stickerPane() {
    return el("div", { class: "stickers" }, Object.entries(STICKERS).map(([key, st]) => el("button", {
      type: "button", class: "sticker", title: "Ağaca as",
      onclick: () => addOrnament("sticker", key, st.emoji ? 9 : 10),
    }, st.svg ? el("img", { src: svgUrl(st.svg), alt: "" }) : el("span", {}, st.emoji))));
  }

  function treeLayout() {
    const { stage, layer } = makeStage();
    treeCtl = bindTree(stage, layer, true);

    let pane = sessionStorage.getItem("pane:" + roomId) || "ciz";
    const paneTabs = el("div", { class: "subtabs" });
    const paneBody = el("div");
    const PANES = [["ciz", "✏️ Çiz"], ["resim", "🖼 Resim"], ["hazir", "✨ Hazır süsler"]];
    function renderPane() {
      mount(paneTabs, PANES.map(([k, l]) => el("button", {
        type: "button", class: "subtab" + (pane === k ? " on" : ""),
        onclick: () => { pane = k; sessionStorage.setItem("pane:" + roomId, k); renderPane(); },
      }, l)));
      mount(paneBody, pane === "ciz" ? drawPad() : pane === "resim" ? imagePane() : stickerPane());
    }
    renderPane();

    mount(body, el("div", { class: "tree-wrap" },
      el("div", { class: "tree-col" }, stage, treeCtl.tools),
      el("section", { class: "card" },
        el("h2", {}, "Süs ekle"),
        el("p", { class: "hint" }, "Ağaç herkese açık: astığın süs hemen görünür. Kendi süslerini taşıyıp büyütebilir ya da kaldırabilirsin."),
        paneTabs, paneBody)));
    refreshTab = () => treeCtl.render();
    refreshTab();
  }

  /* =============== YILLIĞIM =============== */
  function yearbookLayout() {
    const box = el("div");
    mount(body, box);
    refreshTab = () => {
      if (!revealed()) {
        const waiting = S.marks.filter((m) => m.toUid === me.uid).length;
        mount(box, el("div", { class: "card center locked-big" },
          el("div", { class: "lock-icon big" }, "🔒"),
          el("h2", {}, "Yıllığın henüz kilitli"),
          el("p", { class: "big-countdown" }, countdownText(revealAt() - Date.now())),
          el("p", { class: "muted" }, `${waiting} not ve ${S.questions.length} oylama seni bekliyor. ${fmtDate(revealAt())} tarihinde açılacak.`)));
        return;
      }
      ensureVotes();
      const myNotes = Array.isArray(S.incoming) ? S.incoming : [];
      const awards = S.questions.filter((q) => {
        if (S.votes[q.id]?.status !== "ok") return false;
        const rows = tally(q);
        if (!rows.length) return false;
        const top = rows[0].voters.length;
        return rows.some((r) => r.voters.length === top && r.kind === "m" && r.value === me.uid);
      });
      mount(box,
        el("div", { class: "yb-actions no-print" },
          el("button", { class: "btn", onclick: () => window.print() }, "⬇ PDF olarak indir"),
          el("p", { class: "hint" }, "Açılan pencerede hedef olarak “PDF olarak kaydet”i seç.")),
        el("div", { class: "yearbook", id: "yearbook" },
          el("section", { class: "yb-cover" },
            el("p", { class: "kicker" }, S.room.name),
            el("h1", { class: "cover-title" }, "2026 Yıllığı"),
            avatar(me.uid, "huge"),
            el("p", { class: "yb-name" }, me.displayName || nameOf(me.uid)),
            el("p", { class: "muted" }, `${myNotes.length} not · ${awards.length} ödül`)),
          el("section", { class: "yb-section" },
            el("h2", {}, "Sana yazılanlar"),
            !Array.isArray(S.incoming) ? el("p", { class: "muted" }, "Notların açılıyor… (birkaç saniye sürebilir)")
              : myNotes.length ? el("div", { class: "notes" }, myNotes.map((n) => noteCard(n, "from")))
                : el("p", { class: "muted" }, "Bu yıl sana not yazılmamış… seneye!")),
          awards.length ? el("section", { class: "yb-section" },
            el("h2", {}, "Kazandığın ödüller"),
            el("div", { class: "awards" }, awards.map((q) => el("div", { class: "award" },
              el("span", { class: "medal", "aria-hidden": "true" }, "🏆"), el("strong", {}, q.text))))) : null,
          S.ornaments.length ? (() => {
            const { stage, layer } = makeStage("static");
            bindTree(stage, layer, false).render();
            return el("section", { class: "yb-section yb-tree" }, el("h2", {}, "Ağacımız"), stage);
          })() : null,
          S.questions.length ? el("section", { class: "yb-section" },
            el("h2", {}, "Yılın oylamaları"),
            S.questions.map((q) => el("div", { class: "yb-q" }, el("h3", {}, q.text), results(q)))) : null,
          el("footer", { class: "yb-foot muted small" },
            `${S.room.name} · ${S.room.members.map(nameOf).join(", ")}`)));
    };
    refreshTab();
  }

  renderHead();
  renderTabs();
  renderBody();
}

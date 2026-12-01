// ClipCards – läuft komplett im Browser. Gemini sieht sich das YouTube-Video direkt an,
// Videos, Fächer und Karten werden im Browser (localStorage) gespeichert.

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"];
const MODEL_TIMEOUT_MS = 120_000;
const STORE_KEY = "clipcards.videos";
const FOLDER_KEY = "clipcards.folders";
const API_KEY = "clipcards.geminiKey";
const COLORS = ["#d9480f", "#2f7d4f", "#2563eb", "#9333ea", "#c2410c", "#0e7490", "#be185d", "#a16207"];

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

class UserError extends Error {}

// ---------- Speicher ----------
function store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    return null;
  }
}
function readJson(key) {
  try { return JSON.parse(store(key) || "[]"); } catch { return []; }
}
function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new UserError("Speichern im Browser nicht möglich (privater Modus oder Speicher voll).");
  }
}
const loadVideos = () => readJson(STORE_KEY).map((v) => ({ folderId: null, quiz: [], ...v }));
const saveVideos = (list) => writeJson(STORE_KEY, list);
const loadFolders = () => readJson(FOLDER_KEY);
const saveFolders = (list) => writeJson(FOLDER_KEY, list);
const getVideo = (id) => loadVideos().find((v) => v.id === id);
function updateVideo(id, fn) {
  const list = loadVideos();
  const v = list.find((x) => x.id === id);
  if (!v) return null;
  fn(v);
  saveVideos(list);
  return v;
}
const folderOf = (id) => loadFolders().find((f) => f.id === id);

// ---------- Fortschritt: XP, Level, Lernserie, Tagesziel ----------
const STATS_KEY = "clipcards.stats";
// Einstellungen (Tagesziel, Erscheinungsbild, Vorlesetempo)
const SETTINGS_KEY = "clipcards.settings";
function loadSettings() { try { return { goal: 20, theme: "", rate: 1, ...JSON.parse(store(SETTINGS_KEY) || "{}") }; } catch { return { goal: 20, theme: "", rate: 1 }; } }
function saveSettings(s) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch {} }
const dailyGoal = () => loadSettings().goal;
function applyAppearance() { const t = loadSettings().theme; if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }
const XP = { known: 10, again: 3, quizRight: 15, quizWrong: 3, newVideo: 25 };
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function loadStats() {
  try { return { xp: 0, days: {}, ...JSON.parse(store(STATS_KEY) || "{}") }; } catch { return { xp: 0, days: {} }; }
}
const levelOf = (xp) => Math.floor(Math.sqrt(xp / 60)) + 1;
const xpForLevel = (lv) => 60 * (lv - 1) ** 2;
function streakOf(stats) {
  let n = 0;
  const d = new Date();
  if (!stats.days[dayKey(d)]) d.setDate(d.getDate() - 1); // heute noch nicht gelernt: Serie zählt bis gestern
  while (stats.days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function addProgress(xp, cards = 0, anchor) {
  const s = loadStats();
  s.xp += xp;
  const k = dayKey();
  s.days[k] = (s.days[k] || 0) + cards;
  if (!s.days[k] && xp) s.days[k] = 0.001; // Aktivität ohne Karten zählt für die Serie
  try { localStorage.setItem(STATS_KEY, JSON.stringify(s)); } catch {}
  renderBadges(true);
  if (anchor && xp) xpPop(anchor, `+${xp} XP`);
}
// ---------- Belohnungen: Farben und Kartendesigns ----------
const THEME_KEY = "clipcards.theme";
const REWARDS = [
  { type: "accent", id: "",         name: "Orange",      level: 1,  color: "#d9480f" },
  { type: "cards",  id: "",         name: "Liniert",     level: 1,  pv: "lined",  sample: "Frage?" },
  { type: "accent", id: "ocean",    name: "Ozean",       level: 2,  color: "#2563eb" },
  { type: "cards",  id: "grid",     name: "Karopapier",  level: 3,  pv: "grid",   sample: "Frage?" },
  { type: "accent", id: "forest",   name: "Wald",        level: 4,  color: "#2f7d4f" },
  { type: "cards",  id: "sticky",   name: "Post-it",     level: 5,  pv: "sticky", sample: "Frage?" },
  { type: "accent", id: "lavender", name: "Lavendel",    level: 6,  color: "#7c3aed" },
  { type: "accent", id: "rose",     name: "Himbeere",    level: 8,  color: "#db2777" },
  { type: "cards",  id: "chalk",    name: "Schultafel",  level: 10, pv: "chalk",  sample: "Frage?" },
];
function loadTheme() {
  try { return { accent: "", cards: "", seenLevel: 1, ...JSON.parse(store(THEME_KEY) || "{}") }; } catch { return { accent: "", cards: "", seenLevel: 1 }; }
}
function saveTheme(t) { try { localStorage.setItem(THEME_KEY, JSON.stringify(t)); } catch {} }
function applyTheme() {
  const t = loadTheme();
  const lv = levelOf(loadStats().xp);
  const ok = (type, id) => !id || REWARDS.some((r) => r.type === type && r.id === id && r.level <= lv);
  const root = document.documentElement;
  if (t.accent && ok("accent", t.accent)) root.dataset.accent = t.accent; else delete root.dataset.accent;
  if (t.cards && ok("cards", t.cards)) root.dataset.cards = t.cards; else delete root.dataset.cards;
}
const nextReward = (lv) => REWARDS.filter((r) => r.level > lv).sort((a, b) => a.level - b.level)[0];
const newRewards = () => {
  const lv = levelOf(loadStats().xp), seen = loadTheme().seenLevel;
  return REWARDS.filter((r) => r.level > seen && r.level <= lv);
};

function openRewards() {
  const s = loadStats();
  const lv = levelOf(s.xp), from = xpForLevel(lv), to = xpForLevel(lv + 1);
  const t = loadTheme();
  const fresh = new Set(newRewards().map((r) => r.type + r.id));
  const tile = (r) => {
    const locked = r.level > lv;
    const on = (r.type === "accent" ? t.accent : t.cards) === r.id;
    const pv = r.type === "accent"
      ? `<div class="pv" style="background:${r.color};color:#fff">Aa</div>`
      : `<div class="pv ${r.pv}">${r.sample}</div>`;
    return `<button class="rw ${on ? "on" : ""}" data-type="${r.type}" data-id="${r.id}" ${locked ? "disabled" : ""}>
      ${pv}<b>${r.name}</b><small>${locked ? `ab Level ${r.level}` : on ? "Aktiv" : "Freigeschaltet"}</small>
      ${locked ? `<span class="lock">🔒 ${r.level}</span>` : fresh.has(r.type + r.id) ? `<span class="new">Neu</span>` : ""}
    </button>`;
  };
  $("#rewardsBody").innerHTML = `
    <div class="rw-level"><b>Level ${lv}</b><div class="bar"><span style="width:${((s.xp - from) / (to - from)) * 100}%"></span></div><span>${s.xp} / ${to} XP</span></div>
    <div class="rw-sec">Farbe</div><div class="rw-grid">${REWARDS.filter((r) => r.type === "accent").map(tile).join("")}</div>
    <div class="rw-sec">Kartendesign</div><div class="rw-grid">${REWARDS.filter((r) => r.type === "cards").map(tile).join("")}</div>`;
  $$("#rewardsBody .rw").forEach((b) => (b.onclick = () => {
    const theme = loadTheme();
    theme[b.dataset.type] = b.dataset.id;
    saveTheme(theme);
    applyTheme();
    openRewards();
  }));
  saveTheme({ ...loadTheme(), seenLevel: Math.max(lv, t.seenLevel) });
  renderBadges();
  if (!$("#rewardsDialog").open) $("#rewardsDialog").showModal();
}

function renderBadges(animate) {
  const s = loadStats();
  const lv = levelOf(s.xp);
  const from = xpForLevel(lv), to = xpForLevel(lv + 1);
  const streak = streakOf(s);
  $("#streakN").textContent = streak;
  $("#streakBadge").classList.toggle("cold", !s.days[dayKey()]);
  $("#levelN").textContent = lv;
  $("#xpN").textContent = s.xp;
  $("#levelRing").style.strokeDashoffset = String(94.25 * (1 - (s.xp - from) / (to - from)));
  const fresh = newRewards();
  $("#levelBadge").classList.toggle("has-new", fresh.length > 0);
  $("#levelBadge").title = fresh.length
    ? `Neu freigeschaltet: ${fresh.map((r) => r.name).join(", ")} – klick zum Ansehen`
    : `Level ${lv} – noch ${to - s.xp} XP bis Level ${lv + 1}. Klick für Belohnungen`;
  if (animate) { $("#levelBadge").classList.remove("bump"); void $("#levelBadge").offsetWidth; $("#levelBadge").classList.add("bump"); }
}
function xpPop(anchor, text) {
  const r = anchor.getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "xp-pop";
  el.textContent = text;
  el.style.left = r.left + r.width / 2 + "px";
  el.style.top = r.top - 6 + "px";
  document.body.append(el);
  setTimeout(() => el.remove(), 1000);
}

// Kleines Konfetti ohne Bibliothek
function confetti(count = 120) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = $("#confetti"), ctx = c.getContext("2d");
  c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio;
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const colors = ["#d9480f", "#ff9f43", "#2f7d4f", "#2563eb", "#9333ea", "#facc15"];
  const parts = Array.from({ length: count }, () => ({
    x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .35,
    vx: (Math.random() - .5) * 14, vy: -Math.random() * 13 - 4,
    w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, r: Math.random() * 6, vr: (Math.random() - .5) * .4,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));
  let frame = 0;
  (function tick() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    }
    if (++frame < 160) requestAnimationFrame(tick); else ctx.clearRect(0, 0, innerWidth, innerHeight);
  })();
}

// ---------- YouTube ----------
function extractVideoId(input) {
  const s = String(input || "").trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname === "youtu.be") return u.pathname.slice(1, 12);
    if (u.hostname.endsWith("youtube.com")) {
      if (u.searchParams.get("v")) return u.searchParams.get("v").slice(0, 11);
      const m = u.pathname.match(/\/(shorts|embed|live)\/([\w-]{11})/);
      if (m) return m[2];
    }
  } catch {}
  return null;
}

async function fetchMeta(videoId) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
    if (!r.ok) return {};
    const j = await r.json();
    return { title: j.title, channel: j.author_name };
  } catch {
    return {};
  }
}
const thumb = (videoId) => `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;

// ---------- KI ----------
const QUIZ_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    properties: {
      question: { type: "string" },
      options: { type: "array", items: { type: "string" } },
      correct: { type: "integer" },
      explanation: { type: "string" },
    },
    required: ["question", "options", "correct", "explanation"],
  },
};

const VIDEO_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    summary: { type: "string" },
    cards: {
      type: "array",
      items: {
        type: "object",
        properties: { question: { type: "string" }, answer: { type: "string" }, seconds: { type: "integer" } },
        required: ["question", "answer", "seconds"],
      },
    },
    quiz: QUIZ_SCHEMA,
    duration: { type: "integer" },
  },
  required: ["title", "summary", "cards", "quiz", "duration"],
};

const QUIZ_RULES = `5 Multiple-Choice-Fragen. Jede hat genau 4 Antwortmöglichkeiten ("options"), davon genau eine richtig.
  "correct" ist der Index (0–3) der richtigen Antwort. Die falschen Antworten sind plausibel, aber eindeutig falsch.
  "explanation" erklärt in einem Satz, warum die richtige Antwort stimmt.`;

const VIDEO_SYSTEM = `Du erstellst Lernmaterial aus YouTube-Videos.
Schreibe immer auf Deutsch, egal in welcher Sprache das Video ist.
- "title": ein kurzer deutscher Titel für das Video.
- "summary": eine klare Zusammenfassung des Videos in 1–3 kurzen Absätzen (Absätze mit Leerzeile trennen).
- "cards": 5 bis 10 Lernkarten. Jede Karte prüft genau einen wichtigen Gedanken aus dem Video.
  Die Frage ist konkret und ohne Kontext verständlich, die Antwort ist kurz (1–3 Sätze).
  Keine Fragen zu Nebensächlichkeiten wie Sponsoren, Begrüßung oder "Abonniert den Kanal".
  "seconds": die Sekunde im Video (ab Videobeginn), an der dieser Inhalt erklärt wird. Sie muss kleiner als "duration" sein.
- "quiz": ${QUIZ_RULES}
- "duration": die Gesamtlänge des Videos in Sekunden.`;

const QUIZ_SYSTEM = `Du erstellst ein Quiz auf Deutsch aus Lernmaterial zu einem Video.
Gib ${QUIZ_RULES}
Frage nur nach Inhalten, die im Material vorkommen.`;

async function callGemini(model, key, { system, parts, schema, video }) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        ...(video ? { mediaResolution: "MEDIA_RESOLUTION_LOW" } : {}),
      },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

async function askGemini(request) {
  const key = store(API_KEY);
  if (!key) {
    openKeyDialog();
    throw new UserError("Bitte zuerst deinen kostenlosen Gemini-Key eintragen.");
  }
  if (!navigator.onLine) throw new UserError("Du bist gerade offline. Für neue Karten braucht ClipCards Internet, lernen geht aber auch offline.");
  let body;
  for (const [i, model] of MODELS.entries()) {
    try {
      body = await callGemini(model, key, request);
      break;
    } catch (e) {
      const msg = e.message || "";
      if (e instanceof TypeError) throw new UserError("Keine Verbindung zu Google. Prüf dein Internet und versuch es nochmal.");
      if (e.status === 400 && /api key/i.test(msg)) {
        openKeyDialog();
        throw new UserError("Der Gemini-Key ist ungültig. Bitte prüfen und neu eintragen.");
      }
      if (e.status === 401 || e.status === 403) {
        openKeyDialog();
        throw new UserError("Der Gemini-Key hat keinen Zugriff. Bitte prüfen und neu eintragen.");
      }
      if (e.status === 400 && /token|too long|exceeds/i.test(msg)) {
        throw new UserError("Das Video ist zu lang für das Gratis-Kontingent. Probier ein kürzeres (bis ca. 30 Minuten).");
      }
      if (e.status === 400) {
        throw new UserError((request.video ? "Gemini konnte das Video nicht öffnen. Ist es öffentlich? " : "KI-Fehler: ") + msg);
      }
      if (i === MODELS.length - 1) {
        if (e.status === 429) throw new UserError("Gratis-Limit erreicht. Warte kurz (oder bis morgen) und versuch es nochmal.");
        if (e.name === "TimeoutError" || e.name === "AbortError") throw new UserError("Die KI hat zu lange gebraucht. Bitte nochmal versuchen.");
        throw new UserError("KI-Fehler: " + msg);
      }
    }
  }
  const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  try {
    return JSON.parse(text);
  } catch {
    throw new UserError("Die KI-Antwort war unvollständig oder wurde blockiert. Bitte nochmal versuchen.");
  }
}

function cleanQuiz(quiz) {
  return (Array.isArray(quiz) ? quiz : [])
    .filter((q) => q && q.question && Array.isArray(q.options) && q.options.length >= 2 &&
      Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.options.length)
    .map((q) => ({ question: q.question, options: q.options.slice(0, 4), correct: q.correct, explanation: q.explanation || "" }))
    .filter((q) => q.correct < q.options.length)
    .slice(0, 8);
}

async function generateFromVideo(videoUrl) {
  const out = await askGemini({
    system: VIDEO_SYSTEM,
    schema: VIDEO_SCHEMA,
    video: true,
    parts: [
      { fileData: { fileUri: videoUrl, mimeType: "video/*" } },
      { text: "Erstelle Zusammenfassung, Lernkarten und Quiz zu diesem Video." },
    ],
  });
  const cards = (Array.isArray(out.cards) ? out.cards : [])
    .filter((c) => c && c.question && c.answer)
    .map((c) => {
      const validTime = Number.isInteger(c.seconds) && c.seconds >= 0 && (!Number.isInteger(out.duration) || c.seconds < out.duration);
      return { question: c.question, answer: c.answer, ...(validTime ? { seconds: c.seconds } : {}) };
    })
    .slice(0, 10);
  if (!out.summary || cards.length === 0) throw new UserError("Die KI hat keine Karten erstellt. Bitte nochmal versuchen.");
  return { title: out.title, summary: out.summary, cards, quiz: cleanQuiz(out.quiz) };
}

async function generateQuizFor(video) {
  const material = `Titel: ${video.title}\n\nZusammenfassung:\n${video.summary}\n\nLernkarten:\n` +
    video.cards.map((c) => `- ${c.question} → ${c.answer}`).join("\n");
  const quiz = cleanQuiz(await askGemini({ system: QUIZ_SYSTEM, schema: QUIZ_SCHEMA, parts: [{ text: material }] }));
  if (!quiz.length) throw new UserError("Die KI hat kein Quiz erstellt. Bitte nochmal versuchen.");
  return quiz;
}

// ---------- Zustand ----------
let activeId = null;          // geöffnetes Video
let folderFilter = "all";     // "all" | "none" | Fach-ID
let view = "empty";           // "empty" | "video" | "folder" | "loading"
let tab = "learn";            // "learn" | "quiz" | "all"
let session = null;           // Lernmodus
let quiz = null;              // Quizmodus

function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.remove("undo");
  el.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("show"), 2400);
}
// Hinweis mit „Rückgängig“-Knopf (6 Sekunden)
function undoToast(text, undo) {
  const el = $("#toast");
  el.innerHTML = `<span>${esc(text)}</span><button type="button">Rückgängig</button>`;
  el.classList.add("show", "undo");
  clearTimeout(toast.t);
  el.querySelector("button").onclick = () => {
    el.classList.remove("show", "undo");
    undo();
    toast("Wiederhergestellt");
  };
  toast.t = setTimeout(() => el.classList.remove("show", "undo"), 6000);
}

function inFilter(v) {
  if (folderFilter === "all") return true;
  if (folderFilter === "none") return !v.folderId || !folderOf(v.folderId);
  return v.folderId === folderFilter;
}

// ---------- Seitenleiste ----------
function renderSidebar() {
  const videos = loadVideos();
  const folders = loadFolders();
  const count = (fid) => videos.filter((v) => v.folderId === fid).length;
  const loose = videos.filter((v) => !v.folderId || !folderOf(v.folderId)).length;
  $("#folders").innerHTML = `
    <button class="fold ${folderFilter === "all" ? "on" : ""}" data-f="all"><i style="background:var(--ink)"></i>Alle<span>${videos.length}</span></button>
    ${folders.map((f) => `<button class="fold ${folderFilter === f.id ? "on" : ""}" data-f="${esc(f.id)}"><i style="background:${esc(f.color)}"></i>${esc(f.name)}<span>${count(f.id)}</span></button>`).join("")}
    ${folders.length && loose ? `<button class="fold ${folderFilter === "none" ? "on" : ""}" data-f="none"><i style="background:var(--line)"></i>Ohne Fach<span>${loose}</span></button>` : ""}
    <button class="fold add-fold" id="newFolder">+ Neues Fach</button>`;

  const q = $("#search").value.trim().toLowerCase();
  const list = videos
    .filter(inFilter)
    .filter((v) => !q || [v.title, v.channel, v.summary, ...v.cards.flatMap((c) => [c.question, c.answer])]
      .some((t) => (t || "").toLowerCase().includes(q)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  $("#list").innerHTML = list.length
    ? list.map((v) => {
        const f = folderOf(v.folderId);
        const hard = v.cards.filter((c) => c.hard).length;
        return `
        <button class="item ${v.id === activeId && view === "video" ? "active" : ""}" data-id="${esc(v.id)}">
          <img src="${thumb(v.videoId)}" alt="" loading="lazy">
          <span><b>${esc(v.title || v.videoId)}</b>
          <small>${f ? `<em style="color:${esc(f.color)}">●</em> ${esc(f.name)} · ` : ""}${v.cards.length} Karten${hard ? ` · <em class="hardtag">${hard} schwer</em>` : ""}</small></span>
        </button>`;
      }).join("")
    : `<div class="lib-empty">${q ? "Nichts gefunden." : folderFilter === "all" ? "Hier landen deine Videos." : "In diesem Fach ist noch nichts."}</div>`;

  // Fach-Auswahl im Formular aktuell halten
  const sel = $("#addFolder");
  const current = sel.value;
  sel.innerHTML = `<option value="">Ohne Fach</option>` + folders.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join("");
  sel.value = folders.some((f) => f.id === current) ? current : (folders.some((f) => f.id === folderFilter) ? folderFilter : "");
  $("#navHome").classList.toggle("on", view === "home");
  syncMobileNav();
}

$("#folders").addEventListener("click", (e) => {
  if (e.target.closest("#newFolder")) return openFolderDialog();
  const b = e.target.closest(".fold");
  if (!b) return;
  folderFilter = b.dataset.f;
  if (folderFilter === "all") { renderSidebar(); return; }
  $("#addFolder").value = folderFilter === "none" ? "" : folderFilter;
  if (folderFilter === "none") renderSidebar(); else showFolder(folderFilter);
});
$("#list").onclick = (e) => { const b = e.target.closest(".item"); if (b) showVideo(b.dataset.id); };
let searchTimer; $("#search").oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(renderSidebar, 150); };

$("#navHome").onclick = () => { folderFilter = "all"; renderHome(); };

// ---------- Handy: Leiste unten ----------
const isPhone = () => matchMedia("(max-width: 880px)").matches;
function syncMobileNav() {
  updateDueBadge();
  document.body.dataset.view = view;
  const lib = document.body.classList.contains("show-lib");
  const adding = document.body.classList.contains("adding");
  $$(".tabbar button").forEach((b) => b.classList.toggle("on",
    b.dataset.go === "lib" ? lib : b.dataset.go === "new" ? adding && !lib : b.dataset.go === "home" ? view === "home" && !lib && !adding : false));
}
$(".tabbar").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const go = b.dataset.go;
  const body = document.body.classList;
  if (go === "rewards") return openRewards();
  body.remove("show-lib", "adding");
  if (go === "home") { folderFilter = "all"; renderHome(); }
  else if (go === "lib") { body.add("show-lib"); renderSidebar(); }
  else if (go === "new") { body.add("adding"); syncMobileNav(); setTimeout(() => $("#url").focus(), 50); }
  scrollTo({ top: 0 });
});
// Auswahl eines Videos/Fachs schließt Bibliothek bzw. Eingabe und springt nach oben
document.addEventListener("click", (e) => {
  if (!e.target.closest(".item, .tile, .act, .crumb, .fold[data-f]:not([data-f='all']):not([data-f='none'])")) return;
  document.body.classList.remove("show-lib", "adding");
  syncMobileNav();
  if (isPhone()) scrollTo({ top: 0 });
});

// Wischen: nach dem Umdrehen nach rechts = gewusst, nach links = nochmal
function attachSwipe(el) {
  let x0 = null, y0 = 0, dx = 0, moved = false;
  el.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; dx = 0; moved = false; });
  el.addEventListener("pointermove", (e) => {
    if (x0 === null || !session?.flipped) return;
    dx = e.clientX - x0;
    if (!moved && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - y0)) { moved = true; el.setPointerCapture?.(e.pointerId); }
    if (moved) {
      el.style.transition = "none";
      el.style.transform = `translateX(${dx}px) rotate(${dx / 25}deg)`;
      el.style.boxShadow = `0 0 0 3px ${dx > 0 ? "var(--ok)" : "var(--danger)"}`;
      el.style.borderRadius = "10px";
    }
  });
  const end = () => {
    if (x0 === null) return;
    x0 = null;
    if (!moved) return;
    el.style.transition = ""; el.style.boxShadow = "";
    if (Math.abs(dx) > 90) { el.style.transform = ""; grade(dx > 0); }
    else el.style.transform = "";
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("click", () => { if (!moved) flip(); moved = false; });
}
$(".brand").addEventListener("click", (e) => { if (view !== "home") { e.preventDefault(); folderFilter = "all"; renderHome(); } });

// ---------- Ansichten ----------
const renderEmpty = () => renderHome();

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Noch wach?" : h < 11 ? "Guten Morgen!" : h < 17 ? "Hallo!" : h < 22 ? "Guten Abend!" : "Späte Lernrunde?";
}

function renderHome() {
  view = "home"; activeId = null; session = null; quiz = null;
  const videos = loadVideos().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const s = loadStats();
  const today = Math.floor(s.days[dayKey()] || 0);
  const streak = streakOf(s);
  const lv = levelOf(s.xp), from = xpForLevel(lv), to = xpForLevel(lv + 1);
  const cards = videos.reduce((n, v) => n + v.cards.length, 0);
  const hard = videos.reduce((n, v) => n + v.cards.filter((c) => c.hard).length, 0);
  const due = countCards(videos, isDue);
  const quizN = videos.reduce((n, v) => n + v.quiz.length, 0);
  const exams = loadFolders()
    .map((f) => ({ f, p: examPlan(f, videos.filter((v) => v.folderId === f.id)) }))
    .filter((x) => x.p).sort((a, b) => a.p.days - b.p.days);
  const last = videos[0];
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return d; });
  const mood = !videos.length ? "Los geht's mit deinem ersten Video!"
    : today >= dailyGoal() ? "Tagesziel geschafft, stark!"
    : streak >= 3 ? `${streak} Tage am Stück, weiter so!`
    : hard ? `${hard} ${hard === 1 ? "Karte wartet" : "Karten warten"} auf eine zweite Chance.`
    : "Bereit für eine Runde?";

  $("#view").innerHTML = `
    <div class="hello">
      <div><h1 class="serif">${greeting()}</h1><span class="hand">${mood}</span></div>
    </div>
    <div class="stats">
      <div class="stat" style="--tint:#ff6a1f"><small>Lernserie</small><div class="big-n">${streak} ${streak === 1 ? "Tag" : "Tage"} 🔥</div>
        <div class="week">${week.map((d) => `<i class="${s.days[dayKey(d)] ? "on" : ""} ${dayKey(d) === dayKey() ? "today" : ""}"><span>${"SMDMDFS"[d.getDay()]}</span></i>`).join("")}</div></div>
      <div class="stat" style="--tint:#2f7d4f"><small>Heute gelernt</small><div class="big-n">${today} <span style="font-size:18px;color:var(--muted)">/ ${dailyGoal()}</span></div>
        <div class="sub">${today >= dailyGoal() ? "Tagesziel erreicht 🎉" : `Noch ${dailyGoal() - today} Karten bis zum Tagesziel`}</div>
        <div class="meter"><span style="width:${Math.min(100, (today / dailyGoal()) * 100)}%"></span></div></div>
      <div class="stat" id="statLevel" style="--tint:#7c3aed;cursor:pointer" title="Belohnungen ansehen"><small>Level</small><div class="big-n">${lv}</div>
        <div class="sub">${s.xp} XP · noch ${to - s.xp} bis Level ${lv + 1}</div>
        <div class="meter"><span style="width:${((s.xp - from) / (to - from)) * 100}%"></span></div>
        <div class="next-reward">${nextReward(lv) ? `Nächste Belohnung: <b>${nextReward(lv).name}</b> (Level ${nextReward(lv).level})` : "Alle Belohnungen freigeschaltet!"}</div></div>
      <div class="stat" style="--tint:#2563eb"><small>Deine Sammlung</small><div class="big-n">${cards}</div>
        <div class="sub">Karten aus ${videos.length} ${videos.length === 1 ? "Video" : "Videos"} · ${quizN} Quizfragen</div></div>
    </div>
    ${videos.length ? `
    ${exams.map(({ f, p }) => `
      <button class="exam-banner" data-folder="${esc(f.id)}" style="--fc:${esc(f.color)}">
        <span class="exam-ic">🎓</span>
        <span class="eb-txt"><b>${esc(f.name)}: Prüfung ${daysText(p.days)}</b><small>${p.mastered}/${p.total} Karten sitzen${p.open ? ` · heute ${p.perDay} ${p.perDay === 1 ? "Karte" : "Karten"} empfohlen` : " · bereit!"}</small></span>
        <span class="exam-count"><b>${p.days}</b><small>${p.days === 1 ? "Tag" : "Tage"}</small></span>
      </button>`).join("")}
    <div class="actions-row">
      <button class="act due" id="actDue" ${due ? "" : "disabled"}><span class="em">📅</span><small>Wiederholen</small><b>${due ? `Heute fällig: ${due} ${due === 1 ? "Karte" : "Karten"}` : "Für heute alles wiederholt ✓"}</b></button>
      <button class="act continue" id="actContinue"><img src="${thumb(last.videoId)}" alt=""><small>Weiterlernen</small><b>${esc(last.title || last.videoId)}</b></button>
      <button class="act mix" id="actMix" ${quizN ? "" : "disabled"}><span class="em">🎲</span><small>Zufalls-Quiz</small><b>Gemischt aus allen Fächern</b></button>
    </div>
    ${hard ? `<button class="hard-link" id="actHard">🎯 ${hard} schwierige ${hard === 1 ? "Karte" : "Karten"} gezielt üben →</button>` : ""}
    <div class="sec-title"><h3 class="serif">Zuletzt hinzugefügt</h3></div>
    <div class="tiles">${videos.slice(0, 8).map((v) => {
      const f = folderOf(v.folderId);
      return `<button class="tile" data-id="${esc(v.id)}"><img src="${thumb(v.videoId)}" alt="" loading="lazy"><b>${esc(v.title || v.videoId)}</b><small>${f ? `<em style="color:${esc(f.color)};font-style:normal">●</em> ${esc(f.name)} · ` : ""}${v.cards.length} Karten</small></button>`;
    }).join("")}</div>` : `
    <div class="empty">
      <div class="fan"><i></i><i></i><i></i></div>
      <h2 class="serif">Noch keine Karten in Sicht.</h2>
      <p>Kopier einen Link von YouTube, füg ihn oben ein und klick auf „Karten machen“. Für jedes Video gibt es <b>25 XP</b>, für jede gewusste Karte <b>10 XP</b>.</p>
      <button class="demo-btn" data-demo>Beispiel ansehen: „Was ist ein neuronales Netz?“</button>
      <span class="hand">Tipp: Leg dir links Fächer an, z. B. „Bio“ oder „Mathe“!</span>
    </div>`}`;
  $$(".tile").forEach((b) => (b.onclick = () => showVideo(b.dataset.id)));
  $("#statLevel").onclick = openRewards;
  $("#actContinue") && ($("#actContinue").onclick = () => showVideo(last.id));
  $("#actHard") && ($("#actHard").onclick = () => showPractice("hard"));
  $("#actDue") && ($("#actDue").onclick = () => showPractice("due"));
  $$(".exam-banner").forEach((b) => (b.onclick = () => { folderFilter = b.dataset.folder; showFolder(b.dataset.folder); }));
  $("#actMix") && ($("#actMix").onclick = () => showPractice("quiz"));
  renderSidebar();
}

function showPractice(mode) {
  view = "practice"; activeId = mode; session = null; quiz = null;
  tab = mode === "quiz" ? "quiz" : "learn";
  const scope = currentScope();
  const head = {
    quiz: ["🎲", "Zufalls-Quiz", "Fragen aus all deinen Videos, bunt gemischt."],
    hard: ["🎯", "Schwierige Karten", "Alles, was du zuletzt nicht wusstest, aus allen Fächern."],
    due: ["📅", "Heute fällig", "Karten, die laut Plan heute wiederholt werden sollten. Gewusste kommen erst in ein paar Tagen wieder."],
  }[mode];
  $("#view").innerHTML = `
    <div class="practice-head">
      <span class="em">${head[0]}</span>
      <div><h2 class="serif">${head[1]}</h2><p>${head[2]}</p></div>
    </div>
    <div id="area"></div>`;
  if (mode === "quiz") renderQuiz(scope);
  else { startSession(scope, mode); renderLearn(scope); }
  renderSidebar();
}

const LOADING_LINES = [
  "Die KI schaut sich das Video an …",
  "Sie sucht die wichtigsten Punkte heraus …",
  "Sie schreibt die Lernkarten …",
  "Und bastelt noch ein Quiz …",
];
function renderLoading(lines = LOADING_LINES, hint = "Dauert meist 10–40 Sekunden.") {
  view = "loading";
  document.body.classList.remove("show-lib", "adding");
  syncMobileNav();
  scrollTo({ top: 0 });
  let i = 0;
  $("#view").innerHTML = `
    <div class="loading">
      <div class="shuffle"><i></i><i></i><i></i></div>
      <h2 class="serif" id="loadLine">${lines[0]}</h2>
      <p>${hint}</p>
    </div>`;
  const timer = setInterval(() => {
    const el = $("#loadLine");
    if (!el) return clearInterval(timer);
    i = Math.min(i + 1, lines.length - 1);
    el.textContent = lines[i];
  }, 5000);
}

function folderSelect(selected, id) {
  return `<select class="chip select" id="${id}" title="Fach">
    <option value="">Ohne Fach</option>
    ${loadFolders().map((f) => `<option value="${esc(f.id)}" ${f.id === selected ? "selected" : ""}>${esc(f.name)}</option>`).join("")}
  </select>`;
}

function showVideo(id, keepTab) {
  const v = getVideo(id);
  if (!v) return renderEmpty();
  if (activeId !== id || view !== "video") { session = null; quiz = null; }
  activeId = id;
  view = "video";
  if (!keepTab) tab = "learn";
  const f = folderOf(v.folderId);
  const paras = v.summary.split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join("");
  $("#view").innerHTML = `
    <div class="video-head">
      <a class="thumb" href="${esc(v.url)}" target="_blank" rel="noopener" title="Auf YouTube ansehen"><img src="${thumb(v.videoId)}" alt=""></a>
      <div>
        ${f ? `<button class="crumb" data-folder="${esc(f.id)}"><i style="background:${esc(f.color)}"></i>${esc(f.name)}</button>` : ""}
        <h2 class="serif">${esc(v.title || v.videoId)}</h2>
        <div class="meta">${v.channel ? esc(v.channel) + " · " : ""}${v.cards.length} Karten · ${v.quiz.length ? v.quiz.length + " Quizfragen · " : ""}${new Date(v.createdAt).toLocaleDateString("de")}</div>
        <div class="actions">
          ${folderSelect(v.folderId, "moveFolder")}
          <a class="chip" href="${esc(v.url)}" target="_blank" rel="noopener">Video ansehen</a>
          <button class="chip" id="shareVideo">Teilen</button>
          <button class="chip danger" id="del">Löschen</button>
        </div>
      </div>
    </div>
    <div class="summary"><span class="tag">Zusammenfassung</span><button class="speak sm" id="speakSummary" title="Vorlesen" aria-label="Zusammenfassung vorlesen">🔊</button>${paras}</div>
    <div class="tabs">
      <h3 class="serif">Üben</h3>
      <button class="tab ${tab === "learn" ? "on" : ""}" data-tab="learn">Lernkarten</button>
      <button class="tab ${tab === "quiz" ? "on" : ""}" data-tab="quiz">Quiz</button>
      <button class="tab ${tab === "all" ? "on" : ""}" data-tab="all">Alle Karten</button>
    </div>
    <div id="area"></div>`;
  $(".crumb")?.addEventListener("click", (e) => { folderFilter = e.currentTarget.dataset.folder; showFolder(folderFilter); });
  $("#moveFolder").onchange = (e) => {
    const fid = e.target.value || null;
    updateVideo(id, (x) => { x.folderId = fid; });
    toast(fid ? `In „${folderOf(fid).name}“ verschoben` : "Aus dem Fach genommen");
    showVideo(id, true);
  };
  $("#shareVideo").onclick = () => shareSet([v], null, v.title);
  $("#speakSummary").onclick = () => speak(v.summary);
  $("#del").onclick = () => {
    const all = loadVideos();
    const pos = all.findIndex((x) => x.id === id);
    const removed = all[pos];
    saveVideos(all.filter((x) => x.id !== id));
    renderEmpty();
    undoToast("Video gelöscht", () => {
      const list = loadVideos();
      list.splice(Math.min(pos, list.length), 0, removed);
      saveVideos(list);
      showVideo(id);
    });
  };
  $$(".tab").forEach((b) => (b.onclick = () => { tab = b.dataset.tab; showVideo(id, true); }));
  if (tab === "learn") renderLearn({ key: v.id, videos: [v] });
  else if (tab === "quiz") renderQuiz({ key: v.id, videos: [v] });
  else renderAllCards(v);
  renderSidebar();
}

// ---------- Prüfungsmodus ----------
function examOf(f) {
  if (!f?.exam) return null;
  const days = Math.round((new Date(f.exam + "T12:00") - new Date(dayKey() + "T12:00")) / 86400000);
  return days >= 0 ? { date: f.exam, days } : null;
}
function examPlan(f, videos) {
  const ex = examOf(f);
  if (!ex) return null;
  const total = countCards(videos, () => true);
  const mastered = countCards(videos, isMastered);
  const open = total - mastered;
  const perDay = open ? Math.ceil(open / Math.max(ex.days, 1)) : 0;
  return { ...ex, total, mastered, open, perDay };
}
const examDateText = (d) => new Date(d + "T12:00").toLocaleDateString("de", { weekday: "short", day: "numeric", month: "long" });
const daysText = (n) => (n === 0 ? "heute" : n === 1 ? "morgen" : `in ${n} Tagen`);
function examBox(f, videos) {
  const p = examPlan(f, videos);
  if (!p) return `<button class="exam-set" id="setExam">🎓 Prüfungsdatum eintragen</button>`;
  return `
    <div class="exam">
      <div class="exam-top"><span class="exam-ic">🎓</span><div><b>Prüfung ${daysText(p.days)}</b><small>${examDateText(p.date)}</small></div>
        <div class="exam-count"><b>${p.days}</b><small>${p.days === 1 ? "Tag" : "Tage"}</small></div></div>
      <div class="meter"><span style="width:${p.total ? (p.mastered / p.total) * 100 : 0}%"></span></div>
      <div class="exam-sub">${p.mastered} von ${p.total} Karten sitzen schon${p.open ? ` · Empfehlung: <b>heute ${p.perDay} ${p.perDay === 1 ? "Karte" : "Karten"}</b> lernen` : " · Du bist bereit! 💪"}</div>
    </div>`;
}

function showFolder(fid) {
  const f = folderOf(fid);
  if (!f) { folderFilter = "all"; return renderEmpty(); }
  if (view !== "folder" || activeId !== fid) { session = null; quiz = null; }
  view = "folder";
  activeId = fid;
  const videos = loadVideos().filter((v) => v.folderId === fid).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const cards = videos.reduce((n, v) => n + v.cards.length, 0);
  const hard = videos.reduce((n, v) => n + v.cards.filter((c) => c.hard).length, 0);
  const quizCount = videos.reduce((n, v) => n + v.quiz.length, 0);
  if (!["learn", "quiz"].includes(tab)) tab = "learn";
  $("#view").innerHTML = `
    <div class="folder-head" style="--fc:${esc(f.color)}">
      <div class="folder-tab"></div>
      <div class="folder-body">
        <span class="label">Fach</span>
        <h2 class="serif">${esc(f.name)}</h2>
        <div class="meta">${videos.length} ${videos.length === 1 ? "Video" : "Videos"} · ${cards} Karten${hard ? ` · ${hard} schwer` : ""} · ${quizCount} Quizfragen</div>
        ${examBox(f, videos)}
        <div class="actions">
          <button class="chip" id="renameFolder">Bearbeiten</button>
          <button class="chip" id="shareFolder" ${cards ? "" : "disabled"}>Fach teilen</button>
          <button class="chip" id="exportFolder" ${cards ? "" : "disabled"}>Für Anki/Quizlet exportieren</button>
          <button class="chip danger" id="deleteFolder">Fach löschen</button>
        </div>
      </div>
    </div>
    ${videos.length ? `
      <div class="tiles">${videos.map((v) => `
        <button class="tile" data-id="${esc(v.id)}"><img src="${thumb(v.videoId)}" alt="" loading="lazy"><b>${esc(v.title || v.videoId)}</b><small>${v.cards.length} Karten</small></button>`).join("")}
      </div>
      <div class="tabs">
        <h3 class="serif">Ganzes Fach üben</h3>
        <button class="tab ${tab === "learn" ? "on" : ""}" data-tab="learn">Lernkarten</button>
        <button class="tab ${tab === "quiz" ? "on" : ""}" data-tab="quiz">Quiz</button>
      </div>
      <div id="area"></div>`
    : `<div class="empty small"><p>Noch keine Videos in diesem Fach. Wähl oben beim Einfügen eines Links das Fach „${esc(f.name)}“ aus, oder verschieb ein vorhandenes Video hierher.</p></div>`}`;
  $$(".tile").forEach((b) => (b.onclick = () => showVideo(b.dataset.id)));
  $$(".tab").forEach((b) => (b.onclick = () => { tab = b.dataset.tab; showFolder(fid); }));
  $("#renameFolder").onclick = () => openFolderDialog(f);
  $("#shareFolder").onclick = () => shareSet(videos, f, f.name);
  $("#setExam")?.addEventListener("click", () => openFolderDialog(f, true));
  $("#exportFolder").onclick = () => exportTsv(videos, f.name);
  $("#deleteFolder").onclick = () => {
    if (!confirm(`Fach „${f.name}“ löschen? Die Videos bleiben erhalten und landen in „Ohne Fach“.`)) return;
    saveFolders(loadFolders().filter((x) => x.id !== fid));
    saveVideos(loadVideos().map((v) => (v.folderId === fid ? { ...v, folderId: null } : v)));
    folderFilter = "all";
    toast("Fach gelöscht");
    renderEmpty();
  };
  if (videos.length) {
    if (tab === "learn") renderLearn({ key: "f:" + fid, videos, defaultFilter: examOf(f) && countCards(videos, isDue) ? "due" : "all" });
    else renderQuiz({ key: "f:" + fid, videos });
  }
  renderSidebar();
}

// ---------- Alle Karten + Bearbeiten ----------
function renderAllCards(v) {
  $("#area").innerHTML = `
    <div class="grid">${v.cards.map((c, i) => `
      <div class="mini-wrap">
        <div class="mini" data-i="${i}"><div class="in">
          <div class="face front"><small>Karte ${i + 1} · ${c.box ? `Stufe ${c.box}/5` : "neu"}${c.hard ? ' · <em class="hardtag">schwer</em>' : ""}</small><div class="q">${esc(c.question)}</div></div>
          <div class="face back"><small>Antwort</small><div class="a">${esc(c.answer)}</div></div>
        </div></div>
        <div class="mini-tools"><button data-edit="${i}">Bearbeiten</button><button data-remove="${i}">Löschen</button>${Number.isFinite(c.seconds) ? `<a href="${esc(timeUrl(v, c.seconds))}" target="_blank" rel="noopener">▶ ca. ${fmtTime(c.seconds)}</a>` : ""}</div>
      </div>`).join("")}
      <button class="add-card" id="addCard"><span>+</span>Karte hinzufügen</button>
    </div>
    <div class="below"><button class="chip" id="exportVideo">Für Anki/Quizlet exportieren</button></div>`;
  $$(".mini").forEach((el) => (el.onclick = () => el.classList.toggle("flip")));
  $$("[data-edit]").forEach((b) => (b.onclick = () => openCardDialog(v.id, Number(b.dataset.edit))));
  $$("[data-remove]").forEach((b) => (b.onclick = () => {
    const idx = Number(b.dataset.remove);
    const removed = v.cards[idx];
    updateVideo(v.id, (x) => x.cards.splice(idx, 1));
    session = null; // Kartennummern haben sich verschoben
    showVideo(v.id, true);
    undoToast("Karte gelöscht", () => { updateVideo(v.id, (x) => x.cards.splice(idx, 0, removed)); session = null; showVideo(v.id, true); });
  }));
  $("#addCard").onclick = () => openCardDialog(v.id, -1);
  $("#exportVideo").onclick = () => exportTsv([v], v.title);
}

// ---------- Lernmodus ----------
// ---------- Videostelle & Vorlesen ----------
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
const timeUrl = (v, sec) => `https://www.youtube.com/watch?v=${encodeURIComponent(v.videoId)}&t=${Math.max(0, Math.floor(sec))}s`;
function speak(text) {
  if (!("speechSynthesis" in window)) return toast("Vorlesen wird von diesem Browser nicht unterstützt");
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "de-DE";
  const voice = speechSynthesis.getVoices().find((v) => v.lang?.startsWith("de"));
  if (voice) u.voice = voice;
  u.rate = loadSettings().rate || 1;
  speechSynthesis.speak(u);
}
const stopSpeaking = () => { if ("speechSynthesis" in window) speechSynthesis.cancel(); };

// ---------- Wiederholung nach Plan (Leitner-Stufen) ----------
// Stufe 0 = neu/vergessen (heute), dann 1, 3, 7, 14, 30 Tage Abstand.
const INTERVALS = [0, 1, 3, 7, 14, 30];
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); };
const isDue = (c) => !c.due || c.due <= dayKey();
const isMastered = (c) => (c.box || 0) >= 3;
const countCards = (videos, fn) => videos.reduce((n, v) => n + v.cards.filter(fn).length, 0);

function startSession(scope, filter = "all") {
  const test = filter === "hard" ? (c) => c.hard : filter === "due" ? isDue : () => true;
  const items = scope.videos.flatMap((v) => v.cards.map((c, i) => ({ vid: v.id, i, ok: test(c) }))).filter((it) => it.ok);
  session = { key: scope.key, filter, items, queue: shuffle(items.map((_, n) => n)), known: 0, firstTry: 0, missed: new Set(), flipped: false };
}

function renderLearn(scope) {
  const counts = {
    all: countCards(scope.videos, () => true),
    due: countCards(scope.videos, isDue),
    hard: countCards(scope.videos, (c) => c.hard),
  };
  if (!session || session.key !== scope.key) startSession(scope, scope.defaultFilter || "all");
  const s = session;
  const modeBtn = (f, label) => `<button class="mode ${s.filter === f ? "on" : ""}" data-mode="${f}" ${counts[f] || f === "all" ? "" : "disabled"}>${label} (${counts[f]})</button>`;
  const modes = `<div class="modes">${modeBtn("all", "Alle")}${modeBtn("due", "Heute fällig")}${modeBtn("hard", "Schwierige")}</div>`;
  const total = s.items.length;
  if (!total) {
    const msg = s.filter === "due" ? "Für heute ist alles wiederholt! 🎉" : s.filter === "hard" ? "Keine schwierigen Karten." : "Keine Karten hier.";
    $("#area").innerHTML = modes + `<div class="done"><span class="hand">${msg}</span><p>${s.filter === "due" ? "Die nächsten Karten werden in den kommenden Tagen fällig." : "Füg im Tab „Alle Karten“ welche hinzu."}</p></div>`;
  } else if (!s.queue.length) {
    const pct = Math.round((s.firstTry / total) * 100);
    const praise = pct === 100 ? "Perfekt, alles gewusst!" : pct >= 70 ? "Stark, fast alles drin!" : pct >= 40 ? "Guter Anfang, nochmal?" : "Übung macht den Meister!";
    const latest = fresh(scope).videos;
    const hardLeft = countCards(latest, (c) => c.hard);
    const nextDue = latest.flatMap((v) => v.cards.map((c) => c.due)).filter((d) => d && d > dayKey()).sort()[0];
    $("#area").innerHTML = modes + `
      <div class="done">
        <span class="hand">${praise}</span>
        <div class="score serif">${s.firstTry} / ${total}</div>
        <p>beim ersten Versuch gewusst${nextDue ? ` · nächste Wiederholung am ${new Date(nextDue + "T12:00").toLocaleDateString("de", { weekday: "long", day: "numeric", month: "long" })}` : ""}</p>
        <div class="grade">
          <button class="yes" id="again">Nochmal lernen</button>
          ${hardLeft ? `<button id="againHard">Schwierige üben (${hardLeft})</button>` : ""}
        </div>
      </div>`;
    $("#again").onclick = () => { startSession(fresh(scope), "all"); renderLearn(fresh(scope)); };
    $("#againHard") && ($("#againHard").onclick = () => { startSession(fresh(scope), "hard"); renderLearn(fresh(scope)); });
  } else {
    const it = s.items[s.queue[0]];
    const v = getVideo(it.vid);
    const card = v?.cards[it.i];
    if (!card) { session = null; return renderLearn(fresh(scope)); } // Karte/Video inzwischen gelöscht
    const stage = card.box ? `Stufe ${card.box}/5` : "neu";
    $("#area").innerHTML = modes + `
      <div class="learn">
        <div class="progress"><span>${s.known} / ${total} gewusst</span><div class="bar"><span style="width:${(s.known / total) * 100}%"></span></div><span>${s.queue.length} übrig</span></div>
        <div class="big ${s.flipped ? "flip" : ""}" id="big" tabindex="0" role="button" aria-label="Karte umdrehen">
          <div class="in">
            <div class="face front"><small>${scope.videos.length > 1 ? esc(v.title) + " · " : ""}${stage}${card.hard ? ' · <em class="hardtag">schwer</em>' : ""}</small><div class="q">${esc(card.question)}</div><div class="flip-hint">${isPhone() ? "Tippen zum Umdrehen" : "Klicken zum Umdrehen"}</div></div>
            <div class="face back"><small>Antwort</small><div class="a">${esc(card.answer)}</div>
              ${Number.isFinite(card.seconds) ? `<a class="jump" href="${esc(timeUrl(v, card.seconds))}" target="_blank" rel="noopener">▶ Im Video ab ca. ${fmtTime(card.seconds)}</a>` : ""}
              <div class="flip-hint">${isPhone() ? "Wisch nach rechts = gewusst, nach links = nochmal" : "Und, wusstest du's?"}</div></div>
          </div>
          <button class="speak" id="speak" title="Vorlesen" aria-label="Vorlesen">🔊</button>
        </div>
        <div class="grade ${s.flipped ? "" : "wait"}">
          <button class="no" id="no">Nochmal</button>
          <button class="yes" id="yes">Gewusst</button>
        </div>
        <div class="keys"><kbd>Leertaste</kbd> umdrehen · <kbd>1</kbd> nochmal · <kbd>2</kbd> gewusst · <kbd>V</kbd> vorlesen</div>
      </div>`;
    attachSwipe($("#big"));
    $("#no").onclick = () => grade(false);
    $("#yes").onclick = () => grade(true);
    $("#speak").onclick = (e) => { e.stopPropagation(); speak(session.flipped ? card.answer : card.question); };
    $(".jump")?.addEventListener("click", (e) => e.stopPropagation());
  }
  $$("[data-mode]").forEach((b) => (b.onclick = () => { startSession(fresh(scope), b.dataset.mode); renderLearn(fresh(scope)); }));
}

// Scope mit aktuellen Daten neu laden (Karten-Markierungen ändern sich beim Lernen)
function fresh(scope) {
  return { key: scope.key, videos: scope.videos.map((v) => getVideo(v.id)).filter(Boolean) };
}
function currentScope() {
  if (view === "video") return { key: activeId, videos: [getVideo(activeId)].filter(Boolean) };
  if (view === "folder") return { key: "f:" + activeId, videos: loadVideos().filter((v) => v.folderId === activeId) };
  if (view === "practice") return { key: "p:" + activeId, videos: loadVideos() };
  return null;
}

function flip() {
  if (!session || tab !== "learn" || !$("#big")) return;
  session.flipped = !session.flipped;
  $("#big").classList.toggle("flip", session.flipped);
  $(".learn .grade").classList.toggle("wait", !session.flipped);
}

function grade(knew) {
  const s = session;
  const big = $("#big");
  if (!s || !s.flipped || !s.queue.length || !big || s.busy) return;
  s.busy = true;
  const n = s.queue.shift();
  const it = s.items[n];
  const button = knew ? $("#yes") : $("#no");
  stopSpeaking();
  const before = getVideo(it.vid)?.cards[it.i];
  const repeatToday = before?.seen === dayKey(); // heute schon einmal gewusst → weniger XP, zählt nicht doppelt
  if (knew) {
    s.known++;
    const firstTry = !s.missed.has(n);
    if (firstTry) s.firstTry++;
    updateVideo(it.vid, (v) => {
      const c = v.cards[it.i];
      if (!c) return;
      // Eine Wiederholung am selben Tag schiebt die Karte nicht weiter nach hinten
      if (!repeatToday) {
        c.box = firstTry ? Math.min((c.box || 0) + 1, 5) : 1;
        c.due = addDays(INTERVALS[c.box]);
      }
      c.seen = dayKey();
      if (firstTry) delete c.hard;
    });
    addProgress(repeatToday ? 2 : XP.known, repeatToday ? 0 : 1, button);
  } else {
    s.missed.add(n);
    s.queue.push(n);
    updateVideo(it.vid, (v) => {
      const c = v.cards[it.i];
      if (!c) return;
      c.hard = true; c.box = 0; c.due = dayKey();
    });
    addProgress(XP.again, 0, button);
  }
  s.flipped = false;
  big.classList.add(knew ? "go-right" : "go-left");
  setTimeout(() => {
    s.busy = false;
    renderLearn(fresh(currentScope()));
    $("#big")?.classList.add("enter");
    if (!s.queue.length && s.items.length && s.firstTry / s.items.length >= 0.8) confetti();
    renderSidebar();
  }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300);
}

// ---------- Quiz ----------
function startQuiz(scope) {
  const items = shuffle(scope.videos.flatMap((v) => v.quiz.map((q) => ({ vid: v.id, title: v.title, q }))))
    .slice(0, scope.videos.length > 1 ? 15 : 10)
    .map((it) => ({ ...it, order: shuffle(it.q.options.map((_, i) => i)) }));
  quiz = { key: scope.key, items, pos: 0, score: 0, picked: null, wrong: [] };
}

function renderQuiz(scope) {
  const missing = scope.videos.filter((v) => !v.quiz.length);
  const total = scope.videos.reduce((n, v) => n + v.quiz.length, 0);
  if (!total) {
    $("#area").innerHTML = `
      <div class="done">
        <span class="hand">Noch kein Quiz da.</span>
        <p>${scope.videos.length > 1 ? `Für die Videos in diesem Fach gibt es noch keine Quizfragen.` : "Dieses Video wurde vor der Quiz-Funktion erstellt."} Die KI kann aus Zusammenfassung und Karten eins bauen.</p>
        <div class="grade"><button class="yes" id="makeQuiz">Quiz erstellen</button></div>
      </div>`;
    $("#makeQuiz").onclick = () => makeQuizzes(missing);
    return;
  }
  if (!quiz || quiz.key !== scope.key) startQuiz(scope);
  const z = quiz;
  const extra = missing.length ? `<div class="quiz-note">${missing.length} ${missing.length === 1 ? "Video hat" : "Videos haben"} noch kein Quiz. <button id="makeMissing">Jetzt erstellen</button></div>` : "";
  if (z.pos >= z.items.length) {
    const pct = Math.round((z.score / z.items.length) * 100);
    const praise = pct === 100 ? "Volle Punktzahl!" : pct >= 70 ? "Richtig gut!" : pct >= 40 ? "Da geht noch was!" : "Nochmal ran!";
    if (scope.videos.length === 1) updateVideo(scope.key, (v) => { v.quizBest = Math.max(v.quizBest || 0, pct); });
    const best = scope.videos.length === 1 ? getVideo(scope.key)?.quizBest : null;
    $("#area").innerHTML = extra + `
      <div class="done">
        <span class="hand">${praise}</span>
        <div class="score serif">${z.score} / ${z.items.length}</div>
        <p>richtig beantwortet${best != null ? ` · Bestwert: ${best} %` : ""}</p>
        <div class="grade"><button class="yes" id="quizAgain">Neues Quiz</button></div>
        ${z.wrong?.length ? `
        <div class="review">
          <h4>Das schaust du dir am besten nochmal an:</h4>
          <ul>${z.wrong.map((q) => `<li><b>${esc(q.question)}</b>Richtig: <span>${esc(q.options[q.correct])}</span>${q.explanation ? ` · ${esc(q.explanation)}` : ""}</li>`).join("")}</ul>
        </div>` : ""}
      </div>`;
    $("#quizAgain").onclick = () => { startQuiz(fresh(scope)); renderQuiz(fresh(scope)); };
    if (!z.celebrated) { z.celebrated = true; if (pct >= 80) confetti(); }
  } else {
    const it = z.items[z.pos];
    const answered = z.picked !== null;
    $("#area").innerHTML = extra + `
      <div class="quiz">
        <div class="progress"><span>Frage ${z.pos + 1} / ${z.items.length}</span><div class="bar"><span style="width:${(z.pos / z.items.length) * 100}%"></span></div><span>${z.score} richtig</span></div>
        <div class="qcard">
          <small>${scope.videos.length > 1 ? esc(it.title) : "Quiz"}</small>
          <div class="q serif">${esc(it.q.question)}</div>
          <div class="opts">${it.order.map((oi, k) => {
            let cls = "";
            if (answered) cls = oi === it.q.correct ? "right" : oi === z.picked ? "wrong" : "dim";
            return `<button class="opt ${cls}" data-o="${oi}" ${answered ? "disabled" : ""}><span>${"ABCD"[k]}</span>${esc(it.q.options[oi])}</button>`;
          }).join("")}</div>
          ${answered ? `<div class="explain ${z.picked === it.q.correct ? "ok" : "bad"}"><b>${z.picked === it.q.correct ? "Richtig!" : "Leider falsch."}</b> ${esc(it.q.explanation)}</div>` : ""}
        </div>
        <div class="grade">${answered ? `<button class="yes" id="next">${z.pos + 1 < z.items.length ? "Weiter" : "Ergebnis ansehen"}</button>` : ""}</div>
        <div class="keys"><kbd>A</kbd>–<kbd>D</kbd> antworten · <kbd>Enter</kbd> weiter</div>
      </div>`;
    $$(".opt").forEach((b) => (b.onclick = () => pick(Number(b.dataset.o))));
    $("#next") && ($("#next").onclick = nextQuestion);
  }
  $("#makeMissing") && ($("#makeMissing").onclick = () => makeQuizzes(missing));
}

function pick(optionIndex) {
  const z = quiz;
  if (!z || z.picked !== null || z.pos >= z.items.length) return;
  const button = $(`.opt[data-o="${optionIndex}"]`);
  z.picked = optionIndex;
  const right = optionIndex === z.items[z.pos].q.correct;
  if (right) z.score++; else z.wrong.push(z.items[z.pos].q);
  addProgress(right ? XP.quizRight : XP.quizWrong, 0, button);
  renderQuiz(currentScope());
}
function nextQuestion() {
  const z = quiz;
  if (!z || z.picked === null) return;
  z.pos++;
  z.picked = null;
  renderQuiz(currentScope());
}

async function makeQuizzes(all) {
  // Höchstens 5 Videos pro Klick, damit das Gratis-Limit nicht auf einmal aufgebraucht wird
  const videos = all.slice(0, 5);
  const keep = { view, activeId };
  const back = () => goBack(keep);
  renderLoading(["Die KI liest deine Karten …", "Sie denkt sich knifflige Fragen aus …", "Und falsche Antworten, die gut klingen …"], videos.length > 1 ? `Für ${videos.length} Videos, das dauert etwas.` : "Dauert meist nur ein paar Sekunden.");
  let made = 0;
  try {
    for (const v of videos) {
      const q = await generateQuizFor(v);
      updateVideo(v.id, (x) => { x.quiz = q; });
      made++;
    }
    toast(made === 1 ? "Quiz erstellt" : `${made} Quizze erstellt`);
  } catch (err) {
    toast(err instanceof UserError ? err.message : "Fehler: " + err.message);
  }
  view = keep.view; activeId = keep.activeId; quiz = null; tab = "quiz";
  back();
}

// Zurück zur vorherigen Ansicht (nach Laden oder Fehlern)
function goBack(prev) {
  if (prev.view === "video" && getVideo(prev.activeId)) return showVideo(prev.activeId, true);
  if (prev.view === "folder" && folderOf(prev.activeId)) return showFolder(prev.activeId);
  if (prev.view === "practice") return showPractice(prev.activeId);
  renderHome();
}

// ---------- Tastatur ----------
document.addEventListener("keydown", (e) => {
  if (e.target.closest?.("input, textarea, select, dialog") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (tab === "learn" && session && $("#big")) {
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); }
    else if (e.key.toLowerCase() === "v") $("#speak")?.click();
    else if (e.key === "1" || e.key === "ArrowLeft") grade(false);
    else if (e.key === "2" || e.key === "ArrowRight") grade(true);
  } else if (tab === "quiz" && quiz && $(".quiz")) {
    const k = e.key.toLowerCase();
    const idx = "abcd".indexOf(k);
    if (idx >= 0 && quiz.picked === null) { const it = quiz.items[quiz.pos]; if (it && it.order[idx] !== undefined) pick(it.order[idx]); }
    else if ((e.key === "Enter" || e.key === " ") && quiz.picked !== null) { e.preventDefault(); nextQuestion(); }
  }
});

// ---------- Neues Video ----------
$("#add").onsubmit = async (e) => {
  e.preventDefault();
  const btn = $("#addBtn"), st = $("#status");
  st.textContent = "";
  const videoId = extractVideoId($("#url").value);
  if (!videoId) { st.textContent = "Das sieht nicht nach einem YouTube-Link aus."; return; }
  const folderId = $("#addFolder").value || null;
  btn.disabled = true;
  const previous = { view, activeId };
  renderLoading();
  try {
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    const [meta, result] = await Promise.all([fetchMeta(videoId), generateFromVideo(url)]);
    const video = {
      id: uid(),
      videoId, url, folderId,
      title: meta.title || result.title,
      channel: meta.channel || "",
      summary: result.summary,
      cards: result.cards,
      quiz: result.quiz,
      createdAt: new Date().toISOString(),
    };
    saveVideos([video, ...loadVideos().filter((v) => v.videoId !== videoId)]);
    $("#url").value = "";
    $("#search").value = "";
    toast(`${video.cards.length} Karten${video.quiz.length ? ` und ${video.quiz.length} Quizfragen` : ""} erstellt`);
    addProgress(XP.newVideo, 0, $("#addBtn"));
    showVideo(video.id);
  } catch (err) {
    st.textContent = err instanceof UserError ? err.message : "Unerwarteter Fehler: " + err.message;
    goBack(previous);
  } finally {
    btn.disabled = false;
  }
};

// ---------- Dialoge ----------
function openKeyDialog() {
  $("#keyInput").value = store(API_KEY) || "";
  if (!$("#keyDialog").open) $("#keyDialog").showModal();
}
$("#keyBtn").onclick = openKeyDialog;
$("#keyCancel").onclick = () => $("#keyDialog").close();
$("#keyForm").onsubmit = () => {
  const k = $("#keyInput").value.trim();
  if (k) { store(API_KEY, k); toast("Key gespeichert"); }
};

let editingFolder = null;
function openFolderDialog(folder, focusExam) {
  editingFolder = folder || null;
  $("#folderTitle").textContent = folder ? (focusExam ? "Prüfungsdatum" : "Fach bearbeiten") : "Neues Fach";
  $("#folderName").value = folder ? folder.name : "";
  // Abgelaufene Prüfungen nicht wieder anzeigen; kein min-Attribut, sonst blockiert ein altes Datum das Speichern
  $("#folderExam").value = folder?.exam && folder.exam >= dayKey() ? folder.exam : "";
  const chosen = folder ? folder.color : COLORS[loadFolders().length % COLORS.length];
  $("#folderColors").innerHTML = COLORS.map((c) => `<label><input type="radio" name="fcolor" value="${c}" ${c === chosen ? "checked" : ""}><span style="background:${c}"></span></label>`).join("");
  $("#folderDialog").showModal();
  if (focusExam) setTimeout(() => { $("#folderExam").focus(); $("#folderExam").showPicker?.(); }, 50);
}
$("#folderCancel").onclick = () => $("#folderDialog").close();
$("#folderForm").onsubmit = () => {
  const name = $("#folderName").value.trim();
  if (!name) return;
  const color = $("#folderForm").querySelector("input[name=fcolor]:checked")?.value || COLORS[0];
  const exam = /^\d{4}-\d{2}-\d{2}$/.test($("#folderExam").value) ? $("#folderExam").value : null;
  const folders = loadFolders();
  if (editingFolder) {
    const f = folders.find((x) => x.id === editingFolder.id);
    if (f) { f.name = name; f.color = color; if (exam) f.exam = exam; else delete f.exam; }
    saveFolders(folders);
    toast("Fach gespeichert");
    showFolder(editingFolder.id);
  } else {
    const f = { id: uid(), name, color, ...(exam ? { exam } : {}) };
    saveFolders([...folders, f]);
    folderFilter = f.id;
    toast(`Fach „${name}“ angelegt`);
    showFolder(f.id);
  }
};

let editingCard = null;
function openCardDialog(videoId, index) {
  editingCard = { videoId, index };
  const c = index >= 0 ? getVideo(videoId).cards[index] : { question: "", answer: "" };
  $("#cardTitle").textContent = index >= 0 ? "Karte bearbeiten" : "Neue Karte";
  $("#cardQ").value = c.question;
  $("#cardA").value = c.answer;
  $("#cardDialog").showModal();
}
$("#cardCancel").onclick = () => $("#cardDialog").close();
$("#cardForm").onsubmit = () => {
  const question = $("#cardQ").value.trim(), answer = $("#cardA").value.trim();
  if (!question || !answer || !editingCard) return;
  const { videoId, index } = editingCard;
  updateVideo(videoId, (v) => {
    if (index >= 0) Object.assign(v.cards[index], { question, answer });
    else v.cards.push({ question, answer });
  });
  session = null;
  toast(index >= 0 ? "Karte gespeichert" : "Karte hinzugefügt");
  showVideo(videoId, true);
};

// ---------- Teilen per Link ----------
// Die Karten stecken komprimiert im Link (nach dem #). Dieser Teil wird nie an einen Server geschickt.
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function pipeBytes(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}
async function encodeShare(data) {
  const raw = new TextEncoder().encode(JSON.stringify(data));
  const packed = await pipeBytes(raw, new CompressionStream("deflate-raw"));
  let out = "";
  for (let i = 0; i < packed.length; i += 0x8000) out += String.fromCharCode(...packed.subarray(i, i + 0x8000));
  return btoa(out).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function decodeShare(code) {
  const raw = await pipeBytes(unb64url(code), new DecompressionStream("deflate-raw"));
  return JSON.parse(new TextDecoder().decode(raw));
}

async function shareSet(videos, folder, title) {
  try {
    const data = {
      app: "clipcards-share", v: 1,
      folder: folder ? { name: folder.name, color: folder.color } : null,
      videos: videos.map((v) => ({
        videoId: v.videoId, title: v.title, channel: v.channel, summary: v.summary,
        cards: v.cards.map((c) => ({ question: c.question, answer: c.answer, ...(Number.isFinite(c.seconds) ? { seconds: c.seconds } : {}) })),
        quiz: v.quiz,
      })),
    };
    const url = new URL("./", location.href).href + "#s=" + (await encodeShare(data));
    const cards = videos.reduce((n, v) => n + v.cards.length, 0);
    const text = `${title}: ${cards} Lernkarten auf ClipCards`;
    if (navigator.share && isPhone()) {
      await navigator.share({ title: "ClipCards", text, url }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(url);
      toast("Link kopiert! Einfach in WhatsApp & Co. einfügen");
    }
  } catch {
    toast("Teilen hat nicht geklappt");
  }
}

let pendingShare = null;
async function checkIncomingShare() {
  const m = location.hash.match(/^#s=([\w-]+)$/);
  if (!m) return false;
  history.replaceState(null, "", location.pathname + location.search);
  try {
    const data = await decodeShare(m[1]);
    if (data?.app !== "clipcards-share" || !Array.isArray(data.videos)) throw new Error();
    pendingShare = data;
    const cards = data.videos.reduce((n, v) => n + (v.cards?.length || 0), 0);
    $("#shareInfo").innerHTML = `
      ${data.folder ? `<div class="share-folder"><i style="background:${COLORS.includes(data.folder.color) ? data.folder.color : COLORS[0]}"></i>${esc(data.folder.name)}</div>` : ""}
      <p><b>${data.videos.length} ${data.videos.length === 1 ? "Video" : "Videos"}</b> mit <b>${cards} Karten</b>:</p>
      <ul>${data.videos.slice(0, 6).map((v) => `<li><img src="${thumb(v.videoId)}" alt="">${esc(v.title || v.videoId)}</li>`).join("")}${data.videos.length > 6 ? `<li>… und ${data.videos.length - 6} weitere</li>` : ""}</ul>`;
    $("#shareDialog").showModal();
    return true;
  } catch {
    toast("Dieser Link ist kaputt oder unvollständig");
    return false;
  }
}
$("#shareCancel").onclick = () => { pendingShare = null; $("#shareDialog").close(); };
$("#shareImport").onclick = () => {
  const data = pendingShare;
  pendingShare = null;
  $("#shareDialog").close();
  if (!data) return;
  let folderId = null;
  if (data.folder?.name) {
    const folders = loadFolders();
    const same = folders.find((f) => f.name.toLowerCase() === data.folder.name.toLowerCase());
    if (same) folderId = same.id;
    else {
      folderId = uid();
      saveFolders([...folders, { id: folderId, name: String(data.folder.name).slice(0, 40), color: COLORS.includes(data.folder.color) ? data.folder.color : COLORS[0] }]);
    }
  }
  const list = loadVideos();
  const have = new Set(list.map((v) => v.videoId));
  let added = 0, firstId = null;
  for (const v of data.videos) {
    if (!v || !/^[\w-]{11}$/.test(v.videoId || "") || have.has(v.videoId) || !Array.isArray(v.cards)) continue;
    const id = uid();
    firstId ??= id;
    list.unshift({
      id, videoId: v.videoId, url: `https://www.youtube.com/watch?v=${v.videoId}`, folderId,
      title: String(v.title || ""), channel: String(v.channel || ""), summary: String(v.summary || ""),
      cards: v.cards.filter((c) => c?.question && c?.answer).map((c) => ({ question: String(c.question), answer: String(c.answer), ...(Number.isInteger(c.seconds) ? { seconds: c.seconds } : {}) })),
      quiz: cleanQuiz(v.quiz), createdAt: new Date().toISOString(),
    });
    added++;
  }
  saveVideos(list);
  const skipped = data.videos.length - added;
  toast(added ? `${added} ${added === 1 ? "Video" : "Videos"} importiert${skipped ? `, ${skipped} hattest du schon` : ""}` : "Diese Videos hast du schon alle");
  if (folderId && added > 1) { folderFilter = folderId; showFolder(folderId); }
  else if (firstId) showVideo(firstId);
  else renderHome();
};

// ---------- Export / Sichern ----------
function download(name, content, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fileName = (s) => (s || "clipcards").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 50) || "clipcards";

// Tab-getrennt: Frage<TAB>Antwort – lässt sich in Anki und Quizlet importieren.
function exportTsv(videos, name) {
  const clean = (s) => String(s).replace(/[\t\r\n]+/g, " ").trim();
  const lines = videos.flatMap((v) => v.cards.map((c) => `${clean(c.question)}\t${clean(c.answer)}`));
  download(`${fileName(name)}.txt`, lines.join("\n"), "text/plain;charset=utf-8");
  toast(`${lines.length} Karten exportiert`);
}

$("#exportBtn").onclick = () => {
  const data = { app: "clipcards", version: 2, folders: loadFolders(), videos: loadVideos() };
  download(`clipcards-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json");
  toast("Sicherung heruntergeladen");
};
$("#importBtn").onclick = () => $("#importFile").click();
$("#importFile").onchange = async () => {
  const file = $("#importFile").files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data.videos;
    if (!Array.isArray(incoming)) throw new Error();
    if (!Array.isArray(data) && Array.isArray(data.folders)) {
      const byId = new Map(loadFolders().map((f) => [f.id, f]));
      for (const f of data.folders) {
        if (!f || !f.id || !f.name) continue;
        byId.set(String(f.id), { ...f, id: String(f.id), name: String(f.name).slice(0, 40), color: COLORS.includes(f.color) ? f.color : COLORS[0] });
      }
      saveFolders([...byId.values()]);
    }
    const byVideo = new Map(loadVideos().map((v) => [v.videoId, v]));
    for (const v of incoming) if (v && v.videoId && Array.isArray(v.cards)) byVideo.set(v.videoId, v);
    saveVideos([...byVideo.values()]);
    renderSidebar();
    toast(`${incoming.length} Videos wiederhergestellt`);
  } catch {
    toast("Keine gültige ClipCards-Sicherung");
  }
  $("#importFile").value = "";
};

// ---------- Einstellungen ----------
function openSettings() {
  const s = loadSettings();
  $("#keyState").textContent = store(API_KEY) ? "Eingetragen ✓" : "Noch nicht eingetragen";
  $("#goalSelect").value = String(s.goal);
  $$("#themeSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === (s.theme || "")));
  $("#rateInput").value = String(s.rate || 1);
  $("#rateLabel").textContent = rateText(s.rate || 1);
  if (!$("#settingsDialog").open) $("#settingsDialog").showModal();
}
const rateText = (r) => (r < 0.95 ? "Langsam" : r > 1.25 ? "Schnell" : r > 1.05 ? "Etwas schneller" : "Normal") + ` (${Number(r).toFixed(1)}×)`;
$("#settingsBtn").onclick = openSettings;
$("#settingsClose").onclick = () => $("#settingsDialog").close();
$("#goalSelect").onchange = (e) => { saveSettings({ ...loadSettings(), goal: Number(e.target.value) }); if (view === "home") renderHome(); };
$("#themeSeg").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  saveSettings({ ...loadSettings(), theme: b.dataset.v });
  applyAppearance();
  openSettings();
};
$("#rateInput").oninput = (e) => { const r = Number(e.target.value); saveSettings({ ...loadSettings(), rate: r }); $("#rateLabel").textContent = rateText(r); };
$("#rateInput").onchange = () => speak("So schnell lese ich vor.");
$("#exportBtn2").onclick = () => $("#exportBtn").click();
$("#importBtn2").onclick = () => $("#importFile").click();
$("#wipeBtn").onclick = () => {
  if (!confirm("Wirklich ALLES auf diesem Gerät löschen? Videos, Fächer, Fortschritt und dein Key sind danach weg. Tipp: Vorher „Sichern“.")) return;
  for (const k of [STORE_KEY, FOLDER_KEY, STATS_KEY, THEME_KEY, SETTINGS_KEY, API_KEY]) store(k, null);
  $("#settingsDialog").close();
  applyAppearance(); applyTheme(); renderBadges(); folderFilter = "all"; renderHome();
  toast("Alles gelöscht");
};

// ---------- Beispiel ohne Key ----------
const DEMO = {
  folder: { name: "Beispiel", color: "#7c3aed" },
  video: {
    videoId: "aircAruvnKk", title: "But what is a neural network? | Deep learning chapter 1", channel: "3Blue1Brown",
    summary: "Das Video erklärt, wie ein neuronales Netz handgeschriebene Ziffern erkennt. Das Beispielnetz besteht aus Schichten von Neuronen: 784 in der Eingabeschicht (eines pro Pixel eines 28×28-Bildes), zwei versteckte Schichten und 10 Neuronen in der Ausgabe, eines pro Ziffer.\n\nJedes Neuron trägt eine Zahl zwischen 0 und 1, seine Aktivierung. Wie stark eine Schicht die nächste beeinflusst, bestimmen Gewichte und Biases, rund 13.000 Stück. Eine Funktion wie Sigmoid presst die gewichtete Summe in den Bereich zwischen 0 und 1. „Lernen“ heißt, passende Werte für all diese Parameter zu finden.",
    cards: [
      ["Welche Aufgabe löst das Beispielnetz im Video?", "Es erkennt handgeschriebene Ziffern von 0 bis 9 auf 28×28-Pixel-Bildern."],
      ["Was speichert ein einzelnes Neuron?", "Eine Zahl zwischen 0 und 1, seine „Aktivierung“."],
      ["Wie viele Neuronen hat die Eingabeschicht und warum?", "784, eines für jedes Pixel des 28×28-Bildes."],
      ["Was zeigt die Ausgabeschicht an?", "Sie hat 10 Neuronen, eines pro Ziffer. Das am stärksten aktive zeigt die erkannte Ziffer."],
      ["Wozu dienen die Gewichte?", "Sie legen fest, wie stark jedes Neuron der vorherigen Schicht ein Neuron der nächsten beeinflusst."],
      ["Was macht der Bias?", "Er verschiebt, ab welcher gewichteten Summe ein Neuron nennenswert aktiv wird."],
      ["Wozu dient die Sigmoid-Funktion?", "Sie presst die gewichtete Summe in den Bereich zwischen 0 und 1."],
      ["Was bedeutet „Lernen“ bei einem neuronalen Netz?", "Passende Werte für alle Gewichte und Biases zu finden."],
    ].map(([question, answer]) => ({ question, answer })),
    quiz: [
      { question: "Wie viele Neuronen hat die Ausgabeschicht?", options: ["10", "16", "784", "28"], correct: 0, explanation: "Eines pro Ziffer von 0 bis 9." },
      { question: "In welchem Bereich liegt die Aktivierung eines Neurons im Video?", options: ["Zwischen 0 und 1", "Zwischen -1 und 1", "Zwischen 0 und 255", "Zwischen 0 und 9"], correct: 0, explanation: "Die Aktivierung ist eine Zahl zwischen 0 und 1." },
      { question: "Was legt der Bias fest?", options: ["Ab wann ein Neuron aktiv wird", "Wie viele Schichten es gibt", "Wie groß das Bild ist", "Wie schnell das Netz lernt"], correct: 0, explanation: "Er verschiebt die Schwelle der gewichteten Summe." },
      { question: "Welche Funktion nutzen moderne Netze statt Sigmoid oft?", options: ["ReLU", "Fourier", "Logarithmus", "Sinus"], correct: 0, explanation: "ReLU lässt sich einfacher trainieren." },
      { question: "Wie viele Gewichte und Biases hat das Beispielnetz ungefähr?", options: ["Rund 13.000", "Rund 100", "Rund eine Million", "Genau 784"], correct: 0, explanation: "Das kleine Netz hat etwa 13.000 Parameter." },
    ],
  },
};
function loadDemo() {
  const list = loadVideos();
  const existing = list.find((v) => v.videoId === DEMO.video.videoId);
  if (existing) { $("#keyDialog").open && $("#keyDialog").close(); return showVideo(existing.id); }
  const folders = loadFolders();
  let folder = folders.find((f) => f.name === DEMO.folder.name);
  if (!folder) { folder = { id: uid(), ...DEMO.folder }; saveFolders([...folders, folder]); }
  const id = uid();
  saveVideos([{ id, folderId: folder.id, url: `https://www.youtube.com/watch?v=${DEMO.video.videoId}`, ...structuredClone(DEMO.video), createdAt: new Date().toISOString() }, ...list]);
  if ($("#keyDialog").open) $("#keyDialog").close();
  showVideo(id);
  toast("Beispiel geladen: lern los!");
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-demo]")) loadDemo(); });

// ---------- Zahl „Heute fällig“ am App-Symbol und im Tab-Titel ----------
function updateDueBadge() {
  const due = countCards(loadVideos(), isDue);
  document.title = due ? `(${due}) ClipCards` : "ClipCards";
  try { if (navigator.setAppBadge) (due ? navigator.setAppBadge(due) : navigator.clearAppBadge()).catch(() => {}); } catch {}
}

// ---------- Installieren ----------
let installEvent = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvent = e;
  $("#installBtn").hidden = false;
});
$("#installBtn").onclick = async () => {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice;
  installEvent = null;
  $("#installBtn").hidden = true;
};
// ---------- Updates nur auf Wunsch ----------
// Neue Versionen werden im Hintergrund vorbereitet. Aktiv werden sie erst nach Klick auf „Jetzt aktualisieren“.
const APP_VERSION = "1.7.0";
const vNum = (v) => String(v).split(".").map(Number);
const newer = (a, b) => { const x = vNum(a), y = vNum(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
let waitingWorker = null;

async function loadChangelog() {
  try { return await (await fetch("../changelog.json", { cache: "no-store" })).json(); } catch { return []; }
}
function askVersion(worker) {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => resolve(e.data);
    worker.postMessage("GET_VERSION", [ch.port2]);
    setTimeout(() => resolve(null), 1500); // alte Versionen antworten nicht
  });
}
async function onWorkerWaiting(worker) {
  if (!worker || !navigator.serviceWorker.controller) return;
  const next = await askVersion(worker);
  // Die laufende Seite hat schon diese Version (z. B. beim ersten Umstieg): still aktivieren, nichts neu laden
  if (next && !newer(next, APP_VERSION)) return worker.postMessage("SKIP_WAITING");
  waitingWorker = worker;
  const notes = (await loadChangelog()).filter((e) => newer(e.version, APP_VERSION));
  showUpdateBanner(next || notes[0]?.version, notes);
}
function showUpdateBanner(version, notes) {
  if (sessionStorage.getItem("clipcards.updateLater") === version) return;
  $("#updateBar").hidden = false;
  $("#updateVersion").textContent = version ? `Version ${version}` : "Neue Version";
  $("#updateTitle").textContent = notes[0]?.title || "Verbesserungen und Fehlerbehebungen";
  $("#updateBar").dataset.version = version || "";
  $("#updateNotes").onclick = () => openChangelog(notes, true);
}
function renderChangelog(entries) {
  return entries.map((e) => `
    <div class="cl-entry">
      <div class="cl-head"><b>Version ${esc(e.version)}</b><span>${esc(new Date(e.date + "T12:00").toLocaleDateString("de", { day: "numeric", month: "long", year: "numeric" }))}</span></div>
      ${e.title ? `<div class="cl-title">${esc(e.title)}</div>` : ""}
      <ul>${(e.changes || []).map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
    </div>`).join("") || `<p class="note">Keine Einträge gefunden.</p>`;
}
async function openChangelog(entries, isUpdate) {
  const list = entries || (await loadChangelog());
  $("#clTitle").textContent = isUpdate ? "Was ist neu?" : "Alle Neuerungen";
  $("#clIntro").textContent = isUpdate ? `Du nutzt gerade Version ${APP_VERSION}. Das bringt das Update:` : `Du nutzt Version ${APP_VERSION}.`;
  $("#clBody").innerHTML = renderChangelog(list);
  $("#clUpdate").hidden = !(isUpdate && waitingWorker);
  if (!$("#changelogDialog").open) $("#changelogDialog").showModal();
}
function applyUpdate() {
  if (!waitingWorker) return location.reload();
  try { localStorage.setItem("clipcards.justUpdated", $("#updateBar").dataset.version || ""); } catch {}
  $("#updateNow").disabled = true;
  $("#updateNow").textContent = "Wird aktualisiert …";
  waitingWorker.postMessage("SKIP_WAITING");
}
$("#updateNow").onclick = applyUpdate;
$("#clUpdate").onclick = applyUpdate;
$("#clClose").onclick = () => $("#changelogDialog").close();
$("#updateLater").onclick = () => {
  try { sessionStorage.setItem("clipcards.updateLater", $("#updateBar").dataset.version || ""); } catch {}
  $("#updateBar").hidden = true;
  toast("Okay, ich erinnere dich beim nächsten Öffnen.");
};
$("#versionBtn").onclick = () => openChangelog(null, false);
$("#versionLabel").textContent = `Version ${APP_VERSION}`;

if ("serviceWorker" in navigator) {
  let reloading = false;
  // Sobald die neue Version die Kontrolle übernimmt: einmal neu laden – aber nur, wenn der Nutzer es wollte
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading || !waitingWorker) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register("../sw.js").then((reg) => {
    if (reg.waiting) onWorkerWaiting(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      w?.addEventListener("statechange", () => { if (w.state === "installed") onWorkerWaiting(w); });
    });
    // Regelmäßig nachsehen, ob es etwas Neues gibt
    const check = () => reg.update().catch(() => {});
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
  }).catch(() => {});
}
// Nach einem Update kurz bestätigen
try {
  const just = localStorage.getItem("clipcards.justUpdated");
  if (just !== null) { localStorage.removeItem("clipcards.justUpdated"); setTimeout(() => toast(`Aktualisiert auf Version ${APP_VERSION} ✓`), 600); }
} catch {}

// ---------- Start ----------
applyAppearance();
applyTheme();
renderBadges();
renderHome();
$("#levelBadge").onclick = openRewards;
$("#rewardsClose").onclick = () => $("#rewardsDialog").close();

// Link von der Startseite übernehmen (…/app/?url=…)
const incomingUrl = new URLSearchParams(location.search).get("url");
if (incomingUrl) {
  $("#url").value = incomingUrl;
  history.replaceState(null, "", location.pathname);
}
// Geteilter Link? Dann zuerst den Import anbieten – dafür braucht man keinen API-Key.
const wantsDemo = new URLSearchParams(location.search).has("demo");
const wantsNews = new URLSearchParams(location.search).has("neu");
if (wantsDemo || wantsNews) history.replaceState(null, "", location.pathname);
checkIncomingShare().then((shared) => {
  if (shared) return;
  if (wantsDemo) return loadDemo(); // Beispiel von der Website: ohne Key-Abfrage
  if (wantsNews) return openChangelog(null, false); // „Neuigkeiten“ von der Website
  if (!store(API_KEY)) openKeyDialog();
  else if (incomingUrl) $("#add").requestSubmit();
});
window.addEventListener("hashchange", () => checkIncomingShare());

// Nach dem Speichern des Keys einen wartenden Link direkt verarbeiten
let pendingFromLanding = Boolean(incomingUrl);
$("#keyDialog").addEventListener("close", () => {
  if (pendingFromLanding && store(API_KEY) && $("#url").value.trim()) {
    pendingFromLanding = false;
    $("#add").requestSubmit();
  }
});

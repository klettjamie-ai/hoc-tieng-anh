"use strict";
// Học tiếng Anh: English lessons for Vietnamese speakers (same design as the "Bài học" app).
// Public, general lesson content: plain JSON + MP3 in data/ (content-hashed names). Vietnamese UI, English content.
const VERSION = 4;
const $ = (t, a = {}, ...kids) => { const e = document.createElement(t);
  for (const [k, v] of Object.entries(a)) { if (v == null || v === false) continue;
    if (k === "on") for (const [ev, f] of Object.entries(v)) e.addEventListener(ev, f);
    else if (k === "cls") e.className = v; else if (k === "text") e.textContent = v;
    else if (k === "hidden" || k === "disabled") e[k] = !!v; else e.setAttribute(k, v === true ? "" : v); }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e; };
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }, del(k) { try { localStorage.removeItem(k); } catch (_) {} } };
const appEl = document.getElementById("app"), topEl = document.getElementById("top");
function syncHeadH() { document.documentElement.style.setProperty("--head-h", Math.ceil(topEl.getBoundingClientRect().height) + "px"); }
if (window.ResizeObserver) new ResizeObserver(syncHeadH).observe(topEl);
window.addEventListener("resize", syncHeadH);
const sheetEl = document.getElementById("sheet"), toastEl = document.getElementById("toast");
let toastT; function toast(msg, ms = 2200) { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => toastEl.hidden = true, ms); }
const verBadge = () => $("div", { id: "ver", cls: "ver" }, "Phiên bản " + VERSION);

// ---------------------------------------------------------------- data (plain JSON / MP3, content-hashed names)
const td = new TextDecoder();
let KEY = true, INDEX = null;
async function fetchBin(name, opts) { const r = await fetch("data/" + name, opts); if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); }
async function fetchJSON(name, opts) { return JSON.parse(td.decode(await fetchBin(name, opts))); }
const standalone = () => (navigator.standalone === true) || matchMedia("(display-mode: standalone)").matches;

// ---------------------------------------------------------------- text helpers (tone marks, case, punctuation ignored)
function norm(s) { return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").replace(/['’‘`]/g, "")
  .toLowerCase().replace(/\.\.\.|…/g, " ").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim(); }
function accepted(front) { let base = front.replace(/\+?\s*\([^)]*\)/g, " ").replace(/\+/g, " ");
  const alts = new Set([norm(base)]); base.split("/").forEach(x => alts.add(norm(x)));
  const parts = base.split("/"); if (parts.length === 2) { const pre = parts[0].trim().split(/\s+/); if (pre.length > 1) alts.add(norm(pre.slice(0, -1).join(" ") + " " + parts[1])); }
  alts.delete(""); return [...alts]; }
const checkWord = (input, front) => { const n = norm(input); return !!n && accepted(front).includes(n); };
function hintOf(front) { const b = front.replace(/\+?\s*\([^)]*\)/g, " ").replace(/\.\.\.|…/g, " … ").split("/")[0].trim();
  return b.split(/\s+/).map(w => w === "…" ? "…" : w[0] + "_".repeat(Math.max(w.length - 1, 1))).join(" "); }
const gCheck = (input, it) => { const n = norm(input); return !!n && [it.a, ...(it.alts || [])].map(norm).includes(n); };
function lcsDiff(a, b) { const A = a.map(norm), B = b.map(norm), n = A.length, m = B.length, T = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = A[i] === B[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) { if (A[i] === B[j]) { out.push(["ok", a[i]]); i++; j++; } else if (T[i + 1][j] >= T[i][j + 1]) out.push(["miss", a[i++]]); else out.push(["extra", b[j++]]); }
  while (i < n) out.push(["miss", a[i++]]); while (j < m) out.push(["extra", b[j++]]);
  return { ops: out, hit: T[0][0], total: n }; }
const words = s => (s || "").split(/\s+/).map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean);
function dateVi(d) { const l = INDEX && INDEX.lessons.find(x => x.date === d); return l ? (l.label || "Bài " + l.no) : d; }
const fmtT = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

// ---------------------------------------------------------------- audio (one shared element; decrypted tracks as blob URLs)
const AP = new Audio(); AP.preload = "auto";
const AU = { urls: {}, pending: {}, stopAt: null, owner: null, subs: new Set(), onEnd: null };
function emit() { AU.subs.forEach(f => { try { f(); } catch (_) {} }); }
["play", "pause", "ended", "timeupdate", "seeked", "loadedmetadata"].forEach(ev => AP.addEventListener(ev, () => { checkStop(); emit(); }));
AP.addEventListener("ended", () => endSeg());
function endSeg() { const f = AU.onEnd; AU.onEnd = null; if (f) f(); }
function checkStop() { if (AU.stopAt != null && AP.currentTime >= AU.stopAt) { AP.pause(); AU.stopAt = null; endSeg(); } }
(function tick() { if (!AP.paused && AU.stopAt != null) checkStop(); requestAnimationFrame(tick); })();
function trackUrl(k) { const a = CUR && CUR.L.audio[k]; if (!a) return Promise.reject(new Error("no track"));
  const id = CUR.date + ":" + k;
  if (AU.urls[id]) return Promise.resolve(AU.urls[id]);
  if (!AU.pending[id]) AU.pending[id] = fetchBin(a.f).then(b => { AU.urls[id] = URL.createObjectURL(new Blob([b], { type: "audio/mpeg" })); emit(); return AU.urls[id]; })
    .catch(e => { delete AU.pending[id]; throw e; });
  return AU.pending[id]; }
const ready = k => !!(CUR && AU.urls[CUR.date + ":" + k]);
function playRange(k, s, e, owner, onEnd) {
  if (typeof pauseYG === "function") pauseYG();
  if (!String(owner || "").startsWith("sh:") && typeof shCancel === "function") shCancel();
  recPauseOthers();
  const url = CUR && AU.urls[CUR.date + ":" + k];
  if (!url) { toast("Đang tải âm thanh…"); trackUrl(k).then(() => playRange(k, s, e, owner, onEnd)).catch(() => toast("Không tải được âm thanh. Kiểm tra mạng rồi thử lại.")); return; }
  AU.stopAt = e == null ? null : e; AU.owner = owner; AU.onEnd = onEnd || null;
  if (AP.dataset.k !== CUR.date + ":" + k) { AP.src = url; AP.dataset.k = CUR.date + ":" + k; }
  const seek = () => { try { if (Math.abs(AP.currentTime - s) > 0.05) AP.currentTime = s; } catch (_) {} };
  if (AP.readyState >= 1) seek(); else AP.addEventListener("loadedmetadata", seek, { once: true });
  const p = AP.play(); if (p && p.catch) p.catch(err => { if (err && err.name === "NotAllowedError") toast("Chạm thêm lần nữa để nghe."); });
  emit(); }
function stopAudio() { AU.onEnd = null; if (typeof shCancel === "function") shCancel(); if (!AP.paused) AP.pause(); AU.stopAt = null; AU.owner = null; emit(); if (typeof pauseYG === "function") pauseYG(); }
// ---------------------------------------------------------------- recorder (Nói theo / Luyện nói). Recordings stay in this tab's
// memory only (blob URLs): never uploaded, never saved; they disappear when the lesson changes or the app closes.
const REC = { ok: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder), clips: {}, sizes: {}, mr: null, stream: null, key: null };
const RP = new Audio();
RP.addEventListener("ended", () => emit()); RP.addEventListener("pause", () => emit()); RP.addEventListener("play", () => emit());
async function micOpen() { if (REC.stream && REC.stream.getTracks().some(t => t.readyState === "live")) return REC.stream;
  REC.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); return REC.stream; }
function micClose() { if (REC.mr && REC.mr.state !== "inactive") { try { REC.mr.stop(); } catch (_) {} }
  if (REC.stream) REC.stream.getTracks().forEach(t => t.stop()); REC.stream = null; REC.mr = null; REC.key = null; emit(); }
async function recStart(key) { const st = await micOpen();
  const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
  const mr = new MediaRecorder(st, type ? { mimeType: type } : undefined), chunks = [];
  mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const done = new Promise(res => { mr.onstop = () => { const b = new Blob(chunks, { type: mr.mimeType || type || "audio/mp4" });
    if (b.size) { if (REC.clips[key]) URL.revokeObjectURL(REC.clips[key]); REC.clips[key] = URL.createObjectURL(b); REC.sizes[key] = b.size; }
    if (REC.mr === mr) { REC.mr = null; REC.key = null; } emit(); res(b); }; });
  mr.start(); REC.mr = mr; REC.key = key; emit(); return done; }
function recStop() { if (REC.mr && REC.mr.state !== "inactive") REC.mr.stop(); }
function recClear() { for (const k in REC.clips) URL.revokeObjectURL(REC.clips[k]); REC.clips = {}; REC.sizes = {}; micClose(); }
function playRec(key) { if (!REC.clips[key]) return; if (!AP.paused) { AU.onEnd = null; AP.pause(); } RP.src = REC.clips[key]; RP.currentTime = 0; RP.play().catch(() => {}); emit(); }
function recPauseOthers() { if (!RP.paused) RP.pause(); }
const recOn = key => REC.key === key && REC.mr && REC.mr.state === "recording";
const recPlaying = key => !RP.paused && REC.clips[key] && RP.src === REC.clips[key];
/** 🎙 Ghi âm / ⏹ Dừng + ▶ Nghe lại bản của bạn, for one key. */
function recWidget(key) { if (!REC.ok) return $("span", { cls: "mut small" }, "(Trình duyệt này không cho ghi âm; bạn vẫn có thể nói to.)");
  const b = $("button", { cls: "rec", "data-rec": key, on: { click: async () => { if (recOn(key)) { recStop(); return; }
    if (REC.mr) recStop(); stopAudio();
    try { await recStart(key); } catch (e) { toast("Không mở được micro. Hãy cho phép dùng micro trong Cài đặt rồi thử lại."); micClose(); } } } }, "🎙 Ghi âm");
  const pb = $("button", { cls: "recplay", "data-recplay": key, hidden: true, on: { click: () => { if (recPlaying(key)) RP.pause(); else playRec(key); } } }, "▶ Bạn");
  AU.subs.add(() => { const on = recOn(key); b.textContent = on ? "⏹ Dừng ghi" : "🎙 Ghi âm"; b.classList.toggle("on", on);
    pb.hidden = !REC.clips[key]; pb.textContent = recPlaying(key) ? "⏸ Bạn" : "▶ Bạn"; });
  return $("span", { cls: "recw" }, b, pb); }

const isOn = (k, owner) => !AP.paused && AU.owner === owner && AP.dataset.k === (CUR && CUR.date + ":" + k);
const curT = k => AP.dataset.k === (CUR && CUR.date + ":" + k) ? AP.currentTime : null;

function player(k, label) {
  const a = CUR.L.audio[k]; if (!a) return null;
  const owner = "full:" + k;
  const btn = $("button", { cls: "pp", "aria-label": "Phát" }, "▶");
  const range = $("input", { type: "range", min: 0, max: a.dur || 1, step: "0.1", value: 0 });
  const t = $("span", { cls: "t" }, `0:00 / ${fmtT(a.dur)}`);
  let dragging = false;
  btn.addEventListener("click", () => {
    if (isOn(k, owner)) { AP.pause(); return; }
    const resume = AU.owner === owner && curT(k) != null ? AP.currentTime : +range.value || 0;
    playRange(k, resume >= (a.dur - 0.3) ? 0 : resume, null, owner); });
  range.addEventListener("input", () => { dragging = true; t.textContent = `${fmtT(range.value)} / ${fmtT(a.dur)}`; });
  range.addEventListener("change", () => { dragging = false; if (AU.owner === owner && curT(k) != null) { try { AP.currentTime = +range.value; } catch (_) {} } });
  AU.subs.add(() => { const on = isOn(k, owner); btn.textContent = on ? "⏸" : "▶"; btn.setAttribute("aria-label", on ? "Tạm dừng" : "Phát");
    if (AU.owner === owner && curT(k) != null && !dragging) { range.value = AP.currentTime; t.textContent = `${fmtT(AP.currentTime)} / ${fmtT(a.dur)}`; } });
  return $("div", { cls: "card player", "data-player": k }, btn, $("div", { cls: "grow" }, $("div", { cls: "w" }, label), range, t)); }

function segBtn(k, seg, label, title, owner) {
  if (!seg) return null;
  const b = $("button", { cls: "mini", "aria-label": title, on: { click: ev => { ev.stopPropagation(); if (isOn(k, owner)) stopAudio(); else playRange(k, seg[0], seg[1], owner); } } }, label);
  AU.subs.add(() => b.classList.toggle("on", isOn(k, owner)));
  return b; }

// ---------------------------------------------------------------- glossary sheet
function rich(parts, L) { return parts.map(p => typeof p === "string" ? p :
  $("button", { cls: "gw", type: "button", on: { click: ev => { ev.stopPropagation(); showGloss(L.gloss[p[1]]); } } }, p[0])); }
function showGloss(g) { if (!g) return; sheetEl.innerHTML = "";
  sheetEl.append($("div", { cls: "w" }, g.w), $("div", {}, g.def), g.ex ? $("div", { cls: "mut", style: "margin-top:6px" }, $("i", {}, "Ví dụ: "), g.ex) : null,
    $("div", { style: "text-align:right" }, $("button", { on: { click: hideSheet } }, "Đóng")));
  sheetEl.hidden = false; }
function hideSheet() { sheetEl.hidden = true; }
document.addEventListener("click", ev => { if (!sheetEl.hidden && !sheetEl.contains(ev.target) && !ev.target.classList.contains("gw")) hideSheet(); }, true);

// ---------------------------------------------------------------- boot / unlock
function watchSW() {
  if (!("serviceWorker" in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded || !hadController) return;
    reloaded = true;
    location.reload();
  });
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
    const poke = () => { try { reg.update(); } catch (_) {} };
    poke();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") poke(); });
    window.addEventListener("focus", poke);
    window.addEventListener("pageshow", poke);
  }).catch(() => {});
}
async function boot() {
  watchSW();
  try { INDEX = await fetchJSON("index.json", { cache: "no-store" }); } catch (_) {}
  window.addEventListener("hashchange", route);
  route(); }

async function route() {
  hideSheet();
  const h = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (h[0] === "d" && h[1]) return openLesson(h[1], h[2]);
  stopAudio(); CUR = null; return showLibrary(); }
const trackOf = d => (INDEX && INDEX.lessons.find(l => l.date === d) || {}).track || "drive";
/** «‹ Thư viện»: back to the library on the track of the lesson just left, scrolled to the top so the track switch is in view. */
function backToLibrary() { libNav = { y: 0, track: trackOf(CUR.date) }; go("#/"); }
function go(hash, replace) { if (replace) { history.replaceState(null, "", hash); route(); } else location.hash = hash; }

// ---------------------------------------------------------------- library
const stKey = d => "hta.s." + d;
let libNav = null;   // { from, y, track } when the library is shown again via Back
const TRACKS = [["start", "🌱 Người mới bắt đầu", "A0–A1 · 10 bài"], ["drive", "📘 Bài học từ Drive", "A1–A2 · 8 bài"]];
function curTrack() { const t = LS.get("hta.track", null); if (t === "start" || t === "drive") return t;
  try { for (let i = 0; i < localStorage.length; i++) if (/^hta\.s\.bai-/.test(localStorage.key(i))) return "drive"; } catch (_) {} return "start"; }
function lessonStats(d, nD) { const S = LS.get(stKey(d), null); if (!S) return null;
  const done = Object.values(S.D || {}).filter(x => x.done).length; return { done, nD, sent: S.sent }; }
async function showLibrary() {
  topEl.innerHTML = ""; topEl.append($("div", { cls: "bar" }, $("h1", {}, "📚 Học tiếng Anh"), verBadge()));
  if (!INDEX || !appEl.querySelector(".lib")) { appEl.innerHTML = ""; appEl.append($("p", { cls: "mut center" }, "Đang tải…")); }
  try { INDEX = await fetchJSON("index.json", { cache: "no-store" }); }
  catch (e) { if (!INDEX) { appEl.innerHTML = ""; appEl.append($("p", { cls: "center mut" }, "Không tải được danh sách bài học. Hãy thử lại khi có mạng.")); return; } }
  if (CUR) return;
  appEl.innerHTML = "";
  const list = $("div", { cls: "lib" });
  let tr = curTrack();
  if (libNav && libNav.track && (libNav.track === "start" || libNav.track === "drive")) { tr = libNav.track; LS.set("hta.track", tr); }
  const sw = $("div", { cls: "trsw", role: "tablist" }, TRACKS.map(([id, label, sub]) => $("button", { cls: "trbtn" + (id === tr ? " on" : ""), "data-track": id, role: "tab", "aria-selected": String(id === tr), on: { click: () => { LS.set("hta.track", id); libNav = { y: 0, track: id }; showLibrary(); } } }, $("b", {}, label), $("small", {}, sub))));
  const lessons = INDEX.lessons.filter(l => (l.track || "drive") === tr);
  lessons.forEach((l, i) => { const st = lessonStats(l.date, l.nD);
    const pct = st && l.nD ? Math.round(100 * st.done / l.nD) : 0;
    list.append($("div", { cls: "card", role: "link", tabindex: 0, "data-date": l.date, on: { click: () => go("#/d/" + l.date) } },
      $("div", { cls: "date" }, $("span", {}, (l.label || "Bài " + l.no) + " · " + l.title), $("span", { cls: "pill" }, l.level)),
      $("div", { cls: "topic" }, l.topic),
      $("div", {}, (l.grammar || []).map(g => $("span", { cls: "pill" }, g))),
      st ? $("div", { cls: "mut", style: "margin-top:6px" }, `Phần D: ${st.done}/${l.nD} câu`) : null,
      $("div", { cls: "prog" }, $("i", { style: `width:${pct}%` })))); });
  topEl.append(sw);
  appEl.append($("p", { cls: "mut", id: "trintro" }, tr === "start" ? `${lessons.length} bài cho người mới bắt đầu (A0–A1): câu ngắn, từ thông dụng, có hướng dẫn phát âm. Học theo thứ tự, bắt đầu từ Cơ bản 1.` : `${lessons.length} bài tiếng Anh cho người Việt đã biết một ít tiếng Anh, lấy theo các bài học trong Drive. Học theo thứ tự, bắt đầu từ Bài 1.`), ...(tr === "drive" ? [$("button", { cls: "pri", id: "quickStart", on: { click: () => { LS.set("hta.track", "start"); go("#/d/nb-01"); } } }, "🌱 Mới bắt đầu học? Mở thẳng Cơ bản 1 ›")] : []), list,
    $("div", { cls: "foot mut" }, $("button", { cls: "ghost", id: "hardReload", on: { click: () => (window.HTA_hardReload || (() => location.reload()))() } }, "🔄 Cập nhật & tải lại"),
      $("div", { id: "ver-foot", cls: "ver" }, "Phiên bản " + VERSION)));
  // back from a lesson: show the library where the learner left it; otherwise start at the top (v2 kept the lesson's scroll position, which hid the track switch)
  const nav = libNav; libNav = null;
  window.scrollTo(0, nav ? nav.y : 0);
  syncHeadH(); }

// ---------------------------------------------------------------- lesson
let CUR = null;   // { date, L, S, tabs: {id: pane}, upd: [] }
const TABS = [["tu-vung", "Từ vựng"], ["phat-am", "Phát âm"], ["nghe", "Nghe"], ["nghe-dan", "Nghe dần"], ["noi-theo", "Nói theo"], ["ngu-phap", "Ngữ pháp"], ["dung-tu", "Dùng từ"], ["luyen-noi", "Luyện nói"], ["ket-qua", "Kết quả"]];
async function openLesson(date, tab) {
  if (!CUR || CUR.date !== date) {
    flushSave(); stopAudio(); AU.subs.clear();
    if (!INDEX) { try { INDEX = await fetchJSON("index.json", { cache: "no-store" }); } catch (_) {} }
    const meta = INDEX && INDEX.lessons.find(l => l.date === date);
    if (!meta) { appEl.innerHTML = ""; appEl.append($("p", { cls: "center mut" }, "Không tìm thấy bài này."), $("button", { on: { click: () => go("#/") } }, "← Thư viện")); return; }
    appEl.innerHTML = ""; appEl.append($("p", { cls: "mut center" }, "Đang mở bài học…"));
    let L; try { L = await fetchJSON(meta.f); } catch (e) { appEl.innerHTML = ""; appEl.append($("p", { cls: "center mut" }, "Không tải được bài học. Hãy thử lại khi có mạng.")); return; }
    recClear();
    for (const k in AU.urls) if (!k.startsWith(date + ":")) { URL.revokeObjectURL(AU.urls[k]); delete AU.urls[k]; delete AU.pending[k]; }
    AP.removeAttribute("src"); delete AP.dataset.k;
    CUR = { date, L, S: Object.assign({ C: {}, D: {}, E: {}, F: {}, G: {}, Gw: {}, dict: {}, q: {}, use: {}, kho: {}, sent: null, fade: {}, sh: {}, sp: {} }, LS.get(stKey(date), {})), tabs: {}, upd: [] };
    renderLesson();
    // fetch audio in the background so taps play instantly (listening first)
    ["listening_normal", "listening_slow", "dictation", "vocab", "pron"].reduce((p, k) => p.then(() => L.audio[k] && trackUrl(k).catch(() => {})), Promise.resolve());
  }
  const valid = TABS.map(t => t[0]).filter(id => CUR.tabs[id]);
  if (!valid.includes(tab)) tab = CUR.S.tab && valid.includes(CUR.S.tab) ? CUR.S.tab : valid[0];
  for (const [id, pane] of Object.entries(CUR.tabs)) pane.hidden = id !== tab;
  topEl.querySelectorAll(".tab").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  const tb = topEl.querySelector(`.tab[data-tab="${tab}"]`); if (tb && tb.scrollIntoView) tb.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (CUR.S.tab !== tab) { CUR.S.tab = tab; save(); window.scrollTo(0, 0); if (tab !== "tu-vung") pauseYG(); if (tab !== "noi-theo") { shCancel(); } if (REC.mr) recStop(); }
}
let saveT, saveC = null;
function flushSave() { clearTimeout(saveT); if (saveC) { LS.set(stKey(saveC.date), saveC.S); saveC = null; } }
function save() { if (saveC && saveC !== CUR) flushSave(); clearTimeout(saveT); saveC = CUR; saveT = setTimeout(flushSave, 150); }
addEventListener("pagehide", flushSave); document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushSave(); });
function upd() { save(); CUR.upd.forEach(f => f()); }

function renderLesson() {
  const { L, date } = CUR;
  topEl.innerHTML = "";
  const sgOk = !!(L.seg && L.seg.listening_normal);
  const tabs = TABS.filter(([id]) => (id !== "ngu-phap" || L.G) && (!["nghe-dan", "noi-theo"].includes(id) || sgOk) && (id !== "luyen-noi" || (L.speak && L.speak.length)) && (id !== "phat-am" || (L.pron && L.pron.length)));
  topEl.append($("div", { cls: "bar" }, $("button", { cls: "ghost", id: "back", on: { click: backToLibrary } }, "‹ Thư viện"), $("h1", {}, dateVi(date)), verBadge()),
    $("nav", { cls: "tabs" }, tabs.map(([id, label]) => $("button", { cls: "tab", "data-tab": id, on: { click: () => go(`#/d/${date}/${id}`, true) } }, label))));
  appEl.innerHTML = "";
  const head = $("div", {}, $("h2", { style: "margin-top:.4em" }, L.listening.title), $("p", {}, L.topic), $("p", { cls: "mut" }, "Trình độ " + (L.level || "") + " · " + (L.track === "start" ? "Khoảng 35 phút" : "Khoảng 30 phút") + " · " + (L.times || "")));
  appEl.append(head);
  for (const [id] of tabs) { const pane = $("section", { cls: "tabpane", "data-pane": id, hidden: true }); CUR.tabs[id] = pane; appEl.append(pane); }
  vocabTab(CUR.tabs["tu-vung"]); if (CUR.tabs["phat-am"]) pronTab(CUR.tabs["phat-am"]); listenTab(CUR.tabs["nghe"]); if (CUR.tabs["nghe-dan"]) fadeTab(CUR.tabs["nghe-dan"]); if (CUR.tabs["noi-theo"]) shadowTab(CUR.tabs["noi-theo"]);
  if (L.G) grammarTab(CUR.tabs["ngu-phap"]);
  useTab(CUR.tabs["dung-tu"]); if (CUR.tabs["luyen-noi"]) speakTab(CUR.tabs["luyen-noi"]); resultTab(CUR.tabs["ket-qua"]);
  const nextBtn = (pane, i) => { const nx = tabs[i + 1]; if (nx) pane.append($("div", { style: "text-align:right;margin-top:18px" }, $("button", { cls: "pri", on: { click: () => go(`#/d/${date}/${nx[0]}`, true) } }, `Tiếp: ${nx[1]} ›`))); };
  tabs.forEach(([id], i) => nextBtn(CUR.tabs[id], i));
  emit(); upd(); syncHeadH(); }

const H = (pane, t) => pane.appendChild($("h3", {}, t));
const P = (pane, t, cls) => pane.appendChild($("p", cls ? { cls } : {}, t));
function revealBtn(label, content, onShow) { const box = $("div", { cls: "ans", hidden: true }, content);
  const b = $("button", { on: { click: () => { box.hidden = false; b.disabled = true; onShow && onShow(); } } }, label); return [b, box]; }
function feedbackText(ok, txt) { return ["fb " + (ok ? "ok" : "bad"), txt]; }


// ---------------------------------------------------------------- YouGlish (new words only; loaded on tap, English clips, US accent)
// Official widget: https://youglish.com/public/emb/widget.js  — fetch(query, "english", "us")
const YG_COMPONENTS = 8 + 16 + 64; // caption + speed + control panel (no search bar, so the language stays English)
let ygWait = null, ygWidget = null, ygPanel = null, ygCurrent = "", ygSeq = 0;
function ygQueries(front) {
  const parts = [];
  for (let alt of String(front || "").split("/")) {
    alt = alt.replace(/\([^)]*\)/g, " ").replace(/[()]/g, " ").replace(/\.\.\.|…|\+/g, " ").replace(/\s+/g, " ").trim();
    if (alt) parts.push(alt);
  }
  return parts.filter((p, i) => !parts.some((q, j) => j !== i && q !== p && new RegExp("(^|\\s)" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\s|$)").test(q)));
}
function ygUrl(q) { return "https://youglish.com/pronounce/" + encodeURIComponent(q) + "/english/us"; }
function ytUrl(id, start) {
  return "https://www.youtube.com/watch?v=" + encodeURIComponent(id) + (start != null && start !== "" && isFinite(+start) ? "&t=" + Math.max(0, Math.floor(+start)) + "s" : "");
}
function loadYG() {
  if (window.YG) return Promise.resolve(window.YG);
  if (ygWait) return ygWait;
  ygWait = new Promise((resolve, reject) => {
    const prev = window.onYouglishAPIReady;
    let done = false;
    const ok = () => { if (done) return; done = true; if (typeof prev === "function") try { prev(); } catch (_) {} resolve(window.YG); };
    window.onYouglishAPIReady = ok;
    const s = document.createElement("script");
    s.src = "https://youglish.com/public/emb/widget.js"; s.async = true;
    s.onerror = () => { if (done) return; done = true; ygWait = null; reject(new Error("yg")); };
    document.head.appendChild(s);
  });
  return ygWait;
}
function pauseYG() { try { if (ygWidget) ygWidget.pause(); } catch (_) {} }
// Every tap builds a brand-new panel + widget inside the tapped word's own row (a moved iframe reloads with its old
// query, which is how one word's button used to show another word's clips). Nothing is reused between words.
function destroyYG() {
  pauseYG();
  try { if (ygWidget) ygWidget.close(); } catch (_) {}
  ygWidget = null;
  if (ygPanel) { ygPanel.remove(); ygPanel = null; }
  document.querySelectorAll(".ygbtn.on").forEach(b => b.classList.remove("on"));
  ygCurrent = "";
}
function openYG(btn, q) {
  if (AP && !AP.paused) { AP.pause(); AU.stopAt = null; AU.owner = null; emit(); }
  if (ygCurrent === q && btn.classList.contains("on")) { destroyYG(); return; }
  destroyYG();
  const row = btn.closest(".vrow"), word = row ? row.dataset.word : q;
  const body = (row && row.querySelector(".body")) || btn.parentElement;
  btn.classList.add("on"); ygCurrent = q;
  const id = "yg-w-" + (++ygSeq);
  const status = $("div", { cls: "mut ygstatus" }, "Đang mở clip cho «" + q + "»…");
  const yt = $("a", { href: "#", target: "_blank", rel: "noopener", id: "yg-yt", hidden: true }, "Mở trên YouTube");
  const panel = $("div", { cls: "ygpanel", id: "yg-panel", "data-q": q, "data-word": word },
    $("p", { cls: "mut yghint" }, "Nếu clip không phát được trên máy này, hãy mở trên YouGlish hoặc YouTube."),
    $("div", { cls: "ygmeta" }, status, $("div", { cls: "yglinks" },
      $("a", { href: ygUrl(q), target: "_blank", rel: "noopener", id: "yg-open", "data-q": q }, "Mở trên YouGlish"), yt,
      $("button", { cls: "mini", type: "button", on: { click: ev => { ev.stopPropagation(); destroyYG(); } } }, "Đóng"))),
    $("div", { id }));
  ygPanel = panel;
  const mark = () => panel.querySelectorAll("iframe").forEach(f => { if (f.getAttribute("referrerpolicy") !== "strict-origin-when-cross-origin") f.setAttribute("referrerpolicy", "strict-origin-when-cross-origin"); });
  new MutationObserver(mark).observe(panel, { childList: true, subtree: true });
  body.append(panel);
  const fail = msg => { if (ygPanel === panel) { status.textContent = msg || "Không mở được clip tại đây. Hãy mở trên YouGlish hoặc YouTube."; } };
  loadYG().then(YG => {
    if (ygPanel !== panel) return;                       // user already moved on
    const w = new YG.Widget(id, { components: YG_COMPONENTS, restrictionMode: 1, autoStart: 1,
      events: {
        onFetchDone: e => { if (ygPanel !== panel) return; const n = e && (e.totalResult != null ? e.totalResult : e.total);
          status.textContent = n ? n + " clip cho «" + q + "»." : "Không tìm thấy clip cho «" + q + "». Bạn có thể thử mở trên YouGlish."; mark(); },
        onVideoChange: e => { if (ygPanel !== panel) return; const idv = e && e.video;
          if (idv) { yt.href = ytUrl(idv, e.start || e.startTime); yt.hidden = false; } else yt.hidden = true; mark(); },
        onError: () => fail("Không mở được clip tại đây. Hãy mở trên YouGlish hoặc YouTube.")
      } });
    ygWidget = w; w.fetch(q, "english", "us");
  }).catch(() => fail("Không mở được clip tại đây. Hãy mở trên YouGlish hoặc YouTube."));
}
function ygButtons(word) {
  const qs = ygQueries(word); if (!qs.length) return [];
  const multi = qs.length > 1;
  return qs.map(q => $("button", { cls: "mini ygbtn", type: "button", "data-yg": q, "data-word": word, "aria-label": "YouGlish: " + q,
    on: { click: ev => { ev.stopPropagation(); openYG(ev.currentTarget, q); } } }, multi ? "▶ YouGlish: " + q : "▶ YouGlish"));
}
// Pre-resolved real-speech clips (resolved on the box at publish time): plain links, no iframe.
function clipBlock(r, L) {
  const c = L.clips && L.clips[r.w]; const items = (c && c.clips) || [];
  const box = $("div", { cls: "clips", "data-clips-for": r.w });
  if (!items.length) { box.append($("div", { cls: "mut clipnone" }, "Chưa có clip có sẵn cho từ này. Bạn có thể thử «▶ YouGlish».")); return box; }
  box.append($("div", { cls: "mut cliphead" }, "🎬 Nghe người thật nói (mở trên YouTube):"));
  items.forEach(it => box.append($("a", { cls: "clip", href: ytUrl(it.v, it.t), target: "_blank", rel: "noopener", "data-word": r.w, "data-v": it.v, "data-t": it.t },
    $("span", { cls: "ply" }, "▶"), $("span", { cls: "cap" }, it.cap))));
  return box;
}


function coreWord(front) { return (front || "").replace(/\.\.\.|…/g, " ").replace(/^[\s.!?…,;:]+|[\s.!?…,;:]+$/g, "").trim(); }
function shuffleSeed(arr, seed) {
  const a = arr.slice(); let h = 2166136261;
  const str = String(seed);
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  for (let i = a.length - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; const j = h % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a; }

// Sticky word bank for fill-in sections (D, F). Chips stay on screen while the items scroll.
function wordBank(kind, entries, isUsed, seed) {
  const ordered = seed ? shuffleSeed(entries, seed) : entries.slice();
  const wrap = $("div", { cls: "wbank compact", "data-wbank": kind });
  const chipsBox = $("div", { cls: "wbchips" });
  const chips = ordered.map(it => $("span", { cls: "wbchip", "data-wb": String(it.id) }, it.label));
  chips.forEach(c => chipsBox.append(c));
  const paint = () => { chips.forEach(c => c.classList.toggle("used", !!isUsed(c.getAttribute("data-wb")))); };
  const toggle = $("button", { cls: "wbtoggle", type: "button", on: { click: () => {
    const compact = wrap.classList.toggle("compact");
    toggle.textContent = compact ? "Hiện tất cả" : "Thu gọn";
  } } }, "Hiện tất cả");
  wrap.append($("div", { cls: "wbhead" }, $("span", { cls: "wblabel" }, "Ngân hàng từ"), toggle), chipsBox);
  toggle.hidden = entries.length <= 10;
  const syncBankH = () => { const sec = wrap.closest(".exsec"); if (sec) sec.style.setProperty("--wbank-h", Math.ceil(wrap.getBoundingClientRect().height) + "px"); };
  if (window.ResizeObserver) new ResizeObserver(syncBankH).observe(wrap);
  requestAnimationFrame(syncBankH);
  CUR.upd.push(paint); paint();
  return wrap;
}

// ---- Phần 1 · Từ vựng
function vocabTab(pane) { const { L, S } = CUR; const vs = (L.seg && L.seg.vocab) || [];
  const segOf = w => { const i = L.vocab_script.findIndex(v => v.w === w); return i >= 0 ? vs[i] : null; };
  pane.append($("h2", {}, "Phần 1 · Từ vựng"));
  pane.append(player("vocab", "🎧 Âm thanh từ vựng: từ → khoảng lặng → câu ví dụ") || "");
  pane.append($("details", {}, $("summary", {}, "📝 Bản viết: âm thanh từ vựng"),
    $("div", { cls: "card" }, L.vocab_script.map((r, i) => $("div", { cls: "vrow" }, $("span", { cls: "n" }, i + 1), $("div", { cls: "body" }, $("div", { cls: "w" }, r.w), r.ex ? $("div", { cls: "ex" }, r.ex) : null))))));
  const table = (rows, yg) => $("div", { cls: "card" }, rows.map(r => { const sg = segOf(r.w);
    return $("div", { cls: "vrow", "data-word": r.w }, $("span", { cls: "n" }, r.n), $("div", { cls: "body" },
      $("div", {}, $("span", { cls: "w" }, r.w), r.ipa ? $("span", { cls: "ipa" }, r.ipa) : null, sg ? segBtn("vocab", sg.w, "▶", "Nghe từ", "vw:" + r.n) : null, yg ? ygButtons(r.w) : null),
      L.has_defs && r.def ? $("div", { cls: "def" }, r.def) : null,
      r.ex ? $("div", { cls: "ex" }, $("i", {}, r.ex), sg && sg.ex ? segBtn("vocab", sg.ex, "▶", "Nghe câu ví dụ", "ve:" + r.n) : null) : null,
      yg ? clipBlock(r, L) : null)); }));
  const tables = $("div", { hidden: !!S.hideTables },
    $("h3", {}, `A. Từ mới (${L.new.length})`),
    $("p", { cls: "mut" }, "Chạm vào câu có ▶ để nghe từ trong lời nói thật (mở trên YouTube). Nút «▶ YouGlish» mở thêm clip ngay trong trang; clip chỉ tải khi bạn chạm."),
    table(L.new, true), L.review.length ? [$("h3", {}, `B. Ôn tập (${L.review.length})`), $("p", { cls: "mut" }, "Từ của các bài trước."), table(L.review, false)] : null);
  const tgl = $("button", { id: "tglTables", on: { click: () => { S.hideTables = !S.hideTables; tables.hidden = S.hideTables; tgl.textContent = S.hideTables ? "👁 Hiện bảng từ" : "🙈 Ẩn bảng từ"; save(); } } }, S.hideTables ? "👁 Hiện bảng từ" : "🙈 Ẩn bảng từ");
  pane.append($("p", { cls: "mut" }, "Học khoảng 4 phút, rồi ẩn bảng từ trước khi làm bài."), tgl, tables);

  // C
  H(pane, L.c_mode === "def" ? "C. Chọn từ đúng: định nghĩa → từ" : "C. Chọn từ đúng theo ngữ cảnh");
  L.C.forEach((it, i) => { const st = S.C[i] = S.C[i] || {}; const fb = $("div", { cls: "fb" });
    const btns = it.opts.map(o => $("button", { cls: "opt", on: { click: ev => { if (st.done) return;
      const right = o === it.a; if (st.first === undefined) st.first = right;
      if (right) st.done = true; else (st.bad = st.bad || []).push(o); paint(); upd(); } } }, o));
    const paint = () => { btns.forEach(b => { b.classList.toggle("bad", !st.done && (st.bad || []).includes(b.textContent)); b.disabled = !!st.done; if (st.done && b.textContent === it.a) b.classList.add("ok"); });
      if (st.done) [fb.className, fb.textContent] = feedbackText(true, "✓ Đúng rồi!"); else if ((st.bad || []).length) [fb.className, fb.textContent] = feedbackText(false, "✗ Chưa đúng, thử lại nhé."); };
    paint(); pane.append($("div", { cls: "card", "data-c": i }, $("div", {}, $("b", {}, String.fromCharCode(97 + i) + ". "), it.q), btns, fb)); });

  // D (numbered; these numbers are the khó feedback numbers)
  const dSec = $("div", { cls: "exsec", "data-exsec": "D" });
  H(dSec, "D. Gợi nhớ: điền từ vào chỗ trống");
  P(dSec, "Viết từ còn thiếu (đúng dạng như trong ngân hàng từ) rồi bấm «Kiểm tra». Chữ hoa, chữ thường và dấu câu không tính. Câu nào khó thì chạm «🚩 Khó» để nhớ ôn lại.", "mut");
  dSec.append(wordBank("D", L.D.map(it => ({ id: it.n, label: it.core || coreWord(it.a) })),
    id => { const st = S.D[id] || S.D[+id]; return !!(st && st.done && !st.rev); }, CUR.date + ":D"));
  L.D.forEach(it => { const st = S.D[it.n] = S.D[it.n] || {};
    const inp = $("input", { type: "text", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "data-d": it.n, value: st.v || "" });
    const fb = $("div", { cls: "fb" }), hint = $("div", { cls: "mut", hidden: !st.hint }, "Gợi ý: " + hintOf(it.a));
    const kho = $("button", { cls: "kho", "data-kho": it.n, on: { click: () => { CUR.S.kho[it.n] = !isKho(it.n); paint(); upd(); } } }, "🚩 Khó");
    const paint = () => { inp.disabled = !!st.done; inp.classList.toggle("ok", !!st.done && !st.rev); inp.classList.toggle("bad", !!st.rev || (!st.done && !!st.lastBad));
      if (st.done && !st.rev) [fb.className, fb.textContent] = feedbackText(true, "✓ Đúng rồi! " + it.a);
      else if (st.rev) [fb.className, fb.textContent] = feedbackText(false, "Đáp án: " + it.a);
      else if (st.lastBad) [fb.className, fb.textContent] = feedbackText(false, "✗ Chưa đúng, thử lại nhé.");
      else { fb.className = "fb"; fb.textContent = ""; }
      kho.classList.toggle("on", isKho(it.n)); kho.textContent = isKho(it.n) ? "🚩 Khó ✓" : "🚩 Khó"; };
    const chk = () => { if (st.done) return; st.v = inp.value;
      if (checkWord(inp.value, it.a)) { st.done = true; st.lastBad = false; } else { st.wrong = true; st.lastBad = true; }
      paint(); upd(); };
    inp.addEventListener("keydown", e => { if (e.key === "Enter") chk(); });
    inp.addEventListener("input", () => { st.v = inp.value; st.lastBad = false; paint(); save(); });
    const bChk = $("button", { cls: "pri", on: { click: chk } }, "Kiểm tra");
    const bHint = $("button", { on: { click: () => { st.hint = true; hint.hidden = false; save(); } } }, "Gợi ý");
    const bRev = $("button", { on: { click: () => { if (st.done) return; st.rev = st.wrong = st.done = true; st.v = inp.value = it.a; paint(); upd(); } } }, "Xem đáp án");
    CUR.upd.push(() => kho.classList.toggle("on", isKho(it.n)));
    paint(); dSec.append($("div", { cls: "card", "data-dcard": it.n }, $("div", {}, $("b", {}, it.n + ". "), it.q), hint, inp, $("div", {}, bChk, bHint, bRev, kho), fb)); });
  pane.append(dSec);

  // E
  if (L.E) { H(pane, "E. Nối từ với định nghĩa"); P(pane, "Chọn định nghĩa đúng cho mỗi từ.", "mut");
    L.E.words.forEach((w, i) => { const st = S.E[i] = S.E[i] || {}; const fb = $("div", { cls: "fb" });
      const sel = $("select", { "data-e": i }, $("option", { value: "" }, "— chọn định nghĩa —"), L.E.defs.map((d, j) => $("option", { value: j }, `${j + 1}. ${d}`)));
      const paint = () => { sel.value = st.v == null ? "" : String(st.v); sel.disabled = !!st.done; sel.className = st.v == null ? "" : (st.done ? "ok" : "bad");
        if (st.v != null) [fb.className, fb.textContent] = feedbackText(!!st.done, st.done ? "✓ Đúng rồi!" : "✗ Chưa đúng, thử lại nhé."); };
      sel.addEventListener("change", () => { if (sel.value === "") return; st.v = +sel.value; const right = st.v === L.E.key[i];
        if (st.first === undefined) st.first = right; if (right) st.done = true; paint(); upd(); });
      paint(); pane.append($("div", { cls: "card" }, $("div", { cls: "w" }, String.fromCharCode(65 + i) + ". " + w), sel, fb)); }); }

  // F
  if (L.F) { const fSec = $("div", { cls: "exsec", "data-exsec": "F" });
    H(fSec, "F. Điền từ");
    P(fSec, "Chọn từ trong ngân hàng từ, rồi viết vào chỗ trống.", "mut");
    fSec.append(wordBank("F", (function(){ const taken = new Set();
      return (L.F.bank && L.F.bank.length ? L.F.bank : L.F.items.map(it => it.a)).map((w, i) => {
        let idx = L.F.items.findIndex((it, j) => it.a === w && !taken.has(j)); if (idx < 0) idx = i; taken.add(idx);
        return { id: idx, label: w }; }); })(),
      id => { const st = S.F[id] || S.F[+id]; return !!(st && st.done && !st.rev); }, null));
    L.F.items.forEach((it, i) => { const st = S.F[i] = S.F[i] || {}; const fb = $("div", { cls: "fb" });
      const inp = $("input", { type: "text", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "data-f": i, value: st.v || "" });
      const paint = () => { inp.disabled = !!st.done; inp.className = st.done ? (st.rev ? "bad" : "ok") : (st.lastBad ? "bad" : "");
        if (st.done) [fb.className, fb.textContent] = feedbackText(!st.rev, (st.rev ? "Đáp án: " : "✓ Đúng rồi! ") + it.a);
        else if (st.lastBad) [fb.className, fb.textContent] = feedbackText(false, "✗ Chưa đúng, thử lại nhé."); else fb.textContent = ""; };
      const chk = () => { if (st.done) return; st.v = inp.value; const right = checkWord(inp.value, it.a); if (st.first === undefined) st.first = right;
        if (right) st.done = true; st.lastBad = !right; paint(); upd(); };
      inp.addEventListener("keydown", e => { if (e.key === "Enter") chk(); }); inp.addEventListener("input", () => { st.v = inp.value; save(); });
      const rv = $("button", { on: { click: () => { if (st.done) return; if (st.first === undefined) st.first = false; st.done = st.rev = true; st.v = inp.value = it.a; paint(); upd(); } } }, "Xem đáp án");
      paint(); fSec.append($("div", { cls: "card" }, $("div", {}, $("b", {}, (i + 1) + ". "), it.q), inp, $("div", {}, $("button", { cls: "pri", on: { click: chk } }, "Kiểm tra"), rv), fb)); });
    pane.append(fSec); }
}

// ---- khó feedback
function isKho(n) { const v = CUR.S.kho[n]; return v === undefined ? !!(CUR.S.D[n] && CUR.S.D[n].wrong) : !!v; }
const khoList = () => CUR.L.D.map(it => it.n).filter(isKho);
function khoMsg() { const k = khoList(); return (k.length ? "khó: " + k.join(", ") : "khó: không có") + ` (${CUR.date})`; }
async function copyText(t) { try { await navigator.clipboard.writeText(t); return true; } catch (_) {
  const ta = $("textarea", { style: "position:fixed;top:-100px;opacity:0" }); ta.value = t; document.body.append(ta); ta.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch (_) {} ta.remove(); return ok; } }
function markSent() { CUR.S.sent = { at: new Date().toISOString(), msg: khoMsg() }; upd(); }
async function sendKho() { const msg = khoMsg();
  if (navigator.share) { try { await navigator.share({ text: msg }); markSent(); return; } catch (e) { if (e && e.name === "AbortError") return; } }
  if (await copyText(msg)) { markSent(); toast("Đã sao chép. Dán vào tin nhắn gửi cho mình nhé."); } else toast("Hãy chọn và sao chép dòng phía trên."); }
function khoBox() { const line = $("div", { cls: "khoLine" }), info = $("div", { cls: "mut" });
  const box = $("div", { cls: "card khoBox" }, $("div", { cls: "w" }, "📮 Gửi phản hồi phần D"),
    $("div", { cls: "mut" }, "Những câu khó sẽ quay lại sớm hơn trong bài sau."), line,
    $("button", { cls: "pri", "data-send": 1, on: { click: sendKho } }, "📤 Gửi"),
    $("button", { "data-copy": 1, on: { click: async () => { if (await copyText(khoMsg())) { markSent(); toast("Đã sao chép."); } } } }, "📋 Sao chép"), info);
  const paint = () => { line.textContent = khoMsg(); const s = CUR.S.sent;
    info.textContent = s ? (s.msg === khoMsg() ? "✓ Đã gửi." : "Đã gửi trước đó: «" + s.msg + "». Bạn có thể gửi lại bản mới.") : ""; };
  CUR.upd.push(paint); paint(); return box; }

// ---- Phần 2 · Nghe hiểu (+ chép chính tả)
function pronTab(pane) { const { L } = CUR, ps = (L.seg && L.seg.pron) || [];
  pane.append($("h2", {}, "Phát âm: những âm khó với người Việt"));
  pane.append($("p", { cls: "mut" }, "Nghe từng ví dụ (▶), nói theo, rồi bấm 🎙 để ghi âm và nghe lại giọng của bạn. Chỉ cần 5 phút."));
  pane.append(player("pron", "🎧 Nghe tất cả ví dụ phát âm") || "");
  L.pron.forEach((t, ti) => pane.append($("div", { cls: "card pron", "data-pron": ti },
    $("h3", { style: "margin-top:0" }, t.t), $("p", {}, t.vi),
    t.ex.map(x => $("div", { cls: "prow" }, $("div", {}, $("span", { cls: "w" }, x.w), x.ipa ? $("span", { cls: "ipa" }, x.ipa) : null,
        segBtn("pron", ps[x.i], "▶", "Nghe", "pr:" + x.i), recWidget("pr:" + x.i)),
      x.note ? $("div", { cls: "mut small" }, x.note) : null))))); }
function listenTab(pane) { const { L, S } = CUR, LI = L.listening, R = L.rich || {}, sg = L.seg || {};
  pane.append($("h2", {}, "Phần 2 · Nghe hiểu"));
  if (LI.title) H(pane, LI.title);
  if (LI.intro) pane.append($("p", {}, R.intro ? rich(R.intro, L) : LI.intro));
  if (LI.intro_vi) pane.append($("details", { cls: "trd" }, $("summary", {}, "🇻🇳 Nghĩa tiếng Việt"), $("p", { cls: "mut" }, LI.intro_vi)));
  pane.append($("ol", { cls: "steps" }, $("li", {}, "Đọc các câu hỏi bên dưới trước."), $("li", {}, "Nghe bản tốc độ bình thường, cố gắng hiểu ý chính."),
    $("li", {}, "Nghe bản chậm, rồi trả lời câu hỏi."), $("li", {}, "Nghe lại từng câu nếu cần, sau đó mới hiện chữ.")));
  H(pane, "Câu hỏi");
  LI.questions.forEach((q, i) => { const ta = $("textarea", { placeholder: "Câu trả lời của bạn…", "data-q": i }); ta.value = S.q[i] || "";
    ta.addEventListener("input", () => { S.q[i] = ta.value; save(); });
    const [rb, rbox] = revealBtn("Xem câu trả lời mẫu", q.a);
    pane.append($("div", { cls: "card" }, $("div", {}, $("b", {}, (i + 1) + ". "), q.q), q.vi ? $("div", { cls: "mut small" }, "🇻🇳 " + q.vi) : null, ta, rb, rbox)); });
  H(pane, "Nghe cả bài");
  pane.append(player("listening_normal", "🎧 Tốc độ bình thường") || "", player("listening_slow", "🐢 Bản chậm (80%)") || "");
  // story, line by line
  H(pane, "Từng câu");
  const hide = LS.get("hta.hideText", true);
  const box = $("div", { cls: "card story" + (hide ? " hide" : ""), id: "story" });
  const tg = $("button", { id: "tglText", on: { click: () => { const h = !box.classList.contains("hide"); box.classList.toggle("hide", h); LS.set("hta.hideText", h);
    tg.textContent = h ? "👁 Hiện chữ" : "🙈 Ẩn chữ"; box.querySelectorAll(".line.shown").forEach(x => x.classList.remove("shown")); } } }, hide ? "👁 Hiện chữ" : "🙈 Ẩn chữ");
  const showTr = LS.get("hta.showTr", false); if (showTr) box.classList.add("showtr");
  const tr = $("button", { id: "tglTr", on: { click: () => { const on = !box.classList.contains("showtr"); box.classList.toggle("showtr", on); LS.set("hta.showTr", on); tr.textContent = on ? "🇻🇳 Ẩn nghĩa" : "🇻🇳 Hiện nghĩa"; } } }, showTr ? "🇻🇳 Ẩn nghĩa" : "🇻🇳 Hiện nghĩa");
  pane.append($("div", { cls: "toggle" }, $("span", { cls: "mut" }, "▶ nghe một câu · 🐢 nghe chậm · chạm từ gạch chân để xem nghĩa"), $("span", {}, tg, " ", tr)), box);
  const rows = LI.lines.map((l, i) => { const n = sg.listening_normal && sg.listening_normal[i], s = sg.listening_slow && sg.listening_slow[i];
    const row = $("div", { cls: "line", "data-line": i },
      $("div", { cls: "btns" }, segBtn("listening_normal", n, "▶", "Nghe câu này", "ln:" + i), segBtn("listening_slow", s, "🐢", "Nghe chậm câu này", "ls:" + i)),
      $("div", { cls: "txt", on: { click: () => row.classList.add("shown") } }, $("span", { cls: "sp" }, l.s), $("span", { cls: "say" }, R.lines ? rich(R.lines[i], L) : l.t), l.vi ? $("span", { cls: "tr" }, l.vi) : null));
    box.append(row); return row; });
  let last = -1;
  AU.subs.add(() => { let now = -1;
    if (!AP.paused) for (const k of ["listening_normal", "listening_slow"]) { const t = curT(k), sgs = sg[k];
      if (t != null && sgs) now = sgs.findIndex(x => t >= x[0] && t < x[1]); }
    if (now !== last) { if (rows[last]) rows[last].classList.remove("now"); if (rows[now]) rows[now].classList.add("now"); last = now; } });
  // dictation
  if (L.dictation && L.dictation.length) { H(pane, "Chép chính tả");
    pane.append(player("dictation", `🎧 ${L.dictation.length} câu, mỗi câu đọc chậm hai lần`) || "");
    P(pane, "Nghe từng câu, viết lại những gì bạn nghe được rồi bấm «So sánh». Chữ hoa, chữ thường và dấu câu không tính.", "mut");
    L.dictation.forEach((ans, i) => { const st = S.dict[i] = S.dict[i] || {};
      const ta = $("textarea", { "data-dict": i, autocapitalize: "sentences", autocorrect: "off", spellcheck: "false", placeholder: "Viết câu bạn nghe được…" }); ta.value = st.v || "";
      ta.addEventListener("input", () => { st.v = ta.value; save(); });
      const out = $("div", { cls: "diff ans", hidden: true });
      const show = () => { const r = lcsDiff(words(ans), words(st.v)); out.hidden = false; out.innerHTML = "";
        out.append($("div", { cls: "w" }, `Đúng ${r.hit}/${r.total} từ`), $("div", {}, r.ops.map(([k, w]) => [$("span", { cls: "d-" + k }, w), " "])), $("div", { cls: "mut" }, "Đáp án: " + ans)); };
      const goCmp = () => { st.v = ta.value; const r = lcsDiff(words(ans), words(st.v)); st.r = { hit: r.hit, total: r.total }; show(); upd(); };
      if (st.r) show();
      pane.append($("div", { cls: "card", "data-dcard2": i }, $("div", {}, $("b", {}, `Câu ${i + 1} `), segBtn("dictation", sg.dictation && sg.dictation[i], "▶ Nghe câu", "Nghe câu này", "dc:" + i)),
        ta, $("button", { cls: "pri", on: { click: goCmp } }, "So sánh"), out)); });
    pane.append($("p", { cls: "mut" }, "Chú thích: ", $("span", { cls: "d-ok" }, "đúng"), " · ", $("span", { cls: "d-miss" }, "thiếu / sai"), " · ", $("span", { cls: "d-extra" }, "thừa"))); }
}

// ---- Nghe dần: the same v5 passage three times while the transcript fades (full → some words hidden → none)
const FADE_STOP = new Set(("the and that this these those with from have has had was were are you your yours they them their there then than what when where which who why how will would could should can not but for our ours his her hers its she him all any some very just also too much many more most only really here into onto about after before because been being does did doing don't didn't isn't aren't i'm it's that's let's we're you're he's she's").split(" "));
/** Line parts for pass 2: lesson-vocabulary words (glossed) are hidden, new words always; a line with none gets its longest content syllable hidden. */
function fadeParts(L) { const R = L.rich || {}, newW = new Set((L.new || []).map(r => r.w)); let alt = 0;
  return L.listening.lines.map((l, i) => { const parts = R.lines ? R.lines[i] : [l.t]; const out = [];
    for (const p of parts) { if (typeof p === "string") { out.push(p); continue; }
      const g = L.gloss[p[1]] || {}, isNew = newW.has(g.w);
      if (isNew || (alt++ % 2 === 0)) out.push({ blank: p[0], g: p[1] }); else out.push(p); }
    if (!out.some(x => x && x.blank)) {          // no vocabulary word in this line: hide its longest content syllable
      let best = null;
      out.forEach((x, k) => { if (typeof x !== "string") return;
        for (const m of x.matchAll(/[\p{L}]+/gu)) { const w = m[0];
          if (w.length < 4 || FADE_STOP.has(w.toLowerCase()) || (w[0] !== w[0].toLowerCase() && m.index > 0)) continue;
          if (!best || w.length > best.w.length) best = { k, w, at: m.index }; } });
      if (best) { const x = out[best.k]; out.splice(best.k, 1, x.slice(0, best.at), { blank: best.w }, x.slice(best.at + best.w.length)); } }
    return out; }); }
function fadeTab(pane) { const { L, S } = CUR, LI = L.listening, R = L.rich || {}, sg = L.seg || {};
  const st = S.fade; st.d = st.d || {}; if (![1, 2, 3].includes(st.pass)) st.pass = 1;
  pane.append($("h2", {}, "Nghe dần"));
  P(pane, "Nghe cùng một đoạn hội thoại ba lượt, chữ mờ dần: lượt 1 đọc cả bài, lượt 2 một số từ bị che, lượt 3 chỉ nghe. Chạm ▶ để nghe lại từng câu, 🐢 để nghe chậm.", "mut");
  const PASS = [[1, "Lượt 1 · Cả bài"], [2, "Lượt 2 · Che bớt từ"], [3, "Lượt 3 · Không chữ"]];
  const seg = $("div", { cls: "seg3", role: "tablist" }); pane.append(seg);
  const HELP = { 1: "Vừa nghe vừa đọc. Chạm từ gạch chân để xem nghĩa.", 2: "Nghe và đoán từ bị che. Chạm vào ô ＿ để xem từ.", 3: "Chỉ nghe. Nếu chưa hiểu câu nào, nghe lại câu đó vài lần." };
  const fp = fadeParts(L), views = {}, rowsBy = {};
  for (const [n] of PASS) {
    const v = $("div", { cls: "fadepass", "data-pass": n, hidden: true }); views[n] = v;
    v.append($("p", { cls: "mut" }, HELP[n]), player("listening_normal", "🎧 Cả bài · tốc độ bình thường") || "", player("listening_slow", "🐢 Cả bài · bản chậm (80%)") || "");
    const box = $("div", { cls: "card story fade" + n });
    rowsBy[n] = LI.lines.map((l, i) => { const a = sg.listening_normal && sg.listening_normal[i], b = sg.listening_slow && sg.listening_slow[i];
      let txt;
      if (n === 1) txt = $("span", { cls: "say" }, R.lines ? rich(R.lines[i], L) : l.t);
      else if (n === 2) txt = $("span", { cls: "say" }, fp[i].map(x => typeof x === "string" ? x : Array.isArray(x) ? rich([x], L) :
        $("button", { cls: "blank", type: "button", "data-word": x.blank, style: `min-width:${Math.max(2.2, x.blank.length * 0.62)}em`,
          on: { click: ev => { const t = ev.currentTarget; t.classList.toggle("open"); t.textContent = t.classList.contains("open") ? x.blank : "＿"; } } }, "＿")));
      else txt = $("span", { cls: "say mut" }, "…");
      const row = $("div", { cls: "line", "data-line": i },
        $("div", { cls: "btns" }, segBtn("listening_normal", a, "▶", "Nghe câu này", "fd" + n + ":" + i), segBtn("listening_slow", b, "🐢", "Nghe chậm câu này", "fs" + n + ":" + i)),
        $("div", { cls: "txt" }, $("span", { cls: "sp" }, (n === 3 ? `Câu ${i + 1} · ` : "") + l.s), txt));
      box.append(row); return row; });
    v.append(box);
    const doneB = $("button", { cls: "pri", "data-fadedone": n, on: { click: () => { st.d[n] = true; if (n < 3) show(n + 1); else { paint(); toast("Xong ba lượt! 👏"); } upd(); } } },
      n < 3 ? `✓ Xong lượt ${n} · sang lượt ${n + 1} ›` : "✓ Xong lượt 3");
    v.append($("div", { style: "text-align:right;margin-top:10px" }, doneB));
    pane.append(v); }
  const btns = PASS.map(([n, label]) => $("button", { cls: "pbtn", "data-passbtn": n, on: { click: () => show(n) } }, label)); seg.append(...btns);
  function paint() { btns.forEach(b => { const n = +b.dataset.passbtn; b.classList.toggle("on", n === st.pass); b.classList.toggle("done", !!st.d[n]); });
    for (const n in views) views[n].hidden = +n !== st.pass; }
  function show(n) { st.pass = n; save(); paint(); window.scrollTo(0, pane.offsetTop - 60); }
  paint();
  let last = null;
  AU.subs.add(() => { let now = -1;
    if (!AP.paused) for (const k of ["listening_normal", "listening_slow"]) { const t = curT(k), sgs = sg[k]; if (t != null && sgs) now = sgs.findIndex(x => t >= x[0] && t < x[1]); }
    const r = rowsBy[st.pass] && rowsBy[st.pass][now];
    if (r !== last) { if (last) last.classList.remove("now"); if (r) r.classList.add("now"); last = r || null; } }); }

// ---- Nói theo: line by line, model audio then a silent gap (×1.2–1.5 of the line) to repeat it; optional recording
const SH = { run: false, timer: null, tick: null, phase: "", gapEnd: 0, gapLen: 0, seq: 0, i: 0 };
function shCancel() { const was = SH.run || SH.timer; SH.seq++; SH.run = false; clearTimeout(SH.timer); clearInterval(SH.tick); SH.timer = SH.tick = null;
  if (SH.phase) SH.phase = ""; if (was) { if (REC.mr && String(REC.key).startsWith("sh:")) recStop(); setTimeout(() => { if (!SH.run && !REC.mr) micClose(); }, 400); emit(); } }
function shadowTab(pane) { const { L, S } = CUR, LI = L.listening, sg = L.seg || {}, R = L.rich || {};
  const st = S.sh; st.done = st.done || {}; if (!st.speed) st.speed = "s"; if (!st.gap) st.gap = 1.3; if (st.auto == null) st.auto = true; if (st.text == null) st.text = true;
  if (!(st.i >= 0 && st.i < LI.lines.length)) st.i = 0; SH.i = st.i;
  const n = LI.lines.length, trk = () => st.speed === "n" ? "listening_normal" : "listening_slow";
  pane.append($("h2", {}, "Nói theo"));
  P(pane, "Nghe một câu, rồi nói to lại câu đó trong khoảng lặng ngay sau, cố bắt chước nhịp và ngữ điệu. Nên bắt đầu với bản chậm, quen rồi thì chuyển sang tốc độ bình thường.", "mut");
  // settings
  const spBtns = [["s", "🐢 Chậm (80%)"], ["n", "▶ Bình thường"]].map(([v, l]) => $("button", { cls: "pbtn", "data-speed": v, on: { click: () => { st.speed = v; save(); shCancel(); stopAudio(); paint(); } } }, l));
  const gapSel = $("select", { "data-gap": 1, on: { change: e => { st.gap = +e.target.value; save(); } } },
    [1.2, 1.3, 1.5].map(g => $("option", { value: g }, `Khoảng lặng ×${String(g).replace(".", ",")} độ dài câu`))); gapSel.value = String(st.gap);
  const cb = (key, label, attrs = {}) => { const i = $("input", Object.assign({ type: "checkbox", "data-opt": key }, attrs)); i.checked = !!st[key];
    i.addEventListener("change", () => { st[key] = i.checked; save(); paint(); }); return $("label", { cls: "chk" }, i, " " + label); };
  pane.append($("div", { cls: "card shset" }, $("div", { cls: "seg3" }, spBtns), gapSel,
    cb("auto", "Tự sang câu tiếp"), cb("text", "Hiện chữ"),
    REC.ok ? cb("rec", "🎙 Ghi âm lượt nói của bạn") : $("div", { cls: "mut small" }, "Trình duyệt này không cho ghi âm; bạn vẫn có thể nói to."),
    REC.ok ? $("div", { cls: "mut small" }, "Bản ghi chỉ nằm trên máy này, không gửi đi đâu, và sẽ mất khi đóng bài. Nếu tiếng loa nhỏ đi khi ghi âm, hãy dùng tai nghe.") : null));
  // control card
  const who = $("div", { cls: "w" }), say = $("div", { cls: "shsay" }), status = $("div", { cls: "shstat", "aria-live": "polite" });
  const bar = $("div", { cls: "gapbar" }, $("i")), cmpBox = $("div", { cls: "shcmp" });
  const go = async i => { const was = SH.run; shCancel(); stopAudio(); st.i = SH.i = Math.max(0, Math.min(n - 1, i)); save(); if (was) start(); else paint(); };
  const playB = $("button", { cls: "pri big", "data-shplay": 1, on: { click: () => { if (SH.run) { shCancel(); stopAudio(); paint(); } else start(); } } }, "▶ Bắt đầu");
  pane.append($("div", { cls: "card shctl", id: "shctl" }, who, say, status, bar,
    $("div", { cls: "shbtns" }, $("button", { "aria-label": "Câu trước", "data-shprev": 1, on: { click: () => go(st.i - 1) } }, "⏮"), playB,
      $("button", { "aria-label": "Câu sau", "data-shnext": 1, on: { click: () => go(st.i + 1) } }, "⏭"),
      $("button", { "data-shagain": 1, on: { click: () => { shCancel(); stopAudio(); start(true); } } }, "🔁 Câu này")), cmpBox));
  async function start(once) {
    if (st.rec && REC.ok) { try { await micOpen(); } catch (e) { st.rec = false; save(); toast("Không mở được micro, tiếp tục không ghi âm."); paint(); } }
    SH.once = !!once; line(st.i); }
  function line(i) { const k = trk(), seg = sg[k] && sg[k][i]; if (!seg) return;
    const my = ++SH.seq; SH.run = true; SH.i = st.i = i; SH.phase = "play"; save(); paint();
    playRange(k, seg[0], seg[1], "sh:" + i, () => { if (my !== SH.seq || !SH.run) return;
      const gap = (seg[1] - seg[0]) * (st.gap || 1.3); SH.phase = "gap"; SH.gapLen = gap; SH.gapEnd = performance.now() + gap * 1000;
      if (st.rec && REC.ok && REC.stream) recStart("sh:" + i).catch(() => {});
      paint(); SH.tick = setInterval(paintGap, 200);
      SH.timer = setTimeout(() => { if (my !== SH.seq) return; clearInterval(SH.tick); SH.tick = null; if (REC.mr) recStop();
        st.done[i] = true; upd();
        if (st.auto && !SH.once && i + 1 < n) line(i + 1);
        else { SH.run = false; SH.phase = "end"; if (i + 1 >= n && st.auto && !SH.once) toast("Xong cả bài! 👏"); setTimeout(() => { if (!SH.run && !REC.mr) micClose(); }, 400); paint(); } }, gap * 1000); }); }
  function paintGap() { if (SH.phase !== "gap") { bar.firstChild.style.width = "0"; return; }
    const left = Math.max(0, (SH.gapEnd - performance.now()) / 1000);
    bar.firstChild.style.width = (100 * (1 - left / SH.gapLen)).toFixed(1) + "%";
    status.textContent = `🗣 Đến lượt bạn: nói lại câu này… ${Math.ceil(left)} giây` + (recOn("sh:" + SH.i) ? " · 🔴 đang ghi" : ""); }
  // line list
  H(pane, "Các câu");
  const list = $("div", { cls: "card story shlist" });
  const rows = LI.lines.map((l, i) => { const a = sg[trk()] && sg[trk()][i];
    const youB = $("button", { cls: "mini recplay", "data-shyou": i, hidden: true, on: { click: ev => { ev.stopPropagation(); if (recPlaying("sh:" + i)) RP.pause(); else playRec("sh:" + i); } } }, "▶ Bạn");
    const modelB = $("button", { cls: "mini", "data-shmodel": i, on: { click: ev => { ev.stopPropagation(); const k = trk(), sgm = sg[k][i];
      if (isOn(k, "shm:" + i)) stopAudio(); else playRange(k, sgm[0], sgm[1], "shm:" + i); } } }, "▶ Mẫu");
    const row = $("div", { cls: "line", "data-line": i, on: { click: () => { go(i); const c = document.getElementById("shctl"); if (c && c.scrollIntoView) c.scrollIntoView({ block: "center", behavior: "smooth" }); } } },
      $("div", { cls: "btns" }, modelB, youB),
      $("div", { cls: "txt" }, $("span", { cls: "sp" }, `${i + 1}. ${l.s}`), $("span", { cls: "say" }, l.t)));
    AU.subs.add(() => { youB.hidden = !REC.clips["sh:" + i]; youB.textContent = recPlaying("sh:" + i) ? "⏸ Bạn" : "▶ Bạn";
      modelB.classList.toggle("on", isOn(trk(), "shm:" + i)); row.classList.toggle("done", !!st.done[i]); });
    list.append(row); return row; });
  pane.append(list);
  function paint() { const i = st.i, l = LI.lines[i];
    spBtns.forEach(b => b.classList.toggle("on", b.dataset.speed === st.speed));
    who.textContent = `Câu ${i + 1}/${n} · ${l.s}`;
    say.innerHTML = ""; if (st.text) say.append(...(R.lines ? rich(R.lines[i], L) : [l.t])); else say.append($("span", { cls: "mut" }, "(chữ đang ẩn)"));
    playB.textContent = SH.run ? "⏸ Dừng" : (SH.phase === "end" && i + 1 < n ? "▶ Tiếp tục" : "▶ Bắt đầu");
    if (SH.phase === "play") status.textContent = "🎧 Nghe câu mẫu…"; else if (SH.phase === "gap") paintGap();
    else status.textContent = st.done[i] ? "✓ Đã nói theo câu này. Nghe so sánh bên dưới hoặc sang câu tiếp." : "Chạm «Bắt đầu». Sau mỗi câu mẫu là khoảng lặng để bạn nói lại.";
    if (SH.phase !== "gap") bar.firstChild.style.width = "0";
    rows.forEach((r, k) => r.classList.toggle("now", k === i));
    cmpBox.innerHTML = "";
    const k = trk(), sgm = sg[k][i];
    cmpBox.append($("span", { cls: "mut" }, "So sánh: "), $("button", { cls: "mini", on: { click: () => playRange(k, sgm[0], sgm[1], "shm:" + i) } }, "▶ Mẫu"),
      REC.clips["sh:" + i] ? $("button", { cls: "mini recplay", on: { click: () => playRec("sh:" + i) } }, "▶ Bạn") : $("span", { cls: "mut small" }, st.rec ? " (chưa có bản ghi)" : " (bật 🎙 để ghi âm)")); }
  AU.subs.add(() => { if (SH.phase === "gap" || SH.phase === "play") return; if (!cmpBox.isConnected) return; });
  CUR.shPaint = paint; paint(); }

// ---- Luyện nói: prompts built only from this lesson's (and earlier lessons') material; type first, then reveal a model
const SPK = { ke: "Kể lại", tu: "Dùng từ mới", mau: "Mẫu câu", vai: "Đóng vai" };
function speakTab(pane) { const { L, S } = CUR;
  pane.append($("h2", {}, "Luyện nói"));
  P(pane, "Mỗi đề chỉ dùng từ và mẫu câu bạn đã học. Nói to câu trả lời bằng tiếng Anh (có thể ghi âm để tự nghe lại), rồi gõ lại câu trả lời. Gõ xong mới xem được câu mẫu.", "mut");
  L.speak.forEach((it, i) => { const st = S.sp[i] = S.sp[i] || {};
    const ta = $("textarea", { placeholder: "Gõ câu trả lời của bạn…", "data-sp": i, autocapitalize: "sentences" }); ta.value = st.t || "";
    const box = $("div", { cls: "ans", hidden: !st.rev }, $("div", { cls: "mut" }, "Câu mẫu:"), ...(it.m || []).map(x => $("div", {}, x)));
    const rb = $("button", { "data-sprev": i, on: { click: () => { st.rev = true; box.hidden = false; paint(); upd(); } } }, "Xem câu trả lời mẫu");
    const hint = $("div", { cls: "mut small" });
    const paint = () => { const ok = (st.t || "").trim().split(/\s+/).filter(Boolean).length >= 3;
      rb.disabled = !!st.rev || !ok; hint.textContent = st.rev ? "" : ok ? "" : "Gõ ít nhất một câu (3 từ trở lên) để mở câu mẫu."; };
    ta.addEventListener("input", () => { st.t = ta.value; paint(); upd(); });
    pane.append($("div", { cls: "card", "data-spcard": i, "data-spkind": it.k },
      $("div", { cls: "mut" }, `${i + 1}. ${SPK[it.k] || "Nói"}`), $("div", { cls: "w" }, it.p),
      it.use && it.use.length ? $("div", { cls: "mut" }, "Gợi ý: ", $("i", {}, it.use.join(", "))) : null,
      $("div", { cls: "sprec" }, recWidget("sp:" + i)), ta, $("div", {}, rb), hint, box)); paint(); }); }

// ---- Phần 3 · Ngữ pháp
const GT = { choose: "Chọn cách nói đúng", fill: "Điền từ ngữ pháp còn thiếu", reorder: "Sắp xếp thành câu đúng", write: "Viết câu với mẫu đã học" };
function grammarTab(pane) { const { L, S } = CUR, G = L.G, R = L.rich || {};
  pane.append($("h2", {}, "Phần 3 · Ngữ pháp"));
  P(pane, "Đọc giải thích (tiếng Việt) và ví dụ (tiếng Anh) của từng mẫu câu. Các mẫu này đều có trong hội thoại. Sau đó làm bài tập.", "mut");
  H(pane, "Mẫu câu");
  G.points.forEach((pt, i) => pane.append($("div", { cls: "card", "data-gpt": i }, $("div", { cls: "w" }, `${i + 1}. ${pt.pattern}`),
    pt.explain ? $("div", {}, pt.explain) : null,
    pt.examples.map((e, j) => $("div", { cls: "mut", style: "margin-top:4px" }, $("i", {}, "Ví dụ: "), R.gex && R.gex[i] && R.gex[i][j] ? rich(R.gex[i][j], L) : e)))));
  H(pane, "Bài tập");
  P(pane, "Ô điền và câu sắp xếp: chữ hoa, chữ thường và dấu câu không tính.", "mut");
  G.ex.forEach((it, i) => { const st = S.G[i] = S.G[i] || {}; const fb = $("div", { cls: "fb" });
    const tag = it.point != null && G.points[it.point] ? $("div", { cls: "mut" }, "Mẫu: " + G.points[it.point].pattern) : null;
    const card = $("div", { cls: "card", "data-g": i, "data-gtype": it.type }, $("div", {}, $("b", {}, `${i + 1}. `), $("i", {}, GT[it.type] + ": "), it.q), tag);
    if (it.type === "choose") {
      const btns = it.opts.map(o => $("button", { cls: "opt", on: { click: () => { if (st.done) return; const right = o === it.a;
        if (st.first === undefined) st.first = right; if (right) st.done = true; else (st.bad = st.bad || []).push(o); paint(); upd(); } } }, o));
      const paint = () => { btns.forEach(b => { b.classList.toggle("bad", !st.done && (st.bad || []).includes(b.textContent)); b.disabled = !!st.done; if (st.done && b.textContent === it.a) b.classList.add("ok"); });
        if (st.done) [fb.className, fb.textContent] = feedbackText(true, "✓ Đúng rồi!"); else if ((st.bad || []).length) [fb.className, fb.textContent] = feedbackText(false, "✗ Chưa đúng, thử lại nhé."); };
      paint(); card.append(...btns, fb);
    } else if (it.type === "fill" || it.type === "reorder") {
      const inp = $("input", { type: "text", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "data-gin": i, value: st.v || "" });
      let chips = [];
      const paint = () => { inp.disabled = !!st.done; inp.className = st.done ? (st.rev ? "bad" : "ok") : (st.lastBad ? "bad" : ""); chips.forEach(c => { if (st.done) c.disabled = true; });
        if (st.done) [fb.className, fb.textContent] = feedbackText(!st.rev, (st.rev ? "Đáp án: " : "✓ Đúng rồi! ") + it.a);
        else if (st.lastBad) [fb.className, fb.textContent] = feedbackText(false, "✗ Chưa đúng, thử lại nhé."); else fb.textContent = ""; };
      const chk = () => { if (st.done) return; st.v = inp.value; const right = gCheck(inp.value, it); if (st.first === undefined) st.first = right;
        if (right) st.done = true; st.lastBad = !right; paint(); upd(); };
      inp.addEventListener("keydown", e => { if (e.key === "Enter") chk(); }); inp.addEventListener("input", () => { st.v = inp.value; st.lastBad = false; paint(); save(); });
      if (it.type === "reorder") { const box = $("div", { cls: "chips" });
        chips = it.chips.map(w => $("button", { cls: "chip", on: { click: ev => { ev.currentTarget.disabled = true; inp.value = (inp.value.trim() + " " + w).trim(); st.v = inp.value; st.lastBad = false; paint(); save(); } } }, w));
        const clr = $("button", { on: { click: () => { if (st.done) return; inp.value = st.v = ""; chips.forEach(c => c.disabled = false); paint(); save(); } } }, "Xoá");
        box.append(...chips); card.append($("div", { cls: "mut" }, "Chạm vào các từ theo đúng thứ tự (hoặc gõ cả câu):"), box, inp, $("div", {}, clr));
      } else card.append(inp);
      const rv = $("button", { on: { click: () => { if (st.done) return; if (st.first === undefined) st.first = false; st.done = st.rev = true; st.v = inp.value = it.a; paint(); upd(); } } }, "Xem đáp án");
      card.append($("div", {}, $("button", { cls: "pri", on: { click: chk } }, "Kiểm tra"), rv), fb); paint();
    } else {
      const ta = $("textarea", { placeholder: "Viết câu của bạn ở đây…", "data-gw": i }); ta.value = S.Gw[i] || "";
      ta.addEventListener("input", () => { S.Gw[i] = ta.value; upd(); });
      const [rb, rbox] = revealBtn("Xem đáp án mẫu", it.a, () => { st.done = true; upd(); });
      card.append(it.use && it.use.length ? $("div", { cls: "mut" }, "Dùng: ", $("i", {}, it.use.join(", "))) : null, ta, rb, rbox);
    }
    pane.append(card); }); }

// ---- Phần 4 · Dùng từ
function useTab(pane) { const { L, S } = CUR;
  pane.append($("h2", {}, L.G ? "Phần 4 · Dùng từ" : "Phần 3 · Dùng từ"));
  P(pane, "Với mỗi đề bài, viết 2–3 câu tiếng Anh ngắn dùng các từ gợi ý, rồi so sánh với câu trả lời mẫu.", "mut");
  L.use_it.forEach((u, i) => { const ta = $("textarea", { placeholder: "Viết ở đây…", "data-use": i }); ta.value = S.use[i] || "";
    ta.addEventListener("input", () => { S.use[i] = ta.value; upd(); });
    const [rb, rbox] = revealBtn("Xem câu trả lời mẫu", u.m);
    pane.append($("div", { cls: "card" }, $("div", { cls: "w" }, `${i + 1}. ${u.p}`), u.use.length ? $("div", { cls: "mut" }, "Dùng từ: ", $("i", {}, u.use.join(", "))) : null, ta, rb, rbox)); }); }

// ---- Kết quả
function resultTab(pane) { const { L, S } = CUR;
  pane.append($("h2", {}, "Kết quả"));
  const tbl = $("table", { cls: "score", id: "score" }); pane.append($("div", { cls: "card" }, tbl));
  const firstOk = (o, n) => `${Object.values(o).filter(x => x && x.first === true).length}/${n}`;
  CUR.upd.push(() => { tbl.innerHTML = "";
    const dOk = L.D.filter(it => S.D[it.n] && S.D[it.n].done && !S.D[it.n].wrong).length;
    const rows = [["C. Chọn từ đúng (đúng ngay lần đầu)", firstOk(S.C, L.C.length)], ["D. Gợi nhớ (đúng không cần xem đáp án)", `${dOk}/${L.D.length}`]];
    if (L.E) rows.push(["E. Nối từ (đúng ngay lần đầu)", firstOk(S.E, L.E.words.length)]);
    if (L.F) rows.push(["F. Điền từ (đúng ngay lần đầu)", firstOk(S.F, L.F.items.length)]);
    if (L.G) { const chk = L.G.ex.map((e, i) => [e, i]).filter(([e]) => e.type !== "write"), wr = L.G.ex.length - chk.length;
      if (chk.length) rows.push(["Ngữ pháp (đúng ngay lần đầu)", `${chk.filter(([, i]) => S.G[i] && S.G[i].first === true).length}/${chk.length}`]);
      if (wr) rows.push(["Ngữ pháp: viết câu (đã làm)", `${L.G.ex.filter((e, i) => e.type === "write" && ((S.Gw[i] || "").trim() || (S.G[i] && S.G[i].done))).length}/${wr}`]); }
    const dv = Object.values(S.dict).filter(x => x && x.r);
    if (L.dictation && L.dictation.length) rows.push(["Chép chính tả (số từ đúng)", dv.length ? `${dv.reduce((a, r) => a + r.r.hit, 0)}/${dv.reduce((a, r) => a + r.r.total, 0)} (${dv.length}/${L.dictation.length} câu)` : "chưa làm"]);
    if (CUR.tabs["nghe-dan"]) rows.push(["Nghe dần (lượt đã xong)", `${[1, 2, 3].filter(n => S.fade.d && S.fade.d[n]).length}/3`]);
    if (CUR.tabs["noi-theo"]) rows.push(["Nói theo (câu đã nói theo)", `${Object.keys(S.sh.done || {}).length}/${L.listening.lines.length}`]);
    if (L.speak && L.speak.length) rows.push(["Luyện nói (đề đã trả lời)", `${L.speak.filter((x, i) => S.sp[i] && (S.sp[i].t || "").trim()).length}/${L.speak.length}`]);
    tbl.append(...rows.map(r => $("tr", {}, $("td", {}, r[0]), $("td", {}, r[1])))); });
  const nx = L.track === "start" && INDEX && INDEX.lessons.filter(l => l.track === "start").find(l => l.no === L.no + 1);
  if (nx) pane.append($("div", { style: "text-align:center;margin-top:14px" }, $("button", { cls: "pri", id: "nextLesson", on: { click: () => go("#/d/" + nx.date + "/tu-vung") } }, `Bài tiếp theo: ${nx.label} · ${nx.title} ›`)));
  pane.append($("div", { cls: "foot" }, $("button", { cls: "ghost", on: { click: () => { if (confirm("Xoá mọi câu trả lời của bài này và làm lại từ đầu?")) { clearTimeout(saveT); saveC = null; LS.del(stKey(CUR.date)); const d = CUR.date; CUR = null; openLesson(d, "tu-vung"); } } } }, "↺ Làm lại bài này"))); }

window.__test = { VERSION, watchSW, fadeParts, SH, REC, norm, checkWord, accepted, hintOf, lcsDiff, words, ygQueries, ygUrl, ytUrl, khoMsg: () => CUR && khoMsg(), cur: () => CUR, AP, AU };
boot();

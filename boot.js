// Học tiếng Anh — boot guard (loaded before app.js). Plain ES5 on purpose so it runs on any iOS.
// 1) deep links: ?track=beginner|start|drive or #/beginner choose the track (and clean the URL)
// 2) error catcher: a short Vietnamese message with a one-tap "Cập nhật & tải lại"
// 3) version check: version.json is fetched with no-store; if a newer build exists the app clears its caches and reloads
(function () {
  var BUILD = 4; window.HTA_BUILD = BUILD;
  var KEY = "hta.track";
  function setTrack(t) { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) {} }
  try {
    var q = (location.search.match(/[?&]track=([a-z]+)/) || [])[1], h = (location.hash.match(/^#\/?(beginner|start|co-ban|drive)\/?$/) || [])[1];
    var w = q || h;
    if (w) {
      setTrack(w === "drive" ? "drive" : "start");
      var clean = location.pathname + (location.search.replace(/([?&])track=[a-z]+&?/, "$1").replace(/[?&]$/, "")) + "#/";
      try { history.replaceState(null, "", clean); } catch (e) { location.hash = "#/"; }
    }
  } catch (e) {}

  function hardReload() {
    var done = function () { location.replace(location.pathname + "?u=" + Date.now() + "#/"); };
    var steps = [];
    try { if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) steps.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); })); } catch (e) {}
    try { if (window.caches && caches.keys) steps.push(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf("hoctienganh-") === 0; }).map(function (k) { return caches.delete(k); })); })); } catch (e) {}
    var t = setTimeout(done, 2500);
    Promise.all(steps).then(function () { clearTimeout(t); done(); }, done);
  }
  window.HTA_hardReload = hardReload;

  var shown = false;
  function showFail(msg) {
    if (shown || !document.body) return; shown = true;
    var d = document.createElement("div");
    d.id = "hta-fail"; d.setAttribute("role", "alert");
    d.style.cssText = "position:fixed;left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom));z-index:99;background:#fff7e0;color:#4a3a00;border:2px solid #e0a800;border-radius:14px;padding:12px 14px;font:15px/1.4 -apple-system,system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.25)";
    var p = document.createElement("div"); p.textContent = "⚠️ Ứng dụng chưa chạy đúng (phiên bản " + BUILD + "). Hãy bấm «Cập nhật & tải lại». Nếu vẫn lỗi, gửi cho người hỗ trợ dòng này: " + String(msg).slice(0, 160);
    var b = document.createElement("button"); b.textContent = "🔄 Cập nhật & tải lại"; b.style.cssText = "margin-top:8px;padding:10px 14px;border-radius:10px;border:0;background:#2f5fb3;color:#fff;font:inherit;min-height:44px";
    b.onclick = hardReload;
    var a = document.createElement("a"); a.textContent = "🌱 Mở thẳng Cơ bản 1"; a.href = "#/d/nb-01"; a.style.cssText = "display:inline-block;margin-left:10px;padding:10px 6px;color:#2f5fb3;font:inherit";
    a.onclick = function () { d.parentNode && d.parentNode.removeChild(d); shown = false; };
    d.appendChild(p); d.appendChild(b); d.appendChild(a); document.body.appendChild(d);
  }
  window.HTA_showFail = showFail;
  window.addEventListener("error", function (e) {
    var f = e && e.filename || ""; if (f && f.indexOf(location.origin) !== 0) return;       // ignore YouGlish / extensions
    if (!e.message || e.message === "Script error.") return;
    showFail(e.message + (e.lineno ? " @" + (f.split("/").pop() || "") + ":" + e.lineno : ""));
  });
  window.addEventListener("unhandledrejection", function (e) { var r = e && e.reason; var m = r && (r.message || String(r)) || ""; if (/youglish|youtube|AbortError|NotAllowedError|play\(\)/i.test(m)) return; showFail("promise: " + m); });
  // watchdog: the library or a lesson must be on screen a few seconds after load
  setTimeout(function () { var a = document.getElementById("app"); if (a && !a.querySelector(".lib,.tabpane,.card")) showFail("Không hiện được danh sách bài học"); }, 9000);

  // version check (network, no-store)
  function check() {
    if (!window.fetch) return;
    fetch("version.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !(j.v > BUILD)) return;
      var last = 0; try { last = +sessionStorage.getItem("hta.upd") || 0; } catch (e) {}
      if (Date.now() - last < 60000) return;                                                   // no reload loops
      try { sessionStorage.setItem("hta.upd", String(Date.now())); } catch (e) {}
      hardReload();
    }).catch(function () {});
  }
  check();
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") check(); });
  window.addEventListener("pageshow", function (e) { if (e.persisted) check(); });
})();

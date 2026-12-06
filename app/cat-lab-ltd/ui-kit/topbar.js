// The one top bar of the Phone Booth app. Every page (index.html, guide.html) has
// <header data-topbar></header> followed by <script src="topbar.js"></script>, so the menu
// cannot drift between pages: same items, same order, exactly one current item.
// Order = importance, left to right. Account things sit on the right, apart from the menu.
(function () {
  var ITEMS = [
    ["home", "./#home", "หน้าแรก"],
    ["sales", "./#sales", "ขาย"],
    ["money", "./#money", "บัญชี"],
    ["ship", "./#ship", "ส่งของ"],
    ["stock", "./#stock", "สต็อก"],
    ["buy", "./#buy", "ซื้อ"],
    ["approve", "./#approve", "อนุมัติ"],
    ["log", "./#log", "บันทึก"],
    ["guide", "guide.html", "คู่มือดีไซน์"],
  ];
  var ICON = {
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a7.5 7.5 0 1 0 10.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/>',
  };
  var svg = function (name) {
    return '<svg class="cl-icon" viewBox="0 0 24 24" aria-hidden="true" data-icon="' + name + '">' + ICON[name] + "</svg>";
  };
  var page = document.body.dataset.page || "app";

  var header = document.querySelector("[data-topbar]");
  header.className = "cl-topbar";
  header.innerHTML =
    '<a class="cl-topbar__brand" href="./#home" aria-label="หน้าแรก Phone Booth Cider Bar">' +
    '<img src="icons/logo-96.png" width="32" height="32" alt=""><span class="pb-word max-sm:hidden">PHONE BOOTH</span></a>' +
    '<nav class="cl-topnav" aria-label="เมนูหลัก">' +
    ITEMS.map(function (it) {
      return '<a href="' + it[1] + '" data-key="' + it[0] + '">' + it[2] +
        (it[0] === "approve" ? '<span class="cl-badge" data-approve-count hidden></span>' : "") + "</a>";
    }).join("") +
    "</nav>" +
    '<div class="cl-topbar__end">' +
    '<span class="cl-topbar__user max-lg:hidden" data-user></span>' +
    '<button class="cl-btn cl-btn--ghost cl-btn--sm cl-btn--icon" type="button" data-theme-toggle aria-label="สลับโหมดมืด" aria-pressed="false">' + svg("moon") + "</button>" +
    '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="/odoo" target="_blank" rel="noopener" aria-label="เปิด Odoo เต็ม (แท็บใหม่)">' + svg("ext") + '<span class="max-sm:hidden">Odoo</span></a>' +
    '<button class="cl-btn cl-btn--ghost cl-btn--sm cl-btn--icon" type="button" data-logout aria-label="ออกจากระบบ" hidden>' + svg("out") + "</button>" +
    "</div>";

  // on phones the menu scrolls sideways: keep the current item in the middle of it
  // (after layout and fonts, so the widths are real; scrollIntoView would also move the page)
  var nav = header.querySelector(".cl-topnav");
  function centre(a) {
    var go = function () { nav.scrollLeft = a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2; };
    requestAnimationFrame(go);
    if (document.fonts) document.fonts.ready.then(go);
  }
  // the app keeps the bar hidden until login: centre again once the menu has a real width
  if (window.ResizeObserver) new ResizeObserver(function () {
    var cur = nav.querySelector("[aria-current]");
    if (cur && nav.clientWidth) nav.scrollLeft = cur.offsetLeft - (nav.clientWidth - cur.offsetWidth) / 2;
  }).observe(nav);

  // exactly one current item: the guide page, or the app's hash route (sales/new counts as sales, money/pay as money)
  function sync() {
    var key = page === "guide" ? "guide" : (location.hash.slice(1) || "home").split("/")[0];
    if (!ITEMS.some(function (it) { return it[0] === key; })) key = "home";
    header.querySelectorAll(".cl-topnav a").forEach(function (a) {
      if (a.dataset.key === key) {
        a.setAttribute("aria-current", "page");
        centre(a);
      } else a.removeAttribute("aria-current");
    });
  }
  window.addEventListener("hashchange", sync);
  sync();

  // theme: one toggle for every page; pages that repaint (the guide's contrast ratios) listen for "cl-theme"
  var root = document.documentElement;
  var themeBtn = header.querySelector("[data-theme-toggle]");
  function syncTheme() {
    var dark = root.dataset.theme === "dark";
    themeBtn.setAttribute("aria-pressed", String(dark));
    themeBtn.setAttribute("aria-label", dark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด");
    themeBtn.querySelector("svg").innerHTML = dark ? ICON.sun : ICON.moon;
  }
  themeBtn.addEventListener("click", function () {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem("cl-theme", root.dataset.theme);
    syncTheme();
    window.dispatchEvent(new Event("cl-theme"));
  });
  syncTheme();
})();

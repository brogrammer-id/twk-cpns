(function () {
  var root = document.documentElement;

  // Tema
  var toggle = document.getElementById("theme-toggle");
  function label() {
    var dark = root.getAttribute("data-theme") === "dark";
    toggle.setAttribute("aria-label", dark ? "Ganti ke tema terang" : "Ganti ke tema gelap");
  }
  if (toggle) {
    label();
    toggle.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("theme", next); } catch (e) {}
      label();
    });
  }

  // Drawer daftar bab (mobile)
  var menu = document.getElementById("menu-toggle");
  var sidebar = document.getElementById("sidebar");
  var scrim = document.getElementById("scrim");
  if (!menu || !sidebar || !scrim) return;

  function setOpen(open) {
    sidebar.classList.toggle("open", open);
    scrim.hidden = !open;
    menu.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("no-scroll", open);
    if (open) {
      var first = sidebar.querySelector("a");
      if (first) first.focus();
    } else {
      menu.focus();
    }
  }
  menu.addEventListener("click", function () {
    setOpen(menu.getAttribute("aria-expanded") !== "true");
  });
  scrim.addEventListener("click", function () { setOpen(false); });
  sidebar.addEventListener("click", function (e) {
    if (e.target.closest("a")) {
      sidebar.classList.remove("open");
      scrim.hidden = true;
      menu.setAttribute("aria-expanded", "false");
      document.body.classList.remove("no-scroll");
    }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && sidebar.classList.contains("open")) setOpen(false);
  });
  window.matchMedia("(min-width: 62rem)").addEventListener("change", function (e) {
    if (e.matches && sidebar.classList.contains("open")) setOpen(false);
  });
})();

"use strict";
/* Manual light/dark toggle, consistent with the theme switcher on meherbejaoui.com. */
(function () {
  const KEY = "institutions-theme";
  const root = document.documentElement;

  /* Embedded view (?embed): the simulation shown inside an article on
     meherbejaoui.com. Only the working parts are displayed, the theme follows
     the article's own toggle, and the frame grows to fit so that nothing
     scrolls inside it. Outside that site the page still works, with the
     visitor's system theme and whatever height the frame was given. */
  function embed() {
    root.classList.add("embedded");
    let host = null, frame = null;
    try {
      frame = window.frameElement;
      host = frame && window.parent.document.documentElement;
    } catch (_) { /* framed by another site */ }
    if (!host) return;

    const follow = () => {
      apply(host.classList.contains("dark") ? "dark" : "light");
      window.dispatchEvent(new Event("themechange"));
    };
    follow();
    new MutationObserver(follow).observe(host, { attributes: true, attributeFilter: ["class"] });

    window.addEventListener("DOMContentLoaded", () => {
      const fit = () => {
        const h = Math.ceil(document.body.getBoundingClientRect().height);
        if (h > 0) frame.style.height = h + frame.offsetHeight - frame.clientHeight + "px";
      };
      new ResizeObserver(fit).observe(document.body);
    });
  }

  function apply(mode) {
    if (mode === "light" || mode === "dark") {
      root.setAttribute("data-theme", mode);
    } else {
      root.removeAttribute("data-theme");
    }
  }

  function current() {
    return localStorage.getItem(KEY) || "system";
  }

  if (new URLSearchParams(location.search).has("embed")) {
    embed();
    return;
  }

  apply(current());

  window.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("theme-toggle");
    if (!btn) return;
    const label = () => {
      const m = current();
      btn.textContent = m === "system" ? "Theme: Auto" : m === "dark" ? "Theme: Dark" : "Theme: Light";
    };
    label();
    btn.addEventListener("click", () => {
      const order = ["system", "light", "dark"];
      const next = order[(order.indexOf(current()) + 1) % order.length];
      localStorage.setItem(KEY, next);
      apply(next);
      label();
      window.dispatchEvent(new Event("themechange"));
    });
  });
})();

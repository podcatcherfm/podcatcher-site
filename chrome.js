// podcatcher.fm shared chrome: the top bar gets its fade once the page has scrolled (same as the staging home page)
(() => { const n = document.querySelector(".nav"); if (!n) return;
  const on = () => n.classList.toggle("scrolled", scrollY > 8); addEventListener("scroll", on, { passive: true }); on(); })();

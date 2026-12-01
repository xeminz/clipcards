// Animationen der ClipCards-Website. Siehe motion.css.
(() => {
  const root = document.documentElement;
  root.classList.add("motion", "m-ok");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // Hero: Text kommt nacheinander, dann werden die Karten ausgeteilt
  $$(".hero-text > *").forEach((el, i) => el.style.setProperty("--d", i * 90 + "ms"));
  $$(".ix.a, .ix.b, .ix.c").forEach((el, i) => el.style.setProperty("--d", 250 + i * 160 + "ms"));
  $(".deck .note")?.style.setProperty("--d", "1100ms");
  const go = () => requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("hero-in")));
  Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 500))]).then(go, go);

  // Die Beispielkarte dreht sich einmal von selbst um, damit man sieht, dass sie klickbar ist
  const demo = $("#demo");
  if (demo && !reduce) {
    let touched = false;
    demo.addEventListener("click", () => (touched = true));
    setTimeout(() => {
      if (touched) return;
      demo.classList.add("show");
      setTimeout(() => !touched && demo.classList.remove("show"), 2200);
    }, 2600);
  }

  // Platzhalter im Link-Feld zeigt Beispiele
  const input = $(".try input");
  if (input && !reduce) {
    const texts = [input.placeholder, "z. B. youtube.com/watch?v=aircAruvnKk", "oder youtu.be/… – auch Shorts"];
    let ti = 0, ci = texts[0].length, del = true;
    const tick = () => {
      if (document.activeElement === input || input.value) return setTimeout(tick, 1200);
      const full = texts[ti];
      if (del) { ci--; if (ci <= 0) { del = false; ti = (ti + 1) % texts.length; } }
      else { ci++; if (ci >= texts[ti].length) { del = true; input.placeholder = texts[ti]; return setTimeout(tick, 2600); } }
      input.placeholder = (del ? full : texts[ti]).slice(0, Math.max(ci, 0)) || " ";
      setTimeout(tick, del ? 28 : 55);
    };
    setTimeout(tick, 4200);
  }

  // Beim Scrollen einblenden
  $$(".qa li").forEach((el, i) => el.style.setProperty("--d", 300 + i * 120 + "ms"));
  $$(".timeline span").forEach((el, i) => el.style.setProperty("--dd", 0.2 + i * 0.4 + "s"));
  const io = new IntersectionObserver((entries) => {
    let i = 0;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target;
      if (el.hasAttribute("data-r")) el.style.setProperty("--d", Math.min(i++, 5) * 80 + "ms");
      el.classList.add("m-in");
      if (el.classList.contains("timeline")) $$("span", el).forEach((s) => s.classList.add("on"));
      io.unobserve(el);
    }
  }, { rootMargin: "0px 0px -10% 0px" });
  $$(".chap-head, .handout, .sample .src, .index li, .step, .faq details, .install > *").forEach((el) => { el.dataset.r = ""; io.observe(el); });
  $$(".sample, .timeline").forEach((el) => io.observe(el));
  if (reduce) $$(".timeline span").forEach((s) => s.classList.add("on"));

  // Aktiven Abschnitt in der Kopfzeile markieren
  const links = $$('.top nav a[href^="#"]');
  const secs = links.map((a) => document.getElementById(a.hash.slice(1)));
  const onScroll = () => {
    let cur = -1;
    secs.forEach((s, k) => { if (s && s.getBoundingClientRect().top < innerHeight * 0.35) cur = k; });
    links.forEach((a, k) => a.classList.toggle("active", k === cur));
  };
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
})();

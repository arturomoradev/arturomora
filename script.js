(() => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Tema día / atardecer ---------- */
  const toggle = document.getElementById("themeToggle");
  const saved = localStorage.getItem("theme");
  if (saved === "day" || saved === "dusk") root.dataset.theme = saved;

  const syncToggle = () => {
    const isDay = root.dataset.theme === "day";
    toggle.setAttribute("aria-label", isDay ? "Cambiar a modo noche" : "Cambiar a modo día");
    document.querySelector('meta[name="theme-color"]').content = isDay ? "#fbf3e4" : "#1b1f3a";
  };
  syncToggle();
  toggle.addEventListener("click", () => {
    root.dataset.theme = root.dataset.theme === "day" ? "dusk" : "day";
    localStorage.setItem("theme", root.dataset.theme);
    syncToggle();
    sky.rebuild();
  });

  /* ---------- Cielo pixel art (canvas a baja resolución) ---------- */
  const sky = (() => {
    const canvas = document.getElementById("sky");
    const ctx = canvas.getContext("2d");
    const SCALE = 4;                       // cada píxel lógico = 4 px reales
    let W = 0, H = 0, stars = [], buildings = [], clouds = [], t = 0, raf = 0;

    const css = (name) => getComputedStyle(root).getPropertyValue(name).trim();
    const rand = (a, b) => a + Math.random() * (b - a);
    // Generador pseudoaleatorio fijo para que la ciudad no "salte" al redimensionar
    const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

    function resize() {
      const r = canvas.getBoundingClientRect();
      W = Math.max(1, Math.ceil(r.width / SCALE));
      H = Math.max(1, Math.ceil(r.height / SCALE));
      canvas.width = W; canvas.height = H;
      build();
    }

    function build() {
      const rnd = seeded(42);
      stars = Array.from({ length: Math.floor((W * H) / 700) }, () => ({
        x: Math.floor(rnd() * W), y: Math.floor(rnd() * H * 0.55),
        p: rnd() * Math.PI * 2, big: rnd() < 0.12,
      }));
      buildings = [];
      for (const layer of [0, 1]) {
        let x = -2;
        while (x < W) {
          const w = Math.floor(8 + rnd() * 16);
          const h = Math.floor((layer ? 20 : 12) + rnd() * (layer ? 22 : 22));
          const wins = [];
          for (let wy = 4; wy < h - 3; wy += 4)
            for (let wx = 2; wx < w - 2; wx += 3)
              if (rnd() < (layer ? 0.18 : 0.32)) wins.push({ x: wx, y: wy, on: rnd() < 0.8, f: rnd() });
          buildings.push({ layer, x, w, h, wins, antenna: rnd() < 0.2 });
          x += w + Math.floor(rnd() * 3);
        }
      }
      clouds = Array.from({ length: Math.max(3, Math.floor(W / 70)) }, () => ({
        x: rnd() * W, y: 10 + rnd() * H * 0.35, w: 14 + rnd() * 26, s: 0.02 + rnd() * 0.04,
      }));
    }

    function drawSky(isDay) {
      // franjas de degradado con tramado (dither) para un look pixel
      const stops = [css("--sky-top"), css("--sky-mid"), css("--sky-low"), css("--sky-horizon")];
      const bands = 24;
      const bandH = Math.ceil(H / bands);
      for (let i = 0; i < bands; i++) {
        const k = i / (bands - 1);
        const seg = Math.min(stops.length - 2, Math.floor(k * (stops.length - 1)));
        ctx.fillStyle = mix(stops[seg], stops[seg + 1], k * (stops.length - 1) - seg);
        ctx.fillRect(0, i * bandH, W, bandH + 1);
        // tramado en el borde de cada franja
        if (i > 0) {
          ctx.fillStyle = mix(stops[seg], stops[seg + 1], Math.max(0, k * (stops.length - 1) - seg - 0.07));
          for (let x = (i % 2); x < W; x += 2) ctx.fillRect(x, i * bandH, 1, 1);
        }
      }
      // sol o luna
      const cx = Math.floor(W * 0.56), cy = Math.floor(H * 0.17), r = Math.max(5, Math.floor(H * 0.045));
      ctx.fillStyle = isDay ? "#fff1b8" : "#fde9c0";
      const off = Math.floor(r * 0.6);
      for (let y = -r; y <= r; y++) {
        for (let x = -r; x <= r; x++) {
          if (x * x + y * y > r * r) continue;
          // luna creciente: se quita la parte que cae dentro de un círculo desplazado
          if (!isDay && (x - off) * (x - off) + (y + 1) * (y + 1) <= r * r) continue;
          ctx.fillRect(cx + x, cy + y, 1, 1);
        }
      }
    }

    function drawStars() {
      for (const s of stars) {
        const a = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.02 + s.p));
        ctx.fillStyle = `rgba(255, 244, 214, ${a.toFixed(2)})`;
        ctx.fillRect(s.x, s.y, 1, 1);
        if (s.big && a > 0.8) {
          ctx.fillStyle = `rgba(255, 244, 214, ${(a - 0.5).toFixed(2)})`;
          ctx.fillRect(s.x - 1, s.y, 1, 1); ctx.fillRect(s.x + 1, s.y, 1, 1);
          ctx.fillRect(s.x, s.y - 1, 1, 1); ctx.fillRect(s.x, s.y + 1, 1, 1);
        }
      }
    }

    function drawClouds(isDay) {
      ctx.fillStyle = isDay ? "rgba(255,255,255,.92)" : "rgba(240, 170, 150, .22)";
      for (const c of clouds) {
        const x = Math.floor(((c.x + t * c.s) % (W + 60)) - 40), y = Math.floor(c.y), w = Math.floor(c.w);
        ctx.fillRect(x, y, w, 3);
        ctx.fillRect(x + 3, y - 2, w - 8, 2);
        ctx.fillRect(x + Math.floor(w * 0.3), y - 4, Math.floor(w * 0.35), 2);
      }
    }

    function drawCity(isDay) {
      const base = H - 6;
      for (const b of buildings) {
        const top = base - b.h;
        ctx.fillStyle = b.layer ? css("--city-2") : css("--city");
        ctx.fillRect(b.x, top, b.w, b.h + 6);
        if (b.antenna) ctx.fillRect(b.x + Math.floor(b.w / 2), top - 5, 1, 5);
        for (const w of b.wins) {
          const flicker = !isDay && w.f < 0.04 && Math.sin(t * 0.05 + w.f * 100) > 0.6;
          if (!w.on || flicker) continue;
          ctx.fillStyle = isDay ? "rgba(232, 243, 255, .55)" : css("--window");
          ctx.fillRect(b.x + w.x, top + w.y, 1, 2);
        }
      }
    }

    function frame() {
      const isDay = root.dataset.theme === "day";
      drawSky(isDay);
      if (!isDay) drawStars();
      drawClouds(isDay);
      // primero la capa trasera, después la delantera
      buildings.sort((a, b) => b.layer - a.layer);
      drawCity(isDay);
      t++;
      if (!reduceMotion) raf = requestAnimationFrame(frame);
    }

    function mix(a, b, k) {
      const pa = hex(a), pb = hex(b);
      k = Math.min(1, Math.max(0, k));
      return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * k)).join(",")})`;
    }
    function hex(c) {
      c = c.replace("#", "");
      if (c.length === 3) c = c.split("").map((x) => x + x).join("");
      return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
    }

    let resizeTimer;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { resize(); if (reduceMotion) frame(); }, 120);
    });

    // Pausa la animación cuando el hero no se ve
    new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e.isIntersecting && !reduceMotion) raf = requestAnimationFrame(frame);
    }).observe(canvas);

    resize();
    frame();
    return { rebuild: () => { if (reduceMotion) frame(); } };
  })();

  /* ---------- Texto que se escribe solo ---------- */
  const words = ["gestión financiera", "contabilidad", "análisis de datos", "procesos eficientes", "tecnología"];
  const typer = document.getElementById("typer");
  if (!reduceMotion && typer) {
    let w = 0, i = words[0].length, deleting = true;
    const tick = () => {
      const word = words[w];
      i += deleting ? -1 : 1;
      typer.textContent = word.slice(0, i);
      let delay = deleting ? 45 : 85;
      if (!deleting && i === word.length) { deleting = true; delay = 1800; }
      else if (deleting && i === 0) { deleting = false; w = (w + 1) % words.length; delay = 300; }
      setTimeout(tick, delay);
    };
    setTimeout(tick, 2200);
  }

  /* ---------- Bocadillo ---------- */
  const bubble = document.getElementById("bubble");
  const lines = ["¡Hola!", "¿Un café?", "Cuadrando cuentas…", "Bienvenido 👋"];
  if (!reduceMotion && bubble) {
    let n = 0;
    setInterval(() => { n = (n + 1) % lines.length; bubble.textContent = lines[n]; }, 3500);
  }

  /* ---------- Navegación ---------- */
  const nav = document.querySelector(".nav");
  const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 40);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  const links = [...document.querySelectorAll(".nav-links a")];
  const navObserver = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id));
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  links.forEach((a) => { const s = document.querySelector(a.getAttribute("href")); if (s) navObserver.observe(s); });

  /* ---------- Aparición al hacer scroll + barras de habilidades ---------- */
  const revealables = document.querySelectorAll(".section h2, .section .kicker, .card, .timeline li, .prose");
  revealables.forEach((el) => el.classList.add("reveal"));
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add("in");
      e.target.querySelector(".bars")?.classList.add("on");
      revealObserver.unobserve(e.target);
    });
  }, { threshold: 0.15 });
  revealables.forEach((el) => revealObserver.observe(el));

  document.getElementById("year").textContent = new Date().getFullYear();
})();

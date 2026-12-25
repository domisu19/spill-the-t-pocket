(() => {
  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = "spill_pocket_store_v1";

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  function loadStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        pcUrl: raw.pcUrl || "",
        autoSync: raw.autoSync !== false,
        checkins: Array.isArray(raw.checkins) ? raw.checkins : [],
        somatics: Array.isArray(raw.somatics) ? raw.somatics : [],
        cryology: Array.isArray(raw.cryology) ? raw.cryology : [],
        storyIdeas: Array.isArray(raw.storyIdeas) ? raw.storyIdeas : [],
        safePlace: raw.safePlace || { title: "", visuals: "", sense: "" },
        personalAnchor: raw.personalAnchor || null,
        customAffs: Array.isArray(raw.customAffs) ? raw.customAffs : [],
      };
    } catch (_) {
      return { pcUrl: "", autoSync: true, checkins: [], somatics: [], cryology: [], storyIdeas: [], safePlace: { title: "", visuals: "", sense: "" }, personalAnchor: null, customAffs: [] };
    }
  }

  let store = loadStore();
  function saveStore() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    updateSyncUI();
  }

  function uid() {
    return "pk_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add("hidden"), 3400);
  }

  // --- Navigation ---
  document.querySelectorAll(".bnav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll(".bnav-btn").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".tab-sec").forEach((s) => s.classList.toggle("hidden", s.id !== `tab-${tab}`));
      window.scrollTo({ top: 0, behavior: "smooth" });
      if (tab === "sync") updateSyncUI();
    });
  });

  document.querySelectorAll(".subtab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.dataset.som;
      document.querySelectorAll(".subtab").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".som-panel").forEach((p) => p.classList.toggle("hidden", p.id !== `som-${k}`));
    });
  });

  // --- Offline Web Audio Engine (16s seamless ambient + continuous meditative Tibetan bowls) ---
  const SomaticAudio = (() => {
    let ctx = null;
    let ambientNodes = [];
    let ambientTimer = null;
    let muted = false;

    function getCtx() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) ctx = new AC();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return ctx;
    }

    function stopAmbient() {
      if (ambientTimer) {
        clearInterval(ambientTimer);
        ambientTimer = null;
      }
      ambientNodes.forEach((n) => {
        try { n.stop && n.stop(); } catch (_) {}
        try { n.disconnect && n.disconnect(); } catch (_) {}
      });
      ambientNodes = [];
    }

    function setMuted(val) {
      muted = !!val;
      if (muted) {
        stopAmbient();
        if ($("ambientSel")) $("ambientSel").value = "off";
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      }
      if ($("muteAllBtn")) $("muteAllBtn").textContent = muted ? "🔇" : "🔊";
    }

    function playChime(freq = 432, vol = 0.08, dur = 0.5) {
      if (muted) return;
      const c = getCtx();
      if (!c) return;
      const now = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.connect(g).connect(c.destination);
      o.start(now);
      o.stop(now + dur + 0.05);
    }

    function playBilateral(side) {
      if (muted) return;
      const c = getCtx();
      if (!c) return;
      const now = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sine";
      o.frequency.value = side === "left" ? 280 : 340;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.09, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      if (c.createStereoPanner) {
        const pan = c.createStereoPanner();
        pan.pan.value = side === "left" ? -0.82 : 0.82;
        o.connect(g).connect(pan).connect(c.destination);
      } else {
        o.connect(g).connect(c.destination);
      }
      o.start(now);
      o.stop(now + 0.32);
    }

    function playBreath(cls, sec) {
      if (muted) return;
      const c = getCtx();
      if (!c) return;
      const now = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sine";
      const d = Math.max(0.8, sec);
      if (cls === "inhale") {
        o.frequency.setValueAtTime(220, now);
        o.frequency.linearRampToValueAtTime(320, now + d);
      } else if (cls === "hold") {
        o.frequency.setValueAtTime(320, now);
      } else {
        o.frequency.setValueAtTime(310, now);
        o.frequency.linearRampToValueAtTime(195, now + d);
      }
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.045, now + 0.25);
      g.gain.linearRampToValueAtTime(0.0001, now + d);
      o.connect(g).connect(c.destination);
      o.start(now);
      o.stop(now + d + 0.05);
    }

    function makePinkNoiseBuffer(c, seconds = 16) {
      const bufSize = Math.floor(c.sampleRate * seconds);
      const buf = c.createBuffer(1, bufSize, c.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        data[i] = (b0 + b1 + b2 + b3 + w * 0.12) * 0.14;
      }
      const xf = Math.min(Math.floor(c.sampleRate * 1.5), Math.floor(bufSize / 4));
      for (let i = 0; i < xf; i++) {
        const t = i / xf;
        data[bufSize - xf + i] = data[bufSize - xf + i] * (1 - t) + data[i] * t;
      }
      return buf;
    }

    function setAmbient(mode) {
      stopAmbient();
      if (!mode || mode === "off") return;
      if (muted) setMuted(false);
      const c = getCtx();
      if (!c) return;

      if (mode === "warm") {
        const master = c.createGain();
        master.gain.value = 0.045;
        const lfo = c.createOscillator();
        const lfoG = c.createGain();
        lfo.frequency.value = 0.055;
        lfoG.gain.value = 0.014;
        lfo.connect(lfoG).connect(master.gain);
        lfo.start();
        master.connect(c.destination);
        [144, 216, 216.6, 324].forEach((f, idx) => {
          const o = c.createOscillator();
          o.type = "sine";
          o.frequency.value = f;
          const g = c.createGain();
          g.gain.value = idx === 0 ? 0.35 : idx < 3 ? 0.28 : 0.12;
          o.connect(g).connect(master);
          o.start();
          ambientNodes.push(o, g);
        });
        ambientNodes.push(lfo, lfoG, master);
      } else if (mode === "bowl") {
        const bedMaster = c.createGain();
        bedMaster.gain.value = 0.036;
        const bedLfo = c.createOscillator();
        const bedLfoG = c.createGain();
        bedLfo.frequency.value = 0.05;
        bedLfoG.gain.value = 0.015;
        bedLfo.connect(bedLfoG).connect(bedMaster.gain);
        bedLfo.start();
        bedMaster.connect(c.destination);
        [136.1, 136.7, 204.15, 272.2].forEach((f, idx) => {
          const o = c.createOscillator();
          o.type = "sine";
          o.frequency.value = f;
          const g = c.createGain();
          g.gain.value = idx < 2 ? 0.38 : idx === 2 ? 0.2 : 0.1;
          o.connect(g).connect(bedMaster);
          o.start();
          ambientNodes.push(o, g);
        });
        ambientNodes.push(bedLfo, bedLfoG, bedMaster);

        const roots = [192, 216, 256, 272.2, 288];
        let step = 0;
        const swell = () => {
          if (muted) return;
          const now = c.currentTime;
          const r = roots[step++ % roots.length];
          [[r, 0.048, 13.0], [r + 0.9, 0.036, 12.5], [r * 2, 0.022, 10.5], [r * 2.756, 0.011, 8.5]].forEach(([f, pk, d]) => {
            const o = c.createOscillator();
            const g = c.createGain();
            o.type = "sine";
            o.frequency.value = f;
            g.gain.setValueAtTime(0.0001, now);
            g.gain.linearRampToValueAtTime(pk, now + 0.85);
            g.gain.setValueAtTime(pk * 0.82, now + 2.4);
            g.gain.exponentialRampToValueAtTime(0.0001, now + d);
            o.connect(g).connect(c.destination);
            o.start(now);
            o.stop(now + d + 0.15);
          });
        };
        swell();
        ambientTimer = setInterval(swell, 14500);
      } else if (mode === "fire") {
        const src = c.createBufferSource();
        src.buffer = makePinkNoiseBuffer(c, 16);
        src.loop = true;
        const lp = c.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 240;
        const g = c.createGain();
        g.gain.value = 0.22;
        src.connect(lp).connect(g).connect(c.destination);
        src.start();
        ambientNodes.push(src, lp, g);
        ambientTimer = setInterval(() => {
          if (muted || Math.random() > 0.55) return;
          const now = c.currentTime;
          const pop = c.createBufferSource();
          const pb = c.createBuffer(1, Math.floor(c.sampleRate * 0.028), c.sampleRate);
          const pd = pb.getChannelData(0);
          for (let i = 0; i < pd.length; i++) pd[i] = (Math.random() * 2 - 1) * Math.exp(-i / 65);
          pop.buffer = pb;
          const bp = c.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.value = 1300 + Math.random() * 1700;
          const pg = c.createGain();
          pg.gain.value = 0.07 + Math.random() * 0.08;
          pop.connect(bp).connect(pg).connect(c.destination);
          pop.start(now);
        }, 320);
      } else {
        const src = c.createBufferSource();
        src.buffer = makePinkNoiseBuffer(c, 16);
        src.loop = true;
        const filt = c.createBiquadFilter();
        filt.type = mode === "forest" ? "bandpass" : "lowpass";
        filt.frequency.value = mode === "rain" ? 1120 : mode === "storm" ? 760 : mode === "forest" ? 600 : 460;
        if (mode === "forest") filt.Q.value = 1.3;
        const gain = c.createGain();
        gain.gain.value = mode === "rain" ? 0.14 : mode === "storm" ? 0.16 : mode === "forest" ? 0.14 : 0.17;
        if (mode === "waves" || mode === "forest" || mode === "rain") {
          const lfo = c.createOscillator();
          const lg = c.createGain();
          lfo.frequency.value = mode === "waves" ? 0.09 : mode === "forest" ? 0.065 : 0.05;
          lg.gain.value = mode === "waves" ? 0.085 : mode === "forest" ? 200 : 140;
          if (mode === "waves") lfo.connect(lg).connect(gain.gain);
          else lfo.connect(lg).connect(filt.frequency);
          lfo.start();
          ambientNodes.push(lfo, lg);
        }
        src.connect(filt).connect(gain).connect(c.destination);
        src.start();
        ambientNodes.push(src, filt, gain);
        if (mode === "storm") {
          ambientTimer = setInterval(() => {
            if (muted || Math.random() > 0.5) return;
            const now = c.currentTime;
            const rs = c.createBufferSource();
            rs.buffer = makePinkNoiseBuffer(c, 5);
            const rlp = c.createBiquadFilter();
            rlp.type = "lowpass";
            rlp.frequency.value = 110;
            const rg = c.createGain();
            rg.gain.setValueAtTime(0.0001, now);
            rg.gain.linearRampToValueAtTime(0.22, now + 0.9);
            rg.gain.exponentialRampToValueAtTime(0.0001, now + 4.6);
            rs.connect(rlp).connect(rg).connect(c.destination);
            rs.start(now);
            rs.stop(now + 4.8);
          }, 14000);
        }
      }
    }

    return { playChime, playBilateral, playBreath, setAmbient, setMuted, isMuted: () => muted };
  })();

  $("ambientSel").addEventListener("change", () => SomaticAudio.setAmbient($("ambientSel").value));
  $("muteAllBtn").addEventListener("click", () => {
    SomaticAudio.setMuted(!SomaticAudio.isMuted());
    toast(SomaticAudio.isMuted() ? "🔇 Zvuky ztišeny" : "🔊 Zvuky zapnuty");
  });

  // --- TAB 1: BIG 48-EMOTION WHEEL (8x6) + CHECK-IN ---
  const WHEEL = [
    {
      key: "angry", label: "Vztek", color: "#ef4444", outer: "#b91c1c", mood: 4,
      subs: ["Podrážděnost", "Frustrace", "Zlost", "Bezradnost", "Křivda", "Vzdor"],
      bodyPrompt: "Všimni si na 5 vteřin: není tam zaťatá čelist, sevřené pěsti, horko v obličeji nebo tvrdý hrudník?",
      actions: ["🧱 30 s Tlak do zdi (Somatika → Ventil)", "🔥 5krokový průvodce hněvem", "🌊 45 s Vytřepání napětí"],
    },
    {
      key: "sad", label: "Smutek", color: "#3b82f6", outer: "#1d4ed8", mood: 3,
      subs: ["Tíha", "Osamělost", "Dojetí", "Bezmoc", "Zklamání", "Únava duše"],
      bodyPrompt: "Zkus jen zkontrolovat: necítíš tlak za očima, knedlík v krku, tíhu v ramenou nebo prázdno v hrudníku?",
      actions: ["🫧 75 s Jemný push pro smutek & slzy", "🐝 45 s Včelí bzučení (povolí krk)", "💧 Zapsat slzy do Cryology"],
    },
    {
      key: "fear", label: "Strach", color: "#6366f1", outer: "#4338ca", mood: 4,
      subs: ["Úzkost", "Přetížení", "Nervozita", "Ostražitost", "Tlak", "Panika"],
      bodyPrompt: "Mrkni do těla: není dech moc nahoře v hrudníku, ramena u uší, studené nohy nebo stažený žaludek?",
      actions: ["💨 3× Fyziologický povzdech", "👀 45 s Sken bezpečí", "🧦 60 s Zahřátí studených nohou"],
    },
    {
      key: "shame", label: "Stud/Vina", color: "#9333ea", outer: "#6b21a8", mood: 3,
      subs: ["Stud", "Vina", "Trapnost", "Nejsem dost", "Sebelítost", "Perfekce"],
      bodyPrompt: "Stud tělo stahuje do sebe (ramena dovnitř, pohled dolů, horko v obličeji). Zkus se jemně narovnat a pohladit si paže.",
      actions: ["🫂 60 s Vlastní držení / Havening", "🌅 Otevřít moji kotvu hrdosti", "✨ Přečíst si EN větu bez klišé"],
    },
    {
      key: "numb", label: "Odpojení", color: "#64748b", outer: "#334155", mood: 5,
      subs: ["Mlha", "Prázdno", "Otupělost", "V hlavě", "Autopilot", "Smích-štít"],
      bodyPrompt: "Nemusíš cítit emoci – zkus jen hrubý fyzický bod: vibraci bzučení v rtech, váhu chodidel nebo studený hrnek v dlaních.",
      actions: ["🐝 45 s Včelí bzučení (Humming)", "🪑 90 s Pomalý sken těla", "🎨 Vybarvit 10 políček Mozaiky"],
    },
    {
      key: "calm", label: "Klid", color: "#14b8a6", outer: "#0f766e", mood: 7,
      subs: ["Úleva", "Bezpečí", "Přítomnost", "Měkkost", "Svoboda", "Spokojenost"],
      bodyPrompt: "Ukotvi si tenhle moment na 10 vteřin: kde přesně v těle poznáš, že je teď trochu klidněji?",
      actions: ["🌬️ 3 pomalé cykly dechu 5–5", "🏡 Zkontrolovat Bezpečné místo", "💾 Uložit Check-in jako kotvu"],
    },
    {
      key: "pride", label: "Hrdost", color: "#0ea5e9", outer: "#0369a1", mood: 8,
      subs: ["Hrdá na sebe", "Vděčnost", "Blízkost", "Důvěra", "Přijetí", "Teplo"],
      bodyPrompt: "Nech si tenhle pocit chvilku v těle bez shazování! Kde cítíš teplo, úsměv nebo oporu?",
      actions: ["🌅 Připomenout si svou kotvu hrdosti", "💾 Uložit Check-in pro Progress", "🦋 10 pomalých ťuknutí Motýla"],
    },
    {
      key: "joy", label: "Radost", color: "#f59e0b", outer: "#b45309", mood: 8,
      subs: ["Lehkost", "Zvídavost", "Nadšení", "Naděje", "Hravost", "Odhodlání"],
      bodyPrompt: "Všimni si, jak vypadá dobrý pocit v těle: uvolněná ramena, lehkost v hrudníku nebo chuť se hýbat?",
      actions: ["✨ Přečíst si dnešní EN větu", "💾 Zapsat Check-in pro křivku Progress", "🎨 Rozprsknout barvy v Mozaice"],
    },
  ];

  let selGroup = null;
  let selSubs = new Set();
  let selTriggers = new Set();
  let selWeather = "";
  let selBodyZones = new Set();

  function polar(cx, cy, r, deg) {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  }
  function arcPath(cx, cy, rIn, rOut, a0, a1) {
    const [x0, y0] = polar(cx, cy, rOut, a0);
    const [x1, y1] = polar(cx, cy, rOut, a1);
    const [x2, y2] = polar(cx, cy, rIn, a1);
    const [x3, y3] = polar(cx, cy, rIn, a0);
    return `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${rOut} ${rOut} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} A ${rIn} ${rIn} 0 0 0 ${x3.toFixed(1)} ${y3.toFixed(1)} Z`;
  }

  function renderWheel() {
    const svg = $("emotionWheelSvg");
    const cx = 210, cy = 210;
    const parts = [];
    const step = 360 / WHEEL.length;
    WHEEL.forEach((g, gi) => {
      const a0 = gi * step;
      const a1 = a0 + step;
      const mid = (a0 + a1) / 2;
      const activeG = selGroup && selGroup.key === g.key;
      parts.push(`<path class="wheel-slice ${activeG ? "active" : ""}" fill="${g.color}" d="${arcPath(cx, cy, 42, 114, a0, a1)}" data-g="${g.key}"/>`);
      const [tx, ty] = polar(cx, cy, 78, mid);
      parts.push(`<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" fill="#fff" font-size="11.5" font-weight="800" text-anchor="middle" dominant-baseline="middle" pointer-events="none">${esc(g.label)}</text>`);

      const subStep = step / g.subs.length;
      g.subs.forEach((sub, si) => {
        const sa0 = a0 + si * subStep;
        const sa1 = sa0 + subStep;
        const smid = (sa0 + sa1) / 2;
        const activeS = selSubs.has(sub);
        parts.push(`<path class="wheel-slice ${activeS ? "active" : ""}" fill="${g.outer}" opacity="${activeS ? 1 : 0.84}" d="${arcPath(cx, cy, 116, 202, sa0, sa1)}" data-g="${g.key}" data-sub="${esc(sub)}"/>`);
        const [sx, sy] = polar(cx, cy, 160, smid);
        let rot = smid - 90;
        if (smid > 180) rot += 180;
        parts.push(`<text x="${sx.toFixed(1)}" y="${sy.toFixed(1)}" fill="#f8fafc" font-size="8.4" font-weight="600" text-anchor="middle" dominant-baseline="middle" transform="rotate(${rot.toFixed(1)} ${sx.toFixed(1)} ${sy.toFixed(1)})" pointer-events="none">${esc(sub)}</text>`);
      });
    });
    parts.push(`<circle cx="${cx}" cy="${cy}" r="39" fill="#0f141e" stroke="#2a374f" stroke-width="2"/>`);
    parts.push(`<text x="${cx}" y="${cy}" fill="#18c8ff" font-size="11" font-weight="800" text-anchor="middle" dominant-baseline="middle">EMOCE</text>`);
    svg.innerHTML = parts.join("");

    svg.querySelectorAll(".wheel-slice").forEach((el) => {
      el.addEventListener("click", () => {
        const gk = el.dataset.g;
        const sub = el.dataset.sub;
        selGroup = WHEEL.find((x) => x.key === gk) || null;
        if (sub) {
          if (selSubs.has(sub)) selSubs.delete(sub);
          else selSubs.add(sub);
        }
        if (selGroup) {
          $("ciMood").value = selGroup.mood;
          $("ciMoodVal").textContent = selGroup.mood;
          if (selGroup.key === "numb") $("ciDisconnOk").checked = true;
        }
        SomaticAudio.playChime(440, 0.04, 0.18);
        renderWheel();
        renderWheelGuide();
      });
    });
  }

  function renderWheelGuide() {
    if (!selGroup) {
      $("wheelSelectedBadge").textContent = "Klikni na emoci v kole výše";
      $("wheelSubChips").innerHTML = "";
      $("wheelGuideBox").classList.add("hidden");
      return;
    }
    const chosen = [selGroup.label, ...selSubs].join(" • ");
    $("wheelSelectedBadge").innerHTML = `<strong style="color:var(--azure);">${esc(chosen)}</strong>`;
    $("wheelSubChips").innerHTML = selGroup.subs
      .map((s) => `<button type="button" class="chip ${selSubs.has(s) ? "active" : ""}" data-sub="${esc(s)}">${esc(s)}</button>`)
      .join("");
    $("wheelSubChips").querySelectorAll(".chip").forEach((b) => {
      b.addEventListener("click", () => {
        const s = b.dataset.sub;
        if (selSubs.has(s)) selSubs.delete(s);
        else selSubs.add(s);
        renderWheel();
        renderWheelGuide();
      });
    });
    $("wheelGuideBox").classList.remove("hidden");
    $("wheelGuideBox").innerHTML = `
      <div style="font-weight:700;color:var(--amber);margin-bottom:5px;">🔍 Pobídka pro tělo (${esc(selGroup.label)}):</div>
      <div style="margin-bottom:8px;">${esc(selGroup.bodyPrompt)}</div>
      <div style="font-weight:700;color:var(--azure);margin-bottom:4px;">⚡ Co můžeš zkusit hned teď:</div>
      <ul style="margin:0;padding-left:18px;font-size:13.5px;">${selGroup.actions.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
    `;
  }

  function initCheckinChips() {
    const triggers = [
      "Práce", "Škola", "Přátelé", "Vztah / rodina", "Život / smysl",
      "Zdraví / tělo", "Peníze", "Terapie", "Budoucnost", "Minulost",
      "Samota", "Hranice / tlak okolí", "Sama se sebou", "Nevím",
    ];
    $("triggerChips").innerHTML = triggers.map((t) => `<button type="button" class="chip">${esc(t)}</button>`).join("");
    $("triggerChips").querySelectorAll(".chip").forEach((b) => {
      b.addEventListener("click", () => {
        const v = b.textContent;
        if (selTriggers.has(v)) selTriggers.delete(v);
        else selTriggers.add(v);
        b.classList.toggle("active");
      });
    });

    const weathers = ["☀️ Jasno", "🌤️ Polojasno", "🌫️ Mlha", "🌧️ Těžko", "⛈️ Bouřka", "🧊 Zmrzlá / nic"];
    $("weatherChips").innerHTML = weathers.map((w) => `<button type="button" class="chip">${esc(w)}</button>`).join("");
    $("weatherChips").querySelectorAll(".chip").forEach((b) => {
      b.addEventListener("click", () => {
        selWeather = selWeather === b.textContent ? "" : b.textContent;
        $("weatherChips").querySelectorAll(".chip").forEach((x) => x.classList.toggle("active", x.textContent === selWeather));
      });
    });

    const zones = ["🫧 Odpojená / nic", "🧠 Čelist / hlava", "🪨 Krk & ramena", "💨 Hrudník", "🌀 Břicho", "🤲 Ruce", "🦶 Nohy"];
    $("bodyZoneChips").innerHTML = zones.map((z) => `<button type="button" class="chip">${esc(z)}</button>`).join("");
    $("bodyZoneChips").querySelectorAll(".chip").forEach((b) => {
      b.addEventListener("click", () => {
        const v = b.textContent;
        if (selBodyZones.has(v)) selBodyZones.delete(v);
        else selBodyZones.add(v);
        b.classList.toggle("active");
        $("ciWhere").value = Array.from(selBodyZones).join(", ");
      });
    });
  }

  [["ciMood", "ciMoodVal"], ["ciEnergy", "ciEnergyVal"], ["ciBody", "ciBodyVal"], ["cryoRelief", "cryoReliefVal"]].forEach(([i, v]) => {
    $(i).addEventListener("input", () => { $(v).textContent = $(i).value; });
  });

  $("btnSaveCheckin").addEventListener("click", () => {
    const emoTag = [selGroup ? selGroup.label : "", ...selSubs].filter(Boolean).join(", ");
    const trigTag = Array.from(selTriggers).join(", ");
    const period = [emoTag, trigTag ? `spouštěč: ${trigTag}` : ""].filter(Boolean).join(" | ");
    store.checkins.unshift({
      pocket_id: uid(),
      synced: false,
      checkin_date: new Date().toISOString().slice(0, 10),
      mood: Number($("ciMood").value),
      energy: Number($("ciEnergy").value),
      body_connection: Number($("ciBody").value),
      weather_tag: selWeather || emoTag,
      child_need: trigTag,
      body_where: $("ciWhere").value.trim(),
      disconnected_ok: $("ciDisconnOk").checked,
      period_tag: period,
      note: $("ciNote").value.trim(),
    });
    saveStore();
    $("ciNote").value = "";
    toast("💾 Check-in uložen! Čeká na Sync do PC.");
  });

  // --- SOMATICS: BUTTERFLY ---
  let bfTimer = null, bfSide = "left", bfCount = 0;
  function stopButterfly() {
    clearInterval(bfTimer); bfTimer = null;
    $("wingLeft").classList.remove("pulse");
    $("wingRight").classList.remove("pulse");
    $("btnButterflyToggle").textContent = "Spustit";
  }
  let bfSound = true;
  $("btnButterflySound").addEventListener("click", () => {
    bfSound = !bfSound;
    $("btnButterflySound").textContent = bfSound ? "🔊 L/P: ZAP" : "🔇 L/P: VYP";
  });
  $("btnButterflyToggle").addEventListener("click", () => {
    if (bfTimer) { stopButterfly(); return; }
    bfCount = 0;
    $("butterflyCount").textContent = "0";
    $("btnButterflyToggle").textContent = "Zastavit";
    const step = () => {
      bfSide = bfSide === "left" ? "right" : "left";
      bfCount++;
      $("butterflyCount").textContent = String(bfCount);
      $("wingLeft").classList.toggle("pulse", bfSide === "left");
      $("wingRight").classList.toggle("pulse", bfSide === "right");
      if (bfSound) SomaticAudio.playBilateral(bfSide);
    };
    step();
    bfTimer = setInterval(step, Number($("butterflySpeed").value || 1200));
  });

  // --- SOMATICS: BREATHING ORB (CZECH LABELS) ---
  let breathTimer = null, breathRunning = false, breathCycles = 0, breathSound = true;
  $("btnBreathSound").addEventListener("click", () => {
    breathSound = !breathSound;
    $("btnBreathSound").textContent = breathSound ? "🔊 Zvuk: ZAP" : "🔇 Zvuk: VYP";
  });
  function stopBreath() {
    clearTimeout(breathTimer); breathTimer = null; breathRunning = false;
    $("breathOrb").className = "breath-orb";
    $("breathOrb").style.transitionDuration = "0.5s";
    $("breathOrb").textContent = "Připraveno";
    $("btnBreathToggle").textContent = "Spustit";
  }
  function runBreath(phases, idx) {
    if (!breathRunning) return;
    const ph = phases[idx];
    $("breathOrb").style.transitionDuration = `${ph.sec}s`;
    $("breathOrb").className = `breath-orb ${ph.cls}`;
    $("breathOrb").textContent = ph.label;
    $("breathCue").textContent = `${ph.cue} (${ph.sec} s)`;
    if (breathSound) SomaticAudio.playBreath(ph.cls, ph.sec);
    breathTimer = setTimeout(() => {
      const next = (idx + 1) % phases.length;
      if (next === 0) {
        breathCycles++;
        $("breathCycles").textContent = `Dokončeno cyklů: ${breathCycles}`;
      }
      runBreath(phases, next);
    }, ph.sec * 1000);
  }
  $("btnBreathToggle").addEventListener("click", () => {
    if (breathRunning) { stopBreath(); return; }
    const m = $("breathMode").value;
    const phases = m === "4-4-4-4"
      ? [
          { label: "Nádech", cue: "Pomalu se nadechni nosem", sec: 4, cls: "inhale" },
          { label: "Zadržet", cue: "Jemně zadrž dech", sec: 4, cls: "hold" },
          { label: "Výdech", cue: "Pomalu a měkce vydechni", sec: 4, cls: "exhale" },
          { label: "Pauza", cue: "Klidná pauza", sec: 4, cls: "exhale" },
        ]
      : m === "4-7-8"
      ? [
          { label: "Nádech", cue: "Tichý nádech nosem", sec: 4, cls: "inhale" },
          { label: "Zadržet", cue: "Klidně podrž dech", sec: 7, cls: "hold" },
          { label: "Výdech", cue: "Velmi pomalý výdech pusou (na spaní)", sec: 8, cls: "exhale" },
        ]
      : m === "5-0-5"
      ? [
          { label: "Nádech", cue: "Plynulý nádech", sec: 5, cls: "inhale" },
          { label: "Výdech", cue: "Plynulý výdech", sec: 5, cls: "exhale" },
        ]
      : [
          { label: "Nádech", cue: "Pomalu se nadechni", sec: 4, cls: "inhale" },
          { label: "Zadržet", cue: "Krátce podrž", sec: 2, cls: "hold" },
          { label: "Výdech", cue: "Dlouhý uvolňující výdech", sec: 6, cls: "exhale" },
        ];
    breathRunning = true; breathCycles = 0;
    $("breathCycles").textContent = "Dokončeno cyklů: 0";
    $("btnBreathToggle").textContent = "Zastavit";
    runBreath(phases, 0);
  });

  // --- Helper for timed multi-step exercises ---
  function makeGuidedExercise(btnId, cueId, hintId, barId, steps, doneCue, doneHint, logName) {
    let timer = null, running = false;
    function stop() {
      clearInterval(timer); timer = null; running = false;
      $(btnId).textContent = "Spustit";
      $(barId).style.width = "0%";
    }
    function run(idx) {
      if (!running) return;
      if (idx >= steps.length) {
        stop();
        $(cueId).textContent = doneCue;
        if (hintId) $(hintId).textContent = doneHint;
        if ($("slName")) $("slName").value = logName;
        SomaticAudio.playChime(528, 0.08, 0.8);
        return;
      }
      const st = steps[idx];
      $(cueId).textContent = st.cue;
      if (hintId && st.hint) $(hintId).textContent = st.hint;
      SomaticAudio.playChime(st.freq || 390, 0.07, 0.45);
      let el = 0;
      clearInterval(timer);
      timer = setInterval(() => {
        el += 0.2;
        $(barId).style.width = `${Math.min(100, (el / st.dur) * 100)}%`;
        if (el >= st.dur) {
          clearInterval(timer);
          run(idx + 1);
        }
      }, 200);
    }
    $(btnId).addEventListener("click", () => {
      if (running) { stop(); return; }
      running = true;
      $(btnId).textContent = "Zastavit";
      run(0);
    });
  }

  // NEW: Shake / TRE Tension Release (45s)
  makeGuidedExercise("btnShakeToggle", "shakeCue", "shakeHint", "shakeBar", [
    { cue: "1/3 · Vytřepej dlaně a paže (15 s)", hint: "Jako kdybys setřásala vodu z prstů – klidně energicky.", dur: 15, freq: 330 },
    { cue: "2/3 · Uvolni ramena & kolena (15 s)", hint: "Jemně pohupuj rameny a nohama, čelist úplně volná.", dur: 15, freq: 392 },
    { cue: "3/3 · Zastav se a vnímej brnění (15 s)", hint: "Tři dlouhé výdechy – tělo právě vybilo přebytečný adrenalin.", dur: 15, freq: 440 },
  ], "Hotovo – napětí vytřepáno!", "Všimni si na 5 vteřin tepla nebo mravenčení v rukou.", "Vytřepání napětí (45 s)");

  // PMR 4-point
  makeGuidedExercise("btnPmrToggle", "pmrPart", "pmrAction", "pmrBar", [
    { cue: "1/4 Čelist — ZATNI (4 s)", hint: "Jemně stiskni čelist a stáhni obočí…", dur: 4, freq: 260 },
    { cue: "1/4 Čelist — PUSŤ (6 s)", hint: "Úplně povol čelist, rty mírně pootevřené…", dur: 6, freq: 440 },
    { cue: "2/4 Ramena — ZATNI (4 s)", hint: "Vytáhni ramena vysoko k uším…", dur: 4, freq: 260 },
    { cue: "2/4 Ramena — PUSŤ (6 s)", hint: "Nech ramena spadnout dolů vahou gravitace…", dur: 6, freq: 440 },
    { cue: "3/4 Pěsti — ZATNI (4 s)", hint: "Zatni obě pěsti a předloktí…", dur: 4, freq: 260 },
    { cue: "3/4 Pěsti — PUSŤ (6 s)", hint: "Otevři dlaně, vnímej teplo v prstech…", dur: 6, freq: 440 },
    { cue: "4/4 Břicho — ZATNI (4 s)", hint: "Jemně zatni břicho…", dur: 4, freq: 260 },
    { cue: "4/4 Břicho — PUSŤ (6 s)", hint: "Úplně povol břicho a vydechni…", dur: 6, freq: 440 },
  ], "Hotovo – celé tělo uvolněno", "Zůstaň ještě 5 vteřin v tom povolení.", "Zatni & Pusť (PMR 4 body)");

  // Vagus Eye Reset
  makeGuidedExercise("btnEyeToggle", "eyeCue", "eyeHint", "eyeBar", [
    { cue: "Oči DOPRAVA (hlava rovně · 30 s)", hint: "Nech dech úplně volně – může přijít zívnutí nebo povzdech.", dur: 30, freq: 360 },
    { cue: "Oči DOLEVA (hlava rovně · 30 s)", hint: "Pořád hlava rovně, jemný pohled doleva.", dur: 30, freq: 440 },
  ], "Hotovo – oči zpátky na střed", "Všimni si krku, čelisti nebo spontánního výdechu.", "Oční reset bloudivého nervu (60 s)");

  // Cold & Touch Reset
  makeGuidedExercise("btnColdToggle", "coldCue", "coldHint", "coldBar", [
    { cue: "1/3 · Chlad (15 s)", hint: "Chladná voda / studený hrnek na zápěstí nebo zadní stranu krku.", dur: 15, freq: 320 },
    { cue: "2/3 · Kotvicí dotek (15 s)", hint: "Dlaň na hrudník, druhá na břicho – jen teplo a váha.", dur: 15, freq: 392 },
    { cue: "3/3 · 3 pomalé výdechy (15 s)", hint: "Ramena dolů, čelist uvolněná.", dur: 15, freq: 440 },
  ], "Hotovo – nervový systém zresetován", "I 45 vteřin fyzického signálu stačí.", "Reset chladem & dotekem (45 s)");

  // Physiological Sigh (3 cycles)
  makeGuidedExercise("btnSighStart", "sighCue", null, "sighBar", [
    { cue: "1/3 · Dvojitý nádech nosem (nádech + do-nádech)", dur: 3, freq: 340 },
    { cue: "1/3 · Dlouhý hlasitý výdech pusou…", dur: 6, freq: 230 },
    { cue: "2/3 · Dvojitý nádech nosem", dur: 3, freq: 340 },
    { cue: "2/3 · Dlouhý uvolňující výdech…", dur: 6, freq: 230 },
    { cue: "3/3 · Dvojitý nádech nosem", dur: 3, freq: 340 },
    { cue: "3/3 · Poslední dlouhý výdech…", dur: 7, freq: 220 },
  ], "Hotovo – 3 fyziologické povzdechy!", "", "Fyziologický povzdech");

  // Wall Push (30s)
  makeGuidedExercise("btnWallStart", "wallCue", null, "wallBar", [
    { cue: "TLAČ plnou silou do zdi! (20 s)", dur: 20, freq: 250 },
    { cue: "POVOL! Vyklepej ruce a vydechni (10 s)", dur: 10, freq: 440 },
  ], "Hotovo – přetlak bezpečně vybitý!", "", "Tlak do zdi (vybití hněvu)");

  // Warm Cold Feet (60s)
  makeGuidedExercise("btnWarmFeetToggle", "feetCue", "feetHint", "feetBar", [
    { cue: "1/4 · Lýtková pumpa (15 s)", hint: "Rychle a svižně střídej propínání špiček a přitahování k sobě – rozhýbe krev do chodidel!", dur: 15, freq: 320 },
    { cue: "2/4 · Kotníky & prsty u nohou (15 s)", hint: "Kruž kotníky na obě strany a pak 5× pevně skrč a doširoka roztáhni prsty u nohou.", dur: 15, freq: 370 },
    { cue: "3/4 · Teplé dlaně / ťukání patami (15 s)", hint: "Třením rozpal dlaně a přilož je na kotníky/nárty (nebo svižně poťukej patami o podložku).", dur: 15, freq: 415 },
    { cue: "4/4 · Vnímání tepla (15 s)", hint: "Zastav se, vydechni a zkus si na chvíli všimnout lehkého tepla nebo mravenčení v chodidlech.", dur: 15, freq: 480 },
  ], "Hotovo – chodidla prokrvena!", "Teplé nohy dávají nervovému systému přímý signál, že může usnout.", "Zahřátí studených nohou (60 s)");

  // 4 New Somatic Tools: Humming, Safety Orienting, Havening, Body Scan
  makeGuidedExercise("btnHumToggle", "humCue", "humHint", "humBar", [
    { cue: "1/3 · Nádech nosem → dlouhé „mmmmmm…“ (15 s)", hint: "Zavřené rty, uvolněná čelist – vnímej vibraci v hrdle a hrudníku.", dur: 15, freq: 300 },
    { cue: "2/3 · Další hluboké bzučení „mmmmmm…“ (15 s)", hint: "Vibrace mechanicky aktivuje bloudivý nerv a povoluje knedlík v krku.", dur: 15, freq: 330 },
    { cue: "3/3 · Poslední bzučení + tiché doznění (15 s)", hint: "Na chvilku nic neříkej, jen vnímej ticho v hrdle.", dur: 15, freq: 360 },
  ], "Hotovo – bloudivý nerv stimulován!", "Všimni si, jestli je v krku o kousek volněji.", "Včelí bzučení / Humming (45 s)");

  makeGuidedExercise("btnOrientToggle", "orientCue", "orientHint", "orientBar", [
    { cue: "1/3 · Pomalu otoč hlavu DOPRAVA (15 s)", hint: "Líně klouzej pohledem po předmětech v prostoru, nic nehodnoť.", dur: 15, freq: 340 },
    { cue: "2/3 · Pomalu otoč hlavu DOLEVA (15 s)", hint: "Všímej si barev, světla a vzdáleností – mozek si ověřuje bezpečí.", dur: 15, freq: 390 },
    { cue: "3/3 · Najdi 3 klidné / neutrální detaily (15 s)", hint: "Zastav pohled na něčem obyčejném nebo příjemném a vydechni.", dur: 15, freq: 440 },
  ], "Hotovo – orientace v bezpečí dokončena", "Podvědomá ostražitost může o kousek klesnout.", "Sken bezpečí – orientace (45 s)");

  makeGuidedExercise("btnHavenToggle", "havenCue", "havenHint", "havenBar", [
    { cue: "1/2 · Pomalé hlazení paží dolů (30 s)", hint: "Zkřiž ruce na ramena a pomalu, pevně hlaď paže od ramen k loktům.", dur: 30, freq: 350 },
    { cue: "2/2 · Pevné kontejnerové držení (30 s)", hint: "Jedna dlaň pod podpaží, druhá na protější rameno – jasné bezpečné hranice těla.", dur: 30, freq: 420 },
  ], "Hotovo – tělo má jasné hranice", "Můžeš kdykoli povolit.", "Vlastní držení / Havening (60 s)");

  makeGuidedExercise("btnScanToggle", "scanCue", "scanHint", "scanBar", [
    { cue: "1/6 · Chodidla (15 s)", hint: "Teplá, studená, kontakt s podlahou – anebo „nic necítím“ (OK).", dur: 15, freq: 280 },
    { cue: "2/6 · Lýtka & kolena (15 s)", hint: "Jen letmý check-in bez snahy cokoliv měnit.", dur: 15, freq: 310 },
    { cue: "3/6 · Kontakt se židlí / postelí (15 s)", hint: "Váha těla opřená o podložku – nemusíš se držet sama.", dur: 15, freq: 340 },
    { cue: "4/6 · Břicho & hrudník (15 s)", hint: "Hýbe se dech spíš nahoře nebo dole?", dur: 15, freq: 370 },
    { cue: "5/6 · Ramena & paže (15 s)", hint: "Jsou spíš zvednutá nebo spuštěná?", dur: 15, freq: 400 },
    { cue: "6/6 · Čelist & oči (15 s)", hint: "Povol na 2 sekundy stisk zubů a vydechni.", dur: 15, freq: 440 },
  ], "Hotovo – 6bodový sken těla za tebou!", "I tichá zvědavost bez velkých pocitů se počítá.", "Pomalý sken těla od chodidel (90 s)");

  // Sadness & Stuck Tears Gentle Physical Push (75s)
  makeGuidedExercise("btnSadPushToggle", "sadPushCue", "sadPushHint", "sadPushBar", [
    { cue: "1/4 · Velké zívnutí & uvolnění čelisti (15 s)", hint: "Otevři pusu dokořán a schválně si zívni – uvolní to hrdlo a často zvlhčí oči.", dur: 15, freq: 320 },
    { cue: "2/4 · 3× hlasité, povolené „haaaaa…“ (20 s)", hint: "Obě dlaně na střed hrudníku a dlouhé bezmocné „haaaaa…“ jako při odložení těžkého batohu.", dur: 20, freq: 350 },
    { cue: "3/4 · Úplně povol břicho & pohled (20 s)", hint: "Zatažené břicho drží kontrolu. Nech ho úplně měkké a přestaň být „statečná“.", dur: 20, freq: 390 },
    { cue: "4/4 · 1 pravdivá věta potichu nahlas (20 s)", hint: "Bez smíchu: „Tohle mě fakt mrzí / tohle bylo těžký a už mě unavuje to držet.“", dur: 20, freq: 430 },
  ], "Hotovo – tělo dostalo prostor smutek pustit", "Slzy nebo i jen tichý povzdech – obojí je úleva. Klidně zapiš do Cryology níže.", "Jemný push pro smutek & slzy (75 s)");

  const SAD_SENTENCES = [
    "„Už jsem dlouho silná a na všechno sama – teď mě prostě unavuje to pořád držet.“",
    "„Tohle mě fakt bolí a dneska to nemusím shazovat smíchem.“",
    "„Je v pořádku, že je mi smutno, i když jsem dospělá a jinak všechno zvládám.“",
    "„Chvíli bych chtěla, abych nemusela být rozumná a někdo mě jen podržel.“",
    "„Mám právo si pobrečet, i když hlava říká, že to přece není tak hrozný.“",
    "„Už si to nemusím schovávat na potom – teď jsem v bezpečí a sama se sebou.“",
  ];
  let sadSentIdx = 0;
  $("btnSadSentenceNext").addEventListener("click", () => {
    sadSentIdx = (sadSentIdx + 1) % SAD_SENTENCES.length;
    $("sadSentenceOut").textContent = SAD_SENTENCES[sadSentIdx];
  });

  // Insomnia / Sleep Helper
  const SLEEP_LETTERS = ["A", "B", "C", "D", "E", "F", "H", "J", "K", "L", "M", "N", "O", "P", "R", "S", "T", "U", "V", "Z"];
  const SLEEP_HINTS = {
    A: "auto, ananas, akvárium…", B: "boty, balón, brána…", C: "cesta, citrón, cihla…", D: "deka, dveře, delfín…",
    E: "eskymák, eukalyptus…", F: "flétna, fialka, fontána…", H: "hrnek, hory, hvězda…", J: "jablko, jezero, javor…",
    K: "kočka, klíč, kabát, kámen…", L: "lampa, list, loďka…", M: "most, mrak, med, maják…", N: "nebe, náramek, nůž…",
    O: "okno, ostrov, oblázek…", P: "polštář, pták, písek…", R: "řeka, růže, rybník…", S: "svíčka, strom, sníh…",
    T: "tráva, tužka, talíř…", U: "ulice, uzel, údolí…", V: "voda, vlak, vítr, váza…", Z: "zahrada, zrcadlo, zvon…",
  };
  const MIL_STEPS = [
    { t: "1/5 · Obličej a čelist (20 s)", c: "Uvolni čelo, víčka, tváře a nech jazyk měkce klesnout.", d: 20 },
    { t: "2/5 · Ramena a krk (20 s)", c: "Nech ramena klesnout co nejníž do matrace.", d: 20 },
    { t: "3/5 · Paže a dlaně (20 s)", c: "Povol pravou i levou ruku až po prsty. Jsou těžké a teplé.", d: 20 },
    { t: "4/5 · Hrudník a nohy (25 s)", c: "Pomalý výdech… povol břicho, stehna, lýtka až po teplá chodidla.", d: 25 },
    { t: "5/5 · Tiché prázdno (25 s)", c: "Pomalu si v duchu opakuj: „Nic neřeším… jen ležím…“", d: 25 },
  ];
  let sleepTimer = null, sleepMode = "", sleepIdx = 0, sleepCnt = 300;
  function stopSleep() {
    clearInterval(sleepTimer); sleepTimer = null; sleepMode = "";
    $("sleepBar").style.width = "0%";
    $("btnSleepNext").classList.add("hidden");
  }
  function showLetter() {
    const ch = SLEEP_LETTERS[sleepIdx % SLEEP_LETTERS.length];
    $("sleepTitle").textContent = `🔤 Písmeno: ${ch}`;
    $("sleepCue").textContent = `Představ si v duchu 3–4 náhodné věci na „${ch}“ (${SLEEP_HINTS[ch] || "cokoliv"}). Bez děje – jen obrázky.`;
    SomaticAudio.playChime(310, 0.04, 0.45);
    let el = 0, dur = 14;
    clearInterval(sleepTimer);
    sleepTimer = setInterval(() => {
      el += 0.25;
      $("sleepBar").style.width = `${Math.min(100, (el / dur) * 100)}%`;
      if (el >= dur) { sleepIdx = (sleepIdx + 1) % SLEEP_LETTERS.length; showLetter(); }
    }, 250);
  }
  $("btnSleepShuffle").addEventListener("click", () => {
    if (sleepMode === "shuffle") { stopSleep(); $("sleepTitle").textContent = "Pozastaveno"; return; }
    stopSleep(); sleepMode = "shuffle";
    sleepIdx = Math.floor(Math.random() * SLEEP_LETTERS.length);
    $("btnSleepNext").classList.remove("hidden");
    $("btnSleepNext").textContent = "Další písmenko ▶";
    showLetter();
  });
  $("btnSleepMilitary").addEventListener("click", () => {
    if (sleepMode === "military") { stopSleep(); $("sleepTitle").textContent = "Pozastaveno"; return; }
    stopSleep(); sleepMode = "military";
    const runM = (i) => {
      if (sleepMode !== "military") return;
      if (i >= MIL_STEPS.length) {
        stopSleep();
        $("sleepTitle").textContent = "Dobrou noc 🌙";
        $("sleepCue").textContent = "Zůstaň v tichu a klidu. Teď už nemusíš nic hlídat.";
        SomaticAudio.playChime(396, 0.045, 0.8);
        return;
      }
      const st = MIL_STEPS[i];
      $("sleepTitle").textContent = st.t;
      $("sleepCue").textContent = st.c;
      SomaticAudio.playChime(290 + i * 18, 0.045, 0.5);
      let el = 0;
      clearInterval(sleepTimer);
      sleepTimer = setInterval(() => {
        el += 0.25;
        $("sleepBar").style.width = `${Math.min(100, (el / st.d) * 100)}%`;
        if (el >= st.d) { clearInterval(sleepTimer); runM(i + 1); }
      }, 250);
    };
    runM(0);
  });
  $("btnSleepCount").addEventListener("click", () => {
    stopSleep(); sleepMode = "count"; sleepCnt = 300;
    $("sleepTitle").textContent = `🔢 ${sleepCnt}`;
    $("sleepCue").textContent = "Pomalu v duchu odečítej po 3 (300 → 297 → 294…). Když ztratíš nit, prostě pokračuj z jakéhokoli čísla.";
    $("btnSleepNext").classList.remove("hidden");
    $("btnSleepNext").textContent = "Odečíst -3 ▶";
  });
  $("btnSleepNext").addEventListener("click", () => {
    if (sleepMode === "shuffle") { sleepIdx = (sleepIdx + 1) % SLEEP_LETTERS.length; showLetter(); }
    else if (sleepMode === "count") { sleepCnt = Math.max(0, sleepCnt - 3); $("sleepTitle").textContent = `🔢 ${sleepCnt}`; }
  });
  $("btnSleep478").addEventListener("click", () => {
    document.querySelector('.subtab[data-som="calm"]').click();
    $("breathMode").value = "4-7-8";
    if (breathRunning) stopBreath();
    $("btnBreathToggle").click();
    $("breathOrb").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  // --- 5-Step Anger Protocol ---
  function bindChipAppend(contId, inpId, items) {
    const c = $(contId), inp = $(inpId);
    c.innerHTML = items.map((t) => `<button type="button" class="chip" style="padding:5px 10px;font-size:12px;">${esc(t)}</button>`).join("");
    c.querySelectorAll(".chip").forEach((b) => {
      b.addEventListener("click", () => {
        const v = b.textContent.trim();
        const cur = inp.value.trim();
        if (!cur) inp.value = v;
        else if (!cur.toLowerCase().includes(v.toLowerCase())) inp.value = `${cur}, ${v}`;
        b.classList.add("active");
      });
    });
  }
  bindChipAppend("angBodyChips", "angStep2", ["napjatá čelist", "zaťaté pěsti", "celkové pnutí", "horko v obličeji", "sevřený hrudník", "stažený žaludek", "zvednutá ramena"]);
  bindChipAppend("angReactChips", "angStep3", ["zatnu čelist", "trochu se mračím", "ztuhnu", "zlehčím to smíchem", "uteču do hlavy"]);
  bindChipAppend("angVoiceChips", "angStep4", ["žádný takový hlásek tam není", "neměla bych se zlobit", "je to přehnané", "buď hodná / rozumná"]);
  bindChipAppend("angObsChips", "angStep5", ["chvíli to pozoruji a nic nedělám", "přemýšlím, jestli nemám cítit víc", "napětí se lehce mění"]);

  let angTimer = null, angRun = false;
  $("btnAngObsTimer").addEventListener("click", () => {
    if (angRun) {
      clearInterval(angTimer); angRun = false;
      $("btnAngObsTimer").textContent = "⏱️ Pozorovat";
      $("angObsBar").style.width = "0%";
      return;
    }
    const tot = Number($("angObsSec").value || 30);
    angRun = true;
    $("btnAngObsTimer").textContent = "Zastavit";
    SomaticAudio.playChime(360, 0.06, 0.4);
    let el = 0;
    angTimer = setInterval(() => {
      el += 0.2;
      $("angObsCue").textContent = `Jen pozoruj bez zásahu… zbývá ${Math.max(0, Math.ceil(tot - el))} s.`;
      $("angObsBar").style.width = `${Math.min(100, (el / tot) * 100)}%`;
      if (el >= tot) {
        clearInterval(angTimer); angRun = false;
        $("btnAngObsTimer").textContent = "⏱️ Pozorovat";
        $("angObsCue").textContent = `Hotovo (${tot} s)! Zapiš pod tím, co se dělo.`;
        SomaticAudio.playChime(528, 0.08, 0.7);
      }
    }, 200);
  });

  function formatAngerText() {
    return [
      `1) Situace: ${$("angStep1").value.trim() || "—"}`,
      `2) Kde to cítím v těle: ${$("angStep2").value.trim() || "—"}`,
      `3) Co se stane, když si toho všimnu: ${$("angStep3").value.trim() || "—"}`,
      `4) Vnitřní zakazující hlas: ${$("angStep4").value.trim() || "—"}`,
      `5) Pozorování bez zásahu: ${$("angStep5").value.trim() || "—"}`,
    ].join("\n");
  }

  $("btnAngerReset").addEventListener("click", () => {
    ["angStep1", "angStep2", "angStep3", "angStep4", "angStep5"].forEach((id) => { $(id).value = ""; });
    document.querySelectorAll("#som-vent .chip.active").forEach((x) => x.classList.remove("active"));
  });

  $("btnAngerCopy").addEventListener("click", async () => {
    const txt = formatAngerText();
    try { await navigator.clipboard.writeText(txt); toast("📋 Zkopírováno (1–5) pro terapeutku!"); }
    catch (_) { prompt("Zkopíruj text:", txt); }
  });

  $("btnAngerSave").addEventListener("click", () => {
    const s1 = $("angStep1").value.trim();
    const s2 = $("angStep2").value.trim();
    if (!s1 && !s2) { toast("Vyplň aspoň krok 1 nebo 2."); return; }
    store.somatics.unshift({
      pocket_id: uid(),
      synced: false,
      created_at: new Date().toISOString().slice(0, 10),
      exercise_name: `5krokový průzkum hněvu (${s1.slice(0, 36) || "tělo"})`,
      duration_min: 3,
      before_connection: 3,
      after_connection: 6,
      what_worked: formatAngerText(),
      resistance_note: $("angStep4").value.trim(),
    });
    saveStore();
    toast("💾 5krokový záznam uložen pro Sync do PC!");
  });

  // --- Cryology Log ---
  $("cryoDate").value = new Date().toISOString().slice(0, 10);
  $("btnCryoSave").addEventListener("click", () => {
    const trig = $("cryoTrigger").value.trim();
    const body = $("cryoBody").value.trim();
    if (!trig && !body) { toast("Napiš aspoň spouštěč nebo krátkou poznámku."); return; }
    const iso = $("cryoDate").value || new Date().toISOString().slice(0, 10);
    const [yy, mm, dd] = iso.split("-");
    store.cryology.unshift({
      pocket_id: uid(),
      synced: false,
      entry_date: dd && mm && yy ? `${dd}.${mm}.${yy}` : iso,
      intensity: $("cryoIntensity").value,
      trigger: trig,
      body_note: body,
      relief: Number($("cryoRelief").value || 6),
    });
    saveStore();
    $("cryoTrigger").value = "";
    $("cryoBody").value = "";
    toast("💧 Cryology uloženo – při Syncu se samo dopíše do Cryology.docx!");
  });

  // --- Vent Burner ---
  let ventClock = null;
  $("btnVentTimer").addEventListener("click", () => {
    if (ventClock) { clearInterval(ventClock); ventClock = null; $("btnVentTimer").textContent = "⏱️ 2 min"; return; }
    let rem = 120;
    $("ventPad").focus();
    ventClock = setInterval(() => {
      rem--;
      const m = Math.floor(rem / 60), s = String(rem % 60).padStart(2, "0");
      $("btnVentTimer").textContent = `${m}:${s}`;
      if (rem <= 0) { clearInterval(ventClock); ventClock = null; $("btnVentTimer").textContent = "⏱️ 2 min"; SomaticAudio.playChime(440, 0.08, 0.6); }
    }, 1000);
  });
  $("btnVentBurn").addEventListener("click", () => {
    const pad = $("ventPad");
    if (!pad.value.trim()) { toast("Napiš nejdřív cokoliv bez filtru."); return; }
    pad.classList.add("burning");
    SomaticAudio.playBreath("exhale", 1.5);
    setTimeout(() => { pad.value = ""; pad.classList.remove("burning"); toast("🔥 Spáleno na prach."); }, 520);
  });

  // --- Grounding 5-4-3-2-1 ---
  const GROUND = [
    { n: 5, t: "5 věcí očima", d: "Tvary nebo barvy kolem" },
    { n: 4, t: "4 věci na dotek", d: "Židle, látka, teplo/chlad" },
    { n: 3, t: "3 zvuky", d: "I tichý šum nebo dech" },
    { n: 2, t: "2 vůně / vzduch", d: "Vzduch v nose, čaj" },
    { n: 1, t: "1 bod v těle", d: "Chodidla, záda, nebo „nevím“" },
  ];
  const gDone = new Set();
  function renderGround() {
    $("groundSteps").innerHTML = GROUND.map((g, i) => `
      <div class="ground-card ${gDone.has(i) ? "done" : ""}" data-gi="${i}">
        <div class="ground-num">${gDone.has(i) ? "✓" : g.n}</div>
        <strong style="font-size:13px;">${esc(g.t)}</strong>
        <div class="muted" style="font-size:12px;">${esc(g.d)}</div>
      </div>`).join("");
    $("groundSteps").querySelectorAll(".ground-card").forEach((c) => {
      c.addEventListener("click", () => {
        const i = Number(c.dataset.gi);
        if (gDone.has(i)) gDone.delete(i);
        else gDone.add(i);
        SomaticAudio.playChime(380 + i * 35, 0.04, 0.18);
        renderGround();
      });
    });
  }
  $("btnGroundReset").addEventListener("click", () => { gDone.clear(); renderGround(); });
  renderGround();

  // --- English Affirmations ---
  const BASE_AFFS = [
    "I don’t have to feel anything dramatic right now. Feeling the chair beneath me is enough.",
    "Control kept me safe for a long time. I can stay in charge and still loosen my grip by 5%.",
    "Even when I want to laugh it off, one honest exhale still counts.",
    "I am allowed to feel angry, tired, or sad without turning it into a performance.",
    "My body isn’t a test I have to pass — it’s just a place I’m slowly learning to visit.",
    "Tears aren’t childish; they are biology releasing pressure I’ve carried long enough.",
    "Curiosity works better than force. Thirty quiet seconds is already progress.",
    "I can pause, open my eyes, and return to safety anytime I choose.",
  ];
  let affIdx = 0;
  function allAffs() { return [...store.customAffs, ...BASE_AFFS]; }
  function renderAff() {
    const list = allAffs();
    affIdx = ((affIdx % list.length) + list.length) % list.length;
    $("affText").textContent = `“${list[affIdx]}”`;
    $("affCounter").textContent = `${affIdx + 1} / ${list.length}`;
  }
  $("btnAffPrev").addEventListener("click", () => { affIdx--; renderAff(); });
  $("btnAffNext").addEventListener("click", () => { affIdx++; renderAff(); });
  $("btnAffSpeak").addEventListener("click", () => {
    if (SomaticAudio.isMuted()) { toast("Zvuky jsou ztišené – zapni 🔊 vpravo nahoře."); return; }
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(allAffs()[affIdx]);
    u.lang = "en-US"; u.rate = 0.88;
    const vs = window.speechSynthesis.getVoices() || [];
    const en = vs.find((v) => (v.lang || "").toLowerCase().startsWith("en-gb")) || vs.find((v) => (v.lang || "").toLowerCase().startsWith("en"));
    if (en) u.voice = en;
    window.speechSynthesis.speak(u);
  });
  $("btnAddAff").addEventListener("click", () => {
    const t = $("customAffInput").value.trim();
    if (!t) return;
    store.customAffs.unshift(t);
    saveStore();
    $("customAffInput").value = "";
    affIdx = 0;
    renderAff();
    toast("Přidáno k tvým větám!");
  });
  renderAff();

  // --- Mosaic (Full vibrant palette + custom color picker) ---
  const PAL = [
    "#18c8ff", "#0284c7", "#1d4ed8", "#14b8a6", "#22c55e",
    "#eab308", "#f59e0b", "#f97316", "#ef4444", "#ec4899",
    "#a855f7", "#c084fc", "#ffffff", "#94a3b8", "#090d16", "#182233",
  ];
  let mosCol = PAL[0];
  $("mosaicPalette").innerHTML = PAL.map((c, i) => `<button type="button" class="swatch ${i === 0 ? "active" : ""}" style="background:${c};${c === "#ffffff" || c === "#090d16" || c === "#182233" ? "border-color:#64748b;" : ""}" data-c="${c}"></button>`).join("");
  $("mosaicPalette").querySelectorAll(".swatch").forEach((s) => {
    s.addEventListener("click", () => {
      mosCol = s.dataset.c;
      $("mosaicPalette").querySelectorAll(".swatch").forEach((x) => x.classList.toggle("active", x === s));
    });
  });
  $("mosaicCustomColor").addEventListener("input", () => {
    mosCol = $("mosaicCustomColor").value;
    $("mosaicPalette").querySelectorAll(".swatch").forEach((x) => x.classList.remove("active"));
  });
  function renderMosaic() {
    const pat = $("mosaicPattern").value;
    const cx = 210, cy = 210, base = "#182233", els = [];
    if (pat === "waves") {
      const rN = 8, cN = 8, cw = 400 / cN, ch = 400 / rN;
      for (let r = 0; r < rN; r++) for (let c = 0; c < cN; c++) {
        const x = 10 + c * cw, y = 10 + r * ch, mx = x + cw / 2, my = y + ch / 2, w = Math.sin((c + r * 0.7) * 0.9) * 8;
        els.push(`<polygon class="mosaic-tile" fill="${base}" points="${x.toFixed(1)},${(y + w).toFixed(1)} ${mx.toFixed(1)},${(y - w).toFixed(1)} ${(x + cw).toFixed(1)},${(y + w).toFixed(1)} ${mx.toFixed(1)},${(my + w * 0.5).toFixed(1)}"/>`);
        els.push(`<polygon class="mosaic-tile" fill="${base}" points="${x.toFixed(1)},${(y + w).toFixed(1)} ${mx.toFixed(1)},${(my + w * 0.5).toFixed(1)} ${(x + cw).toFixed(1)},${(y + w).toFixed(1)} ${(x + cw).toFixed(1)},${(y + ch + w).toFixed(1)} ${x.toFixed(1)},${(y + ch + w).toFixed(1)}"/>`);
      }
    } else if (pat === "crystal") {
      const sp = 8, rings = [32, 74, 122, 168, 198];
      els.push(`<circle class="mosaic-tile" cx="${cx}" cy="${cy}" r="${rings[0]}" fill="${base}"/>`);
      for (let r = 0; r < rings.length - 1; r++) {
        const tw = (r % 2) * (Math.PI / sp);
        for (let i = 0; i < sp; i++) {
          const a0 = (i * 2 * Math.PI) / sp + tw, a1 = ((i + 0.5) * 2 * Math.PI) / sp + tw, a2 = ((i + 1) * 2 * Math.PI) / sp + tw;
          const pt = (rad, ang) => `${(cx + rad * Math.cos(ang)).toFixed(1)},${(cy + rad * Math.sin(ang)).toFixed(1)}`;
          els.push(`<polygon class="mosaic-tile" fill="${base}" points="${pt(rings[r], a0)} ${pt(rings[r + 1], a1)} ${pt(rings[r], a2)}"/>`);
          els.push(`<polygon class="mosaic-tile" fill="${base}" points="${pt(rings[r + 1], a1)} ${pt(rings[r], a2)} ${pt(rings[r + 1], a2 + Math.PI / sp)}"/>`);
        }
      }
    } else {
      const sp = 12, rings = [26, 62, 102, 146, 192];
      els.push(`<circle class="mosaic-tile" cx="${cx}" cy="${cy}" r="${rings[0]}" fill="${base}"/>`);
      for (let r = 0; r < rings.length - 1; r++) {
        const off = (r % 2) * (Math.PI / sp);
        for (let i = 0; i < sp; i++) {
          const a0 = (i * 2 * Math.PI) / sp + off, a1 = ((i + 1) * 2 * Math.PI) / sp + off, am = (a0 + a1) / 2;
          const x0 = cx + rings[r] * Math.cos(a0), y0 = cy + rings[r] * Math.sin(a0);
          const x1 = cx + rings[r] * Math.cos(a1), y1 = cy + rings[r] * Math.sin(a1);
          const x2 = cx + rings[r + 1] * Math.cos(a1), y2 = cy + rings[r + 1] * Math.sin(a1);
          const x3 = cx + rings[r + 1] * Math.cos(a0), y3 = cy + rings[r + 1] * Math.sin(a0);
          const xm = cx + (rings[r + 1] + 8) * Math.cos(am), ym = cy + (rings[r + 1] + 8) * Math.sin(am);
          els.push(`<path class="mosaic-tile" fill="${base}" d="M ${x0.toFixed(1)} ${y0.toFixed(1)} L ${x3.toFixed(1)} ${y3.toFixed(1)} Q ${xm.toFixed(1)} ${ym.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} Z"/>`);
        }
      }
    }
    $("mosaicSvg").innerHTML = els.join("");
    $("mosaicSvg").querySelectorAll(".mosaic-tile").forEach((t) => {
      t.addEventListener("click", () => {
        t.setAttribute("fill", mosCol);
        SomaticAudio.playChime(440 + Math.random() * 180, 0.035, 0.14);
      });
    });
  }
  $("mosaicPattern").addEventListener("change", renderMosaic);
  $("btnMosaicClear").addEventListener("click", renderMosaic);
  $("btnMosaicSpark").addEventListener("click", () => {
    const tiles = Array.from(document.querySelectorAll("#mosaicSvg .mosaic-tile"));
    for (let i = 0; i < Math.min(18, tiles.length); i++) {
      tiles[Math.floor(Math.random() * tiles.length)].setAttribute("fill", PAL[Math.floor(Math.random() * PAL.length)]);
    }
    SomaticAudio.playChime(528, 0.05, 0.3);
  });
  $("btnMosaicSave").addEventListener("click", () => {
    const xml = new XMLSerializer().serializeToString($("mosaicSvg"));
    const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 840; c.height = 840;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#0f141e"; ctx.fillRect(0, 0, 840, 840); ctx.drawImage(img, 0, 0, 840, 840);
      URL.revokeObjectURL(url);
      const a = document.createElement("a");
      a.download = `mozaika_${new Date().toISOString().slice(0, 10)}.png`;
      a.href = c.toDataURL("image/png");
      a.click();
    };
    img.src = url;
  });
  renderMosaic();

  // --- Safe Place & Quick Somatic Log ---
  $("spTitle").value = store.safePlace.title || "";
  $("spVisuals").value = store.safePlace.visuals || "";
  $("spSense").value = store.safePlace.sense || "";
  $("btnSaveSafePlace").addEventListener("click", () => {
    store.safePlace = { title: $("spTitle").value.trim(), visuals: $("spVisuals").value.trim(), sense: $("spSense").value.trim() };
    saveStore();
    toast("🏡 Bezpečné místo uloženo v mobilu!");
  });

  $("btnSaveSomaticLog").addEventListener("click", () => {
    const name = $("slName").value.trim() || "Somatické cvičení";
    store.somatics.unshift({
      pocket_id: uid(),
      synced: false,
      created_at: new Date().toISOString().slice(0, 10),
      exercise_name: name,
      duration_min: 3,
      before_connection: Number($("slBefore").value || 3),
      after_connection: Number($("slAfter").value || 5),
      what_worked: $("slWorked").value.trim(),
      resistance_note: "",
    });
    saveStore();
    $("slWorked").value = "";
    toast("💾 Záznam somatiky uložen pro Sync do PC!");
  });

  // --- SYNC TO PC (Tailscale URL Handoff + Auto-Check Banner + JSON Backup) ---
  $("pcUrlInput").value = store.pcUrl || "";
  $("autoSyncToggle").checked = store.autoSync !== false;
  $("pcUrlInput").addEventListener("change", () => {
    store.pcUrl = $("pcUrlInput").value.trim().replace(/\/+$/, "");
    saveStore();
  });
  $("autoSyncToggle").addEventListener("change", () => {
    store.autoSync = $("autoSyncToggle").checked;
    saveStore();
  });

  function pendingData() {
    return {
      checkins: store.checkins.filter((x) => !x.synced),
      somatics: store.somatics.filter((x) => !x.synced),
      cryology: store.cryology.filter((x) => !x.synced),
      story_ideas: (store.storyIdeas || []).filter((x) => !x.synced),
    };
  }

  function updateSyncUI() {
    const p = pendingData();
    const total = p.checkins.length + p.somatics.length + p.cryology.length + p.story_ideas.length;
    const pill = $("syncPill");
    if (total > 0) {
      pill.textContent = String(total);
      pill.classList.remove("hidden");
    } else {
      pill.classList.add("hidden");
    }
    if (store.autoSync && total > 0 && store.pcUrl) {
      $("autoSyncBannerText").textContent = `🔄 Máš ${total} neodeslaných záznamů pro PC`;
      $("autoSyncBanner").classList.remove("hidden");
    } else {
      $("autoSyncBanner").classList.add("hidden");
    }
    $("syncSummary").innerHTML = total > 0
      ? `<span class="badge pending">${total} čeká</span> &nbsp;${p.checkins.length} check-in · ${p.somatics.length} somatika · ${p.cryology.length} Cryology${p.story_ideas.length ? ` · ${p.story_ideas.length} nápadů` : ""}`
      : `<span class="badge synced">Vše odesláno</span> &nbsp;Žádné neodeslané záznamy.`;

    const items = [
      ...store.cryology.slice(0, 5).map((c) => ({ dt: c.entry_date, kind: "💧 Cryology", txt: `${c.intensity} — ${c.trigger || c.body_note}`, synced: c.synced })),
      ...store.checkins.slice(0, 6).map((c) => ({ dt: c.checkin_date, kind: "🎡 Check-in", txt: `Nálada ${c.mood}/10 · Tělo ${c.body_connection}/10 ${c.period_tag ? "· " + c.period_tag : ""}`, synced: c.synced })),
      ...store.somatics.slice(0, 6).map((s) => ({ dt: s.created_at || "", kind: "🦋 Somatika", txt: s.exercise_name, synced: s.synced })),
      ...(store.storyIdeas || []).slice(0, 4).map((i) => ({ dt: i.created_at || "", kind: "📖 Scénář", txt: i.title, synced: i.synced })),
    ].slice(0, 14);

    $("pocketHistory").innerHTML = items.length
      ? items.map((it) => `
          <div class="log-item">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
              <strong>${esc(it.kind)} <span class="muted">${esc(it.dt)}</span></strong>
              <span class="badge ${it.synced ? "synced" : "pending"}">${it.synced ? "v PC" : "čeká"}</span>
            </div>
            <div class="muted" style="margin-top:3px;">${esc(it.txt)}</div>
          </div>`).join("")
      : `<div class="muted">Zatím tu nejsou žádné záznamy.</div>`;
  }

  function toBase64Url(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = "";
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function normalizePcUrl(raw) {
    let u = String(raw || "").trim().replace(/\s+/g, "").replace(/\/+$/, "");
    if (!u) return "";
    if (!/^https?:\/\//i.test(u)) u = "http://" + u;
    // Tailscale IP:8765 runs local HTTP (not HTTPS) – fix accidental https:// typo automatically
    u = u.replace(/^https:\/\/(100\.\d+\.\d+\.\d+|127\.0\.0\.1|192\.168\.\d+\.\d+)/i, "http://$1");
    if (/^http:\/\/\d+\.\d+\.\d+\.\d+$/i.test(u)) u += ":8765";
    return u;
  }

  function triggerSyncToPc() {
    const base = normalizePcUrl($("pcUrlInput").value || store.pcUrl || "");
    if (!base) {
      toast("Vyplň nejdřív adresu tvého PC přes Tailscale (např. http://100.x.y.z:8765).");
      return;
    }
    $("pcUrlInput").value = base;
    store.pcUrl = base;
    saveStore();
    const p = pendingData();
    const total = p.checkins.length + p.somatics.length + p.cryology.length + p.story_ideas.length;
    if (!total) {
      toast("Všechno už je odeslané (0 čekajících záznamů).");
      return;
    }
    const payload = {
      return_url: window.location.href.split("#")[0],
      checkins: p.checkins.map(({ synced, ...rest }) => rest),
      somatics: p.somatics.map(({ synced, ...rest }) => rest),
      cryology: p.cryology.map(({ synced, ...rest }) => rest),
      story_ideas: p.story_ideas.map(({ synced, ...rest }) => rest),
    };
    const encoded = toBase64Url(payload);
    // Open local PC Spill the T over Tailscale – clean navigation works in iOS Safari even from HTTPS PWA
    const targetUrl = `${base}/#pocket-sync=${encodeURIComponent(encoded)}`;
    window.location.assign(targetUrl);
  }

  $("btnSyncToPc").addEventListener("click", triggerSyncToPc);
  $("btnBannerSync").addEventListener("click", triggerSyncToPc);

  // Immediately DELETE synced entries from phone so phone storage stays tiny & clean
  $("btnMarkSynced").addEventListener("click", () => {
    store.checkins = [];
    store.somatics = [];
    store.cryology = [];
    store.storyIdeas = [];
    saveStore();
    toast("🧹 Mobil vyčištěn – paměť je zase úplně prázdná!");
  });

  // Built-in Safe Place Anchor (no sensitive/identifying personal data)
  const DEFAULT_ANCHOR = {
    title: "Večer po kolaudaci – kotva hrdosti & bezpečí",
    video_id: "Pa-sydsLDlg",
    video_start: 540,
    steps: [
      {
        title: "1/5 · Ticho ve vlastním obýváku",
        body: "Zavři oči a usaď se do svého zrekonstruovaného obýváku. Kolaudace právě skončila, všichni odešli a v bytě zůstalo tvé vlastní útulné ticho. Nikdo po tobě nic nechce.",
        dur: 20,
      },
      {
        title: "2/5 · Západ slunce & Aperol Spritz",
        body: "Za oknem pomalu zapadá slunce a barví pokoj teplým světlem. V ruce cítíš chladnou skleničku s dobrým drinkem. Jsi na dobrém místě – přesně tam, kde máš být.",
        dur: 20,
      },
      {
        title: "3/5 · Vysněná Sony TV & splněný dětský slib",
        body: "Před tebou svítí tvoje televize Sony – ta, kterou sis jako malá slíbila, že si jednou koupíš. A teď je tady, skutečná a tvoje. Díváš se na to, co jsi sama vybudovala.",
        dur: 20,
      },
      {
        title: "4/5 · Kelly & Nelly – Dilemma (9:00)",
        body: "Na obrazovce zpívá Kelly tvou oblíbenou „Dilemma“ – sálá z ní ohromná radost a spokojenost, a k tomu se přidává vzpomínka na Kelly i Nellyho naživo. Všimni si, jestli se ti koutky rtů samy zvedají do úsměvu.",
        dur: 22,
      },
      {
        title: "5/5 · Hrdost & konečně se můžu zastavit",
        body: "Zhluboka se nadechni a nech v těle rozlít tichý, pevný fakt: koupila jsi byt, zrekonstruovala ho, zařídila si to útulně, máš dobrou práci – zvládla jsi to SAMA. Teď se konečně můžeš zastavit a vydechnout.",
        dur: 24,
      },
    ],
  };

  function getActiveAnchor() {
    return store.personalAnchor && Array.isArray(store.personalAnchor.steps) && store.personalAnchor.steps.length
      ? store.personalAnchor
      : DEFAULT_ANCHOR;
  }

  let pkAnchorTimer = null, pkAnchorRun = false, pkAnchorIdx = 0;
  function stopPocketAnchor() {
    clearInterval(pkAnchorTimer); pkAnchorTimer = null; pkAnchorRun = false;
    $("btnPocketAnchorGuide").textContent = "✨ Spustit imaginaci";
    $("btnPocketAnchorNext").classList.add("hidden");
    $("pocketAnchorBar").style.width = "0%";
  }
  function renderPersonalAnchor() {
    const a = getActiveAnchor();
    $("pocketAnchorEmpty").classList.add("hidden");
    $("pocketAnchorContent").classList.remove("hidden");
    $("btnPocketAnchorGuide").classList.remove("hidden");
    $("pocketAnchorTitle").textContent = `🌅 ${a.title || "Moje osobní kotva"}`;
    $("pocketAnchorStepTitle").textContent = "Klikni na Spustit imaginaci (5 kroků)";
    $("pocketAnchorStepBody").textContent = a.steps[0].body || "";
    if (a.video_id) {
      const start = Number(a.video_start || 0);
      $("pocketAnchorVideoWrap").classList.remove("hidden");
      $("pocketAnchorYtLink").href = `https://www.youtube.com/watch?v=${encodeURIComponent(a.video_id)}&t=${start}s`;
      $("pocketAnchorFrame").src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(a.video_id)}?start=${start}&rel=0`;
    }
  }
  function showPocketAnchorStep(idx) {
    const a = getActiveAnchor();
    if (!pkAnchorRun || !a || !a.steps) return;
    if (idx >= a.steps.length) {
      stopPocketAnchor();
      $("pocketAnchorStepTitle").textContent = "🌅 Ukotveno – v bezpečí a hrdosti";
      $("pocketAnchorStepBody").textContent = "Zůstaň ještě chvilku s tím úsměvem a pocitem, že se konečně můžeš zastavit.";
      SomaticAudio.playChime(528, 0.06, 0.9);
      return;
    }
    pkAnchorIdx = idx;
    const st = a.steps[idx];
    $("pocketAnchorStepTitle").textContent = st.title || "";
    $("pocketAnchorStepBody").textContent = st.body || "";
    SomaticAudio.playChime(360 + idx * 28, 0.05, 0.55);
    let el = 0, dur = Number(st.dur || 20);
    clearInterval(pkAnchorTimer);
    pkAnchorTimer = setInterval(() => {
      el += 0.25;
      $("pocketAnchorBar").style.width = `${Math.min(100, (el / dur) * 100)}%`;
      if (el >= dur) { clearInterval(pkAnchorTimer); showPocketAnchorStep(idx + 1); }
    }, 250);
  }
  $("btnPocketAnchorGuide").addEventListener("click", () => {
    if (pkAnchorRun) { stopPocketAnchor(); return; }
    pkAnchorRun = true;
    $("btnPocketAnchorGuide").textContent = "Zastavit";
    $("btnPocketAnchorNext").classList.remove("hidden");
    showPocketAnchorStep(0);
  });
  $("btnPocketAnchorNext").addEventListener("click", () => {
    if (!pkAnchorRun) return;
    clearInterval(pkAnchorTimer);
    showPocketAnchorStep(pkAnchorIdx + 1);
  });
  $("btnPocketAnchorPlay").addEventListener("click", () => {
    const a = getActiveAnchor();
    if (!a || !a.video_id) return;
    const start = Number(a.video_start || 0);
    $("pocketAnchorFrame").src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(a.video_id)}?start=${start}&autoplay=1&rel=0`;
  });

  // Handle return from PC after successful sync (#pocket-done=...) -> delete synced entries from iPhone & store private anchor!
  function handlePcReturnHash() {
    const h = window.location.hash || "";
    if (!h.startsWith("#pocket-done=")) return;
    try {
      const b64 = decodeURIComponent(h.slice("#pocket-done=".length));
      const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/"));
      const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      const data = JSON.parse(new TextDecoder("utf-8").decode(bytes));
      const cleared = new Set(data.cleared_ids || []);
      if (cleared.size > 0) {
        store.checkins = store.checkins.filter((x) => !cleared.has(x.pocket_id));
        store.somatics = store.somatics.filter((x) => !cleared.has(x.pocket_id));
        store.cryology = store.cryology.filter((x) => !cleared.has(x.pocket_id));
        store.storyIdeas = (store.storyIdeas || []).filter((x) => !cleared.has(x.pocket_id));
      }
      if (data.anchor && data.anchor.steps) {
        store.personalAnchor = data.anchor;
      }
      saveStore();
      renderPersonalAnchor();
      history.replaceState(null, "", window.location.pathname + window.location.search);
      toast("🧹 Synchronizováno do PC a odeslané záznamy promazány z mobilu!");
    } catch (_) {}
  }

  $("btnExportJson").addEventListener("click", () => {
    const p = pendingData();
    const blob = new Blob([JSON.stringify(p, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.download = `spill_pocket_${new Date().toISOString().slice(0, 10)}.json`;
    a.href = URL.createObjectURL(blob);
    a.click();
    toast("📦 Záloha stažena.");
  });

  if ($("btnRefreshApp")) {
    $("btnRefreshApp").addEventListener("click", async () => {
      try {
        if ("caches" in window) {
          const ks = await caches.keys();
          await Promise.all(ks.map((k) => caches.delete(k)));
        }
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.update()));
        }
      } catch (_) {}
      window.location.reload(true);
    });
  }

  // Init
  handlePcReturnHash();
  renderPersonalAnchor();
  renderWheel();
  initCheckinChips();
  updateSyncUI();
})();

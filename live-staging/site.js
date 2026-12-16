// podcatcher.fm homepage. Motion with GSAP + ScrollTrigger (self-hosted); everything still works without it.
(() => {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // captions on hero videos that carry them (data-caps): word-timed, grouped into short lines, drawn while it plays
  $$(".capf").forEach((box) => {
    const v = $("video", box), line = $(".line", box); let groups = [], words = [], cur = -1;
    fetch(box.dataset.caps).then((r) => r.json()).then((j) => {
      words = j.words || j; let g = null;
      words.forEach((x, i) => {
        const gap = g ? x.t - words[i - 1].e : 0, len = g ? g.text.length + x.w.length : 0;
        if (!g || gap > 0.45 || len > 18 || /[.?!,]$/.test(words[i - 1].w)) { g = { i0: i, i1: i, t: x.t, text: x.w }; groups.push(g); }
        else { g.i1 = i; g.text += " " + x.w; }
      });
      groups.forEach((g, k) => g.end = k < groups.length - 1 ? groups[k + 1].t : words[g.i1].e + 0.6);
      const tick = () => {
        const t = v.currentTime, k = groups.findIndex((g) => t >= g.t - 0.05 && t < g.end);
        if (k !== cur) { cur = k; const g = groups[k];
          line.innerHTML = g ? words.slice(g.i0, g.i1 + 1).map((x, n) => '<w data-i="' + (g.i0 + n) + '">' + x.w.replace(/[<>&"]/g, "") + "</w>").join(" ") : ""; }
        $$("w", line).forEach((el) => el.classList.toggle("seen", t >= words[+el.dataset.i].t - 0.03));
        if (!v.paused) requestAnimationFrame(tick);
      };
      v.addEventListener("play", () => requestAnimationFrame(tick));
      if (!v.paused) requestAnimationFrame(tick);
    }).catch(() => {});
  });

  // nav turns solid once you scroll
  const nav = $(".nav"); const onScroll = () => nav.classList.toggle("scrolled", scrollY > 8);
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  // phones that refuse autoplay (iPhone Low Power Mode, data saver): every clip that was turned away starts on the
  // visitor's first touch anywhere (a scroll counts), so nobody is left looking at a still frame
  const wake = new Set(), wakeAll = () => { wake.forEach((x) => x.play().catch(() => {})); wake.clear(); };
  ["touchstart", "pointerdown", "keydown"].forEach((t) => addEventListener(t, wakeAll, { passive: true }));
  window.__pcWake = wake;
  // videos: play only while on screen; one with sound at a time
  const vio = new IntersectionObserver((es) => es.forEach((e) => {
    const v = e.target; if (e.isIntersecting && (!still || v.dataset.user)) v.play().catch(() => wake.add(v)); else { v.pause(); wake.delete(v); }
  }), { threshold: 0.25 });
  $$("video[data-auto]").forEach((v) => { v.muted = true; vio.observe(v); });
  $$(".snd").forEach((b) => b.addEventListener("click", () => {
    if (b.closest(".demo")) return;                           // the try-it demo has its own sound handling
    document.dispatchEvent(new Event("pc:othersound"));       // another clip takes the sound: the demo (and its music) steps back
    const v = b.parentElement.querySelector("video"), on = v.muted;
    $$(".snd").forEach((x) => { x.setAttribute("aria-pressed", "false"); x.textContent = "Sound"; x.parentElement.querySelector("video").muted = true; });
    if (on) { v.muted = false; v.dataset.user = "1"; v.currentTime = 0; b.setAttribute("aria-pressed", "true"); b.textContent = "Mute";
      const r = v.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) v.play().catch(() => {}); }   // never start a clip that isn't on screen
  }));

  // the window works like the app: tabs, title suggestions, approve all
  $$(".tabs button").forEach((t) => t.addEventListener("click", () => {
    $$(".tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === t)));
    $$(".win .pane").forEach((p) => p.hidden = p.dataset.pane !== t.dataset.pane);
  }));
  $$(".sugg button").forEach((b) => b.addEventListener("click", () => {
    const inp = $("#title-inp"), old = inp.textContent; inp.textContent = b.textContent; b.textContent = old;
    inp.classList.add("flash"); setTimeout(() => inp.classList.remove("flash"), 500);
  }));
  const ap = $(".approve");
  if (ap) ap.addEventListener("click", () => {
    if (ap.classList.contains("done")) return;
    ap.classList.add("done"); ap.textContent = "Approved · 5 posts scheduled";
    $$(".tile .cap span[data-s]").forEach((s, i) => setTimeout(() => { s.textContent = s.dataset.s; s.classList.add("sched"); }, still ? 0 : 120 * i));
  });

  // live captions: real word timings (large-v3, edges checked on the waveform), any style, switchable while it plays.
  // With a preview server configured, visitors can paste their own YouTube link and see THEIR show in every style.
  const demo = $(".demo");
  if (demo) {
    const v = $("video", demo), line = $(".line", demo), badge = $(".badge", demo);
    let words = [], groups = [], cur = -2, styleName = "Minimal", emph = {};
    const STOP = new Set("the a an and or but so of to in on at for with from by as is are was were be been being it its it's this that these those there their they them then than i i'm i've you you're your we we're our he she his her him me my do does did doing have has had having not no yes just really very like about into out up down over more most some any all can could would should will what when where which who how why because if also get got go going know think thing things kind sort well yeah okay oh um uh actually basically".split());
    const POWER = new Set("huge massive never always every everything nothing everyone nobody free money million millions billion thousand best worst biggest secret mistake mistakes fear love hate crazy insane wrong right truth lie lies problem problems fail failure win winning lost lose broke rich dead death kill killed war power control change changed forever impossible first last only number growth".split());
    const hzPick = (w) => {
      emph = {}; let lastG = -9, n = 0;
      groups.forEach((g, gi) => {
        let best = -1, score = 0;
        for (let i = g.i0; i <= g.i1; i++) {
          const raw = w[i].w, t = raw.toLowerCase().replace(/[^a-z0-9'$%]/g, "");
          let s = 0;
          // names and brands mid-sentence count; plain long words only when they're really long
          const proper = i > g.i0 && /^[A-Z][a-z]/.test(raw) && !/^I('|$)/.test(raw);
          if (/[0-9$%]/.test(t) || POWER.has(t)) s = 3; else if (STOP.has(t)) s = 0; else if (proper) s = 2; else if (t.length >= 9) s = 1;
          if (s > score) { score = s; best = i; }
        }
        // power words and numbers always land; plain long words only every few lines, so colour means something
        if (best >= 0 && (score >= 2 || gi - lastG >= 3)) { emph[best] = n++ % 2 ? "hg" : "hy"; lastG = gi; }
      });
    };
    let clock = () => v.currentTime, live = null, shotsNow = null;      // live = { player, start, length } while YouTube plays
    const setWords = (w) => {
      const hz = demo.dataset.s === "hormozi", maxLen = hz ? 13 : 18, maxN = hz ? 3 : 99;
      words = w; groups = []; cur = -2; let g = null;
      w.forEach((x, i) => {
        const gap = g ? x.t - w[i - 1].e : 0, len = g ? g.text.length + x.w.length : 0;
        if (!g || gap > 0.45 || len > maxLen || i - g.i0 >= maxN || /[.?!,]$/.test(w[i - 1].w)) { g = { i0: i, i1: i, t: x.t, text: x.w }; groups.push(g); }
        else { g.i1 = i; g.text += " " + x.w; }
      });
      groups.forEach((g, k) => g.end = k < groups.length - 1 ? groups[k + 1].t : words[g.i1].e + 0.6);
      if (hz) hzPick(w); else emph = {};
    };
    // the example clip: one of a few real shows, picked at random on every load, each with its own default caption
    // style. ?demo=<id> forces one (for reviewing them). The style and track a visitor picks carry over to their own clip.
    const DEMOS = [
      { id: "robbins", name: "Mel Robbins", s: "mini" },
      { id: "cuban", name: "Mark Cuban", s: "hormozi" },
      { id: "williamson", name: "Chris Williamson", s: "edit" },
      { id: "mcconaughey", name: "Matthew McConaughey", s: "diff" },
      { id: "oshea", name: "O'Shea Jackson Jr.", s: "karaoke" },
    ];
    const want = new URLSearchParams(location.search).get("demo");
    const demoNow = DEMOS.find((d) => d.id === want) || DEMOS[Math.floor(Math.random() * DEMOS.length)];
    const setStyle = (st) => {
      const b = $(".seg:not(.tracks) button[data-s='" + st + "']"); if (!b) return;
      $$(".seg:not(.tracks) button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      demo.dataset.s = st; styleName = b.dataset.label; badge.textContent = styleName;
    };
    const loadDemo = (d, play) => {
      demo.dataset.demo = d.id; v.poster = "/media/demos/" + d.id + ".jpg"; v.src = "https://preview.podcatcher.fm/site-media/media/demos/" + d.id + ".mp4";
      v.setAttribute("aria-label", d.name + ", captioned live in the selected style");
      if (play) { v.load(); v.play().catch(() => {}); }
      fetch("/media/demos/" + d.id + ".json").then((r) => r.json()).then((j) => { setWords(j.words || j); shotsNow = j.shots && j.shots.length ? j.shots : null; });
    };
    setStyle(demoNow.s);
    loadDemo(demoNow);
    const clean = (s) => s.replace(/[<>&"]/g, "");
    const draw = (k) => {
      cur = k; const g = groups[k];
      if (!g) { line.innerHTML = ""; return; }
      const ws = words.slice(g.i0, g.i1 + 1); let key = 0;
      ws.forEach((x, n) => { if (x.w.replace(/[^A-Za-z0-9]/g, "").length > ws[key].w.replace(/[^A-Za-z0-9]/g, "").length) key = n; });
      const inner = ws.map((x, n) => { const c = [n === key ? "k" : "", emph[g.i0 + n] || ""].join(" ").trim();
        return `<w data-i="${g.i0 + n}"${c ? ` class="${c}"` : ""}>${clean(x.w)}</w>`; }).join(" ");
      line.innerHTML = inner;
    };
    const tick = () => {
      if (groups.length) {
        const t = clock(), k = groups.findIndex((g) => t >= g.t - 0.05 && t < g.end);
        if (k !== cur) draw(k);
        $$("w", line).forEach((el) => { const x = words[+el.dataset.i]; if (!x) return; const on = t >= x.t - 0.03; el.classList.toggle("seen", on); el.classList.toggle("on", on && t < x.e + 0.06); });
      }
      if (live && live.ready && clock() > live.length) live.player.seekTo(live.start, true);   // loop the window
      if (live && live.ready && live.track && !live.reveal && !live.dip) {      // follow whoever is on camera
        const t = clock() + 0.15;                                 // the dip starts a beat before the cut
        let e = null; for (const k of live.track) { if (k.t <= t) e = k; else break; }
        if (e && (live.wide || Math.abs(e.x - live.x) > 0.02)) followTo(e.x);
      }

      { // split-screen shots: captions sit on the seam between the two people
        const plan = live ? null : shotsNow, t = clock();
        const seg = plan && plan.find((p) => t >= p.a && t < p.b);
        demo.classList.toggle("seam", !!(seg && seg.mode === "split"));
      }
      if (mg) {
        const t = clock(), speaking = words.some((x) => t >= x.t - 0.08 && t < x.e + 0.2);
        const target = (musicOn ? musicVol : 0) * (speaking ? 0.3 : 1);
        if (Math.abs(target - lastGain) > 0.005) { mg.gain.setTargetAtTime(target, actx.currentTime, speaking ? 0.06 : 0.25); lastGain = target; }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    // taste signal: the choices a visitor makes on their own show go back to the engine's notes
    let jobId = null;
    const tell = (kind, value) => { const id = jobId || (demo.dataset.demo ? "demo:" + demo.dataset.demo : ""); if (!id) return; const api = (window.__previewApi || "");
      if (api) fetch(api + "/api/event", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ job: id, kind, value }) }).catch(() => {}); };
    // MUSIC: a bed under the clip, any track, its own volume, ducked under the voice using the word timings
    // The song is downloaded whole and decoded into memory, then looped from there: never streamed. iPhones glitch a
    // streamed song routed through Web Audio (it sticks on a one-second loop whenever the stream stutters), and a
    // song held in memory can't stutter. Same controls as an <audio> element: src, currentTime, play(), pause().
    const music = (() => {
      const cache = new Map(); let url = "", node = null, buf = null, at = 0, t0 = 0, playing = false, tok = 0;
      const abs = (u) => new URL(u, location.href).href;
      const load = (u) => { let pr = cache.get(u);
        if (!pr) { pr = fetch(u).then((r) => r.arrayBuffer()).then((a) => new Promise((res, rej) => actx.decodeAudioData(a, res, rej)));
                   pr.catch(() => cache.delete(u)); cache.set(u, pr); }
        return pr; };
      const stopNode = () => { if (node) { try { node.stop(); } catch (_) {} node.disconnect(); node = null; } };
      const m = {
        get src() { return url; },
        set src(u) { u = abs(u); if (u === url) return; const was = playing; m.pause(); url = u; at = 0; if (was) m.play(); },
        get currentTime() { return playing && buf && node ? (at + actx.currentTime - t0) % buf.duration : at; },
        set currentTime(s) { const was = playing; m.pause(); at = s; if (was) m.play(); },
        warm(u) { if (actx && u) load(abs(u)).catch(() => {}); },
        play() {
          if (!url || !actx || playing) return Promise.resolve();
          playing = true; const my = ++tok, u = url;
          return load(u).then((b) => { if (my !== tok || !playing || u !== url) return;
            buf = b; stopNode(); node = actx.createBufferSource(); node.buffer = b; node.loop = true; node.connect(mg);
            t0 = actx.currentTime; node.start(0, at % b.duration); });
        },
        pause() { if (!playing) return; if (node && buf) at = (at + actx.currentTime - t0) % buf.duration; playing = false; tok++; stopNode(); },
      };
      return m;
    })();
    let actx = null, mg = null, musicOn = true, musicVol = 0.6, lastGain = -1;     // music is ON by default
    const rail = $(".rail"), sw = $(".mix .switch");
    // a fresh, random order of every track on every load
    const cards = $$(".rail .tcard");
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    cards.forEach((c, i) => { rail.appendChild(c); c.setAttribute("aria-selected", String(i === 0)); });
    const selected = () => $(".rail .tcard[aria-selected=true]");
    const audible = () => (live && live.ready ? !live.player.isMuted() : !v.muted);
    const ensureAudio = () => {
      if (!actx) { actx = new (window.AudioContext || window.webkitAudioContext)(); mg = actx.createGain(); mg.gain.value = 0;
                   mg.connect(actx.destination); }
      actx.resume(); const sel = selected(); if (sel) music.warm(sel.dataset.src);   // the song is in memory before it's needed
    };
    const syncMusic = () => {                       // music plays only while it's switched on AND the clip has sound
      // music follows the visitor's own choices only (music switch, Sound/Mute, on screen): never a swap, a reload,
      // a buffering pause or a muted YouTube player. Swapping clips must sound like nothing happened.
      const want = musicOn && wantSound && unlocked && inView && !document.hidden && selected();
      if (want) { ensureAudio(); const src = selected().dataset.src;
                  if (!music.src.endsWith(src)) { music.src = src; music.currentTime = 0; }
                  music.play().catch(() => {}); lastGain = -1; }
      else music.pause();
    };
    // iPhones silence Web Audio (the music bed) when the ring switch is on, but not the video: ask for playback audio instead
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (_) {}
    const sndBtn = $(".snd", demo);
    const label = (on) => { sndBtn.setAttribute("aria-pressed", String(on)); sndBtn.textContent = on ? "Mute" : (unlocked ? "Sound" : "Tap for sound");
                            sndBtn.classList.toggle("nudge", !on && !unlocked); };
    let wantSound = true, unlocked = false, inView = false;       // sound is ON by default; browsers only allow it after a first tap
    setTimeout(() => label(!v.muted), 0);
    const muteOthers = () => $$("video").forEach((o) => { if (o !== v && !o.muted) { o.muted = true; const ob = o.parentElement.querySelector(".snd"); if (ob) { ob.setAttribute("aria-pressed", "false"); ob.textContent = "Sound"; } } });
    const voiceOn = () => { muteOthers();
                            if (live) { if (live.ready) { live.player.unMute(); label(true); } return; }   // their clip is showing: never wake the example
                            // pause, unmute, play: the browser either allows sound or rejects play(); never a frozen frame
                            const wasPlaying = !v.paused; v.pause(); v.muted = false; label(true);
                            v.play().then(() => syncMusic()).catch(() => { v.muted = true; label(false); if (wasPlaying || inView) v.play().catch(() => {}); syncMusic(); }); };
    const voiceOff = () => { if (live && live.ready) live.player.mute(); else v.muted = true; label(false); };
    // outside a tap some browsers pause a video that gets unmuted: fall back to muted playback rather than a frozen clip
    const tryVoice = () => voiceOn();
    const setSwitch = (on) => { musicOn = on; sw.setAttribute("aria-checked", String(on)); demo.closest("section").classList.toggle("music-off", !on); syncMusic(); };
    sw.addEventListener("click", () => { ensureAudio(); const on = !musicOn; if (on && !audible()) { wantSound = true; voiceOn(); } setSwitch(on); });
    cards.forEach((b) => b.addEventListener("click", () => {
      cards.forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      b.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "nearest", inline: "nearest" });
      ensureAudio(); music.src = b.dataset.src; music.currentTime = 0;
      tell("track", (b.querySelector("b") || b).textContent);
      wantSound = true; voiceOn(); setSwitch(true);   // picking a track means "play it": sound on, music on
    }));
    // arrows for mouse users; trackpads and touch just swipe the rail sideways
    $$(".rail-nav").forEach((n) => n.addEventListener("click", () => rail.scrollBy({ left: (n.classList.contains("next") ? 1 : -1) * rail.clientWidth * 0.8, behavior: still ? "auto" : "smooth" })));
    // edge fades only while it's moving or there's more off-screen on that side; at rest at either end the card shows clean
    let restT;
    const navState = () => {
      const atStart = rail.scrollLeft < 4, atEnd = rail.scrollLeft > rail.scrollWidth - rail.clientWidth - 4;
      $(".rail-nav.prev").disabled = atStart; $(".rail-nav.next").disabled = atEnd;
      rail.classList.toggle("fade-l", !atStart); rail.classList.toggle("fade-r", !atEnd);
      rail.classList.add("moving"); clearTimeout(restT); restT = setTimeout(() => rail.classList.remove("moving"), 220);
    };
    rail.addEventListener("scroll", navState, { passive: true }); navState(); rail.classList.remove("moving");
    $("#vol-music")?.addEventListener("input", (e) => { musicVol = e.target.value / 100; lastGain = -1; });
    $("#vol-voice")?.addEventListener("input", (e) => { const n = +e.target.value; v.volume = n / 100; if (live && live.ready) live.player.setVolume(n); });
    // the clip's Sound button mutes the music too; music stops when the demo scrolls away
    sndBtn.addEventListener("click", () => {
      if (live && live.ready) return;                         // live mode: handled below with YouTube's player
      ensureAudio(); unlocked = true;
      if (v.muted) { wantSound = true; voiceOn(); } else { wantSound = false; voiceOff(); }
      syncMusic();
    });
    // the music follows the picture: it stops while the clip is paused or buffering and comes back when it moves
    v.addEventListener("playing", () => syncMusic());
    // another clip on the page took the sound: the demo goes quiet and its music stops
    document.addEventListener("pc:othersound", () => { wantSound = false; voiceOff(); syncMusic(); });
    // the first tap or key press anywhere unlocks audio; if the demo is on screen, its sound comes on by itself
    const unlock = (e) => {
      if (unlocked) return; unlocked = true; ensureAudio(); label(audible());
      if (e.target.closest && e.target.closest(".snd")) return;     // a tap on a Sound button decides for itself
      if (wantSound && inView && !audible()) { voiceOn(); syncMusic(); }
    };
    ["pointerdown", "keydown", "touchstart"].forEach((ev) => addEventListener(ev, unlock, { capture: true, passive: true }));
    new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) music.pause(); else syncMusic(); }), { threshold: 0.3 }).observe(demo);

    // LIVE: YouTube's own player, untouched and unobstructed, inside the 9:16 frame over a blurred thumbnail.
    // Our captions sit in the space below it. It plays within seconds of pasting; the framed clip replaces it later.
    let ytApi;
    const loadYT = () => ytApi || (ytApi = new Promise((res) => {
      window.onYouTubeIframeAPIReady = () => res(window.YT);
      const sc = document.createElement("script"); sc.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(sc);
    }));
    const stopLive = () => {
      if (!live) return;
      try { live.player.destroy(); } catch (_) {}
      $(".live", demo)?.remove(); demo.classList.remove("live", "wide"); live = null; clock = () => v.currentTime;
    };
    // Following the speaker in YouTube's player: the crop only ever moves inside a quick dip to black that straddles
    // the camera cut, so no frame plays in the wrong crop (the stray-frame rule) and to the eye it reads as the cut.
    const followTo = (x) => {
      const f = $(".live .frame16", demo); if (!f || !live) return;
      live.dip = true; f.style.transition = "opacity 70ms ease-in"; f.style.opacity = "0";
      setTimeout(() => {
        if (!live) return; live.x = x; live.wide = false; live.place && live.place();
        f.style.transition = "opacity 150ms ease-out"; f.style.opacity = "";
        setTimeout(() => { if (live) live.dip = false; f.style.transition = ""; }, 170);
      }, 250);
    };
    const wideOn = () => {
      const f = $(".live .frame16", demo); if (!f || !live || live.wide) return;
      if (live.reveal) { live.wide = true; live.place && live.place(); return; }      // not on screen yet: just set it
      live.dip = true; f.style.transition = "opacity 120ms ease-in"; f.style.opacity = "0";
      setTimeout(() => {
        if (!live) return; live.wide = true; live.place && live.place();
        f.style.transition = "opacity 200ms ease-out"; f.style.opacity = "";
        setTimeout(() => { if (live) live.dip = false; f.style.transition = ""; }, 220);
      }, 140);
    };
    // WARM PLAYER: YouTube's player boots invisibly in the background before anyone pastes, so a pasted link just
    // loads into it and plays in a fraction of a second. There's no player to create at paste time.
    const PV = { autoplay: 0, mute: 1, cc_load_policy: 0, controls: 0, rel: 0, playsinline: 1, iv_load_policy: 3, disablekb: 1, fs: 0, origin: location.origin };
    const SHELL = `<div class="poster16" style="opacity:0"><i class="pb"></i><i class="pf"></i></div><div class="frame16" style="opacity:0"><div class="ytp"></div></div>`;
    let warm = null;
    const revealNow = (fade) => {            // the thumbnail is removed only once the footage has fully faded in over it
      if (!live) return; const mine = live; live.reveal = false;
      const b = $(".live .frame16", demo); if (b) b.style.opacity = "";
      setTimeout(() => { if (live === mine) { live.revealed = true; live.place && live.place(); } }, fade || 0);
    };
    const onYTState = (e) => {
      if (!live || live.player !== e.target) return;
      if (e.data === 1 && !live.played) {                     // really playing: the tap-to-play fallback is no longer needed
        live.played = true; demo.classList.remove("tapplay");
        const fr = $(".live .frame16 iframe", demo); if (fr) fr.style.pointerEvents = "";
      }
      // reveal only once the chosen moment is really playing (a warm player may play a beat from 0 before its seek lands)
      if (e.data === 1 && live.reveal && (live.start == null || e.target.getCurrentTime() >= live.start - 1.5)) {
        setTimeout(() => { if (live) { const b = $(".live .frame16", demo); if (b) b.style.transition = "opacity 140ms ease-out"; revealNow(170);
          setTimeout(() => { if (b) b.style.transition = ""; }, 160); } }, 40);
      }
      // YouTube re-applies the viewer's own caption setting whenever playback starts: switch it off every time
      if (e.data === 1) { try { e.target.unloadModule("captions"); e.target.unloadModule("cc"); e.target.setOption("captions", "track", {}); } catch (_) {} }
    };
    const warmUp = async () => {
      if (warm) return;
      const YT = await loadYT();
      if (warm) return;
      const box = document.createElement("div"); box.className = "warm";
      Object.assign(box.style, { position: "absolute", inset: "0", overflow: "hidden", zIndex: "0", visibility: "hidden", pointerEvents: "none" });
      box.innerHTML = SHELL;
      demo.appendChild(box);
      const ch = demo.clientHeight || 640;
      Object.assign($(".frame16", box).style, { position: "absolute", left: "0px", top: "0px", width: ch * 16 / 9 + "px", height: ch + "px", overflow: "hidden" });
      const w = { box, ready: false };
      w.player = new YT.Player($(".ytp", box), { width: "100%", height: "100%", playerVars: PV,
        events: { onReady: () => { w.ready = true; }, onStateChange: onYTState } });
      warm = w;
    };
    const startClock = () => {
      let rawT = -1, rawAt = 0;
      clock = () => { if (!live || !live.ready) return 0;
        const raw = live.player.getCurrentTime(), now = performance.now();
        if (raw !== rawT) { rawT = raw; rawAt = now; return raw - live.start; }
        return raw - live.start + (live.player.getPlayerState() === 1 ? Math.min(0.5, (now - rawAt) / 1000) : 0); };
    };
    const soundTo = (p) => { const vv = $("#vol-voice"); if (vv) p.setVolume(+vv.value);
      if (wantSound && unlocked) p.unMute(); else p.mute(); label(wantSound && unlocked);
      try { p.unloadModule("captions"); p.unloadModule("cc"); } catch (_) {} };
    const midOf = (d) => (d > 240 ? Math.min(Math.max(d * 0.45, 180), d * 0.9 - 60) : Math.max(0, (d - 45) / 2));   // the server's own rule
    const startLive = async (L) => {
      // The old picture (their previous link, or the example) holds exactly as it is until the new link has something
      // to show, then crossfades into it: nothing old flashes back, and there's no black gap.
      const oldBox = live ? $(".live", demo) : null, oldPlayer = live && live.player;
      if (oldBox) {
        try { oldPlayer.mute(); } catch (_) {}
        oldBox.classList.remove("live");
        Object.assign(oldBox.style, { position: "absolute", inset: "0", zIndex: "0", overflow: "hidden", background: "#000" });
        const of = oldBox.querySelector(".frame16"); if (of) of.style.position = "absolute";
        const oi = oldBox.querySelector("iframe"); if (oi) { oi.id = ""; Object.assign(oi.style, { position: "absolute", inset: "0", width: "100%", height: "100%", border: "0" }); }
        live = null;
      } else stopLive();
      let retired = false;
      const retire = () => { if (retired) return; retired = true; if (oldBox) { try { oldPlayer.destroy(); } catch (_) {} oldBox.remove(); } };
      // a warm player is adopted where it sits (moving an iframe in the page would reload it); otherwise a new shell
      const w = warm && warm.ready ? warm : null;
      let box;
      if (w) { warm = null; box = w.box; box.className = "live"; Object.assign(box.style, { visibility: "", pointerEvents: "", zIndex: "", background: "transparent" }); }
      else { box = document.createElement("div"); box.className = "live"; box.style.background = "transparent"; box.innerHTML = SHELL; demo.appendChild(box); }
      { const p = $(".poster16", box), th = (q) => `https://i.ytimg.com/vi/${L.vid}/${q}.jpg`;
        Object.assign(p.style, { position: "absolute", inset: "0", overflow: "hidden", transition: "opacity 160ms ease-out", opacity: "0" });
        Object.assign($(".pb", p).style, { position: "absolute", inset: "-8%", backgroundSize: "cover", backgroundPosition: "center", filter: "blur(22px) brightness(0.55)" });
        Object.assign($(".pf", p).style, { position: "absolute", left: "0", width: "100%", backgroundSize: "cover", backgroundPosition: "center" });
        let shown = false, sharp = false;
        const showPoster = (src, isSharp) => {
          if (sharp) return; if (isSharp) sharp = true;
          $(".pb", p).style.backgroundImage = $(".pf", p).style.backgroundImage = `url(${src})`;
          if (shown) return; shown = true; p.style.opacity = "1";
          setTimeout(() => { box.style.background = ""; retire(); }, 170);
        };
        const mq = new Image(); mq.onload = () => showPoster(mq.src, false); mq.src = th("mqdefault");
        const hi = new Image(); hi.onload = () => { if (hi.naturalWidth > 200) showPoster(hi.src, true); }; hi.src = th("maxresdefault");
        setTimeout(() => { if (!shown) { shown = true; box.style.background = ""; retire(); } }, 1500);   // never wait on a slow image
      }
      demo.classList.add("live"); v.pause(); v.muted = true;   // the example never plays under a visitor's own clip
      live = { start: L.start, length: L.length || 45, ready: false, x: L.x ?? 0.5, plan: L.plan || null, server: L.start != null, track: L.track || null, exact: false, dip: false, reveal: true };
      const mine = live;
      // never stay hidden on footage that IS playing; footage that never started stays on the thumbnail (no black box)
      setTimeout(() => { if (live === mine && live.reveal && live.played) revealNow(); }, 6000);
      // phones that refuse to start video by themselves (iPhone Low Power Mode, data saver): after a moment with nothing
      // playing, a touch on the thumbnail goes straight into YouTube's player and starts it. No label; the thumbnail
      // just holds. (A fully invisible frame never receives taps, so it sits at 1% until it plays.)
      setTimeout(() => { if (live === mine && live.ready && !live.played) try { live.player.playVideo(); } catch (_) {} }, 1500);
      setTimeout(() => { if (live === mine && !live.played) { demo.classList.add("tapplay");
        const f = $(".frame16", box), fr = f && $("iframe", f);
        if (fr) fr.style.pointerEvents = "auto"; if (f && live.reveal) f.style.opacity = "0.01"; } }, 3000);
      // full-bleed 9:16: the 16:9 player is sized to the frame's height and slid so the speaker sits centre.
      // The crop only ever moves inside a dip (followTo), never with the picture showing: the stray-frame rule.
      const place = () => {
        const f = $(".frame16", box); if (!f || !live) return;
        const ch = demo.clientHeight, cw = demo.clientWidth, p = $(".poster16", box);
        // sized to the video's real shape (2.37:1 films too), so YouTube never adds black bars inside the frame
        const W = ch * (live.ar || 16 / 9), left = Math.max(cw - W, Math.min(0, cw / 2 - live.x * W));
        Object.assign(f.style, { position: "", width: W + "px", height: ch + "px", left: left + "px", top: "0px" });
        if (p) p.style.display = live.revealed ? "none" : "";
        const pf = p && $(".pf", p); if (pf) Object.assign(pf.style, { width: W + "px", height: ch + "px", left: left + "px", top: "0px" });
        // YouTube's title bar and logo: the player is 30% taller than the picture, so YouTube centres the video with
        // empty bands above and below, its title and logo land in those bands, and the bands sit outside the frame.
        f.style.overflow = "hidden";
        const fr = f.querySelector("iframe"); if (fr) Object.assign(fr.style, { position: "absolute", left: "0", width: "100%", height: "130%", top: "-15%" });
      };
      live.place = place;
      place(); addEventListener("resize", place);
      if (w) {
        // warm: the video loads into the already-running player; as soon as YouTube knows its length, jump to the middle
        const p = live.player = w.player;
        soundTo(p);
        // its length comes first (metadata only, no video), so it loads once, straight at the moment it plays from
        // most podcasts run 10+ minutes, so it starts at 5:00 straight away (no round trip for the length first);
        // the server's exact sentence arrives seconds later anyway. A short video gets its real middle once known.
        const guessed = live.start == null; if (guessed) live.start = 300;
        p.loadVideoById({ videoId: L.vid, startSeconds: live.start });
        live.ready = true; place(); startClock(); soundTo(p);   // a tap that came in while loading applies now
        if (guessed) { const t0 = performance.now(); const fix = () => {
          if (live !== mine || live.server) return;
          const d = p.getDuration() || 0;
          if (!d) { if (performance.now() - t0 < 10000) setTimeout(fix, 50); return; }
          if (d < 360) { live.start = midOf(d); live.reveal = !live.revealed; p.seekTo(live.start, true); } };
          fix(); }
        setTimeout(() => warmUp(), 700);   // the next link gets a ready player too
        return;
      }
      const YT = await loadYT();
      live.player = new YT.Player($(".ytp", box), {
        videoId: L.vid, width: "100%", height: "100%",
        playerVars: { ...PV, autoplay: 1, ...(L.start != null ? { start: Math.floor(L.start) } : {}) },
        events: { onReady: (e) => { soundTo(e.target);
                                    if (live.start == null) live.start = midOf(e.target.getDuration() || 0);
                                    e.target.seekTo(live.start, true); e.target.playVideo(); live.ready = true; live.place && live.place(); startClock(); },
                  onStateChange: onYTState },
      });
      warmUp();
    };
    const snd = $(".snd", demo);
    snd.addEventListener("click", () => {
      if (!live) return;
      if (!live.ready || !live.player || !live.player.isMuted) {
        // still loading: remember the tap, it's applied the moment the player is ready (soundTo)
        unlocked = true; wantSound = true; label(true); return;
      }
      const p = live.player, on = p.isMuted();
      if (on) {
        p.unMute(); p.playVideo();
        // YouTube sometimes refuses the first unmute from a tap outside its own frame: check, and try once more
        setTimeout(() => { try { if (live && live.player === p && (p.isMuted() || p.getPlayerState() === 2)) { p.unMute(); p.playVideo(); } } catch (_) {} }, 350);
      } else p.mute();
      wantSound = on;
      snd.setAttribute("aria-pressed", String(on)); snd.textContent = on ? "Mute" : "Sound"; setTimeout(syncMusic, 0);
    });
    // a phone that didn't start the live player by itself starts it on the visitor's next touch anywhere on the page
    // (a scroll, a tap on a style, the Sound button): the touch lets the page tell YouTube's player to play
    const kick = () => { if (!live || !live.ready || live.played) return; const p = live.player;
      try { if (wantSound && unlocked) p.unMute(); p.playVideo(); } catch (_) {} };
    ["touchend", "pointerup", "click", "keydown"].forEach((t) => addEventListener(t, kick, { capture: true, passive: true }));
    let awayLive = false;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        music.pause(); v.pause();
        awayLive = !!(live && live.ready && live.player.getPlayerState && live.player.getPlayerState() === 1);
        if (awayLive) try { live.player.pauseVideo(); } catch (_) {}
      } else {
        if (awayLive && live && live.ready) { const p = live.player; try { p.playVideo(); } catch (_) {}
          // a phone may refuse to resume with sound outside a tap: keep the picture moving, muted, rather than frozen
          setTimeout(() => { try { if (live && live.player === p && p.getPlayerState() !== 1) { p.mute(); label(false); p.playVideo(); } } catch (_) {} }, 700); }
        else if (!live && inView) v.play().catch(() => { if (!v.muted) { v.muted = true; label(false); v.play().catch(() => {}); } });
        awayLive = false; syncMusic();
      }
    });
    new IntersectionObserver((es) => es.forEach((e) => {
      inView = e.isIntersecting;
      if (!inView) return v.pause();
      if (!live) v.play().catch(() => (window.__pcWake ? window.__pcWake.add(v) : addEventListener("touchstart", () => v.play().catch(() => {}), { once: true, passive: true })));   // refused (Low Power Mode): starts on first touch
      if (unlocked && wantSound && !audible()) { tryVoice(); syncMusic(); }
    }), { threshold: 0.3 }).observe(demo);
    $$(".seg:not(.tracks) button").forEach((b) => b.addEventListener("click", () => {
      $$(".seg:not(.tracks) button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      demo.dataset.s = b.dataset.s; styleName = b.dataset.label; badge.textContent = styleName; setWords(words); draw(groups.findIndex((g) => clock() >= g.t - 0.05 && clock() < g.end));
      tell("style", b.dataset.label);
    }));

    // your own show: only switched on when a preview server is configured (?api=… or <meta name="preview-api">)
    const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://localhost:4500" : "";
    const API = (new URLSearchParams(location.search).get("api") || $('meta[name="preview-api"]')?.content || local).replace(/\/$/, "");
    window.__previewApi = window.__previewApi || API;   // so style picks on the example clips get noted too
    const form = $(".yt");
    if (API && form) {
      form.hidden = false;
      const input = $("input", form), btn = $("button", form), status = $(".yt-status", form), reset = $(".yt-reset", form);
      const say = (t, err) => { status.textContent = t; status.classList.toggle("err", !!err); };
      // progress: a ring-colour bar that always moves, so nobody thinks they're in for a five-minute wait.
      // Each server stage owns a slice of the bar; inside a slice it eases toward the end of the slice.
      const bar = $(".yt-progress", form), fill = $(".yt-progress i", form);
      const SLICE = { queued: [0, 8], reading: [8, 22], downloading: [22, 78], hearing: [40, 78], cropping: [78, 96], ready: [100, 100] };
      const QUIPS = ["Finding the good part", "Reading the room", "Skipping the intro", "Hearing every word", "Lining up the cut",
                     "Finding your guest's good side", "Steadying the shot", "Sweetening the captions", "Finessing", "Tightening it up",
                     "Making it look expensive", "Almost there"];
      let pct = 0, stage = "queued", stageT = 0, quipI = 0, raf, quipT;
      const runBar = () => {
        const [lo, hi] = SLICE[stage] || [0, 95], t = (performance.now() - stageT) / 1000;
        const target = lo + (hi - lo) * (1 - Math.exp(-t / 9));        // eases toward the slice end, never stalls dead
        pct = Math.max(pct, target); fill.style.transform = `scaleX(${pct / 100})`;
        if (stage !== "ready") raf = requestAnimationFrame(runBar);
      };
      const setStage = (s) => { if (s !== stage && SLICE[s]) { stage = s; stageT = performance.now(); } };
      const startProgress = () => {
        pct = 0; stage = "queued"; stageT = performance.now(); bar.hidden = false; fill.style.transform = "scaleX(0)";
        cancelAnimationFrame(raf); raf = requestAnimationFrame(runBar);
        quipI = Math.floor(Math.random() * 3); say(QUIPS[quipI] + "…");
        clearInterval(quipT); quipT = setInterval(() => { quipI = (quipI + 1) % QUIPS.length; if (!live) say(QUIPS[quipI] + "…"); }, 1800);
      };
      const endProgress = () => { stage = "ready"; fill.style.transform = "scaleX(1)"; clearInterval(quipT); setTimeout(() => { bar.hidden = true; }, 700); };
      // swap the playing clip for a new file: same moment, same sound state, so it feels like nothing happened
      let quickShown = false;
      // The old picture holds (YouTube's player keeps playing, or a still of the last frame) until the new file is
      // loaded, sought to the same moment and drawing; then it switches in one frame. No stale or wrong frame ever
      // shows, and the voice and music never drop out.
      let swapN = 0;
      const swapTo = (url, ws, sh) => {
        const n = ++swapN, want = wantSound && unlocked, fromLive = !!(live && live.ready), t0 = performance.now();
        const at0 = fromLive ? Math.max(0, clock()) : (v.src && !v.paused ? v.currentTime : 0);
        let hold = null;
        if (!fromLive && v.videoWidth) {                       // a still of the current frame covers the reload
          hold = document.createElement("canvas"); hold.width = v.videoWidth; hold.height = v.videoHeight;
          try { hold.getContext("2d").drawImage(v, 0, 0); } catch (_) {}
          Object.assign(hold.style, { position: "absolute", inset: "0", width: "100%", height: "100%", objectFit: "cover", zIndex: "1", pointerEvents: "none" });
          $(".swap-hold", demo)?.remove(); hold.className = "swap-hold"; v.after(hold);
        }
        v.pause(); v.muted = true; delete demo.dataset.demo; v.src = url; v.poster = ""; v.load();
        let done = false;
        const show = () => {
          if (done || n !== swapN) return; done = true;
          stopLive(); hold && hold.remove();
          setWords(ws); line.innerHTML = ""; shotsNow = sh || null;
          v.muted = !want; label(want);
          v.play().catch(() => { if (!v.muted) { v.muted = true; label(false); v.play().catch(() => {}); } });
          syncMusic();
        };
        const ready = () => { if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => show()); setTimeout(show, 250); };   // frame callback, or a quarter-second at most
        v.addEventListener("loadedmetadata", () => {
          if (n !== swapN) return;
          const at = at0 ? at0 + (performance.now() - t0) / 1000 : 0;      // the moment playing NOW, not when we started
          if (at && at < v.duration - 1) { v.addEventListener("seeked", ready, { once: true }); v.currentTime = at; }
          else v.addEventListener("loadeddata", ready, { once: true }), v.readyState >= 2 && ready();
        }, { once: true });
        setTimeout(show, 4000);                                // never hold forever on a slow connection
      };
      let runN = 0, lastId = "", activeId = "";
      const idOf = (s) => (s.match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([A-Za-z0-9_-]{11})/) || [])[1];
      // paste = go: a YouTube link starts the moment it lands in the box, no click needed
      // a channel link (pasted by mistake for an episode) also starts: the server runs it on the channel's newest episode
      const chanOf = (s) => { const m = s.match(/youtube\.com\/(@[\w.-]{3,30}|channel\/UC[\w-]{22}|c\/[^\/?#\s]+|user\/[^\/?#\s]+)/i); return m ? "ch:" + m[1].toLowerCase() : null; };
      input.addEventListener("input", () => { const id = idOf(input.value) || chanOf(input.value); if (id && id !== lastId) form.requestSubmit(); });
      // YouTube's player script loads while the page is idle, so it's ready before anyone pastes
      for (const h of ["https://www.youtube.com", "https://i.ytimg.com", "https://www.google.com", API]) {
        const l = document.createElement("link"); l.rel = "preconnect"; l.href = h; l.crossOrigin = ""; document.head.appendChild(l); }
      ("requestIdleCallback" in window ? requestIdleCallback : (f) => setTimeout(f, 1500))(() => warmUp(), { timeout: 3000 });
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        // the link that's already playing: a second tap (paste already started it) never restarts it
        const vid = idOf(input.value) || chanOf(input.value);
        if (vid && vid === activeId) return;
        activeId = vid || ""; quickShown = false;
        const myRun = ++runN; lastId = vid || lastId;
        swapN++; $(".swap-hold", demo)?.remove();          // a swap still pending from the previous link never lands
        startProgress();
        // instant: YouTube's own player starts in the middle of the episode right now, before the server answers
        const idm = input.value.match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([A-Za-z0-9_-]{11})/);
        if (idm) { setWords([]); line.innerHTML = ""; startLive({ vid: idm[1], start: null, length: 45 });
                   badge.textContent = "Your show"; demo.classList.add("yours"); reset.hidden = false; }
        try {
          const r = await fetch(API + "/api/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: input.value }) });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || "Something went wrong.");
          jobId = j.job; window.__previewApi = API;
          if (!idm && j.vid && myRun === runN) {             // a channel link: its newest episode starts now
            setWords([]); line.innerHTML = ""; startLive({ vid: j.vid, start: null, length: 45 });
            badge.textContent = "Your show"; demo.classList.add("yours"); reset.hidden = false;
          }
          const picked = j.picked ? `Your channel's newest episode, “${j.picked.title}”. ` : "";
          if (picked) say(picked);
          let misses = 0;
          for (;;) {
            await new Promise((res) => setTimeout(res, 400));
            if (myRun !== runN) return;                            // a newer link took over
            let s;
            try { s = await (await fetch(API + "/api/preview/" + j.job)).json(); misses = 0; }
            catch (e2) { if (++misses < 12) continue; throw e2; }   // one dropped check never ends a run: retry ~5 s
            if (myRun !== runN) return;
            if (s.status === "error") throw new Error(s.error);
            setStage(s.status);
            // the opening seconds arrive first (tv 1), then the whole clip (tv 2): always take the newer one
            if (s.live && s.live.track && live) { const tv = s.live.tv || (s.live.exact ? 2 : 1); if (tv > (live.tv || 0)) { live.track = s.live.track; live.exact = !!s.live.exact; live.tv = tv; } }
            if (s.live && s.live.plan && live && !live.plan) live.plan = s.live.plan;   // the framing plan arrives a few seconds in
            if (s.live && live && !live.server && s.status !== "ready") {
              // the server found the exact start and the words: snap to the sentence, captions on
              live.server = true; live.start = s.live.start;
              const arChanged = !!s.live.ar && Math.abs(s.live.ar - (live.ar || 16 / 9)) > 0.01; if (s.live.ar) live.ar = s.live.ar;
              if (!live.ready) { live.x = s.live.x ?? live.x; live.place && live.place(); }   // aim once, before it plays; never mid-video
              else {
                // already playing (the usual case): the jump to the sentence is a cut anyway, so the new aim rides on it.
                // Hidden for that instant, re-aimed, revealed once the new spot is actually playing: no frame ever shows
                // in the wrong crop (the stray-frame rule).
                const nx = s.live.x ?? live.x;
                if (Math.abs(nx - live.x) < 0.02 && !arChanged) live.player.seekTo(live.start, true);   // same aim: just jump, nothing to hide
                else {
                  const lb = $(".live .frame16", demo); if (lb) lb.style.opacity = "0";
                  live.x = nx; live.place && live.place(); live.reveal = true;
                  live.player.seekTo(live.start, true);
                }
                setTimeout(() => { if (live && live.reveal && live.played) revealNow(); }, 2500);   // never stay hidden
              }
              setWords(s.live.words); line.innerHTML = "";
              say(picked + "Playing it live. Flip through the styles while we frame it vertical…");
              continue;
            }
            // quick pass: a frame-exact vertical clip from the small download, a few seconds in; 1080p swaps in later
            if (s.video_lo && !quickShown && s.status !== "ready") {
              quickShown = true; swapTo(API + s.video_lo, s.words, s.shots_lo);
              say("Framed for vertical. Sharpening it to 1080p…");
              continue;
            }
            if (s.status === "ready") {
              swapTo(API + s.video, s.words, s.shots);
              badge.textContent = "Your show"; demo.classList.add("yours"); endProgress();
              say((s.title ? `“${s.title}”. ` : "") + "Framed for vertical. Flip through the styles."); reset.hidden = false;
              break;
            }
          }
        } catch (err) {
          if (myRun !== runN) return;
          activeId = "";                                      // a failed link can be tried again
          clearInterval(quipT); cancelAnimationFrame(raf); bar.hidden = true;
          // a network failure (server down, offline) surfaces as a bare TypeError: say what it means instead
          const offline = err instanceof TypeError || /failed to fetch|load failed|networkerror/i.test(err.message);
          say(offline ? "Our preview is offline for a moment, so captions can't load. Try again in a minute." : err.message, true);
          if (live) reset.hidden = false;
        }
        btn.disabled = false;
      });
      reset.addEventListener("click", () => {
        activeId = ""; lastId = "";
        const wasAudible = wantSound && unlocked;
        stopLive(); v.pause(); v.muted = !wasAudible; loadDemo(demoNow, true);
        badge.textContent = styleName; demo.classList.remove("yours"); reset.hidden = true; say(""); syncMusic();
      });
    }
  }

  // logo banner: always drifting; a sideways swipe on the trackpad (or a drag) pushes it, then it eases back to its drift
  if (!still) $$(".marq").forEach((m, k) => {
    const tr = $(".track", m), dir = k % 2 ? 1 : -1, base = 34 * dir;     // px per second
    let x = 0, v = base, last = performance.now(), drag = null;
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!drag) { v += (base - v) * Math.min(1, dt * 2.2); x += v * dt; }
      const half = tr.scrollWidth / 2;
      if (half) { x = ((x % half) + half) % half - half; }
      tr.style.transform = `translate3d(${x}px,0,0)`;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    m.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;            // vertical scroll stays the page's
      e.preventDefault(); x -= e.deltaX; v = -e.deltaX * 30 || base;
    }, { passive: false });
    m.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, t: performance.now() }; m.setPointerCapture(e.pointerId); });
    m.addEventListener("pointermove", (e) => { if (!drag) return; const d = e.clientX - drag.x, n = performance.now(); x += d; v = d / Math.max(0.016, (n - drag.t) / 1000); drag = { x: e.clientX, t: n }; });
    const up = () => { drag = null; }; m.addEventListener("pointerup", up); m.addEventListener("pointercancel", up);
  });

  // split the statement into words
  const say = $("[data-words]");
  if (say) say.innerHTML = say.textContent.trim().split(/\s+/).map((w) => `<span class="w">${w}</span>`).join(" ");

  // feature cards: their little app animations only run while the card is on screen
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("inview", e.isIntersecting)), { threshold: 0.35 });
    $$(".fx-c").forEach((c) => io.observe(c));
  } else $$(".fx-c").forEach((c) => c.classList.add("inview"));

  // panels: each feature card opens its own; close with ×, Esc or a click outside. Videos stop when it closes.
  $$("[data-open]").forEach((b) => b.addEventListener("click", () => { const d = document.getElementById(b.dataset.open); if (d) d.showModal(); }));
  $$("dialog.modal").forEach((d) => {
    $(".mclose", d).addEventListener("click", () => d.close());
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
    d.addEventListener("close", () => $$("video", d).forEach((v) => v.pause()));
  });

  // click-to-play: only the trailer autoplays; every other clip is a thumbnail with a play button
  $$("video[data-click]").forEach((v) => {
    const box = v.parentElement, btn = $(".play", box);
    const start = () => { document.dispatchEvent(new Event("pc:othersound"));
      $$("video[data-click]").forEach((o) => { if (o !== v) o.pause(); }); v.muted = false; v.play().catch(() => {}); };
    btn?.addEventListener("click", start);
    v.addEventListener("click", () => (v.paused ? start() : v.pause()));
    v.addEventListener("play", () => box.classList.add("playing"));
    v.addEventListener("pause", () => box.classList.remove("playing"));
    v.addEventListener("ended", () => box.classList.remove("playing"));
  });

  // hero: the floating clips drift slowly, and lean a little toward the mouse
  const fls = $$(".fl");
  if (fls.length && !still) {
    const seeds = fls.map(() => Math.random() * 1000);
    let mx = 0, my = 0;
    if (matchMedia("(pointer: fine)").matches) addEventListener("pointermove", (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
    const drift = (t) => {
      fls.forEach((el, i) => {
        const depth = 0.6 + (i % 3) * 0.3, s = seeds[i] + t / 1000;
        el.style.setProperty("--dx", `${Math.sin(s * 0.35) * 8}px`); el.style.setProperty("--dy", `${Math.cos(s * 0.28) * 10}px`);
        el.style.setProperty("--px", `${-mx * 26 * depth}px`); el.style.setProperty("--py", `${-my * 20 * depth}px`);
      });
      requestAnimationFrame(drift);
    };
    requestAnimationFrame(drift);
  }

  const tiles = $(".tiles");
  if (still || !window.gsap || !window.ScrollTrigger) {
    document.documentElement.classList.remove("motion");
    $$(".say .w").forEach((w) => w.classList.add("on"));
    if (tiles) tiles.classList.add("done");
    return;
  }
  gsap.registerPlugin(ScrollTrigger);
  const ease = "expo.out";

  // hero: lines rise out of their masks, then the copy, then the window settles
  gsap.timeline({ defaults: { ease } })
    .to(".hero2 h1 .ln > span", { y: 0, duration: 1.1, stagger: 0.09 })
    .to(".hero2 .rise", { opacity: 1, y: 0, duration: 0.9, stagger: 0.08 }, "-=0.8")
    .to(".fl", { opacity: (i, el) => +(getComputedStyle(el).getPropertyValue("--o") || 1), duration: 1.2, stagger: 0.08 }, "-=1");
  // the window simply rises in with the copy: no tilt

  // the statement lights up word by word as you read
  const ws = $$(".say .w");
  ScrollTrigger.create({ trigger: ".say", start: "top 75%", end: "bottom 55%", scrub: true,
    onUpdate: (st) => { const n = Math.round(st.progress * ws.length); ws.forEach((w, k) => w.classList.toggle("on", k < n)); } });

  // everything else fades up as it arrives
  ScrollTrigger.batch(".fade", { start: "top 88%", once: true,
    onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 1, ease, stagger: 0.08 }) });

  // numbers count up
  $$("[data-count]").forEach((el) => {
    const to = parseFloat(el.dataset.count), dec = +el.dataset.dec || 0, suf = el.dataset.suf || "", o = { v: 0 };
    ScrollTrigger.create({ trigger: el, start: "top 90%", once: true, onEnter: () =>
      gsap.to(o, { v: to, duration: 1.4, ease: "power3.out", onUpdate: () => el.textContent = o.v.toFixed(dec) + suf }) });
  });

  // thirty rough clips become five finished ones
  if (tiles) ScrollTrigger.create({ trigger: tiles, start: "top 70%", once: true, onEnter: () => tiles.classList.add("done") });
})();
// the edge gradient: ring colours down the page, fully black by the time "Got a show?" starts (measured, so it
// lands right at every screen size)
(() => {
  const f = document.querySelector(".frame-all"), end = document.querySelector(".end");
  if (!f || !end) return;
  const fit = () => {
    const H = f.offsetHeight, stop = Math.max(400, end.getBoundingClientRect().top - f.getBoundingClientRect().top);
    const run = stop - 160, at = (k) => Math.round(160 + run * k * 0.82) + "px";
    f.style.background = `linear-gradient(var(--bg), var(--bg)) padding-box, linear-gradient(180deg, #000 0, #000 60px, var(--blue) ${at(0.05)}, ` +
      `var(--pink) ${at(0.28)}, var(--orange) ${at(0.5)}, var(--yellow) ${at(0.72)}, var(--green) ${at(0.92)}, #000 ${stop}px, #000 ${H}px) border-box`;
  };
  fit(); addEventListener("resize", fit); addEventListener("load", fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(f);
})();

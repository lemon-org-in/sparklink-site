// Brings the home page to life. Every word is already in index.html: this only chooses what shows, and draws.
// If spark.js did not load, nothing here runs and the plain page stays.
(() => {
  const S = window.Spark;
  if (!S) return;
  const root = document.documentElement, night = matchMedia('(prefers-color-scheme: dark)');
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const PAUSE = 'M8.5 6v12M15.5 6v12', PLAY = 'M8 5v14l11-7z';
  root.classList.add('js');

  // If a section cannot be drawn, the plain page comes back, with every word on show.
  const safely = (run) => { try { run(); } catch (e) { root.classList.remove('js'); console.error(e); } };

  const choose = (list, i) => list.forEach((e, j) => e.classList.toggle('on', j === i));
  const press = (buttons, i) => { choose(buttons, i); buttons.forEach((b, j) => b.setAttribute('aria-pressed', j === i)); };
  const onPick = (buttons, fn) => buttons.forEach((b) => b.addEventListener('click', () => fn(+b.dataset.pick)));

  // Runs start once: when the section comes near the screen, or sooner if the returned function is called.
  function near(section, start) {
    let begun = false, io;
    const go = () => { if (begun) return; begun = true; if (io) io.disconnect(); safely(start); };
    if (!window.IntersectionObserver) go();
    else { io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) go(); }, { rootMargin: '600px' }); io.observe(section); }
    return go;
  }

  // A button that pauses and plays: what is its name for the thing it controls.
  function pauseButton(button, what, hold) {
    let held = false;
    button.addEventListener('click', () => {
      held = !held; hold(held);
      button.setAttribute('aria-label', (held ? 'Play ' : 'Pause ') + what);
      $('path', button).setAttribute('d', held ? PLAY : PAUSE);
    });
  }

  function hero() {
    // The title lights up letter by letter like a sign. Screen readers get it whole.
    const h1 = $('h1'); let n = 0;
    h1.setAttribute('aria-label', h1.textContent.replace(/\s+/g, ' ').trim());
    const sign = document.createElement('span'); sign.setAttribute('aria-hidden', 'true');
    for (const node of [...h1.childNodes]) {
      if (node.nodeType !== 3) { sign.append(node); continue; }
      for (const part of node.data.split(/(\s+)/)) {
        if (!part.trim()) { sign.append(part); continue; }
        const word = document.createElement('span'); word.className = 'wd';
        for (const ch of part) {
          const l = document.createElement('span'); l.className = 'lt'; l.textContent = ch;
          l.style.animationDelay = 80 * (n % 3) + 150 * Math.floor(n / 3) + 'ms'; n++; word.append(l);
        }
        sign.append(word);
      }
    }
    h1.replaceChildren(sign);
    S.sparks($('.tw'), 46);
    const sky = $('.sky'); let wins = 0;
    document.addEventListener('level:won', (e) => { wins = Math.max(wins, e.detail.number); sky.setAttribute('class', 'sky s' + wins); });
  }

  function lessons() {
    const panel = $('#rules'), says = $$('[data-rule]', panel), names = says.map((e) => e.dataset.rule), tiles = $$('.rules button'), dots = $$('.ldots button');
    const boards = []; let at = 0, plays = 0, until = 0, demo = null, from = null, held = false;
    const slide = (frames, options) => { if (panel.animate && !S.still()) panel.animate(frames, options); };
    const scene = (canvas, name, opt) => { const o = { ...opt, night: night.matches }, s = S.scene(canvas, name, o); boards.push([o, s, opt.calm]); return s; };
    const show = (i, way = 1) => {
      at = i; plays = 0; choose(says, i); press(tiles, i); press(dots, i);
      slide([{ opacity: 0, transform: `translateX(${way * 45}%)` }, { opacity: 1, transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.3,1)' });
    };
    const start = near($('#play'), () => {
      const look = S.watch(panel);
      $$('[data-calm]').forEach((c) => scene(c, c.dataset.calm, { calm: true }));
      // Each rule plays twice, then the next one opens.
      demo = scene($('.show', panel), names[at], { onRound: () => {
        if (++plays < 2 || !look.on || held || performance.now() < until) return null;
        show((at + 1) % 3); return names[at];
      } });
    });
    // A visitor's own choice stays for ten seconds, then the lessons go on by themselves.
    const pick = (i, way) => { start(); until = performance.now() + 10000; show((i + 3) % 3, way); demo.set(names[at]); };
    onPick(tiles, (i) => pick(i)); onPick(dots, (i) => pick(i));
    night.addEventListener('change', () => boards.forEach(([o, s, calm]) => { o.night = night.matches; if (calm) s.rest(); else s.set(s.name); }));

    // The card follows the finger, then the next one slides in.
    panel.addEventListener('pointerdown', (e) => { if (!e.button) from = e.clientX; });
    panel.addEventListener('pointermove', (e) => {
      if (from == null) return;
      const d = e.clientX - from;
      if (!held && Math.abs(d) > 8) { held = true; try { panel.setPointerCapture(e.pointerId); } catch (_) { /* the finger is already gone */ } }
      if (held) panel.style.transform = `translateX(${d}px)`;
    });
    const drop = (e) => {
      const d = e.clientX - (from ?? e.clientX), was = held;
      from = null; held = false; if (!was) return;
      panel.style.transform = '';
      if (e.type === 'pointerup' && Math.abs(d) > 40) pick(at + (d < 0 ? 1 : -1), d < 0 ? 1 : -1);
      else slide([{ transform: `translateX(${d}px)` }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
    };
    panel.addEventListener('pointerup', drop); panel.addEventListener('pointercancel', drop);
  }

  // The three harder rules take turns to play.
  function teases() {
    const box = $('.teases'), all = $$('.tease', box), canvases = all.map((t) => $('canvas', t));
    near(box, () => S.turns(all.map((t, i) => S.scene(canvases[i], t.dataset.scene, { night: true, turns: true })), canvases, (i) => { box.classList.toggle('run', i >= 0); choose(all, i); }));
  }

  function city() {
    const parts = $$('[data-part]'), tabs = $$('.tabs button'), bars = tabs.map((b) => $('em', b)), count = $('.count'), tallBox = $('.tall'), wideBox = $('.town');
    let shown = 0, wide, high;
    const show = (i) => { shown = i; choose(parts, i); press(tabs, i); };
    // Two cities: a wide one, and a tall one for phones. Only the one on show draws, so it says which part is open.
    const watcher = () => {
      let mine = 0;
      return {
        change: (i) => { mine = i; show(i); },
        tick: (n, done) => {
          if (mine !== shown) show(mine);
          const words = `${mine * 20 + n} of 100 levels lit`; if (count.textContent !== words) count.textContent = words;
          bars.forEach((b, j) => { b.style.transform = `scaleX(${j === mine ? done : 0})`; });
        },
      };
    };
    const start = near($('#city'), () => { wide = S.city(wideBox, watcher()); high = S.cityTall(tallBox, watcher()); });
    const town = () => { start(); return tallBox.clientWidth ? high : wide; };
    onPick(tabs, (i) => town().pick(i));
    $$('[data-step]').forEach((b) => b.addEventListener('click', () => town().step(+b.dataset.step)));
    pauseButton($('.ctl .hold'), 'the city', (held) => { start(); wide.hold(held); high.hold(held); });
    let from = null;
    wideBox.addEventListener('pointerdown', (e) => { from = e.clientX; });
    wideBox.addEventListener('pointerup', (e) => { const d = e.clientX - (from ?? e.clientX); from = null; if (Math.abs(d) > 40) town().step(d < 0 ? 1 : -1); });
  }

  function bosses() {
    const LASTS = [21500, 5500, 5500, 5500]; // the first slide plays a whole boss
    const slides = $$('.slides > *'), caps = $$('.caps p'), dots = $$('.dots button'), pdots = $$('.pdots [data-pick]'); let timer, picked = false;
    const slide = (i) => {
      clearTimeout(timer); choose(slides, i); choose(caps, i); press(dots, i);
      slides.forEach((s, j) => s.setAttribute('aria-hidden', j !== i));
      if (!picked) timer = setTimeout(() => { if (!S.still()) slide((i + 1) % 4); }, LASTS[i]);
    };
    onPick(dots, (i) => { picked = true; slide(i); }); // a visitor's own choice stays
    const phones = S.swiper($('.phones'), { every: 8000, change: (i) => press(pdots, i) });
    onPick(pdots, (i) => phones.go(i)); pauseButton($('.pdots .stop'), 'the screens', phones.hold);
    near($('#bosses'), () => {
      $$('[data-screen]').forEach((c) => c.dataset.screen === 'win' ? S.winCard(c) : S.screen(c, c.dataset.screen));
      slide(Math.max(0, slides.findIndex((s) => s.classList.contains('on'))));
    });
  }

  function lists() {
    const tabs = $$('.tabsrow button'), row = S.swiper($('.every'), { every: Infinity, change: (i) => press(tabs, i) });
    onPick(tabs, (i) => row.go(i));
  }

  [hero, lessons, teases, city, bosses, lists, () => S.rise($('.p'))].forEach(safely);
})();

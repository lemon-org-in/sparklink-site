// The three levels a visitor can play at the top of the home page. Until this runs, a still picture of a board is there.
(() => {
  const box = document.getElementById('level');
  if (!box || !window.Spark) return;
  const NUMBERS = [2, 8, 15]; // levels of the game
  const night = matchMedia('(prefers-color-scheme: dark)');
  const svg = (d, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const STAR = 'M12 2.2l3 6.3 6.9.9-5.1 4.8 1.3 6.9L12 17.7l-6.1 3.4 1.3-6.9L2.1 9.4 9 8.5z';
  const moves = (n) => n + (n === 1 ? ' move' : ' moves');

  const picture = box.innerHTML;

  box.innerHTML = `
<div class="bar"><div class="playing"><span class="num"></span><span class="cnt"><span></span><button type="button" aria-label="Start this level again">${svg('M3 12a9 9 0 1 0 3-6.7M3 4v5h5')}</button></span></div>
<div class="praise" hidden><div class="stars" role="img"></div><span></span></div></div>
<div class="field"><canvas class="wires" aria-hidden="true"></canvas><div class="grid"></div>
<div class="done" hidden><canvas aria-hidden="true"></canvas><div><span class="gold" role="img"></span><b>You lit the whole street!</b><span>97 more levels wait in the game.</span></div></div></div>
<div class="msg"><span class="hint"></span><button type="button" class="next" hidden></button><span class="spoken" aria-live="polite"></span></div>`;
  const $ = (s) => box.querySelector(s), grid = $('.grid');
  let at = 0, won = false, ending = 0, fete = null, game;

  function endCard(show) {
    clearTimeout(ending); ending = 0;
    if (fete) { fete.stop(); fete = null; }
    $('.done').hidden = !show; $('.wires').style.opacity = show ? 0 : 1; grid.inert = show;
    if (show) { $('.praise').hidden = true; $('.playing').hidden = false; fete = Spark.party($('.done canvas')); }
  }

  function tiles() {
    const { w, h, base } = Spark.level(NUMBERS[at]), cell = Math.min(94 / w, 94 / h);
    grid.style.cssText = `left:${50 - w * cell / 2}%;top:${50 - h * cell / 2}%;width:${w * cell}%;height:${h * cell}%;grid-template:repeat(${h},minmax(0,1fr))/repeat(${w},minmax(0,1fr))`;
    grid.replaceChildren(...base.map((m, k) => {
      const b = document.createElement('button');
      b.type = 'button'; b.disabled = !m; b.setAttribute('aria-label', 'Turn tile ' + (k + 1)); if (!m) b.setAttribute('aria-hidden', 'true');
      b.addEventListener('pointerdown', (e) => { if (!e.button) game.press(k, e.timeStamp); });
      b.addEventListener('click', (e) => game.tap(k, e.timeStamp));
      return b;
    }));
  }

  function change(s) {
    $('.num').textContent = 'Level ' + (at + 1) + ' of 3';
    $('.cnt span').textContent = moves(s.moves);
    $('.cnt button').classList.toggle('off', !s.moves || s.won);
    $('.playing').hidden = s.won; $('.praise').hidden = !s.won; $('.hint').hidden = s.won; $('.next').hidden = !s.won;
    $('.hint').textContent = !s.moves ? (at ? 'Double tap turns a tile back' : 'Tap a tile to turn it') : s.lit === s.total && s.loose ? 'All lit! Join the loose wire' : s.lit + ' of ' + s.total + ' bulbs lit';
    if (!s.won) { won = false; $('.spoken').textContent = ''; return; }
    if (won) return;
    won = true;
    const label = s.stars + ' of 3 stars';
    $('.stars').setAttribute('aria-label', label); $('.stars').innerHTML = [0, 1, 2].map((i) => svg(STAR, 'star' + (i < s.stars ? ' got' : ''))).join('');
    $('.praise > span').textContent = ['First lights on', 'More lights on', 'Street lit'][at] + ' in ' + moves(s.moves);
    $('.spoken').textContent = 'Level ' + (at + 1) + ' won with ' + label;
    $('.next').textContent = at === 2 ? 'Play again' : 'Next level';
    document.dispatchEvent(new CustomEvent('level:won', { detail: { number: at + 1, moves: s.moves, stars: s.stars } }));
    // The card comes after the board's own fireworks.
    if (at === 2) { $('.gold').textContent = '★'.repeat(s.stars); $('.gold').setAttribute('aria-label', label); ending = setTimeout(() => endCard(true), 1500); }
  }

  function start(n) { endCard(false); won = false; at = n; tiles(); game.load(NUMBERS[n]); }

  try {
    tiles();
    game = Spark.levelBoard($('.wires'), NUMBERS[0], { look: () => night.matches ? Spark.BOSS : Spark.DAY, change });
  } catch (e) { box.innerHTML = picture; console.error(e); return; } // it cannot be drawn: the still picture comes back
  change(game.state());
  night.addEventListener('change', () => game.look());
  $('.cnt button').addEventListener('click', () => start(at));
  $('.next').addEventListener('click', () => { start((at + 1) % 3); grid.querySelector('button:not(:disabled)').focus({ preventScroll: true }); });
})();

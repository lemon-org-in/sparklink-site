// The small board on the home page. Without this script it simply shows as solved.
(function () {
  const board = document.getElementById('board');
  const tiles = new Map([...board.querySelectorAll('.tile')].map(g => [+g.dataset.k, g]));
  const bulbs = [...board.querySelectorAll('.bulb')];
  const SOURCE = 5;
  const ORDER = [7, 1, 10, 9, 9]; // the turns that solve the board
  const turns = Array(16).fill(0);
  let step = 0, timer = 0;

  // Which sides of a tile have a wire now: 1 up, 2 right, 4 down, 8 left.
  function sides(k) {
    let m = tiles.has(k) ? +tiles.get(k).dataset.m : 0;
    for (let t = ((turns[k] % 4) + 4) % 4; t > 0; t--) m = ((m << 1) | (m >> 3)) & 15;
    return m;
  }

  function draw() {
    const lit = new Set([SOURCE]), queue = [SOURCE];
    while (queue.length) {
      const k = queue.shift(), x = k % 4, y = k >> 2;
      [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dy], side) => {
        const nx = x + dx, ny = y + dy, next = ny * 4 + nx;
        if (nx < 0 || ny < 0 || nx > 3 || ny > 3 || lit.has(next)) return;
        if (sides(k) >> side & 1 && sides(next) >> ((side + 2) & 3) & 1) { lit.add(next); queue.push(next); }
      });
    }
    tiles.forEach((g, k) => { g.style.transform = 'rotate(' + turns[k] * 90 + 'deg)'; g.classList.toggle('on', lit.has(k)); });
    bulbs.forEach(g => g.classList.toggle('on', lit.has(+g.dataset.k)));
  }

  function mixUp() { turns.fill(0); ORDER.forEach(k => turns[k]--); step = 0; draw(); }

  // Solves itself, again and again, until a visitor taps a tile.
  function play() {
    if (step >= ORDER.length) { mixUp(); timer = setTimeout(play, 1400); return; }
    turns[ORDER[step++]]++;
    draw();
    timer = setTimeout(play, step === ORDER.length ? 4200 : 950);
  }

  const taps = document.createElement('div');
  taps.className = 'taps';
  for (let k = 0; k < 16; k++) {
    if (!tiles.has(k)) { taps.append(document.createElement('span')); continue; }
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', 'Turn tile ' + (k + 1));
    button.addEventListener('click', () => { clearTimeout(timer); turns[k]++; draw(); });
    taps.append(button);
  }
  board.append(taps);
  document.getElementById('board-tip').hidden = false;

  mixUp();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setTimeout(play, 1200);
})();

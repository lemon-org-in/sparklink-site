// Every page: the phone menu, and the section list on the privacy policy.
document.documentElement.classList.add('menus');
addEventListener('DOMContentLoaded', () => {
  const menu = document.getElementById('menu');
  document.querySelector('.top-bar .menu').addEventListener('click', () => { menu.showModal(); menu.querySelector('.menu').focus(); });
  menu.querySelector('.menu').addEventListener('click', () => menu.close());
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) menu.close(); });

  const parts = [...document.querySelectorAll('.part')], links = [...document.querySelectorAll('.toc a')], bar = document.querySelector('.now2');
  if (!parts.length) return;
  const mark = () => {
    const line = innerHeight * 0.3, end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    const at = end ? parts.length - 1 : Math.max(0, parts.findLastIndex((p) => p.getBoundingClientRect().top <= line));
    links.forEach((a, i) => { if (i === at) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    const name = document.createElement('small'); name.textContent = 'Part ' + (at + 1) + ' of ' + parts.length;
    bar.querySelector('summary span').replaceChildren(name, parts[at].querySelector('h2').textContent);
  };
  let waiting = false;
  const soon = () => { if (!waiting) { waiting = true; requestAnimationFrame(() => { waiting = false; mark(); }); } };
  addEventListener('scroll', soon, { passive: true });
  new ResizeObserver(soon).observe(document.body); // the font arrives, or the phone is turned
  bar.addEventListener('click', (e) => { if (e.target.closest('a')) bar.open = false; });
  mark();
});

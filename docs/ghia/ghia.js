(() => {
  const links = [...document.querySelectorAll('.choose a')];
  const cases = [...document.querySelectorAll('#cases .result')];
  function select(id) {
    if (id === 'motion' || id === 'same-start') id = 're10000';
    const active = cases.find(el => el.id === id) || document.getElementById('re1000');
    for (const fig of cases) {
      fig.hidden = fig !== active;
      const film = fig.querySelector('video');
      if (fig.hidden && film && !film.paused) film.pause();
    }
    for (const link of links) {
      if (link.hash === '#' + active.id) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }
  links.forEach(link => link.addEventListener('click', event => {
    if (event.altKey || event.ctrlKey || event.shiftKey || event.metaKey || event.button) return;
    event.preventDefault();
    select(link.hash.slice(1));
    try { history.replaceState(null, '', link.hash); } catch {}
  }));
  window.addEventListener('hashchange', () => {
    if (/^#(?:re\d+|motion|same-start)$/.test(location.hash)) select(location.hash.slice(1));
  });
  select(location.hash.slice(1));
  if (/^#(?:motion|same-start)$/.test(location.hash)) document.querySelector(location.hash).scrollIntoView();
})();

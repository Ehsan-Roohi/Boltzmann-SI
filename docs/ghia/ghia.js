(() => {
  const links = [...document.querySelectorAll('.choose a')];
  const cases = [...document.querySelectorAll('#cases .result')];
  function select(id) {
    const active = cases.find(el => el.id === id) || document.getElementById('re1000');
    for (const fig of cases) fig.hidden = fig !== active;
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
    if (location.hash.startsWith('#re')) select(location.hash.slice(1));
  });
  select(location.hash.slice(1));
})();

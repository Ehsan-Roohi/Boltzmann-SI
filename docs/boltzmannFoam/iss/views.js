(() => {
  const byId = id => document.getElementById(id);
  const links = Array.from(document.querySelectorAll('.tabs a'));
  const pic = byId('pic');
  function view(link) {
    const d = link.dataset;
    for (const item of links) {
      if (item === link) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    }
    pic.srcset = d.key + '-sm.webp 980w, ' + d.key + '.webp 2160w';
    pic.src = link.href;
    pic.alt = d.alt;
    byId('full').href = link.href;
    byId('viewtitle').textContent = d.title;
    byId('viewdesc').textContent = d.caption;
    byId('legend').hidden = !d.unit;
    byId('unit').textContent = d.unit || '';
    const ticks = d.ticks ? d.ticks.split('|') : [];
    byId('ticks').replaceChildren(...ticks.map(label => {
      const node = document.createElement('span');
      node.textContent = label;
      return node;
    }));
  }
  function share(link) {
    view(link);
    if (location.protocol.startsWith('http')) history.replaceState(null, '', '#' + link.dataset.key);
  }
  links.forEach((link, i) => {
    link.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      share(link);
    });
    link.addEventListener('keydown', e => {
      const n = links.length;
      const j = {ArrowRight:i+1, ArrowLeft:i-1, ArrowDown:i+1, ArrowUp:i-1, Home:0, End:n-1}[e.key];
      if (j === undefined) return;
      e.preventDefault();
      const next = links[(j+n)%n];
      next.focus();
      share(next);
    });
  });
  const fromURL = () => {
    const entry = links.find(a => a.dataset.key === location.hash.slice(1));
    if (entry) view(entry);
  };
  window.addEventListener('hashchange', fromURL);
  fromURL();
})();

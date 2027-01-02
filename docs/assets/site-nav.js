(() => {
  const nav = document.getElementById('si-nav');
  if (!nav) return;
  const cavity = nav.querySelector('a[href$="cavity/"]:not([href$="deep-cavity/"])');
  if (cavity && !nav.querySelector('a[href$="ghia/"]')) {
    const ghia = document.createElement('a');
    ghia.href = new URL('../ghia/', cavity.href).href;
    ghia.textContent = 'Ghia cavity';
    cavity.before(ghia);
  }
  const moments = nav.querySelector('a[href$="moments/"]');
  if (moments && !nav.querySelector('a[href$="collision-disk/"]')) {
    const disk = document.createElement('a');
    disk.href = new URL('../collision-disk/', moments.href).href;
    disk.textContent = 'Compensated collision disk';
    moments.after(disk);
  }
  const toggle = nav.querySelector('.si-toggle');
  const items = Array.from(nav.querySelectorAll('details'));
  const narrow = matchMedia('(max-width:850px)');
  const expanded = () => toggle.getAttribute('aria-expanded') === 'true';
  function close(except) {
    for (const item of items) if (item !== except) item.open = false;
  }
  function reset() {
    close();
    toggle.setAttribute('aria-expanded', 'false');
  }
  toggle.addEventListener('click', () => {
    close();
    toggle.setAttribute('aria-expanded', String(!expanded()));
  });
  for (const item of items) {
    item.addEventListener('toggle', () => { if (item.open) close(item); });
  }
  document.addEventListener('click', e => {
    if (!nav.contains(e.target) || e.target.closest('a')) reset();
  });
  document.addEventListener('focusin', e => {
    if (!nav.contains(e.target)) reset();
    else close(e.target.closest('details'));
  });
  nav.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const item = items.find(it => it.open);
    if (item) {
      item.open = false;
      item.querySelector('summary').focus();
    } else if (narrow.matches && expanded()) {
      reset();
      toggle.focus();
    }
  });
  narrow.addEventListener('change', reset);
  nav.classList.add('si-ready');
})();

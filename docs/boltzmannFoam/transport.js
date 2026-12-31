(() => {
  const pick = document.getElementById('transport-choice');
  const status = document.getElementById('tx-status');
  const link = document.getElementById('tx-package');
  const code = document.getElementById('tx-command');
  const copy = document.getElementById('tx-copy');
  if (!pick || !status || !link || !code || !copy) return;
  const cpu = document.getElementById('tx-cpu');
  const timings = new Map();
  for (const row of document.querySelectorAll('#package-costs tbody tr')) {
    timings.set(row.dataset.scheme, Array.from(row.cells).slice(3).map(cell => Number(cell.textContent)));
  }
  const base = 'https://github.com/Ehsan-Roohi/boltzmannFoam/archive/';
  const release = 'refs/tags/v0.16.0.zip';
  function show() {
    const option = pick.selectedOptions[0];
    const key = option.value;
    const cells = option.dataset.cells;
    code.textContent = 'boltzmannRun cylinder --scheme ' + key +
      ' --method Shakhov --mach 1.5 --kn 1 --quality fast --cores 1 --case test-' + key;
    link.href = base + release;
    link.textContent = 'Download v0.16.0 (ZIP) ↓';
    const label = cells
      ? "Experimental in v0.16.0. Steady flows only. Both directions require "+cells+" aligned cells. Other faces use van Albada."
      : "Standard option in v0.16.0.";
    const time = timings.get(key)[cpu.selectedIndex];
    const relative = time / timings.get('vanAlbada')[cpu.selectedIndex];
    const comparison = key === 'vanAlbada' ? 'Baseline for this runner.' :
      relative.toFixed(2)+'× the van Albada time on this runner.';
    status.textContent = label+' Median for five solves was '+time.toFixed(2)+' ms. '+comparison;
    copy.textContent = 'Copy command';
  }
  pick.addEventListener('change',show);
  cpu.addEventListener('change',show);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    copy.hidden = false;
    copy.addEventListener('click',async () => {
      const value = code.textContent;
      try {
        await navigator.clipboard.writeText(value);
        if (code.textContent === value) copy.textContent = 'Copied';
      } catch {
        copy.textContent = 'Select the command to copy';
      }
    });
  }
  const request = new URLSearchParams(location.search).get("scheme");
  if (timings.has(request)) pick.value = request;
  function openTable() {
    for (const id of ['all-costs','package-costs']) {
      if (location.hash === '#'+id) document.getElementById(id).open = true;
    }
  }
  window.addEventListener('hashchange', openTable);
  openTable();
  show();
})();

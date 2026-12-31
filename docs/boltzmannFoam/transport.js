(() => {
  const pick = document.getElementById('transport-choice');
  const status = document.getElementById('tx-status');
  const link = document.getElementById('tx-package');
  const code = document.getElementById('tx-command');
  const copy = document.getElementById('tx-copy');
  if (!pick || !status || !link || !code || !copy) return;
  const times = new Map();
  for (const row of document.querySelectorAll('#all-costs tbody tr')) {
    times.set(row.dataset.scheme,row.cells[3].textContent.trim());
  }
  const base = 'https://github.com/Ehsan-Roohi/boltzmannFoam/archive/';
  const tested = '58fcbedb5655b5095a21b6e615f54c6e5998a45d';
  function show() {
    const option = pick.selectedOptions[0];
    const key = option.value;
    const cells = option.dataset.cells;
    code.textContent = 'boltzmannRun cylinder --scheme ' + key +
      ' --method Shakhov --mach 1.5 --kn 1 --quality fast --cores 1 --case test-' + key;
    link.href = base + (cells ? tested : 'refs/heads/main') + '.zip';
    link.textContent = cells ? 'Tested source (ZIP) ↓' : 'Download main (ZIP) ↓';
    const label = cells
      ? "Experimental. Build with --compile for steady flows. Both directions require "+cells+" aligned cells. Other faces use van Albada."
      : "Standard option on main. The v0.15.1 tag predates the selector.";
    status.textContent = label+" Median for this cylinder on the Ubuntu runner was "+times.get(key)+" ms.";
    copy.textContent = 'Copy command';
  }
  pick.addEventListener('change',show);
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
  if (times.has(request)) pick.value = request;
  function openTable() {
    if (location.hash === '#all-costs') document.getElementById('all-costs').open = true;
  }
  window.addEventListener('hashchange', openTable);
  openTable();
  show();
})();

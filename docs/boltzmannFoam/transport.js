(() => {
  const pick = document.getElementById('transport-choice');
  const status = document.getElementById('tx-status');
  const link = document.getElementById('tx-package');
  const code = document.getElementById('tx-command');
  const copy = document.getElementById('tx-copy');
  if (!pick || !status || !link || !code || !copy) return;
  const times = new Map();
  for (const row of document.querySelectorAll('#transport tbody tr')) {
    times.set(row.cells[0].textContent.trim(),row.cells[2].textContent.trim());
  }
  const base = 'https://github.com/Ehsan-Roohi/boltzmannFoam/archive/refs/heads/';
  function show() {
    const option = pick.selectedOptions[0];
    const key = option.value;
    const cells = option.dataset.cells;
    code.textContent = 'boltzmannRun cylinder --scheme ' + key +
      ' --method Shakhov --mach 1.5 --kn 1 --quality fast --cores 1 --case test-' + key;
    link.href = base + (cells ? 'feature/kinetic-face-reconstruction' : 'main') + '.zip';
    link.textContent = cells ? 'Experimental source (ZIP) ↓' : 'Download main (ZIP) ↓';
    status.textContent = cells
      ? 'Experimental. Compile the source below. Both directions need ' + cells +
        ' aligned cells. Other faces use van Albada. No timing is reported here for this option.'
      : 'Standard option on main. Median solver time for the cylinder below was ' +
        times.get(key) + ' ms. The tagged v0.15.1 launcher predates the selector.';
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
  show();
})();

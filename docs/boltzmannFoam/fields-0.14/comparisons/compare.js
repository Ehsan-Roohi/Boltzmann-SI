(() => {
  'use strict';
  function fragment() {
    const t=document.getElementById(location.hash.slice(1));
    if(t && t.tagName==='DETAILS')t.open=true;
  }
  fragment();
  window.addEventListener('hashchange',fragment);
  for (const box of document.querySelectorAll('[data-comparison]')) {
    const config = JSON.parse(box.querySelector('script[type="application/json"]').textContent);
    const photo = box.querySelector('img');
    const link = box.querySelector('.cf-picture');
    const group = box.closest('.cf-grid');
    const buttons = [...box.querySelectorAll('button[data-action]')];
    const sel = {kn:config.cases[0].kn, field:'temperature', layer:config.initial || 'pair', raw:false};
    function refresh() {
      const entry = config.cases.find(a=>a.kn===sel.kn);
      const field = sel.field;
      const title = field === 'temperature' ? 'Temperature' : 'Mach number';
      const base = entry.base;
      const isX = config.kind === 'x';
      const raw = sel.raw;
      let suffix = raw && entry.filter ? '-direct' : '';
      if (isX) {
        const tags={overlay:raw?'direct':'overlay', bf:'bf', sp:raw?'unfiltered':'sp', line:'line'};
        suffix = '-' + tags[sel.layer];
      }
      const src = base + suffix + '-' + field + '.png';
      const desc = isX ? {overlay:'Full Boltzmann colors and SPARTA DSMC isolines',bf:'Full Boltzmann',sp:'SPARTA DSMC',line:'Matched profiles at two fixed x stations'}[sel.layer] : 'Full Boltzmann above and SPARTA DSMC below';
      const label = config.name+' at Kn = '+entry.kn+' · '+title+' · '+desc;
      photo.alt = label;
      photo.src = src;
      link.href = src;
      link.setAttribute('aria-label',label+' · Full size');
      box.querySelectorAll('[data-now]').forEach(el=>el.textContent=entry.kn);
      box.querySelectorAll('[data-load]').forEach(el=>el.hidden=el.dataset.load!==entry.kn);
      const pair = box.querySelector('[data-series]');
      if(pair) pair.href=base+'-line-'+field+'.csv';
      for (const btn of buttons) {
        const key=btn.dataset.action;
        btn.setAttribute('aria-pressed',String(key==='raw'?raw:sel[key]===btn.dataset.value));
        if(key==='raw') {
          btn.hidden=!entry.filter || ['bf','line'].includes(sel.layer);
          btn.textContent=raw?'Smooth DSMC':'Show unfiltered DSMC';
          btn.setAttribute('aria-label',raw?'Unfiltered DSMC samples. Select to smooth for display.':'Lightly smoothed DSMC display. Select for raw samples.');
        }
      }
      if (group && entry.row) {
        for (const row of group.querySelectorAll('svg [data-row]')) row.setAttribute('opacity',row.dataset.row===entry.row?'1':'0');
        const chart=group.querySelector('img[data-line]');
        if(chart) {
          chart.src=base+'-line-'+field+'.png';
          chart.alt=title+' · full Boltzmann and DSMC on fixed sections';
          chart.closest('a').href=chart.src;
        }
        const tbody=document.getElementById('row-'+entry.row);
        if(tbody){
          for (const tr of tbody.closest('tbody').rows) tr.classList.toggle('chosen',tr===tbody);
        }
      }
      const live=box.querySelector('[data-notice]');
      if(live) live.textContent=label;
    }
    for (const btn of buttons) btn.addEventListener('click',()=>{
      const k=btn.dataset.action;
      if(k==='raw') sel.raw=!sel.raw;
      else sel[k]=btn.dataset.value;
      refresh();
    });
  }
})();

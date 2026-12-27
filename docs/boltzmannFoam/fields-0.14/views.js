(()=>{
  'use strict';
  function display(figure, file, alt) {
    const image=figure.querySelector('img');
    image.alt=alt;
    image.src=file;
    figure.querySelector('.pic').href=file;
  }
  function select(list,current) {
    list.querySelectorAll('a').forEach(a=>a.setAttribute('aria-current',String(a===current)));
  }
  function toggle(event) {
    const a=event.target.closest('.switch a');
    if (!a || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const list=a.closest('.switch');
    select(list,a);
    if (!list.dataset.axis) {
      const fig=a.closest('figure');
      display(fig,a.href,a.dataset.alt);
      const data=fig.querySelector('.download');
      data.href=a.dataset.csv;
      data.textContent=a.dataset.kind+' CSV ↓';
      return;
    }
    const active=axis=>document.querySelector('[data-axis="'+axis+'"] [aria-current="true"]').dataset.value;
    const kn=active('kn'),field=active('field'),title=field==='mach'?'Mach number':'Temperature';
    document.querySelectorAll('[data-body]').forEach(fig=>{
      const body=fig.dataset.body;
      const base='fields-0.14/'+body+kn;
      const label=title+' at Kn = 0.'+kn;
      display(fig,base+'-'+field+'.png',body+' · '+label);
      fig.querySelector('.legend').textContent=label;
      fig.querySelector('.section-data').href=base+'-section.csv';
      fig.querySelector('.wall-data').href=base+'-wall.csv';
    });
    document.querySelectorAll('tr[data-kn]').forEach(row=>row.classList.toggle('focused',row.dataset.kn===kn));
  }
  document.addEventListener('click',toggle);
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape')return;
    const item=e.target.closest('.dd');
    if(!item)return;
    item.classList.remove('open');
    item.querySelector('button').setAttribute('aria-expanded','false');
    document.activeElement.blur();
  });
})();

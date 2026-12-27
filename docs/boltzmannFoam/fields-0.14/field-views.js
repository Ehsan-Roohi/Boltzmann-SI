(()=>{
  'use strict';
  const original = document.querySelector('#original-views');
  function variant(url) {
    if(!original.checked) return url;
    return url.includes('-streamlines.png')?url:url.replace('/smooth/','/');
  }
  original.addEventListener('change',()=>{
    document.querySelectorAll('figure.plate').forEach(fig=>{
      const img=fig.querySelector('img');
      if(img.src.includes('-streamlines.png'))return;
      const src=img.src.replace('/smooth/','/').replace('fields-0.14/','fields-0.14/smooth/');
      display(fig,src,img.alt);
    });
    document.querySelector('#view-status').textContent=original.checked?'Original contours':'Smoothed display';
  });
  function display(figure, file, alt) {
    const image=figure.querySelector('img');
    file=variant(file);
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
      display(fig,base.replace('fields-0.14/','fields-0.14/smooth/')+'-'+field+'.png',body+' · '+label);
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

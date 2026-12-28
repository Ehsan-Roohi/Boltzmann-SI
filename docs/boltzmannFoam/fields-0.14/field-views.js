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
      if(fig.hasAttribute('data-direct')||img.src.includes('-streamlines.png'))return;
      const src=img.src.replace('/smooth/','/').replace('fields-0.14/','fields-0.14/smooth/');
      display(fig,src,img.alt);
    });
    document.querySelector('#view-status').textContent=original.checked?'Original contours':'Smoothed display';
  });
  function display(figure, file, alt) {
    const image=figure.querySelector('img');
    if(!figure.hasAttribute('data-direct')) file=variant(file);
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
    const fig=a.closest('figure.plate');
    if (!fig) return;
    let field=a;
    if (a.dataset.case) {
      const base='fields-0.14/'+a.dataset.case;
      const subtitle='Full VHS integral · Kn = '+a.dataset.kn;
      fig.querySelector('.fighead small').textContent=subtitle;
      for (const item of fig.querySelectorAll('a[data-kind]')) {
        const mach=item.getAttribute('href').endsWith('-mach.png');
        item.href='fields-0.14/smooth/'+a.dataset.case+(mach?'-mach.png':'-temperature.png');
        item.dataset.csv=base+'-section.csv';
        item.dataset.alt=a.dataset.label+' · '+(mach?'Mach number':'Gas temperature')+', '+subtitle;
      }
      for (const panel of fig.querySelectorAll('[data-panel]')) {
        panel.hidden=panel.dataset.panel!==a.dataset.case;
      }
      for (const row of fig.closest('.loft-pair').querySelectorAll('[data-row]')) {
        row.setAttribute('opacity',row.dataset.row===a.dataset.case?'1':'0');
      }
      field=fig.querySelector('a[data-kind][aria-current="true"]');
    }
    display(fig,field.href,field.dataset.alt);
    const data=fig.querySelector('.download');
    data.href=field.dataset.csv;
    data.textContent=field.dataset.kind+' CSV ↓';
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

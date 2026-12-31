/* Rarefied gas dynamics area: filter and order of the paper list, larger view of a figure, bar of the area.
   Without this script the pages still show all text, papers and figures. */
(function(){
'use strict';
function h(t,c,p,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;if(p)p.appendChild(e);return e}
/* paper list: subject buttons, text search, count, order; the state is kept in the address so that a filtered list can be linked */
function papers(root){
  var all=function(s,r){return [].slice.call((r||root).querySelectorAll(s))};
  var items=all('.rg-paper'),q=root.querySelector('input[type=search]'),btn=all('button[data-theme]'),ord=all('button[data-order]'),out=root.querySelector('.rg-count'),theme='',order='subject';
  var cats=all('.rg-cat'),home=items.map(function(e){return e.parentNode}),years=null;
  function norm(s){return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[\u2010-\u2015]/g,'-')}
  var txt=items.map(function(e){return norm(e.textContent)});
  function arrange(){
    if(order==='year'){
      if(!years){years=h('div','rg-years',root);var by={};items.forEach(function(e){var y=e.getAttribute('data-year');(by[y]=by[y]||[]).push(e)});
        Object.keys(by).sort(function(a,b){return b-a}).forEach(function(y){var s=h('section','rg-year',years);h('h2','',s,y);var d=h('div','',s);d.setAttribute('data-y',y)})}
      items.forEach(function(e){years.querySelector('[data-y="'+e.getAttribute('data-year')+'"]').appendChild(e)});
    }else items.forEach(function(e,i){home[i].appendChild(e)});
    cats.forEach(function(c){c.hidden=order==='year'});if(years)years.hidden=order!=='year'}
  function run(push){var w=norm(q.value.trim()).split(/\s+/).filter(Boolean),n=0;
    items.forEach(function(e,i){var ok=(!theme||(' '+e.getAttribute('data-themes')+' ').indexOf(' '+theme+' ')>=0)&&w.every(function(t){return txt[i].indexOf(t)>=0});e.hidden=!ok;if(ok)n++});
    all('.rg-group,.rg-year').forEach(function(y){var k=y.querySelectorAll('.rg-paper:not([hidden])').length,s=y.querySelector('.rg-gh span');y.hidden=!k;if(s)s.textContent=k});
    if(order==='subject')cats.forEach(function(y){y.hidden=!y.querySelector('.rg-paper:not([hidden])')});
    btn.forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-theme')===theme)});ord.forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-order')===order)});
    out.textContent=n===items.length?n+' papers':n+' of '+items.length+' papers';
    if(push){var p=[];if(theme)p.push('subject='+theme);if(q.value.trim())p.push('q='+encodeURIComponent(q.value.trim()));if(order==='year')p.push('order=year');try{history.replaceState(null,'',location.pathname+(p.length?'?'+p.join('&'):''))}catch(e){/* a page opened from a file may not change its address */}}}
  btn.forEach(function(b){b.addEventListener('click',function(){theme=b.getAttribute('data-theme');run(true)})});
  ord.forEach(function(b){b.addEventListener('click',function(){order=b.getAttribute('data-order');arrange();run(true)})});
  q.addEventListener('input',function(){run(true)});
  var u=new URLSearchParams(location.search);if(u.get('subject'))theme=u.get('subject');if(u.get('q'))q.value=u.get('q');if(u.get('order')==='year'){order='year';arrange()}run(false)}
/* a tap on a figure shows it as large as the screen allows */
function zoom(){
  var imgs=[].slice.call(document.querySelectorAll('main.rg figure img'));if(!imgs.length||!window.HTMLDialogElement)return;
  var d=h('dialog','rg-zoom',document.body),x=h('button','',d,'Close'),im=h('img','',d);x.type='button';x.addEventListener('click',function(){d.close()});
  d.addEventListener('click',function(e){if(e.target===d||e.target===im)d.close()});
  imgs.forEach(function(i){if(i.closest('a'))return;i.tabIndex=0;i.setAttribute('role','button');function open(){im.src=i.src;im.alt=i.alt;d.showModal()}i.addEventListener('click',open);i.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}})})}
/* the bar of the area: bring the current entry into view on narrow screens */
function bar(){var c=document.querySelector('.rg-bar [aria-current]'),b=document.querySelector('.rg-bar nav');if(c&&b&&b.scrollWidth>b.clientWidth)b.scrollLeft=c.offsetLeft-b.offsetLeft-(b.clientWidth-c.offsetWidth)/2}
function go(){[].forEach.call(document.querySelectorAll('.rg-papers'),papers);zoom();bar()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go();
})();

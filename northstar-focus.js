/* Northstar 5: presentation-only focus mode. Existing navigation nodes retain their handlers and permissions. */
(function(){
 const main=()=>document.querySelector('#mainView');
 const nav=()=>document.querySelector('.nav-list');
 const key=b=>b.dataset.section||b.dataset.enterpriseOpen||(b.dataset.northstarClinical==='mar'?'mar':b.id);
 const mark=(el,c,on)=>{if(el.classList.contains(c)!==on)el.classList.toggle(c,on)};
 const primary=new Set(['dashboard','patients','waiting','encounters','orders','clinicalOrders','results','mar','billing','admissions','discharge','staff','nsNav-nsEmergencyLaunch']);
 let full=false, scheduled=false;
 function sync(){
  scheduled=false;const n=nav();if(!n||!n.dataset.organized)return;
  let toggle=document.getElementById('nmcFocusToggle');
  if(!toggle){
   toggle=document.createElement('button');toggle.id='nmcFocusToggle';toggle.type='button';toggle.className='nmc-focus-toggle';
   toggle.addEventListener('click',()=>{full=!full;sync()});
   const search=n.querySelector('.sidebar-search');if(search)search.after(toggle);else n.prepend(toggle);
  }
  const searching=!!n.querySelector('#enterpriseNavSearch')?.value.trim();
  mark(n,'nmc-focus-mode',!full&&!searching);
  const label=full?'Show essential tools':'Show all tools';if(toggle.textContent!==label)toggle.textContent=label;
  if(toggle.getAttribute('aria-pressed')!==String(full))toggle.setAttribute('aria-pressed',String(full));
  for(const b of n.querySelectorAll('.nav-item'))mark(b,'nmc-secondary-destination',!primary.has(key(b)));
  for(const g of n.querySelectorAll('.nav-group')){
   const visible=[...g.querySelectorAll('.nav-item')].some(b=>!b.hidden&&!b.classList.contains('hidden')&&(!b.classList.contains('nmc-secondary-destination')||b.classList.contains('active')));
   mark(g,'nmc-secondary-group',!visible);
  }
 }
 function schedule(){if(scheduled)return;scheduled=true;requestAnimationFrame(sync)}
 document.addEventListener('input',e=>{if(e.target.id==='enterpriseNavSearch')schedule()});
 document.addEventListener('click',e=>{if(e.target.closest('.nav-item'))schedule()});
 new MutationObserver(records=>{if(records.some(r=>r.target===nav()||r.target.closest?.('.nav-list')||[...r.addedNodes].some(x=>x.nodeType===1&&x.matches?.('.nav-list'))))schedule()}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden','data-organized']});
 window.addEventListener('northstar:boot-complete',schedule);
 schedule();
})();

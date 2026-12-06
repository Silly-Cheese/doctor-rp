/* Northstar 5.1: grouped workspaces; original buttons remain authoritative routes. */
(function(){
 const groups=[
 ['overview','Overview','Hospital overview',['dashboard']],
 ['patients','Patients','Registration, records and identity',['patients','patient360','identity360','portal360']],
 ['care','Clinical care','Encounters, orders and treatment',['waiting','encounters','orders','clinicalOrders','mar','medications','inbox','procedures','nsNav-nsEmergencyLaunch']],
 ['diagnostics','Diagnostics','Results and diagnostic departments',['results','lab','imaging','blood']],
 ['flow','Hospital flow','Admissions, discharge and transport',['admissions','ems','discharge','hospitalFlow','transport4']],
 ['finance','Finance','Billing, insurance, pricing and revenue',['billing','insurance','catalog','revenue360']],
 ['operations','Operations','Departments, equipment and shift work',['surgery4','infection4','sterile4','supplies','equipment360','debrief','nsNav-nsOpsLaunch','nsNav-nsWorkdeskOpen']],
 ['admin','Administration','Staff, safety and preferences',['staff','staff360','academy360','quality360','nsNav-siuLaunch','nsNav-nsPrefsLaunch']],
 ['other','Other tools','Additional available tools',[]]
 ];
 const key=b=>b.dataset.section||b.dataset.enterpriseOpen||(b.dataset.northstarClinical==='mar'?'mar':b.dataset.northstarClinical)||b.id;
 const groupOf=b=>groups.find(g=>g[3].includes(key(b)))||groups[groups.length-1];
 const available=b=>!b.hidden&&!b.disabled&&!b.classList.contains('hidden')&&!b.closest('[hidden],.hidden');
 const label=b=>{const c=b.cloneNode(true);c.querySelectorAll('span,svg').forEach(x=>x.remove());return c.textContent.trim()||b.textContent.trim()};
 let scheduled=false,signature='',selected='overview';
 function sync(){
  scheduled=false;
  const nav=document.querySelector('.nav-list'),main=document.querySelector('main.content');
  if(!nav?.dataset.organized||!main)return;
  let shortcuts=document.getElementById('nmcWorkspaceNav'),tabs=document.getElementById('nmcWorkspaceTabs');
  if(!shortcuts){shortcuts=document.createElement('div');shortcuts.id='nmcWorkspaceNav';nav.querySelector('.sidebar-search')?.after(shortcuts);if(!shortcuts.isConnected)nav.prepend(shortcuts);}
  if(!tabs){tabs=document.createElement('section');tabs.id='nmcWorkspaceTabs';tabs.setAttribute('aria-label','Workspace tools');main.prepend(tabs);}
  const buttons=[...nav.querySelectorAll('button.nav-item')].filter(available);
  const active=buttons.find(b=>b.classList.contains('active'));
  if(active)selected=groupOf(active)[0];
  const searching=Boolean(nav.querySelector('#enterpriseNavSearch')?.value.trim());
  if(nav.classList.contains('nmc-workspace-search')!==searching)nav.classList.toggle('nmc-workspace-search',searching);
  if(!nav.classList.contains('nmc-workspace-mode'))nav.classList.add('nmc-workspace-mode');
  const sig=JSON.stringify([selected,buttons.map(b=>[key(b),label(b),b.classList.contains('active')])]);
  if(signature===sig&&shortcuts.childElementCount)return;
  signature=sig;
  shortcuts.replaceChildren();tabs.replaceChildren();
  function open(b){if(available(b)){b.click();document.querySelector('.sidebar')?.classList.remove('open');schedule();}}
  for(const g of groups){
   const items=buttons.filter(b=>groupOf(b)===g);if(!items.length)continue;
   const item=document.createElement('button');item.type='button';item.className='nmc-workspace-link';item.textContent=g[1];
   if(selected===g[0])item.setAttribute('aria-current','page');
   item.onclick=()=>{selected=g[0];signature='';open(items.find(b=>b.classList.contains('active'))||items[0]);sync();};
   shortcuts.append(item);
  }
  const g=groups.find(x=>x[0]===selected)||groups[0],items=buttons.filter(b=>groupOf(b)===g);
  tabs.hidden=items.length<2;
  const heading=document.createElement('div');heading.className='nmc-workspace-heading';
  const title=document.createElement('strong');title.textContent=g[1];const sub=document.createElement('small');sub.textContent=g[2];heading.append(title,sub);
  const bar=document.createElement('div');bar.className='nmc-workspace-tools';
  for(const b of items){const item=document.createElement('button');item.type='button';item.textContent=label(b);if(b.classList.contains('active'))item.setAttribute('aria-current','page');item.onclick=()=>open(b);bar.append(item);}
  tabs.append(heading,bar);
 }
 function schedule(){if(scheduled)return;scheduled=true;requestAnimationFrame(sync);}
 document.addEventListener('input',e=>{if(e.target.id==='enterpriseNavSearch')sync()});
 document.addEventListener('click',e=>{if(e.target.closest('.nav-item,[data-open]'))schedule()});
 new MutationObserver(records=>{if(records.some(r=>r.target.closest?.('.nav-list')&&!r.target.closest?.('#nmcWorkspaceNav')||[...r.addedNodes].some(x=>x.nodeType===1&&x.matches?.('.nav-list'))))schedule()}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden','disabled','data-organized']});
 window.addEventListener('northstar:boot-complete',schedule);schedule();
})();

/* Polaris G3: navigation-only command palette. Existing routes retain authorization. */
(function(){
"use strict";
const mode=document.documentElement.dataset.polarisPlatform;
const north=mode==="northstar";
const recent=[];
const selector=north?".nav-list button.nav-item":".nw-navigation button[data-action=tab]";
const shell=()=>north?document.querySelector("#mainView:not(.hidden) .topbar"):document.querySelector(".nw-page-header");
const available=b=>b.isConnected&&!b.disabled&&!b.hidden&&!b.closest(".hidden,[hidden],[aria-hidden=true]");
const key=b=>north?(b.dataset.section||b.dataset.enterpriseOpen||b.dataset.northstarClinical||b.id):b.dataset.tab;
const label=b=>{if(!north)return b.querySelector(".nw-link-text")?.textContent.trim()||b.title;const c=b.cloneNode(true);c.querySelectorAll("svg,span").forEach(n=>n.remove());return c.textContent.trim()||b.textContent.trim()};
function routes(){const seen=new Set();return [...document.querySelectorAll(selector)].filter(available).map(b=>({id:key(b),label:label(b),button:b})).filter(x=>x.id&&x.label&&!seen.has(x.id)&&seen.add(x.id));}
let dialog,search,results,origin;
function close(){if(dialog?.open)dialog.close();}
function make(){
 dialog=document.createElement("dialog");dialog.className="polaris-command";dialog.setAttribute("aria-labelledby","polaris-command-title");
 dialog.innerHTML='<header><div><h2 id="polaris-command-title">Workspace search</h2><p>Open a tool available to your role.</p></div><button type="button" class="polaris-close">Close</button></header><label for="polaris-command-input">Find a workspace</label><input id="polaris-command-input" type="search" autocomplete="off" placeholder="Search available tools…"><div class="polaris-command-results" aria-live="polite"></div><footer>Enter to open first result · Escape to close</footer>';
 search=dialog.querySelector("input");results=dialog.querySelector(".polaris-command-results");
 dialog.querySelector(".polaris-close").onclick=close;
 dialog.addEventListener("close",()=>{if(origin?.isConnected)origin.focus()});
 search.addEventListener("input",render);
 search.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();results.querySelector("button")?.click()}else if(e.key==="ArrowDown"){e.preventDefault();results.querySelector("button")?.focus()}});
 document.body.append(dialog);
}
function render(){
 results.replaceChildren();const all=routes(),q=search.value.trim().toLowerCase();const filtered=all.filter(x=>x.label.toLowerCase().includes(q)||x.id.toLowerCase().includes(q));
 const add=(title,items)=>{if(!items.length)return;const h=document.createElement("h3");h.textContent=title;results.append(h);for(const item of items){const b=document.createElement("button");b.type="button";b.textContent=item.label;const arrow=document.createElement("span");arrow.textContent="›";arrow.setAttribute("aria-hidden","true");b.append(arrow);b.onclick=()=>{const current=routes().find(x=>x.id===item.id);if(!current){render();return}close();current.button.click()};results.append(b)}};
 const previous=q?[]:recent.map(id=>filtered.find(x=>x.id===id)).filter(Boolean);
 add("Recent workspaces",previous);add("Available workspaces",filtered.filter(x=>!previous.includes(x)));
 if(!filtered.length){const p=document.createElement("p");p.textContent="No matching workspaces.";results.append(p)}
}
function open(){if(!shell()||!routes().length||document.querySelector("dialog[open]:not(.polaris-command)"))return;if(!dialog)make();if(dialog.open)return;origin=document.activeElement;search.value="";render();dialog.showModal();search.focus()}
function mount(){const target=shell();if(!target){close();recent.length=0;return}if(!target.querySelector(".polaris-launch")){const b=document.createElement("button");b.type="button";b.className="polaris-launch";b.setAttribute("aria-keyshortcuts","Control+K Meta+K");b.innerHTML='Find tools <kbd>Ctrl K</kbd>';b.onclick=open;(target.querySelector(north?".topbar-actions":".nw-header-right")||target).prepend(b)}}
document.addEventListener("click",e=>{const b=e.target.closest?.(selector);if(!b||!available(b))return;const id=key(b);if(!id)return;const i=recent.indexOf(id);if(i>=0)recent.splice(i,1);recent.unshift(id);recent.splice(5)});
document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"&&shell()&&!document.querySelector("dialog[open]:not(.polaris-command)")){e.preventDefault();open()}});
let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;mount();if(dialog?.open&&!shell())close()})}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["class","hidden"]});mount();
})();

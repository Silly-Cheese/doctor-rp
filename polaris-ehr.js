import {VITALS,vitalHistory,vitalSeries} from "./polaris-ehr-model.mjs";
// Use existing chart DOM and already loaded encounters. No new reads or record access.
export function mountEhrNavigation(host,encounters,patientId){
 const nav=document.createElement("nav");nav.className="polaris-ehr-nav";nav.setAttribute("aria-label","Chart sections");
 const sections=[["Overview",".chart-grid"],["Visit history",".history-section:not([id])"],["Vitals","#polarisVitals"],["Insurance","#nmcPatientInsurance"],["Contacts","#nmcPatientContacts"],["Record quality","#nmcPatientQuality"],["Encounter care","#clinicalWorkspace"],["Clinical notes","#nmcRecordWorkspace"],["Attachments","#nmcAttachmentVault"]];
 const vital=document.createElement("section");vital.id="polarisVitals";vital.className="chart-section polaris-vitals";
 host.querySelector("#nmcPatientInsurance").before(vital);
 renderVitals(vital,vitalHistory(encounters,patientId));
 for(const [label,selector] of sections){if(selector!=="#clinicalWorkspace"&&!host.querySelector(selector))continue;const button=document.createElement("button");button.type="button";button.textContent=label;button.onclick=()=>{const target=host.querySelector(selector);if(!target?.isConnected||!host.closest("dialog")?.open)return;target.scrollIntoView({block:"start"});target.setAttribute("tabindex","-1");target.focus({preventScroll:true})};nav.append(button)}
 host.querySelector(".chart-banner").after(nav);
}
function renderVitals(host,history){
 host.innerHTML='<div class="chart-section-title"><p class="eyebrow">Longitudinal observations</p><h4>Historical vital signs</h4></div><p class="muted">Recorded triage observations by encounter arrival date; not continuous monitoring or clinical advice. Fictional RP data only.</p>';
 if(!history.length){const p=document.createElement("p");p.textContent="No triage observations recorded.";host.append(p);return}
 const label=document.createElement("label");label.textContent="Measurement ";const select=document.createElement("select");for(const [key,name,unit] of VITALS){const o=document.createElement("option");o.value=key;o.textContent=name+" ("+unit+")";select.append(o)}label.append(select);host.append(label);
 const graph=document.createElement("div");graph.className="polaris-vital-graph";host.append(graph);
 const draw=()=>{graph.replaceChildren();const points=vitalSeries(history,select.value).filter(p=>p.time>0);if(!points.length){graph.textContent="No dated measurements for this vital.";return}const min=Math.min(...points.map(p=>p.value)),max=Math.max(...points.map(p=>p.value)),lo=points[0].time,hi=points.at(-1).time;
 const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 600 190");svg.setAttribute("role","img");svg.setAttribute("aria-label",select.selectedOptions[0].textContent+" historical trend");
 const node=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text)n.textContent=text;svg.append(n);return n};
 const x=p=>45+(hi===lo?.5:(p.time-lo)/(hi-lo))*525,y=p=>150-(max===min?.5:(p.value-min)/(max-min))*115;
 node("line",{x1:45,x2:570,y1:150,y2:150,stroke:"#cbd5df"});node("text",{x:5,y:39,fill:"#506578","font-size":12},String(max));if(min!==max)node("text",{x:5,y:150,fill:"#506578","font-size":12},String(min));
 node("polyline",{points:points.map(p=>x(p)+","+y(p)).join(" "),fill:"none",stroke:"#176c72","stroke-width":2});
 for(const p of points){const circle=node("circle",{cx:x(p),cy:y(p),r:4,fill:"#176c72"});const title=document.createElementNS(ns,"title");title.textContent=new Date(p.time).toLocaleDateString()+": "+p.value;circle.append(title)}
 node("text",{x:45,y:178,fill:"#506578","font-size":12},new Date(lo).toLocaleDateString());if(hi!==lo)node("text",{x:570,y:178,fill:"#506578","font-size":12,"text-anchor":"end"},new Date(hi).toLocaleDateString());graph.append(svg)};
 select.addEventListener("change",draw);draw();
 const details=document.createElement("details");const summary=document.createElement("summary");summary.textContent="View recorded observations ("+history.length+")";details.append(summary);
 const wrap=document.createElement("div");wrap.className="polaris-vital-table";const table=document.createElement("table"),head=table.createTHead().insertRow();for(const name of ["Arrival date",...VITALS.map(x=>x[1]+" ("+x[2]+")"),"Blood pressure"]){const th=document.createElement("th");th.scope="col";th.textContent=name;head.append(th)}
 const body=table.createTBody();for(const row of [...history].reverse()){const tr=body.insertRow();for(const v of [row.time?new Date(row.time).toLocaleString():"Date unknown",...VITALS.map(x=>row.values[x[0]]??"—"),row.bp||"—"])tr.insertCell().textContent=v}wrap.append(table);details.append(wrap);host.append(details)
}

// Read-only presentation model for existing encounter census. No authorization decisions.
const norm=v=>String(v??"").toLowerCase().trim();
const time=e=>e.arrivalAt?.toMillis?.()??(Number(e.arrivalAt?.seconds)||0)*1000;
export const critical=e=>e.initialPriority==="critical"||([1,2].includes(Number(e.triage?.acuity)));
export function census(encounters,patients,{waiting=false,term="",filter="all",sort="priority"}={}){
 const index=new Map(patients.map(p=>[p.id,p]));
 const all=encounters.filter(e=>e.status!=="discharged"&&(!waiting||["waiting","triage"].includes(e.status)));
 const rows=all.filter(e=>{
 const p=index.get(e.patientId);
 const fields=[e.patientName,p?.firstName,p?.lastName,e.mrn,p?.mrn,e.room,e.triage?.room,e.department,e.providerName];
 if(term&&!norm(term).split(/\s+/).every(t=>norm(fields.join(" ")).includes(t)))return false;
 return filter==="all"||(filter==="critical"?critical(e):filter==="unassigned"?!e.providerUid:filter===e.status);
 }).sort((a,b)=>sort==="newest"?time(b)-time(a):sort==="oldest"?time(a)-time(b):Number(critical(b))-Number(critical(a))||time(a)-time(b));
 return {rows,summary:{total:all.length,critical:all.filter(critical).length,unassigned:all.filter(e=>!e.providerUid).length,ready:all.filter(e=>e.status==="ready-discharge").length}};
}

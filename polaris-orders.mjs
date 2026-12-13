// Polaris G7: read-only queue helpers for fictional clinical records.
const norm=v=>String(v??"").trim().toLowerCase();
const time=x=>x.createdAt?.toMillis?.()??(Number(x.createdAt?.seconds)||0)*1000;
export const closedOrder=x=>["complete","completed","cancelled","administered","held","refused"].includes(x.status);
export function clinicalQueue(items,{term="",category="all",status="all",kind="orders",page=1,size=25}={}){
 const matches=items.filter(x=>{
 const hay=norm([x.name,x.orderName,x.patientName,x.mrn,x.category,x.serviceCode].join(" "));
 return norm(term).split(/\s+/).every(t=>hay.includes(t))&&(category==="all"||x.category===category)&&
 (status==="all"||(status==="open"?!closedOrder(x):status==="closed"?closedOrder(x):status==="unreviewed"?x.status!=="reviewed":status==="abnormal"?x.abnormal===true:status==="stat"?x.priority==="stat":x.status===status));
 }).sort((a,b)=>kind==="orders"?Number(b.priority==="stat")-Number(a.priority==="stat")||time(b)-time(a):time(b)-time(a));
 const pages=Math.max(1,Math.ceil(matches.length/size));page=Math.max(1,Math.min(pages,page));
 return {rows:matches.slice((page-1)*size,page*size),total:matches.length,page,pages};
}
export function serviceMatches(items,group,term){return items.filter(x=>x.group===group&&norm([x.name,x.serviceCode].join(" ")).includes(norm(term)))}

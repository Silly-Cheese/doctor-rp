// Polaris G4: pure registry helpers; no network, storage, or access decisions.
export const PAGE_SIZES=[25,50,100];
const normalize=value=>String(value??"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const timestamp=value=>typeof value?.toMillis==="function"?value.toMillis():Number(value?.seconds||0)*1000;
export function registryModel(patients,encounters,{term="",filter="all",sort="recent",page=1,size=25}={}){
 const active=new Map();
 for(const e of encounters){if(e.status!=="discharged"&&!active.has(e.patientId))active.set(e.patientId,e)}
 const tokens=normalize(term).split(" ").filter(Boolean);
 const isIdentity=p=>p.identityStatus==="unidentified"||/^(john|jane) doe$/i.test(normalize([p.firstName,p.lastName].join(" ")))||/unidentified|unknown/i.test([p.firstName,p.lastName].join(" "));
 const isDeceased=p=>p.vitalStatus==="deceased"||p.currentStatus==="deceased";
 const waiting=p=>["waiting","triage"].includes(active.get(p.id)?.status);
 const matches=patients.filter(p=>{
  const e=active.get(p.id);
  // Locked profiles are searchable by name/MRN only, not contact information.
  const fields=[p.firstName,p.lastName,p.mrn,...(p.profileLocked?[]:[p.phone,p.dob])];
  const hay=normalize(fields.join(" "));
  if(!tokens.every(t=>hay.includes(t.replace(/,$/,""))))return false;
  if(filter==="active")return !!e;
  if(filter==="waiting")return waiting(p);
  if(filter==="admitted")return e?.status==="admitted"||p.currentStatus==="admitted";
  if(filter==="inactive")return !e;
  if(filter==="identity")return isIdentity(p);
  if(filter==="deceased")return isDeceased(p);
  if(filter==="locked")return p.profileLocked===true;
  return true;
 }).sort((a,b)=>{
  const byName=String(a.lastName||"").localeCompare(String(b.lastName||""))||String(a.firstName||"").localeCompare(String(b.firstName||""));
  const primary=sort==="name"?byName:sort==="mrn"?String(a.mrn||"").localeCompare(String(b.mrn||""),undefined,{numeric:true}):timestamp(b.lastCheckInAt||b.createdAt)-timestamp(a.lastCheckInAt||a.createdAt);
  return primary||byName||String(a.id).localeCompare(String(b.id));
 });
 size=PAGE_SIZES.includes(Number(size))?Number(size):25;
 const pages=Math.max(1,Math.ceil(matches.length/size));
 page=Math.max(1,Math.min(pages,Math.trunc(Number(page)||1)));
 const offset=(page-1)*size;
 return {rows:matches.slice(offset,offset+size),total:matches.length,page,pages,size,first:matches.length?offset+1:0,last:Math.min(offset+size,matches.length),summary:{total:patients.length,active:patients.filter(p=>active.has(p.id)).length,waiting:patients.filter(waiting).length,identity:patients.filter(isIdentity).length}};
}

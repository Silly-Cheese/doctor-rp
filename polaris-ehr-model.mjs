// Polaris G5: pure fictional chart presentation helpers.
export const NOTE_TEMPLATES={
 soap:{title:"SOAP note",sections:["Subjective","Objective","Assessment","Plan"]},
 progress:{title:"Progress note",sections:["Interval history","Current findings","Assessment","Plan","Follow-up"]},
 consult:{title:"Consultation note",sections:["Reason for consultation","Relevant history","Findings","Assessment","Recommendations"]},
 nursing:{title:"Nursing note",sections:["Observations","Interventions","Response","Handoff"]},
 discharge:{title:"Discharge summary",sections:["Reason for visit","Course of encounter","Final assessment","Disposition","Follow-up instructions"]}
};
export function noteTemplate(key){const t=NOTE_TEMPLATES[key];return t?{title:t.title,body:t.sections.map(s=>s+":\n").join("\n")}:null}
export const VITALS=[["heartRate","Heart rate","bpm"],["respirations","Respirations","/min"],["spo2","Oxygen saturation","%"],["temperature","Temperature","°F"],["pain","Pain","/10"]];
export function vitalHistory(encounters,patientId){
 return encounters.filter(e=>e.patientId===patientId&&e.triage).map(e=>{
 const raw=e.arrivalAt;const time=typeof raw?.toMillis==="function"?raw.toMillis():Number(raw?.seconds||0)*1000;
 const values={};for(const [key] of VITALS){const v=e.triage[key];if(v!==null&&v!==undefined&&String(v).trim()!==""&&Number.isFinite(Number(v)))values[key]=Number(v)}
 return {id:e.id,time:Number.isFinite(time)?time:0,values,bp:String(e.triage.bloodPressure||"")};
 }).sort((a,b)=>a.time-b.time||String(a.id).localeCompare(String(b.id)));
}
export function vitalSeries(history,key){return history.filter(x=>Object.hasOwn(x.values,key)).map(x=>({time:x.time,value:x.values[key]}))}

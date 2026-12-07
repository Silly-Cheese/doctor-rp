const {onCall,HttpsError}=require("firebase-functions/v2/https");
const admin=require("firebase-admin");
admin.initializeApp();
const db=admin.firestore();
const requireUser=async request=>{
  if(!request.auth)throw new HttpsError("unauthenticated","Please sign in.");
  const uid=request.auth.uid;
  const snap=await db.doc("users/"+uid).get();
  if(!snap.exists||snap.get("status")!=="active")
    throw new HttpsError("permission-denied","An active staff account is required.");
  return {uid,role:snap.get("role"),permissions:snap.get("permissions")||{}};
};
exports.northstarHealth=onCall({region:"us-central1",timeoutSeconds:20},async request=>{
 const actor=await requireUser(request);
 return {service:"northstar-backend",status:"ready",version:"2026-10-22-audit",role:actor.role};
});


/** Northstar 3.0 — server-side read-only integrity diagnostics.
 *  Neither action deletes records, merges identities, or changes an invoice.
 */
const boundedRead=async(name,limit=500)=>{
 const snapshot=await db.collection(name).limit(limit).get();
 return {records:snapshot.docs.map(doc=>({id:doc.id,...doc.data()})),truncated:snapshot.size===limit};
};
const requireAdministrator=async request=>{
 const user=await requireUser(request);
 if(user.role!=="administrator")throw new HttpsError("permission-denied","Administrator clearance required.");
 return user;
};
exports.northstarV3Integrity=onCall({region:"us-central1",timeoutSeconds:45,memory:"512MiB"},async request=>{
 const actor=await requireAdministrator(request);
 const collections=["patients","encounters","orders","results","procedures","medicationAdministrations","admissions","billingAccounts","tasks","emsArrivals"];
 const loaded=await Promise.all(collections.map(name=>boundedRead(name)));
 const data=Object.fromEntries(collections.map((n,i)=>[n,loaded[i].records]));
 const patientIds=new Set(data.patients.map(x=>x.id));
 const encounterIds=new Map(data.encounters.map(x=>[x.id,x]));
 const issues=[];
 const add=(collection,id,reason)=>{if(issues.length<250)issues.push({collection,id,reason});};
 for(const name of collections.slice(1))for(const item of data[name]){
  if(item.patientId&&!patientIds.has(item.patientId))add(name,item.id,"missing-patient");
  if(item.encounterId&&!encounterIds.has(item.encounterId))add(name,item.id,"missing-encounter");
  if(item.patientId&&item.encounterId&&encounterIds.has(item.encounterId)&&encounterIds.get(item.encounterId).patientId!==item.patientId)
   add(name,item.id,"patient-encounter-mismatch");
 }
 const mrns=new Map();
 for(const p of data.patients){const mrn=String(p.mrn||"").trim().toLowerCase();if(!mrn)continue;if(mrns.has(mrn))add("patients",p.id,"duplicate-mrn");else mrns.set(mrn,p.id);}
 return {version:"northstar-3.0",readOnly:true,actorRole:actor.role,checked:Object.fromEntries(collections.map((n,i)=>[n,loaded[i].records.length])),
  incomplete:collections.filter((n,i)=>loaded[i].truncated),issues,issueLimitReached:issues.length===250,
  note:"Read-only bounded diagnostic. No patient records were modified or deleted."};
});
exports.northstarV3BillingAudit=onCall({region:"us-central1",timeoutSeconds:45,memory:"512MiB"},async request=>{
 const actor=await requireUser(request);
 if(actor.role!=="administrator"&&actor.permissions?.billingManage!==true)
  throw new HttpsError("permission-denied","Billing Management access required.");
 const data=await boundedRead("billingAccounts",500);
 const issues=[];
 for(const a of data.records){
  const lines=Array.isArray(a.lineItems)?a.lineItems:[];
  const sum=lines.reduce((n,l)=>n+(Number(l.amountCents)||0),0);
  const charged=Number(a.chargeCents)||0;
  if(sum!==charged)issues.push({invoiceId:a.id,reason:"line-total-mismatch",differenceCents:sum-charged});
  const expectedPatient=charged-(Number(a.waivedCents)||0)-(Number(a.insuranceEstimatedCents)||0)-(Number(a.patientPaidCents)||0);
  if(expectedPatient!==(Number(a.patientBalanceCents)||0))issues.push({invoiceId:a.id,reason:"patient-allocation-mismatch",differenceCents:expectedPatient-(Number(a.patientBalanceCents)||0)});
  const expectedInsurer=(Number(a.insuranceEstimatedCents)||0)-(Number(a.insuranceReceivedCents)||0);
  if(expectedInsurer!==(Number(a.insurerBalanceCents)||0))issues.push({invoiceId:a.id,reason:"insurer-allocation-mismatch",differenceCents:expectedInsurer-(Number(a.insurerBalanceCents)||0)});
  if(issues.length>=200)break;
 }
 return {version:"northstar-3.0",readOnly:true,checked:data.records.length,incomplete:data.truncated,
  issues,issueLimitReached:issues.length>=200,note:"No invoice amounts were changed. Review discrepancies in Billing & Revenue."};
});


/** Northstar 4.0 surgery case preparation (roleplay only).
 * Deterministic IDs + Firestore transaction make duplicate Cloud Function delivery safe.
 * No medications are prescribed/administered; no financial charges are posted.
 */
const {onDocumentCreated}=require("firebase-functions/v2/firestore");
exports.northstarV4PrepareSurgery=onDocumentCreated({
 document:"nmcSurgicalCases/{caseId}",region:"us-central1",retry:false
},async event=>{
 const record=event.data?.data(),caseId=event.params.caseId;
 if(!record||!record.patientId||!record.encounterId||record.status!=="scheduled")return;
 const sterile=db.doc("nmcSterileRequests/surgery_"+caseId),transport=db.doc("nmcTransportRequests/surgery_"+caseId);
 await db.runTransaction(async transaction=>{
  const [sterileSnap,transportSnap]=await Promise.all([transaction.get(sterile),transaction.get(transport)]);
  const shared={surgeryId:caseId,patientId:record.patientId,encounterId:record.encounterId,
   patientName:record.patientName||"",priority:record.priority||"routine",createdAt:admin.firestore.FieldValue.serverTimestamp(),
   updatedAt:admin.firestore.FieldValue.serverTimestamp(),createdBy:"system:northstarV4PrepareSurgery",updatedBy:"system:northstarV4PrepareSurgery",source:"surgical-case"};
  if(!sterileSnap.exists)transaction.create(sterile,{...shared,procedureName:record.procedureName||"Procedure",
   room:record.room||"",status:"requested",note:"Verify available instrument sets and record sterilization readiness before surgery."});
  if(!transportSnap.exists)transaction.create(transport,{...shared,origin:"Current patient location",destination:record.room||"Operating Room",
   assignedUid:"",status:"requested",note:"Verify patient identity and handoff before transport."});
 });
});


/** Profile lock passcodes: private server-only records, scoped to account and lock epoch. */
const {randomBytes,scryptSync,timingSafeEqual}=require("node:crypto");
const lockOptions={region:"us-central1",timeoutSeconds:30};
const validId=v=>typeof v==="string"&&v.length>0&&v.length<=128&&!v.includes("/");
const lockAudit=(tx,actor,type,patientId,targetUid)=>tx.create(db.collection("profileAuthorizationAudit").doc(),{actorUid:actor.uid,type,patientId,targetUid,at:admin.firestore.FieldValue.serverTimestamp()});
exports.northstarProfileAuthorization=onCall(lockOptions,async request=>{
 const actor=await requireUser(request),data=request.data||{}, {action,patientId}=data;
 if(!validId(patientId))throw new HttpsError("invalid-argument","Select a patient.");
 const target=["authorize","selfCode","authorizeCredential","sessionStatus","updateReason"].includes(action)?actor.uid:data.targetUid||actor.uid;
 if(!validId(target))throw new HttpsError("invalid-argument","Select a staff account.");
 const patient=db.doc("patients/"+patientId), entry=patient.collection("profileAuthorizationPrivate").doc(target);
 const setup=db.doc("system/setup"), targetUser=db.doc("users/"+target), session=patient.collection("profileAuthorizationSessions").doc(actor.uid);
 const result=await db.runTransaction(async tx=>{
  const [p,e,s,u,g]=await Promise.all([tx.get(patient),tx.get(entry),tx.get(setup),tx.get(targetUser),tx.get(session)]);
  if(!p.exists||p.get("profileLocked")!==true)throw new HttpsError("failed-precondition","Profile is not locked.");
  const epoch=Number(p.get("profileLockEpoch")||0), owner=s.get("initializedBy")===actor.uid;
  const manager=owner||(actor.role==="administrator"&&p.get("profileLockedByUid")===actor.uid);
  const existing=e.exists&&e.get("epoch")===epoch?e.data():{};
  const authorized=g.exists&&g.get("epoch")===epoch&&Number(g.get("expiresAt"))>Date.now();
  const grant=()=>{const expiresAt=Date.now()+15*60000;tx.set(session,{epoch,expiresAt});return {ok:true,epoch,expiresAt};};
  if(action==="sessionStatus")return {ok:authorized,epoch,expiresAt:authorized?g.get("expiresAt"):0};
  if(action==="authorizeCredential"){
   const issuer=p.get("profileLockedByUid");
   if(!validId(issuer))throw new HttpsError("failed-precondition","Lock issuer is missing.");
   const issuerUser=await tx.get(db.doc("users/"+issuer));
   const raw=String(data.code||"").trim(),parts=raw.split("|"),credential=parts.length===4&&parts[0]==="NORTHSTAR-STAFF"?parts[3]:raw;
   const canonical=credential.toUpperCase().replace(/[^A-Z0-9]/g,"");
   const hash=require("node:crypto").createHash("sha256").update(canonical).digest("hex");
   const attempt=patient.collection("profileAuthorizationAttempts").doc(actor.uid),a=await tx.get(attempt);
   const previous=a.exists&&a.get("epoch")===epoch?a.data():{};
   if(Number(previous.blockedUntil||0)>Date.now())return {ok:false,blocked:true};
   const ok=canonical.length===20&&issuerUser.exists&&issuerUser.get("status")==="active"&&issuerUser.get("staffIdStatus")!=="revoked"&&issuerUser.get("staffCredentialHash")===hash&&(!(parts.length===4)||parts[1]===issuer&&parts[2]===issuerUser.get("staffId"));
   const failed=ok?0:Number(previous.failed||0)+1;
   tx.set(attempt,{epoch,failed:failed>=5?0:failed,blockedUntil:failed>=5?Date.now()+15*60000:0});
   lockAudit(tx,actor,ok?"credential-accepted":"credential-rejected",patientId,actor.uid);
   return ok?grant():{ok:false};
  }
  if(action==="updateReason"){
   if(!manager||!authorized)throw new HttpsError("permission-denied","Authorize the profile before changing its lock.");
   const reason=String(data.reason||"").trim();if(reason.length<5||reason.length>1000)throw new HttpsError("invalid-argument","Enter a reason of 5–1000 characters.");
   tx.update(patient,{profileLockReason:reason,updatedAt:admin.firestore.FieldValue.serverTimestamp()});lockAudit(tx,actor,"lock-reason-updated",patientId,actor.uid);return {ok:true};
  }
  if(action==="status"){
   if(target!==actor.uid&&!manager)throw new HttpsError("permission-denied","Not authorized.");
   return {manager,authorized,enabled:!!existing.enabled,canCreate:!!existing.canCreate,hasCode:!!existing.hash};
  }
  if(action==="delegate"||action==="revoke"){
   if(!manager||!authorized)throw new HttpsError("permission-denied","Authorize the profile before managing staff access.");
   if(action==="delegate"&&(!u.exists||u.get("status")!=="active"))throw new HttpsError("failed-precondition","Staff must be active.");
   tx.set(entry,action==="delegate"?{...existing,epoch,enabled:true,canCreate:data.canCreate===true,failed:0,blockedUntil:0}:{epoch,enabled:false,canCreate:false,failed:0,blockedUntil:0});
   if(action==="revoke")tx.delete(patient.collection("profileAuthorizationSessions").doc(target));
   lockAudit(tx,actor,action,patientId,target);return {ok:true};
  }
  if(action==="selfCode"||action==="assignCode"){
   if(action==="assignCode"?!(manager&&authorized):!((manager&&authorized)||(!manager&&existing.enabled&&existing.canCreate)))throw new HttpsError("permission-denied","Code creation is not allowed.");
   if(!u.exists||u.get("status")!=="active")throw new HttpsError("failed-precondition","Staff must be active.");
   const code=String(data.code||"");
   if(!/^\d{8,12}$/.test(code)||/^([0-9])\1+$/.test(code))throw new HttpsError("invalid-argument","Use an 8–12 digit passcode, not repeated digits.");
   const salt=randomBytes(16).toString("hex"),hash=scryptSync(code,salt,32).toString("hex");
   tx.set(entry,{epoch,enabled:true,canCreate:existing.canCreate===true||target===actor.uid&&manager,salt,hash,failed:0,blockedUntil:0});
   lockAudit(tx,actor,action,patientId,target);return {ok:true};
  }
  if(action==="authorize"){
   if(!existing.enabled||!existing.hash)return {ok:false};
   const now=Date.now();if(Number(existing.blockedUntil||0)>now)return {ok:false,blocked:true};
   const code=String(data.code||"");
   const ok=/^\d{8,12}$/.test(code)&&timingSafeEqual(Buffer.from(existing.hash,"hex"),scryptSync(code,existing.salt,32));
   const failures=ok?0:Number(existing.failed||0)+1;
   tx.update(entry,{failed:failures>=5?0:failures,blockedUntil:failures>=5?now+15*60000:0});
   lockAudit(tx,actor,ok?"passcode-accepted":"passcode-rejected",patientId,target);
   return ok?grant():{ok:false};
  }
  throw new HttpsError("invalid-argument","Unknown authorization action.");
 });
 if(["authorize","authorizeCredential"].includes(action)&&!result.ok)throw new HttpsError(result.blocked?"resource-exhausted":"permission-denied",result.blocked?"Too many attempts. Try again later.":"Passcode rejected or not assigned.");
 return result;
});

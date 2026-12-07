
import { getApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, onSnapshot, setDoc, updateDoc, writeBatch, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js";
const app = getApp();
const passcodeCall=httpsCallable(getFunctions(app,"us-central1"),"northstarProfileAuthorization");
const passcodeAction=async(action,patientId,extra={})=>(await passcodeCall({action,patientId,...extra})).data;
const auth = getAuth(app);
const db = getFirestore(app);
const ACCESS_MINUTES = 15;
const ROLES = {administrator:"Administrator",physician:"Physician",nurse:"Registered Nurse",registration:"Registration",technician:"Clinical Technician",staff:"Clinical Staff"};
const state = {profile:null,users:[],patients:[],selectedPatientId:null,verifyMode:"general",verifyPatientId:null,scanner:null,stream:null,loop:0,busy:false,unsubs:[],provisioning:new Set(),queued:false,patientIndex:new Map(),userIndex:new Map(),dirty:new Set(),observer:null,provisionRunning:false};

function safe(v){return String(v==null?"":v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;");}
function toast(m){const n=document.querySelector("#toast");if(!n)return;n.textContent=m;n.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(function(){n.classList.remove("show");},3400);}
function patientById(id){return state.patientIndex.get(id)||null;}
function userById(id){return state.userIndex.get(id)||null;}
function isAdmin(){return state.profile&&state.profile.status==="active"&&state.profile.role==="administrator";}
function roleLabel(u){const k=u&&u.requestedRole&&u.requestedRole!=="staff"?u.requestedRole:u&&u.role;return ROLES[k]||ROLES[u&&u.role]||"Clinical Staff";}
function audit(type,details){if(!auth.currentUser)return Promise.resolve();return setDoc(doc(collection(db,"auditEvents")),Object.assign({type:type,actorUid:auth.currentUser.uid,actorName:state.profile&&state.profile.displayName||"Northstar Staff",at:serverTimestamp()},details||{})).catch(function(){});}

function ensureUi(){
  if(!document.querySelector("link[data-record-lock]")){const l=document.createElement("link");l.rel="stylesheet";l.dataset.recordLock="1";l.href="northstar-record-lock.css?v=20261207-v2";document.head.appendChild(l);}
  if(!document.querySelector("#staffIdDialog")){
    document.body.insertAdjacentHTML("beforeend",
      '<dialog id="staffIdDialog" class="modal"><div class="modal-card">'+
      '<div class="modal-header"><div><p class="eyebrow">Northstar Workforce Identity</p><h3>Staff ID Badge</h3></div><button class="icon-button" type="button" data-rl-close="staffIdDialog">x</button></div>'+
      '<div id="staffIdBody" class="modal-body"></div>'+
      '<div class="modal-footer"><button class="secondary-button" type="button" data-rl-close="staffIdDialog">Close</button><button id="printStaffId" class="primary-button" type="button">Print Staff ID</button></div></div></dialog>'+
      '<dialog id="staffVerifyDialog" class="modal"><div class="modal-card record-lock-gate-card">'+
      '<div class="modal-header"><div><p id="staffVerifyEyebrow" class="eyebrow">Workforce Identity</p><h3 id="staffVerifyTitle">Scan Staff ID</h3></div><button class="icon-button" type="button" data-rl-close="staffVerifyDialog">x</button></div>'+
      '<div class="modal-body"><div id="staffVerifyContext"></div><div class="record-lock-methods">'+
      '<section class="record-lock-method"><strong>Scan Staff ID</strong><div class="record-lock-camera"><video id="staffVerifyVideo" autoplay playsinline muted></video><div class="staff-scan-reticle"></div></div>'+
      '<p id="staffVerifyStatus" class="staff-scanner-status">Camera ready.</p><div class="field-row"><button id="startStaffVerifyCamera" class="primary-button" type="button">Start Camera</button><label class="secondary-button" for="staffVerifyPhoto">Scan Photo</label><input id="staffVerifyPhoto" type="file" accept="image/*" capture="environment" hidden></div></section>'+
      '<section class="record-lock-method"><strong>Enter Credential</strong><div class="record-lock-manual"><label><span>Staff ID credential</span><input id="staffVerifyManual" autocomplete="off" placeholder="ABCDE-FGHIJ-KLMNO-PQRST"></label>'+
      '<button id="verifyStaffCredential" class="primary-button" type="button">Verify Credential</button><p class="form-note">The visible Staff ID number is not the access credential. Scan the badge or enter the credential printed on it.</p></div></section>'+
      '</div><div id="staffVerifyResult"></div></div></div></dialog>'+
      '<dialog id="recordLockDialog" class="modal"><form id="recordLockForm" class="modal-card">'+
      '<div class="modal-header"><div><p class="eyebrow">Administrative Record Control</p><h3>Lock Patient Profile</h3></div><button class="icon-button" type="button" data-rl-close="recordLockDialog">x</button></div>'+
      '<div class="modal-body form-grid"><div id="recordLockContext" class="patient-context"></div><p class="form-banner">The profile remains visible in search with the lock reason, but the chart requires the issuing employee Staff ID credential.</p>'+
      '<label><span>Required lock reason</span><textarea id="recordLockReason" rows="4" minlength="5" required placeholder="Explain why this profile is being restricted."></textarea></label></div>'+
      '<div class="modal-footer"><button class="secondary-button" type="button" data-rl-close="recordLockDialog">Cancel</button><button class="danger-button" type="submit">Lock Profile</button></div></form></dialog>'+
      '<dialog id="recordUnlockDialog" class="modal"><form id="recordUnlockForm" class="modal-card">'+
      '<div class="modal-header"><div><p class="eyebrow">Administrative Record Control</p><h3>Remove Profile Lock</h3></div><button class="icon-button" type="button" data-rl-close="recordUnlockDialog">x</button></div>'+
      '<div class="modal-body form-grid"><div id="recordUnlockContext" class="patient-context"></div><label><span>Required removal reason</span><textarea id="recordUnlockReason" rows="4" minlength="5" required></textarea></label></div>'+
      '<div class="modal-footer"><button class="secondary-button" type="button" data-rl-close="recordUnlockDialog">Cancel</button><button class="danger-button" type="submit">Remove Lock</button></div></form></dialog>'
    );
  }
  const footer=document.querySelector(".sidebar-footer");
  if(footer&&!document.querySelector("#myStaffIdButton")){const b=document.createElement("button");b.id="myStaffIdButton";b.type="button";b.className="text-button staff-id-footer-button";b.textContent="My Staff ID";footer.insertBefore(b,document.querySelector("#signOutButton"));}
}

function bindUi(){
  const panel=document.createElement("section");
  panel.id="profilePasscodePanel";panel.className="record-lock-method";panel.hidden=true;
  panel.innerHTML='<h3>Authorization passcode</h3><p>Use your assigned code instead of scanning a badge.</p><label>Personal passcode<input id="profilePasscode" type="password" inputmode="numeric" autocomplete="off" maxlength="12"></label><button type="button" class="primary-button" id="profilePasscodeAccess">Authorize access</button><button type="button" class="secondary-button" id="profilePasscodeSelf" hidden>Set my passcode</button><div id="profilePasscodeManagement" hidden><label>Staff member<select id="profilePasscodeStaff"></select></label><button type="button" class="secondary-button" id="profilePasscodeDelegate">Allow staff to create code</button><button type="button" class="secondary-button" id="profilePasscodeAssign">Assign passcode</button><button type="button" class="secondary-button" id="profilePasscodeRevoke">Revoke authorization</button></div>';
  document.querySelector("#staffVerifyContext").after(panel);
  const tabs=document.createElement("div");tabs.id="rlMethodTabs";tabs.className="rl-tabs";tabs.innerHTML='<button type="button" data-method="passcode">Passcode</button><button type="button" data-method="manual">Staff credential</button><button type="button" data-method="scan">Scan badge</button>';
  panel.before(tabs);tabs.addEventListener("click",e=>{const b=e.target.closest("[data-method]");if(b)selectMethod(b.dataset.method);});
  const hint=document.createElement("p");hint.id="rlPasscodeHint";hint.className="form-note";panel.append(hint);
  document.querySelector("#profilePasscodeManagement").insertAdjacentHTML("afterbegin",'<h4>Staff authorization</h4><p class="form-note">Select a staff member. Enter a new code above to assign it, or allow self-setup.</p>');
  panel.insertAdjacentHTML("beforeend",'<div id="rlReasonEdit" hidden><label>Lock reason<textarea id="rlNewReason" rows="2"></textarea></label><button type="button" class="secondary-button" id="rlSaveReason">Save lock reason</button></div>');
  document.querySelector("#rlSaveReason").addEventListener("click",async()=>{const p=patientById(state.verifyPatientId);if(!p||!hasAccess(p))return;try{await passcodeAction("updateReason",p.id,{reason:document.querySelector("#rlNewReason").value});toast("Lock reason updated.");}catch(e){verifyMessage(e.message,false);}});

  const run=async(action)=>{
    const p=patientById(state.verifyPatientId),code=document.querySelector("#profilePasscode").value,targetUid=document.querySelector("#profilePasscodeStaff").value;
    if(!p||state.busy)return;
    if(action!=="authorize"&&action!=="selfCode"&&!hasAccess(p)){verifyMessage("Authorize the profile first.",false);return;}
    if(["delegate","assignCode","revoke"].includes(action)&&!targetUid){verifyMessage("Select a staff member.",false);return;}
    if(action==="revoke"&&!confirm("Revoke this staff member’s passcode access?"))return;
    state.busy=true;
    try{
      const result=await passcodeAction(action,p.id,{code,targetUid,canCreate:true});
      document.querySelector("#profilePasscode").value="";
      if(action==="authorize"){if(result.epoch!==Number(p.profileLockEpoch||0))throw Error("Lock changed. Reopen this profile.");await grantAccess(p,null,"authorization-passcode",result);}
      else{toast("Authorization updated.");await refreshPasscodePanel(p);}
    }catch(e){verifyMessage(e.message||"Authorization failed.",false);}finally{state.busy=false;}
  };
  for(const [id,action] of [["Access","authorize"],["Self","selfCode"],["Delegate","delegate"],["Assign","assignCode"],["Revoke","revoke"]])document.querySelector("#profilePasscode"+id).addEventListener("click",()=>run(action));

  document.querySelectorAll("[data-rl-close]").forEach(function(b){b.addEventListener("click",function(){if(b.dataset.rlClose==="staffVerifyDialog")stopScanner();document.querySelector("#"+b.dataset.rlClose)?.close();});});
  document.querySelector("#myStaffIdButton")?.addEventListener("click",function(){openBadge(auth.currentUser&&auth.currentUser.uid);});
  document.querySelector("#printStaffId")?.addEventListener("click",printBadge);
  document.querySelector("#startStaffVerifyCamera")?.addEventListener("click",startScanner);
  document.querySelector("#verifyStaffCredential")?.addEventListener("click",function(){handleCredential(document.querySelector("#staffVerifyManual")?.value||"","manual");});
  document.querySelector("#staffVerifyPhoto")?.addEventListener("change",scanPhoto);
  document.querySelector("#staffVerifyDialog")?.addEventListener("close",stopScanner);
  document.querySelector("#recordLockForm")?.addEventListener("submit",submitLock);
  document.querySelector("#recordUnlockForm")?.addEventListener("submit",submitUnlock);
}

function rand(n){const chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789",bytes=new Uint8Array(n);crypto.getRandomValues(bytes);return Array.from(bytes,function(b){return chars[b%chars.length];}).join("");}
function makeStaffId(){const used=new Set(state.users.map(function(u){return u.staffId;}).filter(Boolean));let id;do{id="NS-"+rand(6);}while(used.has(id));return id;}
function makeCredential(){return rand(20).match(/.{1,5}/g).join("-");}
function canonical(v){return String(v||"").toUpperCase().replace(/[^A-Z0-9]/g,"");}
async function digest(v){const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical(v)));return Array.from(new Uint8Array(d),function(x){return x.toString(16).padStart(2,"0");}).join("");}
function qrPayload(uid,staffId,credential){return "NORTHSTAR-STAFF|"+uid+"|"+staffId+"|"+canonical(credential);}
function parsePayload(v){const p=String(v||"").trim().split("|");return p.length===4&&p[0]==="NORTHSTAR-STAFF"?{uid:p[1],staffId:p[2],credential:p[3]}:null;}

async function issueStaffId(uid,force,silent){
  if(!isAdmin()||!uid)return null;
  const u=userById(uid);if(!u||u.status!=="active"||state.provisioning.has(uid))return null;
  if(!force&&u.staffId&&u.staffCredentialHash)return null;
  state.provisioning.add(uid);
  try{
    const staffId=u.staffId||makeStaffId(),credential=makeCredential(),credentialHash=await digest(credential),batch=writeBatch(db);
    batch.set(doc(db,"staffCredentials",uid),{uid:uid,staffId:staffId,credential:credential,credentialHash:credentialHash,status:"active",issuedAt:serverTimestamp(),issuedBy:auth.currentUser.uid,issuedByName:state.profile.displayName||"Northstar Administrator"});
    batch.update(doc(db,"users",uid),{staffId:staffId,staffCredentialHash:credentialHash,staffIdStatus:"active",staffIdIssuedAt:serverTimestamp(),staffIdIssuedBy:auth.currentUser.uid,staffIdVersion:Number(u.staffIdVersion||0)+1});
    batch.set(doc(collection(db,"auditEvents")),{type:force?"staff-id-reissued":"staff-id-issued",staffUid:uid,staffName:u.displayName||"Northstar Staff",staffId:staffId,actorUid:auth.currentUser.uid,actorName:state.profile.displayName||"Northstar Administrator",at:serverTimestamp()});
    await batch.commit();if(!silent)toast((force?"Staff ID reissued for ":"Staff ID issued for ")+(u.displayName||"Northstar Staff")+".");return credential;
  }catch(_){if(!silent)toast("Unable to issue Staff ID.");return null;}finally{state.provisioning.delete(uid);}
}
async function provisionMissing(){if(!isAdmin())return;const list=state.users.filter(function(u){return u.status==="active"&&(!u.staffId||!u.staffCredentialHash);});for(const u of list)await issueStaffId(u.uid||u.id,false,true);}
async function getCredential(uid){try{const s=await getDoc(doc(db,"staffCredentials",uid));return s.exists()?s.data():null;}catch(_){return null;}}

async function openBadge(uid){
  if(!uid)return;
  let u=userById(uid)||(uid===(auth.currentUser&&auth.currentUser.uid)?state.profile:null);if(!u)return;
  if((!u.staffId||!u.staffCredentialHash)&&isAdmin()){await issueStaffId(uid,false);u=userById(uid)||u;}
  if(!u.staffId){toast("This staff account does not have a Staff ID yet.");return;}
  const sec=await getCredential(uid);if(!sec||!sec.credential){toast(isAdmin()?"This badge must be reissued before it can be printed.":"Ask an administrator to reissue your Staff ID.");return;}
  let qr="";
  try{const m=await import("https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm"),q=m.default||m;qr=await q.toDataURL(qrPayload(uid,u.staffId,sec.credential),{margin:1,width:220,errorCorrectionLevel:"M"});}catch(_){}
  document.querySelector("#staffIdBody").innerHTML=
    '<div class="staff-id-card"><div class="staff-id-brand"><div class="staff-id-brand-mark">N</div><div><strong>NORTHSTAR MEDICAL CENTER</strong><span>Secure Staff Identification</span></div></div>'+
    '<div class="staff-id-main"><div><h3>'+safe(u.displayName||"Northstar Staff")+'</h3><p>'+safe(roleLabel(u))+'</p><span class="staff-id-number">'+safe(u.staffId)+'</span><div class="staff-id-credential">ACCESS CREDENTIAL / '+safe(sec.credential)+'</div></div>'+
    '<div class="staff-id-qr">'+(qr?'<img src="'+qr+'" alt="Scannable Northstar Staff ID">':'<strong>'+safe(u.staffId)+'</strong>')+'<span>Scan Staff ID</span></div></div><div class="staff-id-card-note">Roleplay credential / Reissue immediately if lost.</div></div>';
  document.querySelector("#staffIdDialog")?.showModal();
}
function printBadge(){const c=document.querySelector("#staffIdDialog .staff-id-card");if(!c)return;const r=document.createElement("div");r.className="staff-id-print-root";r.appendChild(c.cloneNode(true));document.body.appendChild(r);document.body.classList.add("staff-id-printing");window.print();setTimeout(function(){document.body.classList.remove("staff-id-printing");r.remove();},500);}

async function verifyCredential(raw,expectedUid){
  const parsed=parsePayload(raw),credential=parsed?parsed.credential:raw,h=await digest(credential);
  const u=expectedUid?userById(expectedUid):state.users.find(function(x){return x.staffCredentialHash===h;});
  if(!u)return{ok:false,message:expectedUid?"The employee who issued this lock is unavailable in the staff directory.":"No Northstar Staff ID matches that credential."};
  if(expectedUid&&parsed&&parsed.uid!==expectedUid)return{ok:false,message:"That Staff ID belongs to a different employee."};
  if(parsed&&(parsed.uid!==(u.uid||u.id)||parsed.staffId!==u.staffId))return{ok:false,message:"That QR code does not match the current staff directory record."};
  if(u.status!=="active"||u.staffIdStatus==="revoked")return{ok:false,message:"That Staff ID is not active."};
  if(u.staffCredentialHash!==h)return{ok:false,message:"Credential rejected. This record requires the Staff ID of the employee who issued the lock."};
  return{ok:true,user:u};
}
function verifyMessage(message,ok){document.querySelector("#staffVerifyResult").innerHTML='<div class="staff-scan-result '+(ok?"valid":"invalid")+'"><strong>'+(ok?"Staff ID verified":"Not verified")+'</strong><span>'+safe(message)+'</span></div>';}
function verifyStatus(message){const n=document.querySelector("#staffVerifyStatus");if(n)n.textContent=message;}

function selectMethod(method){
  const tabs=document.querySelector("#rlMethodTabs"),panel=document.querySelector("#profilePasscodePanel"),methods=document.querySelector(".record-lock-methods"),locked=state.verifyMode==="lock";
  tabs.hidden=!locked;panel.hidden=!locked||method!=="passcode";methods.hidden=locked&&method==="passcode";
  methods.children[0].hidden=locked&&method!=="scan";methods.children[1].hidden=locked&&method!=="manual";
  tabs.querySelectorAll("button").forEach(b=>{b.classList.toggle("active",b.dataset.method===method);b.setAttribute("aria-pressed",String(b.dataset.method===method));});
  if(method!=="scan")stopScanner();
}
async function refreshPasscodePanel(patient){
  const panel=document.querySelector("#profilePasscodePanel"),manage=document.querySelector("#profilePasscodeManagement"),self=document.querySelector("#profilePasscodeSelf");
  selectMethod(patient?"passcode":"scan");manage.hidden=true;self.hidden=true;document.querySelector("#rlReasonEdit").hidden=true;
  document.querySelector("#profilePasscode").value="";
  if(!patient)return;
  try{
    const status=await passcodeAction("status",patient.id);
    if(state.verifyPatientId!==patient.id)return;
    const managing=status.manager&&status.authorized&&hasAccess(patient);
    manage.hidden=!managing;self.hidden=!(managing||(!status.manager&&status.canCreate));
    document.querySelector("#rlReasonEdit").hidden=!managing;
    document.querySelector("#rlNewReason").value=patient.profileLockReason||"";
    document.querySelector("#rlPasscodeHint").textContent=managing?"Authorized session: manage this existing lock below.":status.hasCode?"Enter your personal code to access this record.":status.canCreate&&!status.manager?"You have permission to set up your personal code.":"No personal code assigned. Use the issuing staff credential.";
    document.querySelector("#profilePasscodeAccess").hidden=managing;
    const select=document.querySelector("#profilePasscodeStaff");
    select.replaceChildren(new Option("Select staff member",""),...state.users.filter(u=>u.status==="active").map(u=>new Option(u.displayName||u.uid||u.id,u.uid||u.id)));
  }catch(e){if(state.verifyPatientId===patient.id)verifyMessage("Passcode service unavailable. Existing Staff ID authorization remains available.",false);}
}
function openVerifier(mode,patient){
  state.verifyMode=mode;state.verifyPatientId=patient?patient.id:null;document.querySelector("#staffVerifyManual").value="";document.querySelector("#staffVerifyResult").innerHTML="";verifyStatus("Camera ready.");document.querySelector("#profilePasscodeAccess").hidden=false;document.querySelector("#rlPasscodeHint").textContent="Checking authorization…";
  if(mode==="lock"&&patient){
    const issuer=userById(patient.profileLockedByUid);
    document.querySelector("#staffVerifyEyebrow").textContent="Restricted Patient Record";
    document.querySelector("#staffVerifyTitle").textContent="Authorize Profile Access";
    document.querySelector("#staffVerifyContext").innerHTML=
      '<div class="record-lock-gate-hero"><div class="gate-icon">LOCK</div><div><strong>This patient profile is administratively locked.</strong><span>Registration can see the lock and reason, but opening the chart requires an assigned authorization passcode or the issuing employee Staff ID credential.</span></div></div>'+
      '<div class="record-lock-detail-grid"><div><span>Patient</span><strong>'+safe((patient.lastName||"")+", "+(patient.firstName||""))+'</strong></div><div><span>MRN</span><strong>'+safe(patient.mrn||"-")+'</strong></div>'+
      '<div><span>Lock reason</span><strong>'+safe(patient.profileLockReason||"Administrative restriction")+'</strong></div><div><span>Issued by</span><strong>'+safe(patient.profileLockedByName||(issuer&&issuer.displayName)||"Northstar Staff")+' / '+safe(patient.profileLockedByStaffId||(issuer&&issuer.staffId)||"Staff ID unavailable")+'</strong></div></div>';
  }else{
    document.querySelector("#staffVerifyEyebrow").textContent="Workforce Identity";document.querySelector("#staffVerifyTitle").textContent="Scan Staff ID";
    document.querySelector("#staffVerifyContext").innerHTML='<p class="form-banner">Scan a Northstar Staff ID to verify the employee and account status.</p>';
  }
  document.querySelector("#staffVerifyDialog")?.showModal();refreshPasscodePanel(mode==="lock"?patient:null);
}
async function handleCredential(raw,method){
  if(state.busy||!canonical((parsePayload(raw)||{}).credential||raw)){verifyMessage("Enter or scan a valid Staff ID credential.",false);return;}
  state.busy=true;
  try{
    const patient=state.verifyMode==="lock"?patientById(state.verifyPatientId):null;
    if(state.verifyMode==="lock"){
      if(!patient)return;
      try{const result=await passcodeAction("authorizeCredential",patient.id,{code:raw});await grantAccess(patient,null,method,result);}catch(e){verifyMessage(e.message||"Credential rejected.",false);}return;
    }
    const result=await verifyCredential(raw,null);
    if(!result.ok){verifyMessage(result.message,false);return;}
    if(state.verifyMode!=="lock"){verifyMessage((result.user.displayName||"Northstar Staff")+" / "+roleLabel(result.user)+" / "+result.user.staffId,true);await audit("staff-id-scanned",{staffUid:result.user.uid||result.user.id,staffId:result.user.staffId,verificationMethod:method});await stopScanner();}
  }finally{state.busy=false;}
}
async function startScanner(){
  await stopScanner();const video=document.querySelector("#staffVerifyVideo");if(!video)return;
  if(!window.isSecureContext){verifyStatus("Camera requires HTTPS. Use Scan Photo or enter the credential.");return;}verifyStatus("Starting rear camera...");
  if("BarcodeDetector" in window&&navigator.mediaDevices&&navigator.mediaDevices.getUserMedia){
    try{
      const formats=typeof BarcodeDetector.getSupportedFormats==="function"?await BarcodeDetector.getSupportedFormats():["qr_code"];
      if(formats.includes("qr_code")){
        state.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}},audio:false});video.srcObject=state.stream;await video.play();
        const detector=new BarcodeDetector({formats:["qr_code"]});verifyStatus("Rear camera active. Center the Staff ID QR code.");let last=0;
        const loop=async function(t){if(!state.stream)return;if(t-last>250&&!state.busy){last=t;try{const codes=await detector.detect(video);if(codes[0]&&codes[0].rawValue)await handleCredential(codes[0].rawValue,"badge-scan");}catch(_){}}state.loop=requestAnimationFrame(loop);};state.loop=requestAnimationFrame(loop);return;
      }
    }catch(_){await stopScanner();}
  }
  try{
    const m=await import("https://cdn.jsdelivr.net/npm/qr-scanner@1.4.2/qr-scanner.min.js"),Qr=m.default||m;
    state.scanner=new Qr(video,async function(r){await handleCredential(r&&r.data||r,"badge-scan");},{preferredCamera:"environment",maxScansPerSecond:6,returnDetailedScanResult:true});await state.scanner.start();verifyStatus("Rear camera active. Center the Staff ID QR code.");
  }catch(_){verifyStatus("Live camera unavailable. Use Scan Photo or enter the credential.");}
}
async function scanPhoto(e){const f=e.target.files&&e.target.files[0];if(!f)return;verifyStatus("Reading Staff ID image...");try{const m=await import("https://cdn.jsdelivr.net/npm/qr-scanner@1.4.2/qr-scanner.min.js"),Qr=m.default||m,r=await Qr.scanImage(f,{returnDetailedScanResult:true});await handleCredential(r&&r.data||r,"photo-scan");}catch(_){verifyMessage("No readable Northstar Staff ID QR code was found.",false);}finally{e.target.value="";}}
async function stopScanner(){if(state.scanner){try{state.scanner.stop();state.scanner.destroy();}catch(_){}state.scanner=null;}if(state.loop)cancelAnimationFrame(state.loop);state.loop=0;if(state.stream)state.stream.getTracks().forEach(function(t){t.stop();});state.stream=null;const v=document.querySelector("#staffVerifyVideo");if(v){try{v.pause();}catch(_){}v.srcObject=null;}}

function sessionKey(p){return "northstar:record-lock:"+p.id;}
function hasAccess(p){if(!p||p.profileLocked!==true)return true;try{const g=JSON.parse(sessionStorage.getItem(sessionKey(p))||"{}");if(g.uid!==auth.currentUser?.uid||g.epoch!==Number(p.profileLockEpoch||0)||g.issuerUid!==p.profileLockedByUid||Number(g.expiresAt||0)<=Date.now()){sessionStorage.removeItem(sessionKey(p));return false;}return true;}catch(_){return false;}}
function sessionExpiry(p){try{return JSON.parse(sessionStorage.getItem(sessionKey(p))||"{}").expiresAt||0;}catch(_){return 0;}}
async function grantAccess(p,issuer,method,serverGrant){
  if(!p||!serverGrant?.ok||serverGrant.epoch!==Number(p.profileLockEpoch||0))return;const until=serverGrant.expiresAt;sessionStorage.setItem(sessionKey(p),JSON.stringify({uid:auth.currentUser?.uid,epoch:Number(p.profileLockEpoch||0),issuerUid:p.profileLockedByUid,expiresAt:until}));
  await audit("patient-profile-lock-access",{patientId:p.id,mrn:p.mrn||"",lockIssuerUid:p.profileLockedByUid,lockIssuerName:p.profileLockedByName||(issuer&&issuer.displayName)||"",verificationMethod:method,accessExpiresAt:new Date(until)});
  verifyMessage("Credential accepted. Access granted for "+ACCESS_MINUTES+" minutes.",true);toast("Restricted record access granted for "+ACCESS_MINUTES+" minutes.");await stopScanner();
  setTimeout(function(){document.querySelector("#staffVerifyDialog")?.close();openPatient(p.id);},250);
}
function openPatient(id){
  window.dispatchEvent(new CustomEvent("northstar:open-patient",{detail:{patientId:id}}));const p=patientById(id);
  setTimeout(function(){if(document.querySelector("#patientChartDialog")?.open)return;document.querySelector('[data-section="patients"]')?.click();const input=document.querySelector("#patientSearchInput");if(input&&p){input.value=p.mrn||((p.firstName||"")+" "+(p.lastName||"")).trim();input.dispatchEvent(new Event("input",{bubbles:true}));setTimeout(function(){document.querySelector('.patient-row[data-patient-id="'+CSS.escape(id)+'"]')?.click();},80);}},100);
}

async function openLockDialog(id){
  if(!isAdmin())return;let me=userById(auth.currentUser&&auth.currentUser.uid)||state.profile;
  if(!me.staffId||!me.staffCredentialHash){await issueStaffId(auth.currentUser.uid,false);me=userById(auth.currentUser.uid)||state.profile;}
  if(!me.staffId||!me.staffCredentialHash){toast("Your administrator account needs a Staff ID before it can lock a record.");return;}
  const p=patientById(id||state.selectedPatientId);if(!p||p.profileLocked===true)return;state.selectedPatientId=p.id;document.querySelector("#recordLockForm").reset();
  document.querySelector("#recordLockContext").innerHTML="<strong>"+safe(p.lastName)+", "+safe(p.firstName)+"</strong><span>"+safe(p.mrn||"")+" / Lock issuer: "+safe(me.displayName||"Northstar Staff")+" ("+safe(me.staffId)+")</span>";document.querySelector("#recordLockDialog")?.showModal();
}
async function submitLock(e){
  e.preventDefault();if(!isAdmin())return;const p=patientById(state.selectedPatientId),me=userById(auth.currentUser&&auth.currentUser.uid)||state.profile,r=document.querySelector("#recordLockReason").value.trim(),b=e.currentTarget.querySelector("button[type='submit']");
  if(!p||p.profileLocked===true||r.length<5){toast("Enter a meaningful lock reason.");return;}if(!me||!me.staffId||!me.staffCredentialHash){toast("Your Staff ID is required.");return;}b.disabled=true;b.textContent="Locking...";
  try{await updateDoc(doc(db,"patients",p.id),{profileLocked:true,profileLockReason:r,profileLockedByUid:auth.currentUser.uid,profileLockedByName:me.displayName||"Northstar Administrator",profileLockedByStaffId:me.staffId,profileLockedAt:serverTimestamp(),profileLockEpoch:Number(p.profileLockEpoch||0)+1,updatedAt:serverTimestamp()});
    await audit("patient-profile-locked",{patientId:p.id,mrn:p.mrn||"",reason:r,issuerStaffId:me.staffId});sessionStorage.removeItem(sessionKey(p));document.querySelector("#recordLockDialog")?.close();document.querySelector("#patientChartDialog")?.close();toast("Patient profile locked. Authorization is now required. Select the locked patient to manage passcodes.");
  }catch(_){toast("Unable to lock this patient profile.");}finally{b.disabled=false;b.textContent="Lock Profile";}
}
function openUnlockDialog(id){if(!isAdmin())return;const p=patientById(id||state.selectedPatientId);if(!p||p.profileLocked!==true||!hasAccess(p))return;state.selectedPatientId=p.id;document.querySelector("#recordUnlockForm").reset();document.querySelector("#recordUnlockContext").innerHTML="<strong>"+safe(p.lastName)+", "+safe(p.firstName)+"</strong><span>"+safe(p.mrn||"")+" / Current reason: "+safe(p.profileLockReason||"Administrative restriction")+"</span>";document.querySelector("#recordUnlockDialog")?.showModal();}
async function submitUnlock(e){
  e.preventDefault();if(!isAdmin())return;const p=patientById(state.selectedPatientId),r=document.querySelector("#recordUnlockReason").value.trim(),b=e.currentTarget.querySelector("button[type='submit']");
  if(!p||p.profileLocked!==true||!hasAccess(p)||r.length<5){toast("Verify the issuer Staff ID and enter a removal reason.");return;}b.disabled=true;b.textContent="Removing...";
  try{await updateDoc(doc(db,"patients",p.id),{profileLocked:false,profileLockRemovedAt:serverTimestamp(),profileLockRemovedBy:auth.currentUser.uid,profileLockRemovedByName:state.profile.displayName||"Northstar Administrator",profileLockRemovalReason:r,profileLockEpoch:Number(p.profileLockEpoch||0)+1,updatedAt:serverTimestamp()});
    await audit("patient-profile-unlocked",{patientId:p.id,mrn:p.mrn||"",reason:r,originalIssuerUid:p.profileLockedByUid||null});sessionStorage.removeItem(sessionKey(p));document.querySelector("#recordUnlockDialog")?.close();toast("Patient profile lock removed.");
  }catch(_){toast("Unable to remove this profile lock.");}finally{b.disabled=false;b.textContent="Remove Lock";}
}

function decoratePatients(){
  const map=state.patientIndex;
  document.querySelectorAll("[data-patient-id]").forEach(function(node){
    const p=map.get(node.dataset.patientId);if(!p)return;const locked=p.profileLocked===true;node.classList.toggle("profile-record-locked",locked);
    const primary=node.querySelector(".patient-primary")||node.querySelector("div:nth-child(2)"),chip=node.querySelector(".record-lock-chip"),reason=node.querySelector(".record-lock-reason");
    if(locked){if(primary&&!chip){const n=document.createElement("span");n.className="record-lock-chip";n.textContent="LOCK Profile Locked";primary.appendChild(n);}const reasonText="Reason: "+(p.profileLockReason||"Administrative restriction");if(primary&&!reason){const n=document.createElement("small");n.className="record-lock-reason";n.textContent=reasonText;primary.appendChild(n);}else if(reason&&reason.textContent!==reasonText)reason.textContent=reasonText;const title="LOCKED: "+(p.profileLockReason||"Administrative restriction");if(node.title!==title)node.title=title;}
    else{if(chip)chip.remove();if(reason)reason.remove();if(node.title&&node.title.startsWith("LOCKED:"))node.removeAttribute("title");}
  });
}
function decorateStaff(){
  if(!isAdmin())return;const sub=document.querySelector("#staffAccountManager .staff-admin-subhead")||document.querySelector("#staffSection .staff-admin-subhead");
  if(sub&&!sub.querySelector("[data-scan-staff-id]")){const d=document.createElement("div");d.className="staff-admin-id-tools";d.innerHTML='<button class="secondary-button compact" type="button" data-scan-staff-id>Scan Staff ID</button>';sub.appendChild(d);}
  document.querySelectorAll("[data-managed-staff]").forEach(function(card){const uid=card.dataset.managedStaff,u=userById(uid);if(!u)return;let box=card.querySelector(".northstar-staff-id-tools");if(!box){box=document.createElement("div");box.className="northstar-staff-id-tools";card.querySelector(".managed-staff-identity")?.appendChild(box);}
    const sig=[u.staffId||"",u.staffIdVersion||0,u.status||""].join("|");if(box.dataset.signature===sig)return;box.dataset.signature=sig;
    box.innerHTML='<div class="staff-id-mini">Staff ID <b>'+safe(u.staffId||"Not issued")+'</b></div><div class="staff-id-actions">'+(u.staffId?'<button class="secondary-button compact" type="button" data-view-staff-id="'+safe(uid)+'">View / Print Badge</button><button class="secondary-button compact" type="button" data-reissue-staff-id="'+safe(uid)+'">Reissue Credential</button>':'<button class="primary-button compact" type="button" data-issue-staff-id="'+safe(uid)+'">Issue Staff ID</button>')+'</div>';
  });
}
function decorateSelf(){const c=document.querySelector(".user-chip-copy"),u=state.profile;if(!c||!u)return;let n=c.querySelector(".staff-id-mini");if(u.staffId){if(!n){n=document.createElement("span");n.className="staff-id-mini";c.appendChild(n);}const html="Staff ID <b>"+safe(u.staffId)+"</b>";if(n.innerHTML!==html)n.innerHTML=html;}else if(n)n.remove();}
function decorateChart(){
  const d=document.querySelector("#patientChartDialog");if(!d||!d.open||!state.selectedPatientId)return;const p=patientById(state.selectedPatientId),body=document.querySelector("#patientChartBody");if(!p||!body)return;
  if(p.profileLocked===true){
    if(!hasAccess(p)){d.close();openVerifier("lock",p);return;}
    const x=sessionExpiry(p),sig=["locked",p.profileLockEpoch||0,p.profileLockReason||"",x].join("|"),banner=body.querySelector("#recordLockChartBanner");
    if(!banner||banner.dataset.signature!==sig){banner?.remove();body.insertAdjacentHTML("afterbegin",'<div id="recordLockChartBanner" data-signature="'+safe(sig)+'" class="record-lock-chart-banner"><span class="record-lock-icon">LOCK</span><div><strong>Administratively Locked Profile</strong><span>'+safe(p.profileLockReason||"Administrative restriction")+' / Issued by '+safe(p.profileLockedByName||"Northstar Staff")+' ('+safe(p.profileLockedByStaffId||"Staff ID")+')</span></div><small>Credential session expires '+safe(x?new Date(x).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}):"soon")+'</small></div>');}
    body.querySelector("[data-lock-profile]")?.remove();
    if(!body.querySelector("[data-manage-profile-lock]"))body.querySelector("#recordLockChartBanner")?.insertAdjacentHTML("beforeend",'<button class="secondary-button compact" type="button" data-manage-profile-lock="'+safe(p.id)+'">Manage lock</button>');
    if(isAdmin()&&!body.querySelector("[data-remove-profile-lock]"))body.querySelector(".chart-actions")?.insertAdjacentHTML("beforeend",'<button class="secondary-button record-lock-button" type="button" data-remove-profile-lock="'+safe(p.id)+'">Remove Profile Lock</button>');
  }else{
    body.querySelector("#recordLockChartBanner")?.remove();body.querySelector("[data-remove-profile-lock]")?.remove();
    if(isAdmin()&&!body.querySelector("[data-lock-profile]"))body.querySelector(".chart-actions")?.insertAdjacentHTML("beforeend",'<button class="secondary-button record-lock-button" type="button" data-lock-profile="'+safe(p.id)+'">Lock Profile</button>');
  }
}
function decorate(...areas){
  for(const area of areas.length?areas:["patients","staff","self","chart"])state.dirty.add(area);
  if(state.queued)return;state.queued=true;
  setTimeout(function(){
    state.queued=false;const dirty=new Set(state.dirty);state.dirty.clear();
    if(!state.profile)return;
    try{
      if(dirty.has("patients"))decoratePatients();
      if(dirty.has("staff"))decorateStaff();
      if(dirty.has("self"))decorateSelf();
      if(dirty.has("chart"))decorateChart();
    }finally{state.observer?.takeRecords();}
  },75);
}
function observeLockChanges(records){
  const selectors={patients:"[data-patient-id]",staff:"[data-managed-staff],#staffAccountManager,.staff-admin-subhead",self:".user-chip-copy",chart:"#patientChartBody,#patientChartDialog"};
  const areas=new Set();
  for(const record of records){
    const target=record.target;
    if(target.nodeType!==1)continue;
    if(target.closest("#staffVerifyDialog,#staffIdDialog,#recordLockDialog,#recordUnlockDialog"))continue;
    for(const [area,selector] of Object.entries(selectors)){
      if(areas.has(area))continue;
      if(target.closest(selector)){areas.add(area);continue;}
      for(const node of [...record.addedNodes,...record.removedNodes]){
        if(node.nodeType===1&&(node.matches(selector)||node.querySelector(selector))){areas.add(area);break;}
      }
    }
  }
  if(areas.size)decorate(...areas);
}

function bindGlobal(){
  document.addEventListener("click",function(e){const t=e.target.closest("[data-patient-id]");if(!t)return;const p=patientById(t.dataset.patientId);if(!p)return;state.selectedPatientId=p.id;if(p.profileLocked===true&&!hasAccess(p)){e.preventDefault();e.stopImmediatePropagation();openVerifier("lock",p);return;}setTimeout(decorate,0);},true);
  document.addEventListener("click",async function(e){
    const manage=e.target.closest("[data-manage-profile-lock]");if(manage){const p=patientById(manage.dataset.manageProfileLock);if(p&&hasAccess(p))openVerifier("lock",p);return;}
    const lock=e.target.closest("[data-lock-profile]");if(lock){await openLockDialog(lock.dataset.lockProfile);return;}
    const unlock=e.target.closest("[data-remove-profile-lock]");if(unlock){openUnlockDialog(unlock.dataset.removeProfileLock);return;}
    const view=e.target.closest("[data-view-staff-id]");if(view){await openBadge(view.dataset.viewStaffId);return;}
    const issue=e.target.closest("[data-issue-staff-id]");if(issue){await issueStaffId(issue.dataset.issueStaffId,false);return;}
    const reissue=e.target.closest("[data-reissue-staff-id]");if(reissue){if(confirm("Reissue this Staff ID credential? Previously printed credentials for this employee will stop working."))await issueStaffId(reissue.dataset.reissueStaffId,true);return;}
    if(e.target.closest("[data-scan-staff-id]"))openVerifier("general",null);
  });
  state.observer=new MutationObserver(observeLockChanges);state.observer.observe(document.body,{childList:true,subtree:true});
  const chart=document.querySelector("#patientChartDialog");if(chart)new MutationObserver(()=>decorate("chart")).observe(chart,{attributes:true,attributeFilter:["open"]});
}
function stop(){state.unsubs.forEach(function(u){try{u();}catch(_){}});state.unsubs=[];state.users=[];state.patients=[];state.userIndex.clear();state.patientIndex.clear();state.dirty.clear();state.profile=null;stopScanner();}
async function start(user){
  stop();if(!user)return;const ps=await getDoc(doc(db,"users",user.uid));if(!ps.exists())return;state.profile=Object.assign({id:ps.id},ps.data());if(state.profile.status!=="active")return;
  [["users","users"],["patients","patients"]].forEach(function(pair){const unsub=onSnapshot(collection(db,pair[0]),function(snap){const index=pair[1]==="users"?state.userIndex:state.patientIndex;for(const change of snap.docChanges()){const d=change.doc;if(change.type==="removed")index.delete(d.id);else index.set(d.id,Object.assign({id:d.id},d.data()));}state[pair[1]]=Array.from(index.values());if(pair[1]==="users"){const me=userById(user.uid);if(me)state.profile=Object.assign({},state.profile,me);if(!state.provisionRunning){state.provisionRunning=true;provisionMissing().catch(function(){}).finally(()=>{state.provisionRunning=false;});}decorate("staff","self","chart");}else decorate("patients","chart");},function(){state[pair[1]]=[];(pair[1]==="users"?state.userIndex:state.patientIndex).clear();decorate();});state.unsubs.push(unsub);});decorate();
}
window.NorthstarRecordLock={canAccess:function(v){const p=typeof v==="string"?patientById(v):v;return !p||p.profileLocked!==true||hasAccess(p);},openGate:function(id){const p=patientById(id);if(p)openVerifier("lock",p);},openStaffBadge:openBadge};

ensureUi();bindUi();bindGlobal();onAuthStateChanged(auth,function(u){start(u).catch(stop);});

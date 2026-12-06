import {getApp} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import {getAuth} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import {getFirestore,doc,collection,getDoc,getDocs,query,where,orderBy,limit,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
const fmt=c=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(c/100);
const h=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export async function mountWaiverGrace(host,profile){
 if(!host)return;
 const db=getFirestore(getApp()),uid=getAuth(getApp()).currentUser?.uid,ref=doc(db,"waiverGrace","fund");
 host.innerHTML='<div class="wg-header"><div><p class="eyebrow">Patient financial assistance</p><h3>Waiver Grace</h3><p>Shared fictional assistance budget for unpaid patient balances.</p></div><strong id="wgBalance">Loading…</strong></div><div id="wgControls"></div><p id="wgMessage" role="status"></p><div id="wgHistory"></div>';
 const el=id=>host.querySelector("#"+id);
 try{
  const [fund,setup]=await Promise.all([getDoc(ref),getDoc(doc(db,"system","setup"))]);
  if(!host.isConnected)return;
  const owner=uid===setup.data()?.initializedBy&&profile?.status==="active";
  const balance=fund.data()?.balanceCents||0;
  el("wgBalance").textContent=fmt(balance);
  if(owner){
   const gifts=await getDocs(query(collection(db,"nmcDonations"),where("status","==","received")));
   const options=gifts.docs.filter(d=>d.data().purpose==="Patient care fund");
   el("wgControls").innerHTML='<form class="wg-form"><label>Funding action<select name="kind"><option value="center">Allocate center funds</option><option value="donation">Allocate patient care donation</option><option value="withdraw">Remove unused funds</option></select></label><label>Donation (for donation allocation)<select name="donationId"><option value="">Select received gift</option>'+options.map(d=>'<option value="'+h(d.id)+'">'+h(d.data().receiptNumber)+' · '+fmt(d.data().amountCents)+'</option>').join("")+'</select></label><label>Amount ($)<input name="amount" type="number" min="0.01" max="10000000" step="0.01" required></label><label>Reason<input name="reason" minlength="5" maxlength="500" required></label><button class="primary-button">Post funding adjustment</button></form>';
   const form=el("wgControls").querySelector("form");
   form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector("button");b.disabled=true;try{
    const f=new FormData(form),kind=String(f.get("kind")),amount=Math.round(Number(f.get("amount"))*100),reason=String(f.get("reason")).trim(),donationId=kind==="donation"?String(f.get("donationId")):"";
    if(!Number.isSafeInteger(amount)||amount<=0||reason.length<5||!["center","donation","withdraw"].includes(kind))throw Error("Enter a positive amount and reason.");
    if(kind==="donation"&&(!donationId||donationId.includes("/")))throw Error("Select a received patient care donation.");
    const event=doc(collection(db,"waiverGraceEvents"),kind==="donation"?"donation-"+donationId:doc(collection(db,"waiverGraceEvents")).id);
    await runTransaction(db,async tx=>{
      const snap=await tx.get(ref),prior=snap.data()?.balanceCents||0,oldEvent=await tx.get(event);
      if(oldEvent.exists())throw Error("This donation has already been allocated.");
      if(kind==="donation"){const gift=await tx.get(doc(db,"nmcDonations",donationId));if(!gift.exists()||gift.data().status!=="received"||gift.data().purpose!=="Patient care fund"||amount!==gift.data().amountCents)throw Error("Allocate the full received donation amount exactly once.");}
      const next=prior+(kind==="withdraw"?-amount:amount);
      if(next<0||next>1000000000)throw Error("Funding adjustment exceeds available balance or fund limit.");
      tx.set(ref,{balanceCents:next,lastEventId:event.id,updatedAt:serverTimestamp(),updatedBy:uid});
      tx.set(event,{kind,amountCents:amount,reason,donationId,invoiceId:"",actorUid:uid,createdAt:serverTimestamp()});
    });await mountWaiverGrace(host,profile);
   }catch(err){el("wgMessage").textContent=err.message||"Funding adjustment failed.";}finally{b.disabled=false;}};
  }else el("wgControls").textContent="Only the founding owner can allocate or withdraw funds. Authorized billing staff can apply Waiver Grace from an invoice.";
  const history=await getDocs(query(collection(db,"waiverGraceEvents"),orderBy("createdAt","desc"),limit(15)));
  if(host.isConnected)el("wgHistory").innerHTML='<h4>Recent fund activity</h4>'+history.docs.map(d=>{const e=d.data();return '<div class="wg-entry"><strong>'+h(e.kind)+' · '+fmt(e.amountCents)+'</strong><small>'+h(e.reason)+'</small></div>'}).join("");
 }catch(err){if(host.isConnected)el("wgMessage").textContent="Waiver Grace unavailable: "+err.message;}
}
export async function graceBalance(db){const s=await getDoc(doc(db,"waiverGrace","fund"));return s.data()?.balanceCents||0;}

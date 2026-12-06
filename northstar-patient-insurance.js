// Fictional patient insurance, separate from verified insurer eligibility and invoice calculations.
export function insuranceFields(prefix=''){
 return '<div class="nmc-insurance-fields"><label>Insurance status<select name="'+prefix+'insuranceStatus"><option value="unknown">Not recorded</option><option value="none">No insurance / self-pay</option><option value="insured">Insurance on file</option></select></label><label>Insurance provider<input name="'+prefix+'insuranceProvider" maxlength="100" placeholder="Northwest Mutual RP"></label><label>Customer / member number<input name="'+prefix+'insuranceMemberId" maxlength="128"></label><label>Plan name<input name="'+prefix+'insurancePlan" maxlength="100"></label><label>Policy / group number (optional)<input name="'+prefix+'insurancePolicy" maxlength="128"></label><label>Coverage percentage (%)<input name="'+prefix+'insuranceCoveragePercent" type="number" min="0" max="100" step="0.01" placeholder="Not recorded"></label></div>';
}
export function readInsurance(form,prefix=''){
 const v=k=>String(form.elements.namedItem(prefix+k)?.value||'').trim();
 const status=v('insuranceStatus')||'unknown';
 if(!['unknown','none','insured'].includes(status))throw Error('Invalid insurance status.');
 const raw=v('insuranceCoveragePercent'),coveragePercent=raw===''?null:Number(raw);
 if(coveragePercent!==null&&(!Number.isFinite(coveragePercent)||coveragePercent<0||coveragePercent>100))throw Error('Coverage must be between 0 and 100 percent.');
 const provider=v('insuranceProvider'),memberId=v('insuranceMemberId'),plan=v('insurancePlan'),policy=v('insurancePolicy');
 if(status==='insured'&&!provider)throw Error('Enter the insurance provider.');
 if(provider.length>100||memberId.length>128||plan.length>100||policy.length>128)throw Error('Insurance information is too long.');
 return status==='insured'?{status,provider,memberId,plan,policy,coveragePercent}:{status,provider:'',memberId:'',plan:'',policy:'',coveragePercent:null};
}
export function mountPatientInsurance({host,patient,canEdit,onSave}){
 if(!host)return;
 if((patient.profileLocked===true&&!window.NorthstarRecordLock?.canAccess(patient))||(patient.recordConfidential===true&&!window.NorthstarPatientAccess?.canView(patient))){host.remove();return;}
 const i=patient.insurance||{},review=patient.insuranceReview||{};
 host.innerHTML='<div class="chart-section-title"><p class="eyebrow">Patient coverage</p><h4>Insurance information</h4></div><div class="nmc-insurance-summary"></div><p class="muted">Patient-reported fictional coverage; not an insurer eligibility confirmation.</p>';
 const grid=host.querySelector('.nmc-insurance-summary');
 for(const [k,v] of [['Status',i.status==='insured'?'Insurance on file':i.status==='none'?'Self-pay':'Not recorded'],['Provider',i.provider],['Member number',i.memberId],['Plan',i.plan],['Coverage',i.coveragePercent==null?'Not recorded':i.coveragePercent+'%'],['Policy / group',i.policy],['Last review',i.status==='insured'?(review.status==='active'?'Active per review':review.status==='inactive'?'Inactive per review':'Needs review'):'Not applicable'],['Reviewed on',review.reviewedAt?.toDate?.().toLocaleDateString()],['Review source',review.reference]]){
  const cell=document.createElement('div'),a=document.createElement('span'),b=document.createElement('strong');a.textContent=k;b.textContent=v||'—';cell.append(a,b);grid.append(cell);
 }
 if(!canEdit||patient.profileLocked===true||patient.vitalStatus==='deceased'||patient.currentStatus==='deceased')return;
 const details=document.createElement('details');details.id='nmcInsuranceEdit';const title=document.createElement('summary');title.textContent='Edit coverage details';
 const form=document.createElement('form');form.innerHTML=insuranceFields()+'<button type="submit" class="primary-button">Save insurance</button><p class="muted">Saving coverage resets its previous eligibility review.</p><p role="status" class="muted"></p>';
 for(const [k,v] of Object.entries({insuranceStatus:i.status||'unknown',insuranceProvider:i.provider,insuranceMemberId:i.memberId,insurancePlan:i.plan,insurancePolicy:i.policy,insuranceCoveragePercent:i.coveragePercent}))form.elements.namedItem(k).value=v??'';
 form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button');button.disabled=true;try{await onSave(readInsurance(form));details.open=false;}catch(err){form.querySelector('[role=status]').textContent=err.message||'Unable to save insurance.';}finally{button.disabled=false}};
 details.append(title,form);host.append(details);
}

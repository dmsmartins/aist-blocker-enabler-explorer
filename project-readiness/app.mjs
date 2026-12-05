import {assessProjectGate,assessmentSignature,evidenceSignature,verifyEvidenceSet} from './engine.mjs';
import {planNextSteps} from './overview.mjs';
import {STORAGE_KEY,GATES,newProject,attachAssessment,currentSnapshot,getRecord,editRecord,exportProject,importProject} from './project-model.mjs';

const root=document.querySelector('#app'), notice=document.querySelector('#notice');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=()=>crypto.randomUUID(), now=()=>new Date().toISOString(), today=()=>now().slice(0,10);
const label=(s)=>String(s??'').replaceAll('_',' ');
const formValue=(form,name)=>new FormData(form).get(name)?.toString().trim()||'';
let data,explorer,guidance,catalog,sources,store={schemaVersion:'1.0',projects:[]};
let projectId=null,gate='G0',filter='all',openBlocker=null,openSection=null,openActions=false,openBlockers=false,storageBlocked=false,noticeTimer;
const p=()=>store.projects.find(x=>x.id===projectId), snap=()=>p()&&currentSnapshot(p());
const binding=()=>({assessmentId:snap().assessment.assessment_id,assessmentRevision:assessmentSignature(snap().assessment),gateId:gate,methodologyRevision:data.methodology.revision});

function show(message,fail=false){if(storageBlocked&&!fail){message+=' Browser storage is unavailable; export a JSON backup before closing.';fail=true;}notice.textContent=message;notice.classList.toggle('failure',fail);clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{notice.textContent='';notice.classList.remove('failure');},8000);}
function save(){
 if(storageBlocked){show('Browser storage is unavailable or unreadable. Export your project before closing.',true);return false;}
 try{localStorage.setItem(STORAGE_KEY,JSON.stringify(store));return true;}catch{storageBlocked=true;show('Browser storage could not be saved. Export your project before closing.',true);return false;}
}
function touch(){if(p())p().updatedAt=now();return save();}
function readStorage(){
 try{const raw=localStorage.getItem(STORAGE_KEY);if(raw){const parsed=JSON.parse(raw);if(parsed?.schemaVersion!=='1.0'||!Array.isArray(parsed.projects))throw Error('Unsupported storage');store=parsed;}}
 catch{storageBlocked=true;show('Existing project storage could not be read. It has not been overwritten.',true);}
}
function evaluate(g=gate){return snap()?assessProjectGate(data,snap().assessment,g,getRecord(snap(),g),sources):null;}
function gateInfo(g){return guidance.stageGates.find(x=>x.gate_id===g);}
function badge(status){let kind=/^(Ready|Mitigated|Accepted|Dependencies satisfied|No relevant dependencies)$/.test(status)?'good':/^(Not ready|Insufficiently mitigated|Outstanding dependencies)$/.test(status)?'bad':/^(Conditionally ready|Pending verification|Exception accepted|Rejected|Review required)$/.test(status)?'warn':'unknown';return `<span class="tag ${kind}">${esc(status)}</span>`;}
function download(project){const content=JSON.stringify(exportProject(project),null,2),url=URL.createObjectURL(new Blob([content],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`aist-project-${project.id}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const option=(value,title,selected)=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(title)}</option>`;
function projectFields(project={}){
 return `<div class="field-grid"><label>Project name *<input name="name" required maxlength="160" value="${esc(project.name||'')}"></label><label>Company name *<input name="companyName" required maxlength="160" value="${esc(project.companyName||'')}"></label><label>Project owner<input name="owner" maxlength="160" value="${esc(project.owner||'')}"></label><label>Project type *<select name="type">${option('AI','AI project',project.type||'AI')}${option('non-AI','Non-AI project (experimental)',project.type)}</select></label><label>Current Stage Gate *<select name="currentGate">${GATES.map(g=>option(g,`${g} — ${gateInfo(g).gate_title}`,project.currentGate||'G0')).join('')}</select></label><label class="wide">Project description<textarea name="description" maxlength="4000">${esc(project.description||'')}</textarea></label></div>`;
}
function projectHome(){
 root.innerHTML=`<div class="hero"><div><p class="eyebrow">AI Scalability Explorer</p><h1>Project Readiness</h1><p class="lead">Follow a project through the Stage Gates, using its assessment, evidence and dependency reviews.</p></div><div class="tools"><button class="primary" data-click="show-create">＋ New project</button><button data-click="load-demo">Load demonstration</button><button data-click="import-project">Import project JSON</button><input id="project-file" class="hide" type="file" accept="application/json,.json"></div></div>
 <div class="banner"><strong>Experimental — Draft Methodology v0.1 — Subject to AIST Group Review.</strong> Readiness is decision support, not formal gate approval.</div>
 <p class="muted">Project records and evidence references are stored only in this browser. Export a JSON backup to move them to another device. Do not upload confidential documents.</p>
 <section id="create-area" class="panel hide"><h2>New project</h2><form data-form="create-project">${projectFields()}<div class="tools"><button class="primary" type="submit">Create project</button><button type="button" data-click="hide-create">Cancel</button></div></form></section>
 <section><div class="section-head"><h2>Your projects</h2><span class="muted">${store.projects.length} saved in this browser</span></div>${store.projects.length?`<div class="grid">${store.projects.map(x=>`<button class="project-card" data-click="open-project" data-id="${esc(x.id)}"><strong>${esc(x.name)}</strong><span>${esc(x.companyName)} · ${esc(x.currentGate)} ${x.demo?'· Demonstration':''}</span><span>${x.assessments?.length||0} assessment snapshots</span></button>`).join('')}</div>`:'<div class="panel empty">No projects yet. Create a project or load the demonstration.</div>'}</section>`;
}
function assessmentControls(project){
 const snapshot=currentSnapshot(project);
 return `<section class="panel"><div class="section-head"><div><p class="eyebrow">Assessment history</p><h2>Expert Project Assessments</h2></div><div class="tools"><button data-click="show-local-assessments">Use saved assessment</button><button data-click="import-assessment">Import assessment JSON</button><input id="assessment-file" class="hide" type="file" accept="application/json,.json"></div></div>
 <p class="muted">Each association saves a snapshot. Later versions remain separate, even when they have the same assessment UUID.</p>
 ${project.assessments.length?`<label>Select assessment snapshot<select id="snapshot-select">${project.assessments.map(s=>option(s.id,`${s.assessment.assessment_name||s.assessment.assessment_id} — attached ${s.attachedAt.slice(0,10)}${s.assessment.completed_at?' · completed':''}`,snapshot?.id)).join('')}</select></label><p class="muted compact">Assessment ID: ${esc(snapshot?.assessment.assessment_id)} · Questionnaire: Expert Project</p>`:'<p class="notice">Associate an Expert Project Assessment to calculate readiness. You can also <a href="../assessment-preview/">complete one first</a>.</p>'}
 <div id="local-assessments" class="hide"></div></section>`;
}
function nextStepRows(items){
 return items.map(item=>`<li class="next-step"><span class="step-marker ${item.failed?'failed':'unknown'}" aria-hidden="true"></span><div class="next-step-copy"><strong>${esc(item.title)}</strong><span>${esc(item.prompt)}${item.issues.length>1?` · ${item.issues.length} related items`:''}</span></div><div class="tools">${item.section==='assessment'?`<a class="button small" href="../assessment-preview/">Open assessment</a>`:''}<button class="small" data-click="review-next" data-blocker="${esc(item.blockerId||'')}" data-section="${esc(item.section||'actions')}">${item.section==='assessment'?'View blocker':esc(item.prompt)}</button></div></li>`).join('');
}
function nextSteps(result){
 const plan=planNextSteps(result,explorer);
 if(!plan.items.length) return `<section class="next-panel"><div class="next-header"><div><p class="eyebrow">Next steps</p><h2>No unresolved mandatory items</h2></div></div><p class="muted">${plan.exceptions?`${plan.exceptions} accepted exception(s) remain recorded for this gate.`:'Review the recorded decision and any optional items when appropriate.'}</p></section>`;
 return `<section class="next-panel"><div class="next-header"><div><p class="eyebrow">Next steps</p><h2>What needs attention</h2></div><span class="muted">${plan.items.length} topic(s) · ${plan.failed} known issue(s) · ${plan.unknown} item(s) need information</span></div><p class="muted">Known blockers come first. Unassessed dependencies and gate actions still count as missing information.</p><ol class="next-list">${nextStepRows(plan.visible)}</ol>${plan.hidden.length?`<details class="more-next"><summary>Show ${plan.hidden.length} more topic(s)</summary><ol class="next-list">${nextStepRows(plan.hidden)}</ol></details>`:''}${plan.exceptions?`<p class="muted">${plan.exceptions} accepted exception(s) recorded for this gate.</p>`:''}</section>`;
}
function projectView(){
 const project=p(); if(!project){projectId=null;return projectHome();} const snapshot=snap();
 let result=null,problem='';try{result=evaluate();}catch(e){problem=e.message;}
 const decisions=project.gateDecisions.filter(x=>x.gateId===gate),lastDecision=decisions.at(-1),info=gateInfo(gate);
 root.innerHTML=`<div class="hero compact-hero"><div><button class="small" data-click="home">← All projects</button><p class="eyebrow" style="margin-top:1rem">${project.demo?'Demonstration project':'Project record card'}</p><h1>${esc(project.name)}</h1><p class="lead">${esc(project.companyName)} · ${esc(project.type==='AI'?'AI project':'Non-AI project — experimental criteria')}</p></div><div class="tools"><button data-click="export-project">Download project JSON</button><button data-click="toggle-edit">Edit project</button></div></div>
 <div class="banner"><strong>Experimental — Draft Methodology v0.1 — Subject to AIST Group Review.</strong> ${project.type==='non-AI'?'The AI assessment criteria have not been validated for non-AI projects. ':''}Readiness is not a formal gate decision.</div>
 <section id="edit-area" class="panel hide"><h2>Project details</h2><form data-form="edit-project">${projectFields(project)}<div class="tools"><button class="primary">Save details</button><button type="button" data-click="toggle-edit">Cancel</button></div></form></section>
 <section class="focus-card"><div class="focus-head"><div><p class="eyebrow">Current gate: ${esc(project.currentGate)}</p><h2>${esc(gate)} · ${esc(info.gate_title)}</h2><p class="muted">${gate===project.currentGate?'Current gate evaluation':'Simulation for a different gate'} · ${snapshot?`Assessment: ${esc(snapshot.assessment.assessment_name||snapshot.assessment.assessment_id)}`:'No Expert Project Assessment associated'}</p></div><div>${badge(result?.readiness||'Insufficient information')}</div></div>
 ${problem?`<p class="notice error">Cannot calculate: ${esc(problem)}</p>`:''}<div class="focus-controls"><label>View a Stage Gate <select id="overview-gate">${GATES.map(g=>option(g,`${g} — ${gateInfo(g).gate_title}`,gate)).join('')}</select></label><p class="muted"><strong>Formal decision:</strong> ${esc(lastDecision?lastDecision.decision+' · '+lastDecision.date:'Not recorded')}</p></div>
 <details class="inline-detail"><summary>Gate purpose and formal decision</summary><p>${esc(info.gate_purpose)}</p>${snapshot?decisionForm(decisions):''}</details></section>
 ${!snapshot?`<section class="next-panel"><p class="eyebrow">Get started</p><h2>Associate an assessment</h2><p>Choose an Expert Project Assessment already saved in this browser or import its JSON to calculate readiness.</p></section>`:result?nextSteps(result):''}
 <details class="panel disclosure" id="assessment-panel" ${snapshot?'':'open'}><summary><strong>Assessment ${snapshot?'and history':'· required to begin'}</strong><span>${snapshot?esc(snapshot.assessment.assessment_name||'Assessment associated'):'Choose or import an assessment'}</span></summary>${assessmentControls(project)}</details>
 <details class="panel disclosure" id="timeline-panel"><summary><strong>Stage Gate timeline</strong><span>Explore other gates and recorded approvals</span></summary><p class="muted">A future gate is a simulation. An approved decision is shown separately.</p><div class="timeline">${GATES.map(g=>{let r;try{r=evaluate(g)}catch{}let approved=project.gateDecisions.some(d=>d.gateId===g&&d.decision==='Approved');return `<button class="gate ${g===gate?'selected':''} ${g===project.currentGate?'current':''}" data-click="select-gate" data-gate="${g}" aria-pressed="${g===gate}"><strong>${g}</strong><span>${esc(gateInfo(g).gate_title)}</span><span>${esc(r?.readiness||'No assessment')}${approved?' · Approved decision recorded':''}</span></button>`}).join('')}</div></details>
 ${result?`<details class="panel disclosure" id="gate-actions-panel" ${openActions?'open':''}><summary><strong>Stage Gate actions</strong><span>Review progression requirements</span></summary>${gateActionsView(result)}</details><details class="disclosure" id="all-blockers-panel" ${openBlockers||openBlocker!==null?'open':''}><summary class="panel"><strong>All blockers and dependencies</strong><span>Browse requirements, evidence and details</span></summary>${blockerView(result)}</details>${reviewHistory()}<details class="panel disclosure"><summary><strong>Project actions</strong><span>Optional actions, owners and deadlines</span></summary>${projectActionsView(project)}</details>`:''}
 <details class="panel disclosure"><summary><strong>Project details</strong><span>Owner, description and identifiers</span></summary><div class="field-grid"><div><span class="eyebrow">Project owner</span><p>${esc(project.owner||'Not specified')}</p></div><div><span class="eyebrow">Project ID</span><p class="break">${esc(project.id)}</p></div><div><span class="eyebrow">Last updated</span><p>${esc(project.updatedAt.slice(0,10))}</p></div></div>${project.description?`<p class="description">${esc(project.description)}</p>`:''}</details>`;
}
function reviewHistory(){const logs=getRecord(snap(),gate).auditLog||[];return logs.length?`<section class="panel"><details><summary><strong>Review history (${logs.length})</strong></summary><p class="muted">Previous versions of changed or removed records remain available in the project JSON.</p><ul class="record-list">${[...logs].reverse().map(x=>`<li>${esc(x.at?.slice(0,10))} · ${esc(x.type)}${x.previous?.reviewer?' · '+esc(x.previous.reviewer):x.previous?.decisionMaker?' · '+esc(x.previous.decisionMaker):''}</li>`).join('')}</ul></details></section>`:'';}
function decisionForm(decisions){return `<details class="subpanel"><summary>Record or review a formal gate decision</summary><p class="muted">A decision is recorded separately from the calculated readiness and is never created automatically.</p><form data-form="decision"><div class="field-grid"><label>Decision *<select name="decision" required><option value="">Select</option>${['Approved','Not approved','Deferred'].map(x=>option(x,x)).join('')}</select></label><label>Decision maker *<input name="decisionMaker" required maxlength="160"></label><label>Decision date *<input name="date" type="date" value="${today()}" required></label><label class="wide">Rationale *<textarea name="rationale" required maxlength="3000"></textarea></label><label class="wide">Conditions or exceptions<textarea name="conditions" maxlength="3000"></textarea></label></div><div class="tools"><button>Record decision</button></div></form>${decisions.length?`<h3 class="section-title">Decision history</h3><ul class="record-list">${[...decisions].reverse().map(d=>`<li><strong>${esc(d.decision)}</strong> · ${esc(d.date)} · ${esc(d.decisionMaker)}<br><span class="muted">${esc(d.rationale)}${d.conditions?' · '+esc(d.conditions):''}</span></li>`).join('')}</ul>`:''}</details>`;}
function exceptionForm(issueId,existing){return `<details class="subpanel" ${openSection==='exception' && issueId===`blocker:${openBlocker}`?'open':''}><summary>${existing?'Review accepted exception':'Record an exception'}</summary>${existing?`<p class="muted">Recorded by ${esc(existing.decisionMaker)} on ${esc(existing.date)}: ${esc(existing.rationale)}</p><button class="small danger" type="button" data-click="remove-exception" data-issue="${esc(issueId)}">Remove current exception</button>`:''}<form data-form="exception" data-issue="${esc(issueId)}"><div class="field-grid"><label>Decision maker *<input name="decisionMaker" required maxlength="160"></label><label>Decision date *<input name="date" type="date" value="${today()}" required></label><label class="wide">Rationale *<textarea name="rationale" required maxlength="3000"></textarea></label><label class="wide">Conditions<textarea name="conditions" maxlength="2000"></textarea></label></div><div class="tools"><button type="submit">Accept exception</button></div></form></details>`;}
function gateActionsView(result){const rec=getRecord(snap(),gate);return `<section class="panel"><p class="eyebrow">Additional progression requirements</p><h2>Stage Gate actions</h2><p class="muted">The draft rules require an explicit review of all three actions until the group reviews overlap with blocker criteria.</p>${result.additionalActions.map(a=>`<div class="review-row"><div class="item-line"><div><strong>${esc(a.id)}</strong> ${esc(a.text)}</div>${badge(a.state==='met'?'Reviewed: met':a.state==='failed'?'Not met':'Not assessed')}</div><form data-form="action-review" data-id="${esc(a.id)}"><div class="field-grid"><label>Action review<select name="state">${option('unknown','Not assessed',a.state)}${option('met','Met',a.state)}${option('failed','Not met',a.state)}</select></label><label>Reviewer<input name="reviewer" maxlength="160" value="${esc(rec.actionReviews?.[a.id]?.reviewer||'')}"></label><label>Review date<input name="date" type="date" value="${esc(rec.actionReviews?.[a.id]?.date||today())}"></label></div><div class="tools"><button class="small">Save review</button></div></form>${a.state!=='met'?exceptionForm(`action:${a.id}`,a.exceptionAccepted?rec.exceptions?.[`action:${a.id}`]:null):''}</div>`).join('')}</section>`;}
let evidenceEditId=null;
function blockerView(result){
 const records=result.blockers.filter(b=>filter==='all'?!!b.required:filter==='not-required'?!b.required:filter==='everything'?true:b.required&&b.mitigationStatus===filter);
 return `<section class="section-title"><div class="section-head"><div><p class="eyebrow">Requirements and actions</p><h2>Blockers for ${esc(gate)}</h2></div><label>Filter <select class="filter" id="blocker-filter">${[['all','Required for this gate'],['everything','All blockers'],['not-required','Not required for this gate'],['Mitigated','Mitigated'],['Pending verification','Pending verification'],['Insufficiently mitigated','Insufficiently mitigated'],['Not assessed','Not assessed'],['Not applicable','Not applicable']].map(([v,t])=>option(v,t,filter)).join('')}</select></label></div>${records.length?records.map(blockerCard).join(''):'<div class="panel empty">No blockers match this filter.</div>'}</section>`;
}
function blockerCard(b){
 const source=explorer.blockers.find(x=>x.id===b.blockerId),q=catalog.questionnaires.find(x=>x.assessment_type==='project'&&x.mode==='expert').questions.find(x=>x.question_id===b.questionId),rec=getRecord(snap(),gate),req=b.required;
 const es=rec.evidenceRecords.filter(e=>e.blockerId===b.blockerId && e.assessmentId===snap().assessment.assessment_id);
 const enablers=explorer.relationships.filter(x=>x.blockerId===b.blockerId).map(x=>explorer.enablers.find(e=>e.id===x.enablerId)).filter(Boolean);
 const issue=`blocker:${b.blockerId}`,isOpen=openBlocker===b.blockerId;
 return `<details class="blocker" id="blocker-${b.blockerId}" ${isOpen?'open':''}><summary><div><span class="eyebrow">${esc(source.code)} · ${esc(b.questionId)}</span><br><strong>${esc(source.title)}</strong></div><div class="tools">${badge(b.mitigationStatus)} ${badge(b.dependencyStatus)}</div></summary><div class="blocker-body">
 <p>${esc(source.statement)}</p><div class="facts"><span class="fact"><strong>Observed maturity</strong>${b.observed===null?'Not assessed':b.observed}</span><span class="fact"><strong>Required maturity</strong>${req?req.level:'Not required'}</span><span class="fact"><strong>Gap</strong>${b.gap===null?'Not available':b.gap}</span><span class="fact"><strong>Evidence set</strong>${esc(b.evidenceStatus)}</span><span class="fact"><strong>Requirement</strong>${req?(req.mandatory?'Mandatory':'Non-mandatory'):'Not required'}</span><span class="fact"><strong>Structural criticality</strong>${esc(source.classification||'Unspecified')}</span></div>
 ${req?`<p class="muted">${req.carriedFrom?`Carried from ${esc(req.carriedFrom)}. `:''}${esc(req.rationale)}</p><details class="subpanel"><summary>Required maturity and evidence guidance</summary><p><strong>Level ${req.level}:</strong> ${esc(q?.['rubric_'+req.level]||'Not available')}</p><p><strong>Evidence examples:</strong> ${esc(q?.evidence_examples||'Not available')}</p><p class="muted">These are existing assessment criteria. Evidence review is a declaration by the evaluator; the Explorer does not inspect documents.</p></details>`:''}
 ${req&&b.gap>0&&enablers.length?`<details class="subpanel" ${openBlocker===b.blockerId&&openSection==='enablers'?'open':''}><summary>Recommended enablers (${enablers.length})</summary><ul class="record-list">${enablers.map(e=>`<li><strong>${esc(e.title)}</strong><br>${esc(e.description||'')}</li>`).join('')}</ul></details>`:''}
 ${req&&b.mitigationStatus==='Pending verification'?'<p class="notice">The declared maturity meets the threshold. Review the evidence set before marking the blocker as mitigated.</p>':''}
 ${req?evidenceSection(b,es,rec):''}
 ${req&&req.mandatory&&b.mitigationStatus!=='Mitigated'?exceptionForm(issue,rec.exceptions?.[issue]):''}
 ${dependencySection(b,rec)}
 </div></details>`;
}
function evidenceSection(b,records,rec){
 const edit=records.find(e=>e.id===evidenceEditId),review=rec.evidenceSetReviews?.[b.blockerId];
 return `<details class="subpanel" data-section="evidence" ${edit||(openBlocker===b.blockerId&&openSection==='evidence')?'open':''}><summary>Evidence references (${records.length})</summary><p class="muted">References stay in this project record. Do not upload documents or confidential material here.</p>
 ${records.length?records.map(e=>`<div class="review-row"><div class="item-line"><div><strong>${esc(e.title)}</strong> ${badge(e.status)}<br><span class="muted break">${esc(e.reference)} · supports level ${esc(e.maturityLevelSupported)}${e.reviewer?' · '+esc(e.reviewer):''}</span>${e.description?`<p class="compact">${esc(e.description)}</p>`:''}</div><div class="tools"><button class="small" data-click="edit-evidence" data-blocker="${b.blockerId}" data-id="${esc(e.id)}">Edit</button><button class="small danger" data-click="remove-evidence" data-blocker="${b.blockerId}" data-id="${esc(e.id)}">Remove</button></div></div></div>`).join(''):'<p class="muted">No evidence references recorded.</p>'}
 <form data-form="evidence" data-blocker="${b.blockerId}" data-id="${esc(edit?.id||'')}"><h3>${edit?'Edit evidence':'Add evidence'}</h3><div class="field-grid"><label>Title *<input name="title" required maxlength="200" value="${esc(edit?.title||'')}"></label><label>Reference or URL *<input name="reference" required maxlength="2000" value="${esc(edit?.reference||'')}"></label><label>Supports maturity level *<select name="level">${[0,1,2,3,4].map(n=>option(String(n),String(n),String(edit?.maturityLevelSupported??b.required.level))).join('')}</select></label><label>Evidence status<select name="status">${['Pending review','Accepted','Rejected','Review required'].map(s=>option(s,s,edit?.status||'Pending review')).join('')}</select></label><label>Reviewer<input name="reviewer" maxlength="160" value="${esc(edit?.reviewer||'')}"></label><label>Review date<input name="date" type="date" value="${esc(edit?.reviewDate||'')}"></label><label class="wide">Description<textarea name="description" maxlength="3000">${esc(edit?.description||'')}</textarea></label><label class="wide">Comments<textarea name="comments" maxlength="3000">${esc(edit?.comments||'')}</textarea></label></div><div class="tools"><button type="submit">${edit?'Save evidence':'Add evidence'}</button>${edit?'<button type="button" data-click="cancel-edit-evidence">Cancel edit</button>':''}</div></form>
 <div class="review-row"><h3>Evidence-set sufficiency</h3><p class="muted">Accepting one reference does not establish that the full criteria are met. Review the complete set for level ${b.required.level}.</p>${review?`<p>Last declaration: ${esc(review.status)} · ${esc(review.reviewer||'')} · ${esc(review.reviewDate||'')}. Current result: ${esc(b.evidenceStatus)}.</p>`:''}
 <form data-form="evidence-review" data-blocker="${b.blockerId}"><div class="field-grid"><label>Reviewer *<input name="reviewer" required maxlength="160"></label><label>Review date *<input name="date" type="date" value="${today()}" required></label><label class="wide"><input type="checkbox" name="sufficient" required> I have reviewed the complete evidence set and declare it sufficient for the required level.</label></div><div class="tools"><button type="submit">Accept evidence set</button></div></form></div></details>`;
}
function dependencySection(b,rec){
 if(!b.dependencies.length)return '<p class="muted">No relevant dependencies in the Master.</p>';
 return `<details class="subpanel" data-section="dependencies" ${openBlocker===b.blockerId&&openSection==='dependencies'?'open':''}><summary>Dependencies (${b.dependencies.length}) · ${esc(b.dependencyStatus)}</summary><p class="muted">Review direct dependencies for this gate. A dependency is not automatically satisfied by another blocker’s maturity.</p>${b.dependencies.map(d=>{
 const target=explorer.blockers.find(x=>x.id===d.dependsOnBlockerId),prior=rec.dependencyReviews?.[d.id],key=`dependency:${d.id}`;
 return `<div class="review-row"><div class="item-line"><div><strong>${esc(target?.code)} — ${esc(target?.title)}</strong><br><button class="small" data-click="go-blocker" data-id="${d.dependsOnBlockerId}">View blocker</button></div>${badge(d.status==='outstanding'?'Outstanding dependencies':d.status==='satisfied'?'Dependencies satisfied':'Dependencies not assessed')}</div><form data-form="dependency-review" data-id="${d.id}"><div class="field-grid"><label>Dependency state<select name="status">${option('not_assessed','Not assessed',d.status)}${option('satisfied','Satisfied',d.status)}${option('outstanding','Outstanding',d.status)}</select></label><label>Blocking for this gate? *<select name="blocking" required>${option('','Choose',d.blocking===null?'':'none')}${option('yes','Yes',d.blocking===true?'yes':'none')}${option('no','No',d.blocking===false?'no':'none')}</select></label><label>Reviewer<input name="reviewer" maxlength="160" value="${esc(prior?.reviewer||'')}"></label><label>Comments<input name="comments" maxlength="1000" value="${esc(prior?.comments||'')}"></label></div><div class="tools"><button class="small">Save dependency review</button></div></form>${d.status!=='satisfied'?exceptionForm(key,d.exceptionAccepted?rec.exceptions?.[key]:null):''}</div>`;}).join('')}</details>`;
}
function projectActionsView(project){return `<section class="panel"><p class="eyebrow">Optional</p><h2>Project actions</h2><p class="muted">Actions are descriptive and do not automatically change blocker or gate status.</p>${project.projectActions.length?`<ul class="record-list">${project.projectActions.map(a=>`<li><strong>${esc(a.title)}</strong> · ${esc(a.owner||'No owner')} · ${esc(a.dueDate||'No due date')} ${a.blockerId?'· Blocker '+esc(a.blockerId):''}<br>${esc(a.notes||'')}</li>`).join('')}</ul>`:'<p class="muted">No project actions recorded.</p>'}<details class="subpanel"><summary>Add project action</summary><form data-form="project-action"><div class="field-grid"><label>Action *<input name="title" required maxlength="200"></label><label>Owner<input name="owner" maxlength="160"></label><label>Due date<input name="dueDate" type="date"></label><label>Blocker ID (optional)<select name="blockerId"><option value="">None</option>${explorer.blockers.map(b=>option(String(b.id),`${b.code} — ${b.title}`)).join('')}</select></label><label class="wide">Notes<textarea name="notes" maxlength="2000"></textarea></label></div><div class="tools"><button>Add action</button></div></form></details></section>`;}

function render(){projectId?projectView():projectHome();}
function localAssessments(){
 const box=root.querySelector('#local-assessments');box.classList.remove('hide');
 try{
  const parsed=JSON.parse(localStorage.getItem('aistQuestionnairePreviewV1')||'{"catalogs":{},"sessions":[]}');
  if(!Array.isArray(parsed.sessions)||!parsed.catalogs)throw Error('Saved assessment storage is invalid.');
  const entries=parsed.sessions.map((session,index)=>({session,index})).filter(({session})=>session.assessment_type==='project'&&session.mode==='expert'&&data.compatibleCatalogueVersions.includes(session.catalog_version)&&session.questionnaire_version===data.projectQuestionnaireVersion);
  box.innerHTML=entries.length?`<div class="subpanel"><h3>Compatible assessments in this browser</h3>${entries.map(({session,index})=>`<div class="item-line review-row"><div><strong>${esc(session.assessment_name||session.assessment_id)}</strong><br><span class="muted">${esc(session.assessment_id)} · ${session.completed_at?'Completed':'In progress'}</span></div><button class="small" data-click="attach-local" data-index="${index}">Associate snapshot</button></div>`).join('')}</div>`:'<p class="notice">No compatible Expert Project Assessments found in this browser. You can import an assessment JSON.</p>';
 }catch(e){box.innerHTML=`<p class="notice error">Cannot read saved assessments: ${esc(e.message)}</p>`;}
}
function associate(assessment){
 const result=attachAssessment(p(),assessment,uuid(),now(),data,sources);openBlocker=null;openSection=null;touch();render();
 show(result.created?'Assessment snapshot associated with the project.':'This exact assessment snapshot was already associated.');
}
function makeDemo(){
 const project=newProject({name:'AI Video/LiDAR Inspection Platform — Demonstration Project',companyName:'Fictional railway company',owner:'Demo project owner',type:'AI',currentGate:'G2',description:'Entirely fictional demonstration inspired by the Video/LiDAR inspection case. No real project information.'},uuid(),now());project.demo=true;
 const q=catalog.questionnaires.find(x=>x.assessment_type==='project'&&x.mode==='expert'),s=AssessmentPreview.create(catalog,q,uuid(),now());
 q.questions.forEach((question,i)=>{s.answers[question.question_id].score=i%6===0?1:i%5===0?2:3;});
 const assessment=AssessmentPreview.exportAnswers(catalog,s,now());assessment.assessment_name='Fictional demonstration assessment';
 const added=attachAssessment(project,assessment,uuid(),now(),data,sources).snapshot;
 const rec=editRecord(added,'G2'),ctx={assessmentId:assessment.assessment_id,assessmentRevision:assessmentSignature(assessment),gateId:'G2',methodologyRevision:data.methodology.revision};
 const preliminary=assessProjectGate(data,assessment,'G2',rec,sources);
 const met=preliminary.blockers.filter(b=>b.required&&b.observed!==null&&b.observed>=b.required.level).slice(0,5);
 met.forEach((b,i)=>{
  const e={id:uuid(),projectId:project.id,assessmentId:assessment.assessment_id,blockerId:b.blockerId,title:'Fictional evidence '+(i+1),reference:'demo:fictional-record-'+(i+1),description:'Fictional reference for demonstration.',maturityLevelSupported:b.observed,status:i===4?'Pending review':'Accepted',reviewer:i===4?'':'Demo reviewer',reviewDate:i===4?'':today(),comments:''};rec.evidenceRecords.push(e);
  if(i<4)rec.evidenceSetReviews[b.blockerId]={...ctx,status:'Accepted',sufficient:true,reviewer:'Demo reviewer',reviewDate:today(),blockerId:b.blockerId,observed:b.observed,requiredLevel:b.required.level,criteriaVersion:data.projectQuestionnaireVersion,evidenceSignature:evidenceSignature([e])};
 });
 if(met[4])rec.evidenceRecords.push({id:uuid(),projectId:project.id,assessmentId:assessment.assessment_id,blockerId:met[4].blockerId,title:'Fictional rejected reference',reference:'demo:rejected',description:'This example was rejected in the fictional review.',maturityLevelSupported:met[4].observed,status:'Rejected',reviewer:'Demo reviewer',reviewDate:today(),comments:'Illustrative rejection.'});
 const edges=explorer.blockerDependencies.filter(e=>preliminary.blockers.some(b=>b.blockerId===e.blockerId&&b.required?.mandatory)).slice(0,4);
 edges.forEach((e,i)=>{rec.dependencyReviews[e.id]={...ctx,status:i<2?'satisfied':'outstanding',blocking:true,reviewer:'Demo reviewer'};});
 if(edges[2]){const id=`dependency:${edges[2].id}`;rec.exceptions[id]={...ctx,issueId:id,accepted:true,decisionMaker:'Demo decision maker',date:today(),rationale:'Fictional exception for demonstration.',conditions:'Reassess before rollout.'};}
 const g=gateInfo('G2');rec.actionReviews[g.action_1_id]={...ctx,state:'met',reviewer:'Demo reviewer',date:today()};
 project.projectActions.push({id:uuid(),title:'Review example data quality thresholds',owner:'Demo owner',dueDate:'',blockerId:1024,notes:'Fictional action.'});
 store.projects.push(project);projectId=project.id;gate='G2';touch();render();show('Fictional demonstration project created.');
}
root.addEventListener('click',async event=>{
 const b=event.target.closest('[data-click]');if(!b)return;
 try{
  switch(b.dataset.click){
   case 'show-create':root.querySelector('#create-area').classList.remove('hide');break;
   case 'hide-create':root.querySelector('#create-area').classList.add('hide');break;
   case 'home':projectId=null;openBlocker=null;openSection=null;render();break;
   case 'open-project':projectId=b.dataset.id;gate=p()?.currentGate||'G0';filter='all';openBlocker=null;render();break;
   case 'toggle-edit':root.querySelector('#edit-area').classList.toggle('hide');break;
   case 'select-gate':gate=b.dataset.gate;openBlocker=null;openSection=null;openActions=false;openBlockers=false;filter='all';render();break;
   case 'export-project':download(p());show('Project JSON downloaded. Keep it in a trusted location.');break;
   case 'import-project':root.querySelector('#project-file').click();break;
   case 'import-assessment':root.querySelector('#assessment-file').click();break;
   case 'show-local-assessments':localAssessments();break;
   case 'attach-local':{
    const saved=JSON.parse(localStorage.getItem('aistQuestionnairePreviewV1')||'{}'),session=saved.sessions?.[Number(b.dataset.index)],cat=saved.catalogs?.[session?.catalog_version];
    if(!session||!cat)throw Error('The saved assessment is no longer available.');AssessmentPreview.validate(cat);
    associate(AssessmentPreview.exportAnswers(cat,session,now()));break;
   }
   case 'load-demo':makeDemo();break;
   case 'review-next':{const id=Number(b.dataset.blocker);if(id){filter='everything';openBlockers=true;openBlocker=id;openSection=b.dataset.section;render();root.querySelector(`#blocker-${id}`)?.scrollIntoView({block:'start'});}else{openActions=true;render();root.querySelector('#gate-actions-panel')?.scrollIntoView({block:'start'});}break;}
   case 'go-blocker':filter='everything';openBlockers=true;openBlocker=Number(b.dataset.id);openSection=null;render();root.querySelector(`#blocker-${openBlocker}`)?.scrollIntoView({block:'start'});break;
   case 'edit-evidence':openBlocker=Number(b.dataset.blocker);openSection='evidence';evidenceEditId=b.dataset.id;render();break;
   case 'cancel-edit-evidence':evidenceEditId=null;render();break;
   case 'remove-evidence':{
    if(!confirm('Remove this evidence reference? Its previous set review will need to be repeated.'))break;
    const rec=editRecord(snap(),gate);archive(rec,'evidence removed',rec.evidenceRecords.find(e=>e.id===b.dataset.id));rec.evidenceRecords=rec.evidenceRecords.filter(e=>e.id!==b.dataset.id);openBlocker=Number(b.dataset.blocker);openSection='evidence';evidenceEditId=null;touch();render();show('Evidence removed. Revisit the evidence-set review.');break;
   }
   case 'remove-exception':if(confirm('Remove this exception?')){const rec=editRecord(snap(),gate);archive(rec,'exception removed',rec.exceptions[b.dataset.issue]);delete rec.exceptions[b.dataset.issue];touch();render();show('Exception removed.');}break;
  }
 }catch(e){show(e.message||'The action could not be completed.',true);}
});

function archive(rec,type,previous){if(previous){rec.auditLog ||= [];rec.auditLog.push({id:uuid(),at:now(),type,previous:structuredClone(previous)});}}
root.addEventListener('submit',event=>{
 event.preventDefault();const f=event.target,kind=f.dataset.form;
 try{
  if(kind==='create-project'){
   const fields={name:formValue(f,'name'),companyName:formValue(f,'companyName'),owner:formValue(f,'owner'),description:formValue(f,'description'),type:formValue(f,'type'),currentGate:formValue(f,'currentGate')};
   const project=newProject(fields,uuid(),now());store.projects.push(project);projectId=project.id;gate=project.currentGate;touch();render();show('Project created. Add an Expert Project Assessment to calculate readiness.');return;
  }
  if(kind==='edit-project'){
   const fields={name:formValue(f,'name'),companyName:formValue(f,'companyName'),owner:formValue(f,'owner'),description:formValue(f,'description'),type:formValue(f,'type'),currentGate:formValue(f,'currentGate')};
   const valid=newProject(fields,p().id,p().createdAt);Object.assign(p(),{name:valid.name,companyName:valid.companyName,owner:valid.owner,description:valid.description,type:valid.type,currentGate:valid.currentGate});gate=valid.currentGate;touch();render();show('Project details saved.');return;
  }
  if(!snap())throw Error('Associate an assessment first.');
  const rec=editRecord(snap(),gate),ctx=binding();
  if(kind==='evidence'){
   const block=Number(f.dataset.blocker),status=formValue(f,'status'),reviewer=formValue(f,'reviewer'),date=formValue(f,'date');
   if(status==='Accepted'&&(!reviewer||!date))throw Error('Accepted evidence requires a reviewer and review date.');
   const old=f.dataset.id?rec.evidenceRecords.find(e=>e.id===f.dataset.id):null;
   const e={id:old?.id||uuid(),projectId:p().id,assessmentId:ctx.assessmentId,blockerId:block,title:formValue(f,'title'),reference:formValue(f,'reference'),description:formValue(f,'description'),maturityLevelSupported:Number(formValue(f,'level')),status,reviewer,reviewDate:date,comments:formValue(f,'comments')};
   if(!e.title||!e.reference)throw Error('An evidence title and reference are required.');
   if(old){archive(rec,'evidence changed',old);rec.evidenceRecords[rec.evidenceRecords.indexOf(old)]=e;}else rec.evidenceRecords.push(e);
   openBlocker=block;openSection='evidence';evidenceEditId=null;touch();render();show('Evidence saved. Review the complete evidence set when ready.');return;
  }
  if(kind==='evidence-review'){
   const id=Number(f.dataset.blocker),b=evaluate().blockers.find(x=>x.blockerId===id);
   if(!b?.required||b.observed===null)throw Error('The blocker needs a valid observed and required maturity before evidence review.');
   const records=rec.evidenceRecords.filter(e=>e.blockerId===id&&e.assessmentId===ctx.assessmentId);
   const review={...ctx,blockerId:id,observed:b.observed,requiredLevel:b.required.level,criteriaVersion:data.projectQuestionnaireVersion,evidenceSignature:evidenceSignature(records),status:'Accepted',sufficient:true,reviewer:formValue(f,'reviewer'),reviewDate:formValue(f,'date')};
   if(verifyEvidenceSet({records,review,assessmentId:ctx.assessmentId,assessmentRevision:ctx.assessmentRevision,blockerId:id,observed:b.observed,requiredLevel:b.required.level,criteriaVersion:data.projectQuestionnaireVersion,methodologyRevision:ctx.methodologyRevision})!=='Accepted')throw Error('Add at least one accepted evidence reference supporting the required level, with reviewer and review date.');
   archive(rec,'evidence-set review replaced',rec.evidenceSetReviews[id]);rec.evidenceSetReviews[id]=review;openBlocker=id;openSection='evidence';touch();render();show('Evidence set accepted as a reviewer declaration.');return;
  }
  if(kind==='dependency-review'){
   const id=f.dataset.id,blocking=formValue(f,'blocking');if(!['yes','no'].includes(blocking))throw Error('Choose whether the dependency is blocking.');
   archive(rec,'dependency review replaced',rec.dependencyReviews[id]);rec.dependencyReviews[id]={...ctx,status:formValue(f,'status'),blocking:blocking==='yes',reviewer:formValue(f,'reviewer'),comments:formValue(f,'comments')};
   const edge=explorer.blockerDependencies.find(e=>String(e.id)===id);openBlocker=edge?.blockerId||null;openSection='dependencies';touch();render();show('Dependency review saved.');return;
  }
  if(kind==='action-review'){
   const id=f.dataset.id;archive(rec,'gate action review replaced',rec.actionReviews[id]);rec.actionReviews[id]={...ctx,state:formValue(f,'state'),reviewer:formValue(f,'reviewer'),date:formValue(f,'date')};touch();render();show('Gate action review saved.');return;
  }
  if(kind==='exception'){
   const id=f.dataset.issue,decisionMaker=formValue(f,'decisionMaker'),date=formValue(f,'date'),rationale=formValue(f,'rationale');if(!decisionMaker||!date||!rationale)throw Error('Decision maker, date and rationale are required.');
   archive(rec,'exception replaced',rec.exceptions[id]);rec.exceptions[id]={...ctx,issueId:id,accepted:true,decisionMaker,date,rationale,conditions:formValue(f,'conditions')};touch();render();show('Exception recorded for this gate and assessment revision.');return;
  }
  if(kind==='decision'){
   const decision=formValue(f,'decision'),decisionMaker=formValue(f,'decisionMaker'),date=formValue(f,'date'),rationale=formValue(f,'rationale');if(!decision||!decisionMaker||!date||!rationale)throw Error('Decision, decision maker, date and rationale are required.');
   p().gateDecisions.push({id:uuid(),...ctx,snapshotId:snap().id,decision,decisionMaker,date,rationale,conditions:formValue(f,'conditions'),calculatedReadiness:evaluate()?.readiness,recordedAt:now()});touch();render();show('Formal decision added to the gate history.');return;
  }
  if(kind==='project-action'){
   const title=formValue(f,'title');if(!title)throw Error('An action title is required.');
   p().projectActions.push({id:uuid(),title,owner:formValue(f,'owner'),dueDate:formValue(f,'dueDate'),blockerId:formValue(f,'blockerId')||null,notes:formValue(f,'notes'),createdAt:now()});touch();render();show('Project action recorded.');
  }
 }catch(e){show(e.message||'The record could not be saved.',true);}
});

async function loadJSON(path){const response=await fetch(path,{cache:'no-store'});if(!response.ok)throw Error(`Unable to load ${path} (HTTP ${response.status}).`);return response.json();}
try{
 [data,explorer,guidance,catalog]=await Promise.all(['../data/stage-gate-readiness.json','../data/explorer-data.json','../data/stage-gate-guidance.json','../data/explorer_catalog.json'].map(loadJSON));
 sources={explorer,guidance};
 if(!globalThis.AssessmentPreview)throw Error('The assessment model could not be loaded.');
 AssessmentPreview.validate(catalog);
 if(!data.compatibleCatalogueVersions.includes(catalog.catalog_version))throw Error('The assessment catalogue is not compatible with this methodology.');
 readStorage();render();
}catch(error){root.innerHTML=`<section class="panel"><h1>Unable to open Project Readiness</h1><p>${esc(error.message)}</p><p class="muted">The project records already saved in this browser have not been changed.</p></section>`;}
root.addEventListener('change',async event=>{
 const target=event.target;
 try{
  if(target.id==='overview-gate'){gate=target.value;openBlocker=null;openSection=null;openActions=false;openBlockers=false;filter='all';render();return;}
  if(target.id==='blocker-filter'){filter=target.value;openBlocker=null;openSection=null;openBlockers=true;render();return;}
  if(target.id==='snapshot-select'){p().selectedSnapshotId=target.value;openBlocker=null;openSection=null;touch();render();return;}
  if(target.id==='project-file'||target.id==='assessment-file'){
   const file=target.files?.[0];if(!file)return;if(file.size>5*1024*1024)throw Error('The JSON file exceeds 5 MB.');
   const payload=JSON.parse(await file.text());
   if(target.id==='assessment-file'){associate(payload);return;}
   const result=importProject(payload,new Set(store.projects.map(x=>x.id)),uuid(),now(),data,sources);
   store.projects.push(result.project);projectId=result.project.id;gate=result.project.currentGate;touch();render();show(result.copied?'Imported as a separate project copy. The original was retained.':'Project imported.');
  }
 }catch(e){show('Import failed: '+(e.message||'Invalid JSON.'),true);target.value='';}
});

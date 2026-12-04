/* Experimental — Draft Methodology v0.1 — Subject to AIST Group Review.
 * Pure decision functions. The caller must provide validated, versioned data.
 */
const maturity = n => Number.isInteger(n) && n >= 0 && n <= 4;
const nonempty = s => typeof s === 'string' && s.trim().length > 0;
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0,10)===s;
// Compact deterministic change detector, not a cryptographic signature or an
// authentication mechanism. Avoid copying sensitive text into every review.
function revisionOf(text) {
  let a=1779033703,b=3144134277,c=1013904242,d=2773480762;
  for(let i=0;i<text.length;i++) {const k=text.charCodeAt(i);a=b^Math.imul(a^k,597399067);b=c^Math.imul(b^k,2869860233);c=d^Math.imul(c^k,951274213);d=a^Math.imul(d^k,2716044179);}
  a=Math.imul(c^(a>>>18),597399067);b=Math.imul(d^(b>>>22),2869860233);c=Math.imul(a^(c>>>17),951274213);d=Math.imul(b^(d>>>19),2716044179);
  return 'r1-'+[a^b^c^d,b^a,c^a,d^a].map(x=>(x>>>0).toString(16).padStart(8,'0')).join('');
}

export function evaluateBlocker({required, observed, applicable = true, naReason, evidence}) {
  if (!required) return {status:'Not required for gate', gap:null};
  if (applicable === false) return nonempty(naReason) ? {status:'Not applicable',gap:null} : {status:'Not assessed',gap:null};
  if (!maturity(required.level) || !maturity(observed)) return {status:'Not assessed',gap:null};
  const gap = Math.max(0, required.level - observed);
  if (gap) return {status:'Insufficiently mitigated',gap};
  return {status:evidence === 'Accepted' ? 'Mitigated' : 'Pending verification',gap};
}

/** Dependencies are direct edges only: no recursive traversal, including cycles.
 * Reviews are explicit declarations, independent of blocker maturity. */
export function evaluateDependencies(edges, reviews = {}) {
  if (!Array.isArray(edges) || !edges.length) return 'No relevant dependencies';
  const states = edges.map(e => {
    const r=reviews[e.id];
    if(r?.status==='exception_accepted' && !validException(r.exception,`dependency:${e.id}`)) return 'not_assessed';
    return r?.status ?? 'not_assessed';
  });
  if (states.some(s => s === 'outstanding')) return 'Outstanding dependencies';
  if (states.some(s => !['satisfied','exception_accepted'].includes(s))) return 'Dependencies not assessed';
  return states.includes('exception_accepted') ? 'Exception accepted' : 'Dependencies satisfied';
}

/** Exceptions must reference the specific issue and contain a decision trail. */
export function validException(exception, issueId) {
  return !!exception && exception.issueId === issueId && exception.accepted === true &&
    nonempty(exception.decisionMaker) && validDate(exception.date) && nonempty(exception.rationale);
}

/** Known failures without an accepted exception take precedence over missing
 * information; missing information takes precedence over conditional readiness.
 * N/A is not silently treated as a met mandatory requirement: it needs an
 * explicitly accepted gate exception. Extra gate actions are modelled as issues. */
export function evaluateGate(issues) {
  if (!Array.isArray(issues) || !issues.length) return 'Insufficient information';
  let failure=false, unknown=false, exception=false;
  for (const i of issues.filter(x=>x.mandatory)) {
    if (i.state === 'met') continue;
    if (validException(i.exception, i.id)) { exception=true; continue; }
    if (i.state === 'failed') failure=true;
    else unknown=true;
  }
  if (!issues.some(x=>x.mandatory)) return 'Insufficient information';
  if (failure) return 'Not ready';
  if (unknown) return 'Insufficient information';
  return exception ? 'Conditionally ready' : 'Ready';
}

/** Return the actual requirement at a gate. Carry-forward is evaluated in
 * gate order and does not add an association to the source Master. A later
 * explicit requirement supersedes an earlier one, including its carry flag. */
export function requirementForGate(requirements, blockerId, gateId) {
  if (!/^G[0-5]$/.test(gateId)) throw new Error('Invalid stage gate');
  const gate = Number(gateId.slice(1));
  const candidates = requirements.filter(r=>r.blockerId===blockerId && /^G[0-5]$/.test(r.stageGateId) && Number(r.stageGateId.slice(1))<=gate)
    .sort((a,b)=>Number(b.stageGateId.slice(1))-Number(a.stageGateId.slice(1)));
  const latest=candidates[0];
  return latest && (latest.stageGateId===gateId || latest.carryForward===true)
    ? {...latest, effectiveGateId:gateId, carriedFrom:latest.stageGateId===gateId ? null : latest.stageGateId}
    : null;
}

/** Canonical evidence-set snapshot. Editing an item or its review status
 * changes the snapshot. No document is read or validated by the engine. */
export function evidenceSignature(records) {
  if (!Array.isArray(records)) throw new Error('Evidence records must be an array');
  const seen=new Set();
  const normalized=records.map(r=>{
    if (!nonempty(r.id) || seen.has(r.id)) throw new Error('Missing or duplicate evidence ID');
    seen.add(r.id);
    return {id:r.id, assessmentId:r.assessmentId, blockerId:r.blockerId,
      title:r.title ?? '', reference:r.reference ?? '', description:r.description ?? '',
      maturityLevelSupported:r.maturityLevelSupported, status:r.status, reviewer:r.reviewer ?? '',
      reviewDate:r.reviewDate ?? '', comments:r.comments ?? ''};
  }).sort((a,b)=>a.id.localeCompare(b.id));
  return revisionOf(JSON.stringify(normalized));
}

/** Bind an evidence-set declaration to the assessed question and required
 * level. Individual accepted records do not imply set sufficiency. */
export function verifyEvidenceSet({records,review,assessmentId,assessmentRevision,blockerId,observed,requiredLevel,criteriaVersion,methodologyRevision}) {
  const signature=evidenceSignature(records);
  if (records.some(r=>r.assessmentId!==assessmentId || r.blockerId!==blockerId)) throw new Error('Evidence belongs to another assessment or blocker');
  if (!review) return records.length ? 'Pending review' : 'Not provided';
  if (review.status!=='Accepted') return ['Not provided','Pending review','Rejected','Review required'].includes(review.status) ? review.status : 'Review required';
  const accepted=records.some(r=>r.status==='Accepted' && nonempty(r.title) && nonempty(r.reference) &&
    maturity(r.maturityLevelSupported) && r.maturityLevelSupported>=requiredLevel && nonempty(r.reviewer) && validDate(r.reviewDate));
  const matches=review.sufficient===true && nonempty(review.reviewer) && validDate(review.reviewDate) &&
    review.assessmentId===assessmentId && review.assessmentRevision===assessmentRevision && review.blockerId===blockerId && review.observed===observed &&
    review.requiredLevel===requiredLevel && review.criteriaVersion===criteriaVersion &&
    review.methodologyRevision===methodologyRevision && review.evidenceSignature===signature;
  return accepted && matches ? 'Accepted' : 'Review required';
}

function versioned(review,ctx) {
  return review && review.assessmentId===ctx.assessmentId && review.gateId===ctx.gateId &&
    review.assessmentRevision===ctx.assessmentRevision && review.methodologyRevision===ctx.methodologyRevision;
}

/** Snapshot all assessment responses used by the decision, including N/A
 * reasons and legacy evidence text. Same UUID with changed answers is a new revision. */
export function assessmentSignature(assessment) {
  return revisionOf(JSON.stringify({assessmentId:assessment.assessment_id,questionnaireVersion:assessment.questionnaire_version,
    answers:assessment.answers.map(a=>({questionId:a.question_id,blockerIds:a.blocker_ids,
      level:a.maturity_level ?? null,state:a.response_state ?? null,naReason:a.not_applicable_reason ?? '',
      evidence:a.evidence ?? ''})).sort((a,b)=>a.questionId.localeCompare(b.questionId))}));
}

function gateException(exceptions,id,ctx) {
  const e=exceptions?.[id];
  return versioned(e,ctx) && validException(e,id) ? e : null;
}

/** Build a blocker-by-blocker result and explicit gate issues from a Project
 * Expert JSON export. Always evaluate current data; never mutate assessments. */
export function assessProjectGate(data, assessment, gateId, record = {}, sources = {}) {
  if (!data || data.schemaVersion!=='1.0' || data.methodology?.version!=='0.1' || data.methodology?.rulesDigest!=='3047196113e6e843827c4584f4b1d5a49976d07e1f3a68f0de993f7df362b300' ||
      data.methodology?.engineContract!=='aist-project-readiness-0.1' || !nonempty(data.methodology?.revision))
    throw new Error('Incompatible readiness methodology');
  const explorer=sources.explorer, guidance=sources.guidance;
  if(!explorer || !guidance || !Array.isArray(explorer.blockers) || !Array.isArray(explorer.stageGates) ||
      !Array.isArray(explorer.blockerDependencies) || !Array.isArray(guidance.stageGates) || !Array.isArray(data.compatibleWorkbookSha256) ||
      !data.compatibleWorkbookSha256.includes(explorer.meta?.sourceWorkbookSha256) ||
      !data.compatibleWorkbookSha256.includes(guidance.sourceWorkbookSha256)) throw new Error('Incompatible Explorer source data');
  if (!explorer.stageGates.some(g=>`G${g.id}`===gateId)) throw new Error('Unknown gate');
  if (!assessment || !nonempty(assessment.assessment_id) || assessment.assessment_type!=='project' || assessment.mode!=='expert' ||
      assessment.questionnaire_version!==data.projectQuestionnaireVersion ||
      !data.compatibleCatalogueVersions.includes(assessment.catalog_version) || !Array.isArray(assessment.answers))
    throw new Error('Assessment is not a compatible Expert Project export');
  const mappedQuestions=data.requirements.map(q=>({questionId:q.questionId,blockerId:q.blockerId}));
  const expected=new Map(mappedQuestions.map(q=>[q.questionId,q.blockerId]));
  const blockerIds=new Set(explorer.blockers.map(b=>b.id));
  if(expected.size!==mappedQuestions.length || blockerIds.size!==explorer.blockers.length ||
      mappedQuestions.some(q=>!blockerIds.has(q.blockerId)) ||
      new Set(explorer.blockerDependencies.map(e=>e.id)).size!==explorer.blockerDependencies.length ||
      explorer.blockerDependencies.some(e=>!blockerIds.has(e.blockerId) || !blockerIds.has(e.dependsOnBlockerId)))
    throw new Error('Invalid source mapping or dependency');
  const answers=new Map();
  for(const a of assessment.answers){
    if(!expected.has(a.question_id) || answers.has(a.question_id) || !Array.isArray(a.blocker_ids) ||
      a.blocker_ids.length!==1 || a.blocker_ids[0]!==expected.get(a.question_id)) throw new Error('Assessment question mapping mismatch');
    answers.set(a.question_id,a);
  }
  const ctx={assessmentId:assessment.assessment_id,assessmentRevision:assessmentSignature(assessment),gateId,methodologyRevision:data.methodology.revision};
  const results=[], issues=[], allEvidence=record.evidenceRecords ?? [];
  if(!Array.isArray(allEvidence)) throw new Error('Invalid evidence records');
  if(allEvidence.some(e=>!nonempty(e.id)) || new Set(allEvidence.map(e=>e.id)).size!==allEvidence.length) throw new Error('Missing or duplicate evidence ID');
  for(const mapped of mappedQuestions){
    const requirement=requirementForGate(data.requirements,mapped.blockerId,gateId);
    const a=answers.get(mapped.questionId);
    const observed=a?.response_state==='rated' && maturity(a.maturity_level) ? a.maturity_level : null;
    const na=a?.response_state==='not_applicable';
    const records=allEvidence.filter(e=>e.blockerId===mapped.blockerId && e.assessmentId===ctx.assessmentId);
    const ev=requirement && observed!==null ? verifyEvidenceSet({records,review:record.evidenceSetReviews?.[mapped.blockerId],
      assessmentId:ctx.assessmentId,assessmentRevision:ctx.assessmentRevision,blockerId:mapped.blockerId,observed,requiredLevel:requirement.level,
      criteriaVersion:data.projectQuestionnaireVersion,methodologyRevision:ctx.methodologyRevision}) : 'Not provided';
    const outcome=evaluateBlocker({required:requirement,observed,applicable:!na,naReason:a?.not_applicable_reason,evidence:ev});
    const relevant=explorer.blockerDependencies.filter(e=>e.blockerId===mapped.blockerId);
    const depResults=[];
    for(const edge of relevant){
      const dep=record.dependencyReviews?.[edge.id], id=`dependency:${edge.id}`;
      const current=versioned(dep,ctx) && typeof dep.blocking==='boolean' && ['satisfied','outstanding','not_assessed'].includes(dep.status);
      let state='unknown';
      if(current && dep.blocking===false) state='met';
      else if(current && dep.status==='satisfied') state='met';
      else if(current && dep.status==='outstanding') state='failed';
      const exception=state==='met' ? null : gateException(record.exceptions,id,ctx);
      depResults.push({id:edge.id,dependsOnBlockerId:edge.dependsOnBlockerId,
        status:current ? dep.status : 'not_assessed',blocking:current ? dep.blocking : null, exceptionAccepted:!!exception});
      if(requirement && (requirement.mandatory || (current && dep.blocking===true))) issues.push({id,mandatory:true,state,exception});
    }
    if(requirement?.mandatory){
      const id=`blocker:${mapped.blockerId}`;
      const state=outcome.status==='Mitigated' ? 'met' : outcome.status==='Insufficiently mitigated' ? 'failed' : 'unknown';
      issues.push({id,mandatory:true,state,exception:gateException(record.exceptions,id,ctx)});
    }
    let dependencyStatus='No relevant dependencies';
    if(depResults.length){
      if(depResults.some(d=>d.status==='outstanding' && !d.exceptionAccepted)) dependencyStatus='Outstanding dependencies';
      else if(depResults.some(d=>d.status==='not_assessed' && !d.exceptionAccepted)) dependencyStatus='Dependencies not assessed';
      else if(depResults.some(d=>d.exceptionAccepted)) dependencyStatus='Exception accepted';
      else dependencyStatus='Dependencies satisfied';
    }
    results.push({blockerId:mapped.blockerId,questionId:mapped.questionId,required:requirement,observed,
      evidenceStatus:ev,mitigationStatus:outcome.status,gap:outcome.gap,dependencyStatus,dependencies:depResults});
  }
  if(!results.some(r=>r.required?.mandatory)) issues.push({id:'missing:mandatory-requirements',mandatory:true,state:'unknown'});
  // Until overlap between blocker criteria and gate actions is reviewed, require
  // an explicit declaration for every additional action at the selected gate.
  const gateGuidance=guidance.stageGates.find(g=>g.gate_id===gateId);
  const gateActions=gateGuidance ? [1,2,3].map(n=>({id:gateGuidance[`action_${n}_id`],gateId,text:gateGuidance[`action_${n}_text`]})) : [];
  if(gateActions.length!==3 || gateActions.some(a=>!nonempty(a.id) || !nonempty(a.text)) || new Set(gateActions.map(a=>a.id)).size!==3)
    throw new Error('Gate actions missing from source guidance');
  const actions=gateActions.map(a=>{
    const review=record.actionReviews?.[a.id];
    const state=versioned(review,ctx) && ['met','failed','unknown'].includes(review.state) ? review.state : 'unknown';
    const id=`action:${a.id}`, exception=state==='met' ? null : gateException(record.exceptions,id,ctx);
    issues.push({id,mandatory:true,state,exception});
    return {...a,state,exceptionAccepted:!!exception};
  });
  if(!actions.length) throw new Error('Gate actions missing from methodology data');
  return {gateId,assessmentId:ctx.assessmentId,assessmentRevision:ctx.assessmentRevision,methodologyRevision:ctx.methodologyRevision,
    readiness:evaluateGate(issues),blockers:results,additionalActions:actions,issues};
}

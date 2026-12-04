/* Experimental — Draft Methodology v0.1 — Subject to AIST Group Review.
 * Pure decision functions. The caller must provide validated, versioned data.
 */
const maturity = n => Number.isInteger(n) && n >= 0 && n <= 4;
const nonempty = s => typeof s === 'string' && s.trim().length > 0;

/** An accepted evidence-set review is bound to the exact assessment, maturity,
 * criteria version and evidence-set revision. A single accepted evidence item
 * does not by itself establish sufficiency. */
export function evidenceStatus({assessmentId, blockerId, observed, criteriaVersion, evidenceRevision, review}) {
  if (!review) return 'Not provided';
  if (review.status !== 'Accepted') return ['Not provided','Pending review','Rejected','Review required'].includes(review.status) ? review.status : 'Review required';
  if (!nonempty(review.reviewer) || !nonempty(review.reviewDate) || review.sufficient !== true ||
      !nonempty(assessmentId) || !nonempty(criteriaVersion) || !nonempty(evidenceRevision) ||
      review.assessmentId !== assessmentId || review.blockerId !== blockerId ||
      review.observed !== observed || review.criteriaVersion !== criteriaVersion ||
      review.evidenceRevision !== evidenceRevision) return 'Review required';
  return 'Accepted';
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
  const states = edges.map(e => reviews[e.id]?.status ?? 'not_assessed');
  if (states.some(s => s === 'outstanding')) return 'Outstanding dependencies';
  if (states.some(s => !['satisfied','exception_accepted'].includes(s))) return 'Dependencies not assessed';
  return states.includes('exception_accepted') ? 'Exception accepted' : 'Dependencies satisfied';
}

/** Exceptions must reference the specific issue and contain a decision trail. */
export function validException(exception, issueId) {
  return !!exception && exception.issueId === issueId && exception.accepted === true &&
    nonempty(exception.decisionMaker) && nonempty(exception.date) && nonempty(exception.rationale);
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


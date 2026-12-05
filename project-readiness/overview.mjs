/* Presentation only: does not alter readiness or decide dependency criticality. */
export function planNextSteps(result, explorer, limit = 5) {
  if (!result) return {items: [], visible: [], hidden: [], failed: 0, unknown: 0, exceptions: 0};
  const issues = result.issues.filter(i => i.mandatory && i.state !== 'met' && !i.exception);
  const items = new Map();
  const byId = new Map(result.blockers.map(b => [b.blockerId, b]));
  const source = new Map(explorer.blockers.map(b => [b.id, b]));
  const edges = new Map(explorer.blockerDependencies.map(e => [String(e.id), e]));
  for (const issue of issues) {
    const [kind, ...parts] = String(issue.id).split(':');
    const id = parts.join(':');
    let blocker = null;
    if (kind === 'blocker') blocker = byId.get(Number(id));
    if (kind === 'dependency') blocker = byId.get(edges.get(id)?.blockerId);
    if (blocker) {
      const key = 'blocker:' + blocker.blockerId;
      if (!items.has(key)) items.set(key, {key, blockerId: blocker.blockerId, title: source.get(blocker.blockerId)?.title || 'Blocker ' + blocker.blockerId, code: source.get(blocker.blockerId)?.code || '', issues: []});
      items.get(key).issues.push(issue);
    } else {
      const action = kind === 'action' ? result.additionalActions.find(a => a.id === id) : null;
      items.set(issue.id, {key: issue.id, kind: action ? 'action' : 'methodology', title: action ? action.text : 'Review gate requirements', issues: [issue], section: 'actions'});
    }
  }
  const ranked = [...items.values()].map(item => {
    const failed = item.issues.some(i => i.state === 'failed');
    if (!item.blockerId) return {...item, failed, prompt: item.kind === 'action' ? 'Review gate action' : 'Check required information'};
    const blocker = byId.get(item.blockerId);
    const failedBlocker = item.issues.some(i => i.id === 'blocker:' + item.blockerId && i.state === 'failed');
    const unresolvedDependency = item.issues.some(i => String(i.id).startsWith('dependency:') && i.state === 'failed');
    let prompt, section;
    if (failedBlocker) { prompt = 'Improve maturity'; section = 'enablers'; }
    else if (unresolvedDependency) { prompt = 'Review blocking dependency'; section = 'dependencies'; }
    else if (blocker.mitigationStatus === 'Pending verification') { prompt = 'Validate evidence'; section = 'evidence'; }
    else if (blocker.mitigationStatus === 'Not applicable') { prompt = 'Review applicability'; section = 'exception'; }
    else if (blocker.mitigationStatus === 'Not assessed') { prompt = 'Complete assessment'; section = 'assessment'; }
    else { prompt = 'Review dependencies'; section = 'dependencies'; }
    return {...item, kind:'blocker', failed, prompt, section};
  }).sort((a,b) => Number(b.failed) - Number(a.failed) || a.title.localeCompare(b.title));
  const size = Number.isInteger(limit) && limit >= 0 ? limit : 5;
  return {items:ranked, visible:ranked.slice(0,size), hidden:ranked.slice(size),
    failed:issues.filter(i=>i.state==='failed').length,
    unknown:issues.filter(i=>i.state==='unknown').length,
    exceptions:result.issues.filter(i=>i.mandatory && i.state!=='met' && i.exception).length};
}

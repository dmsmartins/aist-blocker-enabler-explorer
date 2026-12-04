"""Validate the draft methodology against the Master and export readiness data.

Run the normal Master exporter first. This tool uses its generated JSON; it does
not alter the Explorer data or the feedback catalogue. See project-readiness/README.md.
"""
import argparse
import hashlib
import json
import sys
from pathlib import Path
from copy import deepcopy
from openpyxl import load_workbook

SUPPORTED_VERSION = '0.1'
RULES_DIGEST = '3047196113e6e843827c4584f4b1d5a49976d07e1f3a68f0de993f7df362b300'
REQUIRED_HEADERS = ['Blocker_ID', 'Stage_Gate_ID', 'Required_Maturity',
                    'Mandatory_for_Gate', 'Carry_Forward', 'Rationale',
                    'Review_Status', 'Reviewer_Comments', 'Question_ID']
STATUSES = {'Draft', 'Under review', 'Approved', 'Rejected'}


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def digest(value):
    raw = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf-8')
    return hashlib.sha256(raw).hexdigest()


def content_without_provenance(data):
    data = deepcopy(data)
    data['meta'].pop('sourceWorkbookSha256', None)
    return data


def catalog_without_provenance(data):
    data = deepcopy(data)
    data['source'].pop('workbook_sha256', None)
    data.pop('catalog_version', None)
    return data


def guidance_without_provenance(data):
    data = deepcopy(data)
    data.pop('sourceWorkbookSha256', None)
    return data


def parse_methodology(path):
    book = load_workbook(path, data_only=True, read_only=True)
    try:
        cfg = {row[1]: row[2] for row in book['00_Config'].iter_rows(min_row=8, values_only=True) if row[1]}
        if str(cfg.get('Methodology version')) != SUPPORTED_VERSION:
            raise ValueError('Unsupported methodology version; update the decision engine before exporting.')
        expected_config = {'Maturity scale':'0–4', 'Carry forward':'Yes / No',
                           'Gate boundary':'Current mapped gate',
                           'Gate precedence':'Failure > insufficient information > exception > ready',
                           'N/A policy':'Exception required for mandatory item',
                           'Dependencies':'Direct, explicit review'}
        if any(cfg.get(k) != v for k,v in expected_config.items()):
            raise ValueError('Methodology rule configuration changed; update and test the engine contract before export.')
        sh = book['01_Required_Maturity']
        if list(next(sh.iter_rows(min_row=7, max_row=7, min_col=2, max_col=10, values_only=True))) != REQUIRED_HEADERS:
            raise ValueError('Unexpected required-maturity column headers.')
        rows = []
        for values in sh.iter_rows(min_row=8, min_col=2, max_col=10, values_only=True):
            if not any(v is not None and v != '' for v in values):
                continue
            rows.append(dict(zip(REQUIRED_HEADERS, values)))
        rules = []
        for values in book['03_Decision_Rules'].iter_rows(min_row=8, min_col=2, max_col=6, values_only=True):
            if any(v is not None and v != '' for v in values):
                rules.append(list(values))
        if [r[0] for r in rules] != [f'R{i:02}' for i in range(1, 15)]:
            raise ValueError('Decision rule set is incomplete or has unexpected identifiers.')
        if digest([r[:4] for r in rules]) != RULES_DIGEST:
            raise ValueError('Decision rule text changed: update and test the engine contract before export.')
        return cfg, rows, rules
    finally:
        book.close()


def validate_rows(rows, explorer, catalog):
    blockers = {b['id']: b for b in explorer['blockers']}
    if len(blockers) != len(explorer['blockers']):
        raise ValueError('Duplicate blocker IDs in source.')
    gates = {f"G{g['id']}" for g in explorer['stageGates']}
    if gates != {f'G{i}' for i in range(6)}:
        raise ValueError('Unexpected stage gate identifiers.')
    questions = next(q for q in catalog['questionnaires'] if q['assessment_type'] == 'project' and q['mode'] == 'expert')
    q_by_blocker = {}
    for q in questions['questions']:
        if len(q['blocker_ids']) != 1:
            raise ValueError('Grouped Expert Project questions cannot classify individual blockers.')
        blocker_id = q['blocker_ids'][0]
        if blocker_id in q_by_blocker:
            raise ValueError(f'Multiple expert questions for blocker {blocker_id}.')
        q_by_blocker[blocker_id] = q['question_id']
    if set(q_by_blocker) != set(blockers):
        raise ValueError('Expert Project question coverage does not match the blocker set.')
    seen = set()
    normalized = []
    for row in rows:
        bid, gate, level = row['Blocker_ID'], row['Stage_Gate_ID'], row['Required_Maturity']
        key = (bid, gate)
        if isinstance(bid, bool) or not isinstance(bid, int) or bid not in blockers:
            raise ValueError(f'Invalid blocker ID: {bid!r}')
        if gate not in gates or gate != f"G{blockers[bid]['stageGate']}":
            raise ValueError(f'Association {key} is not in the current Master mapping.')
        if key in seen:
            raise ValueError(f'Duplicate blocker–gate association: {key}')
        seen.add(key)
        if isinstance(level, bool) or not isinstance(level, int) or level not in range(5):
            raise ValueError(f'Missing or invalid maturity for {key}.')
        if row['Mandatory_for_Gate'] not in ('Yes','No') or row['Carry_Forward'] not in ('Yes','No'):
            raise ValueError(f'Invalid mandatory or carry-forward flag for {key}.')
        if row['Review_Status'] not in STATUSES or not isinstance(row['Rationale'], str) or not row['Rationale'].strip():
            raise ValueError(f'Missing rationale or invalid review status for {key}.')
        if row['Review_Status'] == 'Rejected':
            raise ValueError(f'Rejected requirement cannot be used for readiness: {key}.')
        if row['Question_ID'] != q_by_blocker[bid]:
            raise ValueError(f'Expert question ID mismatch for {key}.')
        normalized.append({'blockerId':bid, 'stageGateId':gate, 'level':level,
                           'mandatory':row['Mandatory_for_Gate']=='Yes',
                           'carryForward':row['Carry_Forward']=='Yes',
                           'rationale':row['Rationale'], 'reviewStatus':row['Review_Status'],
                           'reviewerComments':row['Reviewer_Comments'] or '', 'questionId':row['Question_ID']})
    expected = {(b['id'], f"G{b['stageGate']}") for b in blockers.values()}
    if seen != expected:
        raise ValueError(f'Missing Master associations: {sorted(expected - seen)}')
    edges = explorer['blockerDependencies']
    edge_ids = set()
    for edge in edges:
        if edge['id'] in edge_ids or edge['blockerId'] not in blockers or edge['dependsOnBlockerId'] not in blockers:
            raise ValueError(f'Invalid or duplicate dependency: {edge!r}')
        edge_ids.add(edge['id'])
    return normalized, questions


def build(method_path, source_path, explorer, catalog, guidance, published=None, published_catalog=None, published_guidance=None):
    cfg, rows, rules = parse_methodology(method_path)
    if cfg.get('Source SHA-256') != sha(source_path):
        raise ValueError('Methodology workbook does not reference this exact Master SHA-256.')
    if explorer['meta']['sourceWorkbookSha256'] != sha(source_path) or catalog['source']['workbook_sha256'] != sha(source_path):
        raise ValueError('Generated Explorer data do not come from the supplied Master.')
    if cfg.get('Source catalog version') != catalog['catalog_version']:
        raise ValueError('Methodology source catalogue version mismatch.')
    if guidance['sourceWorkbookSha256'] != sha(source_path):
        raise ValueError('Stage Gate guidance does not come from the supplied Master.')
    if published is not None and content_without_provenance(explorer) != content_without_provenance(published):
        raise ValueError('Published Explorer content differs from the Master export; reconcile before integrating.')
    if published_catalog is not None and catalog_without_provenance(catalog) != catalog_without_provenance(published_catalog):
        raise ValueError('Published assessment catalogue differs from the Master export; reconcile before integrating.')
    if published_guidance is not None and guidance_without_provenance(guidance) != guidance_without_provenance(published_guidance):
        raise ValueError('Published Stage Gate guidance differs from the Master export; reconcile before integrating.')
    if len({x is None for x in (published, published_catalog, published_guidance)}) != 1:
        raise ValueError('Compare published Explorer, catalogue and guidance together, or none.')
    if published and (published['meta']['sourceWorkbookSha256'] != published_catalog['source']['workbook_sha256'] or
                      published['meta']['sourceWorkbookSha256'] != published_guidance['sourceWorkbookSha256']):
        raise ValueError('Published datasets refer to different Master versions.')
    normalized, questions = validate_rows(rows, explorer, catalog)
    actions = []
    for gate in guidance['stageGates']:
        if gate['gate_id'] not in {f'G{i}' for i in range(6)}:
            raise ValueError('Invalid guidance gate ID.')
        for n in range(1, 4):
            if gate.get(f'action_{n}_id') and gate.get(f'action_{n}_text'):
                actions.append({'id':gate[f'action_{n}_id'], 'gateId':gate['gate_id'], 'text':gate[f'action_{n}_text']})
    if len(actions) != 18 or len({a['id'] for a in actions}) != 18:
        raise ValueError('Stage Gate actions are missing or duplicated.')
    methodology = {'version':SUPPORTED_VERSION, 'status':'Experimental — Draft Methodology v0.1 — Subject to AIST Group Review',
                   'workbookSha256':sha(method_path), 'sourceWorkbookSha256':sha(source_path),
                   'sourceCatalogueVersion':catalog['catalog_version'], 'rulesDigest':digest([r[:4] for r in rules]),
                   'engineContract':'aist-project-readiness-0.1'}
    # This identity changes only for executable methodology inputs, not review-log cosmetics.
    operative = [{k: r[k] for k in ('blockerId','stageGateId','level','mandatory','carryForward','questionId')} for r in normalized]
    methodology['revision'] = digest({'version':SUPPORTED_VERSION,'requirements':operative,'rulesDigest':methodology['rulesDigest']})
    return {'schemaVersion':'1.0','methodology':methodology,'requirements':normalized,
            'projectQuestionnaireVersion':questions['questionnaire_version'],
            'compatibleCatalogueVersions':sorted({catalog['catalog_version']} | ({published_catalog['catalog_version']} if published_catalog else set())),
            'compatibleWorkbookSha256':sorted({sha(source_path)} | ({published['meta']['sourceWorkbookSha256']} if published else set())),
            'explorerContentDigest':digest(content_without_provenance(explorer))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--master', required=True, type=Path)
    parser.add_argument('--methodology', required=True, type=Path)
    parser.add_argument('--master-export-dir', required=True, type=Path)
    parser.add_argument('--published-explorer', type=Path)
    parser.add_argument('--published-catalogue', type=Path)
    parser.add_argument('--published-guidance', type=Path)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--check-only', action='store_true')
    args = parser.parse_args()
    try:
        read=lambda p: json.loads(p.read_text(encoding='utf-8'))
        explorer=read(args.master_export_dir/'explorer-data.json')
        catalog=read(args.master_export_dir/'explorer_catalog.json')
        guidance=read(args.master_export_dir/'stage-gate-guidance.json')
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'new-dependencies'))
        from catalogue import build as build_master
        fresh=build_master(args.master)
        if any(fresh[name] != data for name, data in [('explorer-data.json',explorer),('explorer_catalog.json',catalog),('stage-gate-guidance.json',guidance)]):
            raise ValueError('Master exports are stale or have been modified; regenerate them with export_master.py.')
        result=build(args.methodology,args.master,explorer,catalog,guidance,
                     read(args.published_explorer) if args.published_explorer else None,
                     read(args.published_catalogue) if args.published_catalogue else None,
                     read(args.published_guidance) if args.published_guidance else None)
        if not args.check_only:
            if not args.output: raise ValueError('Specify --output or --check-only.')
            args.output.parent.mkdir(parents=True,exist_ok=True)
            args.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        print(f"Validated {len(result['requirements'])} requirements, {len(explorer['blockerDependencies'])} dependencies and 18 gate actions.")
        return 0
    except (ValueError, KeyError, OSError, TypeError, StopIteration) as exc:
        print(f'ERROR: {exc}',file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())

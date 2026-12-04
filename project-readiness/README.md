# Project Record Card and Stage Gate Readiness

**Experimental — Draft Methodology v0.1 — Subject to AIST Group Review.**

This branch contains the draft methodology workbook, data export, decision engine and Project Record Card interface. The computed status is decision support, not gate approval. There is no document upload, user authentication or multi-user backend; no project data is submitted to GitHub.

## Use the interface

Serve the repository root with `python -m http.server 8000`, then open `http://localhost:8000/project-readiness/`. The Explorer's Maturity Assessment page also links to the Project Record Card. Create a project, associate a compatible Expert Project Assessment from this browser or import its JSON, and select a Stage Gate. Use the blocker panels to review evidence references and dependencies; gate actions, exceptions and formal decisions are separate. A non-AI project is experimental and the AI criteria have not been validated for it.

Projects, snapshots and review records are stored in browser `localStorage` under `aistProjectReadinessDraftV1`, separate from assessment drafts. Assessments are copied into immutable project snapshots; associating the same UUID with changed answers creates a new snapshot. Repeated reviews and formal decisions retain history. Export the Project Record Card JSON for backup or transfer, and import it on another device. Importing an existing project ID creates a separate project copy rather than overwriting the original. Backups and browser storage may contain confidential project details and evidence references; users should store and share them only through their organisation's approved channels. The app does not upload those records or the referenced documents.

Use **Load demonstration** to create a fictional project in browser storage. Its data is synthetic and clearly labelled. Gate readiness, decision records and exceptions remain experimental and are not approvals.

## Source and generation

The original Explorer Master remains authoritative for blockers, gate mappings, dependencies, assessment questions and gate guidance. `AIST_Stage_Gate_Readiness_Master.xlsx` holds the editable draft levels, mandatory and carry-forward decisions and their rationales. The matrix sheet is a view of that table. The decision-rule prose is a description, not executable configuration: changing it or the named rule controls requires an explicitly revised and tested engine contract; the exporter rejects silent changes. Levels, mandatory flags, carry-forward flags and review information can be edited in the requirements table.

Use the exact Master whose SHA-256 is recorded in `00_Config`. Run the following from the repository root, using an output directory **outside** the existing `data` directory during review:

```bash
python tools/new-dependencies/export_master.py /path/to/AIST_Explorer_Master.xlsx \
  --readiness-master project-readiness/AIST_Stage_Gate_Readiness_Master.xlsx \
  --compat-explorer data/explorer-data.json \
  --compat-catalogue data/explorer_catalog.json \
  --compat-guidance data/stage-gate-guidance.json \
  --output-dir /path/to/review-export
```

Add `--check-only` to validate without writing. The ordinary export path without `--readiness-master` continues to work as before. The optional compatibility arguments must be supplied together. They compare the published Explorer, assessment catalogue and Stage Gate guidance with the fresh Master export, ignoring only source workbook hash and its derived catalogue version. They add both catalogue versions and source hashes to the generated compatibility list only when actual content matches. Do not copy the other regenerated files over the published catalogue merely to make hashes match: catalogue changes must be coordinated with the feedback service.

The fourth output, `stage-gate-readiness.json`, contains the requirements and methodology provenance. The source dependencies, blockers and gate actions remain in their existing Explorer and guidance JSON files. The engine consumes them separately. Validation rejects unknown IDs, duplicate or missing associations, additions not present in the Master mapping, invalid levels, rejected requirements, missing rationale, malformed dependencies, grouped Expert Project questions, incompatible provenance and unsupported rule versions. Gate actions are checked for presence and uniqueness.

When the Master changes, regenerate its data and reconcile differences first. Reconcile all source associations, questions and the referenced hash/catalogue version in the methodology workbook before regenerating. Re-exporting does not itself approve changed criteria or migrate prior reviews. The exact workbook SHA and a separate operative methodology revision are stored in the generated metadata. A changed level, gate, mandatory flag, carry-forward flag, question mapping or rule changes the operative revision; editorial comments alone do not.

## Gate evaluation

Import `assessProjectGate` from `engine.mjs`. It takes `(readinessData, expertAssessmentExport, gateId, record, {explorer, guidance})` and returns per-blocker status, gap, dependencies, gate action statuses, individual issues and calculated readiness. Use the existing `data/explorer-data.json` and `data/stage-gate-guidance.json` as sources. Only compatible Expert Project exports with one question per blocker are accepted; missing answers remain not assessed and a real zero remains zero.

`Carry_Forward = Yes` currently applies the same minimum and mandatory flag at every later gate, including G5, until superseded by a later explicit source association. `No` limits it to the mapped gate. This is a conservative draft and requires review for retirement; the current Master contains only one explicit gate per blocker and the exporter deliberately rejects additions outside that mapping. The matrix shows explicit associations; the engine derives carried requirements without modifying them.

Evidence is declarative. `record.evidenceRecords` holds local references, not documents. An accepted item alone is insufficient: an accepted set review must explicitly declare sufficiency at the required level and bind the assessment revision, question criteria, observed and required maturity, methodology revision and current `evidenceSignature(records)`. The reviewer and real ISO review date are required. The helper computes a compact deterministic change detector; it is not cryptographic authentication. Keep the entire project record local and do not send it to the public site repository. A different evidence item, assessment answer, criteria, required level or methodology revision invalidates the previous review.

`assessmentSignature(assessment)` produces the assessment-revision identity from the UUID, questionnaire version and sorted response content. It must be stored with each evidence-set review, dependency review, gate-action review and exception. Reusing an assessment UUID with changed answers is therefore not treated as the same revision. Reviewers must explicitly re-evaluate stale decisions.

For each relevant direct dependency, `record.dependencyReviews[edge.id]` has `assessmentId`, `assessmentRevision`, `gateId`, `methodologyRevision`, `status` (`satisfied`, `outstanding` or `not_assessed`) and a Boolean `blocking` declaration. The engine never infers satisfaction from a related blocker's score. Unknown classifications or unassessed blocking dependencies for a mandatory requirement yield insufficient information. An explicitly blocking dependency on an optional active requirement also affects readiness. Cycles are evaluated as direct edges, without recursion. Structural criticality is not used as a risk or gate condition.

Each source gate action is presented as an additional item. Until the group has reviewed overlap with blocker criteria, this prototype conservatively requires explicit review of all three actions at the selected gate. `record.actionReviews[actionId]` includes the same version bindings and a `state` of `met`, `failed` or `unknown`. Treating all actions this way is a draft assumption, not an approved policy.

Exceptions in `record.exceptions` are keyed by issue (`blocker:<id>`, `dependency:<id>` or `action:<id>`). They must contain the same version bindings, `issueId`, `accepted: true`, `decisionMaker`, an ISO `date`, and `rationale`. An N/A response needs its own reason; a mandatory N/A also needs an accepted exception. The prototype uses precedence: unexcepted known failure → **Not ready**; otherwise missing information → **Insufficient information**; otherwise accepted exceptions → **Conditionally ready**; otherwise **Ready**. No mandatory blockers means insufficient information. A nonblocking outstanding dependency remains visible as an alert.

These record objects are an experimental local prototype contract. JSON exports retain the project metadata, assessment snapshots, evidence and reviews, optional actions and formal gate decisions. They are not a multi-user audit trail or document-management system.

## Tests

```bash
python -m unittest discover -s tools/project-readiness -p 'test_*.py' -v
node project-readiness/engine.test.mjs
node project-readiness/project-model.test.mjs
node --test --test-isolation=none readiness.test.mjs dependencies.test.mjs stage-dependencies.test.mjs validation.test.mjs
```

The engine test includes an actual JSON export created by the existing assessment model and synthetic evidence and reviews. The converter test changes a temporary copy of the workbook and checks that the exported level and operative revision change. Run the Master converter's `--check-only` with the actual source separately; tests with synthetic data do not establish that a different Master is compatible.

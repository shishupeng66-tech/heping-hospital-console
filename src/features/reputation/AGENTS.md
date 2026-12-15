# Reputation pilot

Read docs/brand-reputation-v1.md before modifying.
- Previous manual-import-only pilot scope is extended by the manager's social-data-pipeline task: local folder scanning and bounded foreground queue processing are allowed; paid calls remain off by default and require explicit manager activation. No Dot operation, OS schedule, collector or notification is added.
- Raw XLSX, annotations, IDs, identity information and databases stay under ignored private data/. Never commit them or fabricate snapshots.
- Preserve canonical absolute database paths and all existing activity/GEO/model/account features.
- Related brand before sentiment; hospital/professor denominators independent. Official works and unconfirmed authors are excluded from external works.
- Preserve the administrator's explicit high-engagement post exclusion even if its text matches keywords.
- Same-post and same-batch interaction counters are not additive; missing is not zero. Context is not a new comment.
- Same-day snapshots cannot establish daily growth. Never substitute total-comment growth for negative-comment growth.
- All writes require server-side administrator and Origin checks; browsers never write SQLite directly.
- Browser tests use disposable accounts and copies of real data, never production mutations or paid calls.
- Read docs/social-data-pipeline.md for the worker. Preserve historical baselines, manual exclusions/corrections, last successful statistics and uncertain-charge pauses. Never use a copied model quota ledger to bypass real spend limits. The manager explicitly chose AI-assessed new authors: lack of registration alone is not exclusion; require explicit third-party/non-marketing model results within the same request. Preserve all known official/cooperation/pending-account flags; no new author knowledge base or review queue.

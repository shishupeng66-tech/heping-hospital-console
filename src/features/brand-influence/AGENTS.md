# Brand influence pilot

Read `docs/brand-influence-v1.md` before modifying this feature.

- V1.2.0 reads local historical samples and standard external Hermes analysis through geo:import. Read docs/geo-data-import-contract.md and the published JSON Schema. Do not add remote collection, model calls, paid credentials, or schedules. Schema validation does not replace CLI hash/path/evidence checks.
- Keep raw files and normalized business snapshots under ignored `data/brand-influence/`; never put them in public assets or Git.
- Questions and detection keywords are independent. Do not inject a brand into a monitoring question.
- Final-answer, actual-query, reference-title/snippet and process matches are separate dimensions. Only valid final answers enter the core mention numerator.
- Hospital and professor use their own related-question denominators. Repeated occurrences never multiply a sample count.
- Retain unknown/not-returned/not-tested/failed states. Do not fabricate history, citations, semantic judgments, hospital nature or recommendations.
- Keep reviewed semantic annotations separate, scoped to exact date/platform/question and checked against verbatim evidence.
- Preserve all peers in voice denominators, including low-frequency peers grouped visually as other. Zero-mention own brands remain visible.
- Preserve activity/model/auth functionality. Browser tests must use temporary accounts and data and must not trigger production model or collection calls.

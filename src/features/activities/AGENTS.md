# Activity dashboard

Read `docs/activity-dashboard-v1.md` at the repository root before changing this module.

- Read only the pinned Tencent document and 26活动 sheet; never add write tools or arbitrary MCP proxies.
- Keep the personal Token server-only, outside browser DTOs, logs, Git and deployment bundles.
- Retain raw snapshots, nullable values and distinct monthly-summary/detail reporting scopes.
- Publish validated complete snapshots transactionally; failures retain the previous successful snapshot.
- Preserve the existing authentication and theme systems. Manual synchronization requires current administrator permission and a valid Origin.
- Use deterministic parsing and synchronization, with no AI model calls.
- UI tests use a private real snapshot with temporary accounts/databases. Synthetic parser unit cases must never seed business pages.

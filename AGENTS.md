# Twinkle Vue

Vue 3 + TypeScript + Vite + Tailwind CSS. Brand: Twinkle. No company names, private endpoints, real business records or credentials in shipped files. Preserve third-party license notices when reusing code.

- API contracts live in src/api; authentication in the Pinia session store; feature views never construct authorization headers.
- API base is /api, configured by VITE_API_BASE; dev target is server-only TWINKLE_API_TARGET.
- Match backend permission strings; route visibility is not authorization. Backend must check all actions.
- Never render raw server HTML. Never trust arbitrary backend component paths or external menu URLs.
- Views must handle loading, empty, error and unauthorized states. Do not replace real APIs with fake success data.
- Token currently lives in sessionStorage, never localStorage or URLs; clear on logout/401. Production deployment must use HTTPS and a restrictive CSP.
- Prefer semantic HTML, visible focus, keyboard access, mobile responsive layout and reduced motion.
- Shared UI is defined in src/ui.css (imported by src/style.css). Use its tokens/classes and PageHeader/PaginationBar/DrawerPanel; never introduce page-private button/input/table skins. All business routes share the full-width compact WorkspaceLayout. New/edit forms open in the shared right-side DrawerPanel, not new centered dialogs. Preserve routed dirty guards and busy-close safety. See docs/ui-system.md.
- Business pages run in bounded workspace tabs. Register dirty/busy state with useWorkspaceState, distinguish cached tab switches with useWorkspaceLeave, and use useWorkspaceRouter for programmatic completion navigation so background work cannot steal foreground. Never persist business routes/queries/forms in tab metadata, bypass same-tab dirty guards, or unbound cached instances. See docs/workspace-tabs.md.
- Approval progress uses shared WorkflowProgress and ui.css: retain every server node, explicit status only (processed is not necessarily passed), normal completed ink/muted pending/accented current and intervening arrows. Fixed-template draft plans must be labeled and contain no invented tasks, assignees or timestamps. See docs/workflow-progress.md.
- Theme palette is neutral grayscale in src/style.css, with shared semantic status/overlay/shadow tokens and explicit --primary-ink for dark inverse buttons. Do not reintroduce page-local navy/indigo surfaces; BPMN light paper and original geometry remain exceptions. Preserve first-paint background synchronization and contrast checks.
- Header keeps binary sun/moon controls and a private/local-or-fallback avatar. Personal profile edits only current-user whitelisted fields, never roles/password/IDs; refresh identity without rebuilding workspace state. See docs/personal-center.md.
- Validate with npm run build and npm test. No commit, push or release without explicit authorization.

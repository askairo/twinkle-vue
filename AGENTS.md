# Twinkle Vue

Vue 3 + TypeScript + Vite + Tailwind CSS. Brand: Twinkle. No company names, private endpoints, real business records or credentials in shipped files. Preserve third-party license notices when reusing code.

- API contracts live in src/api; authentication in the Pinia session store; feature views never construct authorization headers.
- API base is /api, configured by VITE_API_BASE; dev target is server-only TWINKLE_API_TARGET.
- Match backend permission strings; route visibility is not authorization. Backend must check all actions.
- Never render raw server HTML. Never trust arbitrary backend component paths or external menu URLs.
- Views must handle loading, empty, error and unauthorized states. Do not replace real APIs with fake success data.
- Token currently lives in sessionStorage, never localStorage or URLs; clear on logout/401. Production deployment must use HTTPS and a restrictive CSP.
- Prefer semantic HTML, visible focus, keyboard access, mobile responsive layout and reduced motion.
- Validate with npm run build and npm test. No commit, push or release without explicit authorization.

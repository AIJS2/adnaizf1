# ANALYZIZ Frontend (React 19 + Vite 7 + TypeScript)

Frontend application for **ANALYZIZ (`adnaizf1`)**: Formula 1 telemetry, live timing pit-wall, and championship analytics.

For full-stack architecture, Docker setup, and backend API documentation, see the root [README.md](../../README.md) and [DESIGN.md](../DESIGN.md).

---

## Tech Stack

- **Framework:** React 19.1 + TypeScript 5.7 (strict mode)
- **Bundler:** Vite 7.3 (requires Node.js `>=20.19.0`; Node 22 LTS recommended)
- **Styling:** Tailwind CSS 4.3 (`@tailwindcss/postcss`, tokens defined in `src/index.css`)
- **Data & Routing:** TanStack React Query v5 + React Router v7
- **Charts & Vector Maps:** Recharts 3, D3 utilities, and SVG track geometry (`getPointAtLength`)
- **Testing & Linting:** Vitest 5 + Testing Library (`jsdom`), ESLint 9 (`typescript-eslint` + `eslint-plugin-react-hooks`)

---

## Local Development

```bash
npm ci --ignore-scripts
cp .env.example .env      # defaults to VITE_API_URL=http://localhost:8000
npm run dev               # http://localhost:5173
```

---

## Quality Gates

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint .
npm run test        # vitest run
npm run build       # vite build -> dist/
```

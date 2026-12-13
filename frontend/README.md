# BehaviorLens dashboard (`frontend`)

React 18 + Vite dashboard for reviewing recorded sessions: session list and
charts, Session Replay, Page Insights (click maps, scroll maps, inspect),
Session Notes, Mentions & Notes, Saved Filters and the AI Summary card.

## Layout

| Path | What it is |
| --- | --- |
| `src/dashboard` | Dashboard routes and shell, with one folder per feature: `sessions`, `workspace`, `replay`, `page-insights`, `notes`, `saved-filters`, `ai-summary`, `review`, plus `shared` |
| `src/ui` | UI kit adapter over Mantine, lucide-react icons and generic controls |
| `src/services` | `BehaviorLensService.js` (the one HTTP client for the API), `httpClient.js` and the generated `schema.d.ts` |
| `src/auth` | Sign-in, register and invitation pages, the account menu, and `useAuthSession` |
| `src/contexts` | `UserContext` for the signed-in user, `ProjectContext` for the active project and the user's role in it |
| `src/lib` | General utilities (storage, message bus, prop defaults) |
| `src/styles` | Global styles (`base.css`, `app.css`) |

The dashboard is JavaScript and is not type-checked. `src/services/schema.d.ts` is
generated from the backend's OpenAPI spec (`npm run generate:api`) as a reference; nothing
imports it yet.

## How to run

From the repository root:

```bash
npm run dev:frontend
```

Open http://localhost:5173/app and sign in (locally: the demo reviewer from the
root README). The dev server proxies `/api` to `VITE_API_ORIGIN` (default
`http://localhost:8000`), so the sign-in cookie belongs to the dashboard's own
origin. Dashboard URLs carry the project (`/app/p/<slug>/…`); `/app` opens the project
you used last, otherwise your first.

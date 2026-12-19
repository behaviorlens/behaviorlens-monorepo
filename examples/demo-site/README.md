# Demo shop (`examples/demo-site`)

"Harbor & Pine" is a small, deterministic shop used as the target site for
recordings, task evaluation, persona runs and tests. It loads the BehaviorLens
recorder snippet and records every visit. An order that passes checkout validation is
reported as an `order_placed` event with the products in it.

The shop has switchable usability defects, off by default:

| Defect | Effect | How to tell that a fix worked |
| --- | --- | --- |
| `?defect=hidden-checkout` | The checkout button is faint, small and below a long note | Repeated runs: a script still finds the button |
| `?defect=silent-search` | Search is case-sensitive and says nothing when it finds nothing | A generated test or repeated runs |

The shop reports its active defects as its version (`BehaviorLens.setVariant`), so a study's
attempts show which shop each participant had. The clean shop reports none.

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | Page shell with the recorder snippet |
| `src/pages` | Home, catalog, product, cart, checkout and confirmation pages |
| `src/catalog.js` | Fixed product catalog |
| `src/CartContext.jsx` | Cart state shared by the pages |
| `src/defects.js` | Planted defects and the `?defect=` switch |
| `.env.development` | API URL and the demo project's public ingest key |

## How to run

From the repository root:

```bash
npm run dev:demo
```

Open http://localhost:5174. Recording needs the API running (`docker compose up`).

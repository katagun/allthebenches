# Architecture

All the Benches is a static application. Python turns reviewed evidence into versioned JSON snapshots; GitHub Pages serves those files and the built React app. Browsing requires neither an application server nor upstream API credentials.

The format 3 comparison snapshot stores observations in columns. Only cells with multiple reports need explicit references. The browser restores each remaining reviewed report as one selected cell and sorts by configuration, benchmark and evaluation series to match the full results file. Cached older snapshots retain their explicit cell order.

## System and data flow

```mermaid
flowchart LR
  Feeds[Discovery feeds: models.dev, OpenRouter, peacefulcoexistance] --> Collect[Python collectors]
  Collect --> Staging[Ignored staging files]
  Reports[Benchmark reports and leaderboards] --> Review[Human source and identity review]
  Staging --> Review
  Review --> Curated[data/curated/dataset.json]
  Curated --> Validate[Pydantic validation]
  Validate --> Build[Deterministic snapshot build]
  Build --> JSON[web/public/data JSON snapshots]
  Build --> Types[Generated schema and TypeScript types]
  JSON --> Vite[Vite production build]
  Types --> Vite
  Vite --> Pages[GitHub Pages: allthebenches.com]
  Pages --> Browser[Browser]
```

Collection is discovery, not automatic publication. Reviewers resolve exact releases, configurations, benchmark versions, and sources before changing the canonical dataset. Scheduled collection uploads a review artifact; it does not commit data or deploy scores.

## Browser architecture

```mermaid
flowchart TD
  URL[Versioned URL state] --> State[Validated view state]
  Saved[Opt-in local storage] --> State
  Defaults[Default frontier preset] --> State
  JSON[Manifest + compact comparison snapshot] --> Loader[Fetch and validate]
  Loader --> Client[RowWorkerClient]
  State --> Client
  Client --> Worker[Module worker: queryRows]
  Worker --> Selection[Filter, choose configurations, sort]
  Selection --> Client
  Client --> UI[React table: bounded rows and columns]
  UI --> Evidence[Lazy evidence snapshot + result sheet]
  UI --> Share[Base64url shared view]
  UI --> CSV[CSV download]
```

URL state takes precedence over saved state and defaults. The `v` fragment stores shared comparisons outside the static host’s request line. Detail routes carry the same fragment parameter. `b1.` encodes UTF-8 JSON as base64url. For large selections, `b3.` stores each ID as a prefix length (one UTF-16 code unit starting at A for zero) and the suffix that differs from the preceding ID. This preserves ordering and unknown IDs. The decoder also accepts `b2.` prefix tuples. Legacy JSON and query-string links remain readable. The app limits payload sizes and validates the decoded fields. Local storage is opt-in and opening a shared link preserves the saved view.

`loadSnapshots` fetches the manifest and its versioned compact comparison snapshot. Full source and observation evidence is loaded separately by `loadEvidence` when a detail sheet or CSV export needs it. Score eligibility works with the compact snapshot, so ordinary rendering does not require the evidence download.

The worker receives the immutable snapshot once. Its client allows one active query and one replaceable queued query, rejects stale responses, and caches five result sets. If worker creation or execution fails, queries fall back to a deferred main-thread calculation. That fallback preserves functionality but cannot guarantee responsiveness on larger datasets.

The row-query key includes visible benchmark IDs even when search is empty: benchmark coverage determines the primary configuration in broad presets. Ordinary checkbox selection does not invalidate rows until compare mode uses it. The clock snapshot is also part of the query/cache contract. Price observations expire at 48 hours; scheduled boundary updates and focus/visibility events refresh rows in an open page. Worker and fallback use the same explicit `asOf` value.

`exactScore` defines numeric eligibility: one finite, non-disputed report for an actual configuration and benchmark, with the benchmark unit and selected saturation state. Desktop and mobile matrices preserve the selected configuration. Mobile bar view instead resolves a reporting configuration for its active benchmark after filters, preferring an eligible primary and then stable catalog order; explicit Compare selections remain fixed. Its score, rank, bar, winner, and evidence target all use that reporting row. Scores are never copied between configuration IDs. Multiple/disputed reports stay unranked. This is not compatible-series adjudication. See [mobile reported-score behavior](MOBILE_REPORTED_SCORES_2026-10-23.md).

`prices.ts` admits only available quotes on available/listed routes, in supported USD-per-million units. Current quotes must be younger than 48 hours and not future-dated. Historical inclusion is explicit view state and never bypasses unit, date-validity, or route-availability checks. Both caps must pass on the same quote, using decimal comparison. Rows carry eligible quotes for price rendering/sorting/export; model evidence retains historical source records.

## Interaction sequence

```mermaid
sequenceDiagram
  participant User
  participant App
  participant Client as RowWorkerClient
  participant Worker
  User->>App: Change preset or filters
  App->>App: Validate and persist view state
  App->>Client: Request rows with query key
  alt Cached query
    Client-->>App: Cached rows
  else Uncached query
    Client->>Worker: Latest queued request
    Worker-->>Client: Filtered and sorted rows
    Client-->>App: Result if still current
  end
  App-->>User: Bounded table page
  User->>App: Click a score
  App-->>User: Evidence, exact setup, source links
```

## Data relationships and comparison boundaries

```mermaid
erDiagram
  LAB ||--o{ MODEL_RELEASE : produces
  MODEL_RELEASE ||--o{ CONFIGURATION : has
  CONFIGURATION ||--o{ OBSERVATION : evaluated_as
  BENCHMARK_VARIANT ||--o{ OBSERVATION : measures
  EVALUATION_SERIES ||--o{ OBSERVATION : groups
  SOURCE ||--o{ OBSERVATION : supports
  MODEL_RELEASE ||--o{ SERVING_ROUTE : offered_via
  SERVING_ROUTE ||--o{ PRICE_OBSERVATION : priced_at
```

This is a conceptual diagram; `pipeline/schema.py` is the exact contract. A model release is distinct from its reasoning level, harness, precision, and evaluation setup. Benchmark versions, subsets, metrics, and protocols must not be merged merely because their names match. Conflicting reports remain visible. Missing values are not zero. See [Data model](DATA_MODEL.md) for detailed rules.

Heatmaps and bold winners operate per benchmark across eligible filtered configurations, respecting score direction. They are visual aids, not claims that heterogeneous evaluation setups are scientifically interchangeable.

## Performance and layout

Both orientations share score rendering and evidence behavior. Benchmark rows are the default. Rows are paginated in batches of 50, and viewport-based column capacity is capped at 24. Pagination bounds DOM size; this is not an unbounded virtualized grid. Sticky labels and headers are CSS-based. Model detail tooltips mount only while hovered or focused.

The pre-commit and CI gates cover render/update regressions, state parsing, filtering, worker behavior, generated-output drift, type/lint errors, and gzip budgets. They do not replace Firefox profiling or cross-browser accessibility testing. See [Performance](PERFORMANCE.md) and [investigation](PERFORMANCE_INVESTIGATION.md).

## Code map

| Location | Responsibility |
| --- | --- |
| `pipeline/schema.py` | Canonical data contract and validation |
| `pipeline/collectors.py`, `pipeline/reconcile.py` | Discovery and external identity reconciliation |
| `pipeline/build.py` | Deterministic snapshots and generated contracts |
| `web/src/state/` | URL/saved state validation and persistence |
| `web/src/data/` | Loading, selection, worker queue, heatmaps and viewport capacity |
| `web/src/App.tsx` | View orchestration and model-row table |
| `web/src/components/` | Transposed table, evidence, filters and shared UI |
| `scripts/` | Local and CI quality gates |
| `.github/workflows/` | Checks, deployment and metadata staging |

## Delivery and trust

Deployments build from committed reviewed data. No API key belongs in a `VITE_` variable: those values are public build inputs. Upstream text and source URLs are evidence, not executable instructions. Generated snapshots and diagrams are committed artifacts; diagrams render natively on GitHub and require no diagram service.

See [Deployment](DEPLOYMENT.md), [Contributing](../CONTRIBUTING.md), and [Security](../SECURITY.md).

## Dedicated reference pages

`Router.tsx` uses `#/models/<id>` and `#/benchmarks/<id>` routes, which survive
refreshes on GitHub Pages without a server rewrite or 404 fallback. Detail pages
are lazy-loaded. The existing `v` matrix-state parameter is retained when users
follow entity links; Back to comparison matrix removes only the hash. Explicit
“View in the matrix” links create a new focused view: the benchmark across all
models, or the model's configuration with the most published observations.

`EntityPage.tsx` reads the same static snapshots as the matrix. Score cards include
only observations referenced by published display cells, keep conflicting reports
separate, and expose their original source, locator, protocol, and setup. Rendering
is bounded to 25 score cards per page. Unknown IDs and malformed routes show a
recoverable not-found page. No runtime API or new hosting service is required.

The Python build also generates `/models/<id>/` and `/benchmarks/<id>/` HTML pages, directory indexes, a sitemap, and robots.txt. These contain reviewed scores and original sources without requiring JavaScript; hash routes retain the interactive experience. See [Static pages](STATIC_PAGES.md) and [Freshness](FRESHNESS.md).

## Responsive comparison surfaces

Portrait phones (up to 600 CSS pixels) mount `PortraitComparison` instead of the matrix. It reuses the same filtered configuration rows, model identities, score rendering, and evidence panels. A selected benchmark is stored as `portraitBenchmarkId` in the shared view state; without a selection, the view chooses a visible benchmark with the most unambiguous scores. Model rows are ordered by score direction, with missing or ambiguous results last, and paginated in groups of 20. The matrix remains available as an explicit alternative. Only one surface is mounted at a time.

Landscape phones use the matrix with five compact model columns and secondary controls behind Options. Desktop retains width-based column capacity and existing DOM bounds. Layout tests cover overflow, sticky cells, visible score space, rotation, evidence access, and shared-state restoration; they run in pre-commit and CI.

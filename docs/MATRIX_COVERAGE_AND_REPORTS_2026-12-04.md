# Matrix coverage and alternate reports

## Root cause

- The matrix chooses one configuration per release by default. Frontier prefers the preset configuration. The broad preset prefers the configuration with the most eligible scores across the selected benchmarks. Compare uses the explicitly selected configurations. A published score for the same release and benchmark can therefore belong to a different configuration from the one in the matrix.
- `exactScore` supplies the displayed number and the sorting value. The old heatmap reduced all eligible scores for a benchmark to one minimum and maximum across the whole view, before model pagination. A single score was both extrema, so it received a background tint and bold weight. The row displayed no denominator, and the same scale could mix incompatible or undocumented evaluation protocols.
- For a cell with no record, `ScoreButton` checked sibling configurations using the comparison snapshot. “Other setups (n)” counted configurations with attached evidence, including disputed or multiple reports. The count conveyed neither score coverage nor the kind of evidence available. The drawer searched for siblings independently, then claimed the current configuration had no score even when opened from a numeric cell. The matrix already suppressed alternate labels when a saturation filter was active.
- The mobile bar view already selects a reporting configuration for each benchmark and opens that configuration’s evidence. Its configuration-selection policy accounts for the legitimate difference between the mobile bars and the matrix.

## Independent checks

- Before editing, Chromium at 2314 × 1267 reproduced the screenshot’s Frontier model page, with 13 of 15 configurations. Of 31 benchmark rows, 17 displayed one score and one displayed zero. The page rendered 88 alternate-setup labels. A separate join from the rendered column identities to the checked-in comparison snapshot found four rows with at least two reviewed scores in the same comparable evaluation series.
- Vals Index displays Gemini 4 Argon’s 68.9% on this page. Mistral Large 4’s preset configuration `mistral_large4_unknown` has no Vals Index cell. The sibling `vals_mistral_large4_mistral_large4_unverified` has a selected 48.66% report from Vals AI. The existing drawer reached that report and its source.
- DeepSWE v1.1 displays nine scores, including two by the same comparable series. Terminal-Bench 4.0 displays six scores, of which two share a comparable series. The old Terminal-Bench highlight went to GPT-6 Astra’s 57.9% from an unassessed series. The shared series compares Muse Wonder Full at 57.1% and Muse Wonder at 52%. A matching benchmark name, variant and unit alone cannot establish protocol compatibility.
- The comparable-series contract is already recorded in the product and data model. The comparison snapshot contains the series IDs, status and observation review state needed to enforce it. The existing saturation filter applies when deciding whether to display a number. Evidence availability is a separate check and must accommodate disputed and multiple reports. [Product contract](PRODUCT.md) · [Data contract](DATA_MODEL.md)

## Options considered

| Option | Benefits | Costs |
| --- | --- | --- |
| Shorten the existing label to “1 alternate” | Small change that preserves discoverability and the count | Still puts an unexplained count in the score column and leaves the evidence lookup duplicated |
| Use a plain dash and keep all reports in the drawer | Quietest matrix and simple styling | Readers must open every empty cell to discover alternate evidence |
| Use a dash with an icon-only evidence action | Compact and visually distinct from scores | Meaning depends on recognition, a tooltip or a legend, especially on touch devices |
| Show an alternate score or range in the matrix | Gives readers immediate access to more numbers | Associates a different configuration’s score with the selected column and risks treating it as eligible for comparison |
| Choose a reporting configuration per benchmark | Works well in the single-benchmark mobile view and increases coverage | A model column in the matrix would represent different configurations from row to row, undermining explicit Compare selections |
| Use a dash and a quiet “Reports” action, with configuration details in the drawer | Makes missing coverage clear, keeps evidence discoverable, and preserves the exact configuration | Adds a short label to some empty cells and still requires opening the drawer to inspect scores |

For coverage and highlights, using the full filtered view would make highlights stable across pages but would compare visible cells against hidden configurations. Counting all visible scores and highlighting their extrema would be predictable but would recreate unsupported comparisons. Counting visible exact scores and computing extrema inside each comparable series makes the coverage and highlight scopes explicit. Each qualifying series can have its own best score or exact ties. The legend scopes the styling to a series, and highlighted score buttons identify that series in their tooltip.

## Decision

Use the dash and “Reports” action. Put the count and the alternative configuration choices in the evidence drawer under “Reports for other setups.” Both entry points use the same sibling-configuration lookup. Opening an item changes the drawer’s evidence target while preserving the matrix selection. The drawer exposes the published evidence for that benchmark, and the active saturation filter governs contributions to the matrix.

Show scored configurations over displayed configurations beside each benchmark name. The two matrix orientations use the current model page for coverage and highlighting, including columns reachable by horizontal scrolling. Mobile bars use the filtered card list across its pages, the same scope as their shared bar scale. Coverage includes exact eligible scores even when their protocol is unassessed. Relative color and bold styling require two reviewed numeric scores in the same series declared comparable for that benchmark. Disputed, multiple, missing, incompatible-unit and saturation-excluded cells contribute no numeric score.

## Implementation verification

- The 2314 × 1267 regression test checks Vals Index at 1 of 13 scored on the first model page, 0 of 2 on the second, and 1 of 15 when transposed. The same test verifies that the Vals Index singleton stays neutral and Terminal-Bench highlights 57.1% within its comparable series.
- The alternate-report test opens Mistral Large 4’s 48.66% Vals AI report from its matrix cell and checks that the source is present. A separate browser check opened a scored Terminal-Bench cell with sibling reports and confirmed that the drawer showed its 57.9% score without a missing-state notice.
- Checked the dark desktop and 320px mobile layouts visually. Lint, 121 unit tests, 96 Chromium tests, the production build under `/allthebenches/`, and the published asset budgets passed.

## Comparable scores filter

The **2+ comparable scores** checkbox keeps benchmark rows with at least one comparable series containing two eligible scores on the current model page. It uses the same per-series counts as the heatmap and winner styling. Changing model pages recomputes the matching rows while the checkbox preserves the current model page. The setting is included in shared and saved views and defaults to off for older links.

## All models opening order

On snapshot `45fd94cc050ceb35`, Chromium at 2303 × 1267 opened All models on the 13 newest configurations. Of the first 50 of 716 benchmark rows, 48 had one numeric score and two had zero. A separate check against the public comparison snapshot found one qualifying row for that model page. Vals Index v2.2 had nine exact scores in one reviewed comparable series and sat at row 313. The second model page had 270 qualifying rows.

All models chooses a primary configuration per release across the selected benchmarks and sorts releases newest first. Its original benchmark order measured distinct model releases with a numeric cell anywhere in the catalog, including configurations outside the current page. It ranked the well-covered Text Arena slices high even though the visible configurations shared almost no exact Text Arena coverage. The table used that order before paginating benchmark rows.

In All models with benchmarks in rows, **Comparable scores first** sorts the selected benchmarks before benchmark pagination. Rows rank by the largest reviewed comparable series on the visible model page. The exact numeric score count breaks ties, and equal rows retain their original order. Moving to another model page recomputes the order and returns to the first benchmark page. **Catalog order** restores the original ordering and can be shared or saved. The **2+ comparable scores** filter remains opt-in.

## Arena leaderboards in All models

The All models benchmark matrix shows a collapsed entry for each of Text Arena, Vision Arena, Search Arena, WebDev Arena, Agent Arena, and Document Arena. Each group ranks by its latest eligible overall variant. The default overalls in the catalog are November 22 for Text Arena, November 25 for Vision Arena, November 19 for Search Arena, December 4 for WebDev Arena and Agent Arena, and November 30 for Document Arena.

Open a leaderboard to browse its earlier overall results and individual slices, with their snapshot dates, scores, and evidence links. Each group expands and pages independently. A group renders up to 24 results at a time without changing the main benchmark page. The standalone Epoch WebDev Arena archive remains a separate benchmark because it reports a separately sourced archive metric.

The Agent Arena group opens on the overall IPS score. Its expanded rows include the archived percentage signals and the dated IPS signals. Rows show the published unit alongside the snapshot date so reports with the same signal name remain distinct. If both overall metrics share the latest eligible date, the IPS score leads.

Document Arena opens on the November 30 overall rating. Expand it to find the September 13 overall and the Style Control result from each snapshot.

The comparable and empty-row rules apply to each result before grouping. If a search or filter leaves only slices, the group can disclose the matching results without an overall score. Group names are searchable, including WebDev Arena, whose source variants use “Code Arena WebDev.” The benchmark pager counts top-level entries, and the results caption counts selected benchmark variants.

## LiveBench in All models

The collapsed LiveBench entry displays the publisher’s Overall for the V2 release keyed September 2 and displayed October 14. Expanding it shows the seven V2 categories before the 23 dated V1 tasks. Each result retains its published score and evidence. A category-only search opens the group on the matching rows.

The archived October leaderboard computed Overall in the browser. We replayed the captured publisher frontend and copied its displayed values for 18 exact configurations with all seven categories already reviewed. Every displayed value matched an independent check of the original CSV at the publisher’s one-decimal precision. The overall comparison series includes only those complete scores under the publisher’s default equal weighting. The relocated LiveBench CSV has revised values, so the matching archived table and frontend form the evidence for this release. [LiveBench leaderboard](https://livebench.ai/) · [Verification receipts](../data/expansion/source-snapshots/livebench/2026-10-14-overall/overall-replay.json)

## Vals in All models

The Vals group opens on the existing Vals Index v2.2 row. Expansion shows the other catalog variants in the Vals benchmark families, including the earlier as-reported Vals Index. The benchmarks retain their own versions, scores, and evidence. Group membership follows the catalog families, so the disclosure can include results from other versions and evaluation setups.

Search for Vals to find the full group. A search or filter can narrow the group to matching individual benchmarks.

## Artificial Analysis in All models

The Artificial Analysis group opens on Intelligence Index v4.3.2. Expansion shows the catalog benchmarks credited to Artificial Analysis, including co-owned evaluations and the earlier v4.3 index. Each result keeps its own protocol, score, and evidence. The separately branded Artificial Analysis Cyber Index result has its own top-level benchmark row.

Search for Artificial Analysis to find the group, or search for an individual benchmark to narrow the expanded results. The Accuracy, Hallucination rate, and Index rows for AA-Omniscience retain their metric labels.

## ARC Prize in All models

The ARC Prize group opens on the latest eligible Standard result, currently ARC-AGI-3. Expand it to see the Provider Adapter and harness-unspecified results for ARC-AGI-3, followed by ARC-AGI-2 and ARC-AGI-1. Each row keeps its own score, metric, harness and evidence. The imported Epoch ARC-AGI variants remain in the Epoch AI group. [ARC Prize verified leaderboard](https://arcprize.org/leaderboard)

## Terminal-Bench in All models

Terminal-Bench 4.0 is the collapsed result. Expansion shows the 4.1 regrade, both 2.1 reports, Science 0.1, and the separately evaluated Hard and Science variants. The two 2.1 rows identify Z.ai and Meta as their sources. Hard and the Vals Science report appear once under Terminal-Bench and remain discoverable through their publisher searches. Each row uses its original version, scores, and evaluation series. [Terminal-Bench 4.1 release](https://www.tbench.ai/news/terminal-bench-4-1) · [Artificial Analysis Hard evaluation](https://artificialanalysis.ai/evaluations/terminalbench-hard) · [Vals Science evaluation](https://www.vals.ai/benchmarks/terminal-bench-science)

## SWE-bench in All models

The collapsed SWE-bench entry displays Scale Labs’ Pro V2 Public Full. Expansion shows Pro V2 Hard, the original Pro public and private splits, Verified from the official leaderboard and from Vals, Full, Lite, Multilingual, and the modified public development split of Multimodal reported by Qwen. The Vals result remains discoverable by publisher search. Each result keeps its own model configuration, metric, evidence, and evaluation series. [Scale Labs Pro V2](https://labs.scale.com/leaderboard/swe_bench_pro_public_v2) · [Official SWE-bench leaderboards](https://www.swebench.com/) · [Score review](../data/expansion/source-snapshots/swe-bench/2026-12-05/)

Multilingual and the original Pro private split each have verified results for Claude Opus 4.6, Claude Opus 4.5, and GPT-5.2. The rows use separate evaluation series and source-specific configurations. The review records the official submission IDs, Scale's private labels and public identity cross-checks, and the provider references. [Model-match review](../data/expansion/source-snapshots/swe-bench/2026-12-05-multilingual-private/)

Archived Scale tables also confirm two original Pro private results with exact endpoint labels. GPT-4o (2024-11-20) scored 3.62%, and Gemini 3 Pro Preview scored 17.94871795%. The January 29 and March 18 captures agree on both labels, scores, and published interval margins. [Archive reconciliation](../data/expansion/source-snapshots/swe-bench/scale-pro-private-archive-matches/)

A second archive review verified six of the nine remaining original Pro private leaderboard scores, bringing the catalog to 11 of Scale's 14 rows. The review records conflicting or underspecified checkpoint labels for the other three, including a GPT-5.4 result whose label changed between the April 11 and April 19 captures. [Checkpoint review](../data/expansion/source-snapshots/swe-bench/scale-pro-private-remaining-2026-12-06/)

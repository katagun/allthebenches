# Artificial Analysis review, December 12, 2026

## What changed

The [archived chart](https://github.com/katagun/allthebenches/blob/e9c2a129dd52fc02539090b984bc9e78953c2c31/data/automation/aa/raw/13161775ac973ab719b541e9ecbc02da8a05ff1447c75e455929ed548ace0a48.gz) behind [proposal #46](https://github.com/katagun/allthebenches/pull/46) contained 31 initial models. Seventeen rows matched names in the release catalog. The review adds **114 scores for 12 releases across 20 metrics**. The [December preset](../data/curated/dataset.json) selects the exact configurations. The October preset and all existing observations are unchanged.

| Disposition | Scores | Evidence |
| --- | ---: | --- |
| New, comparable within metric | 36 | Three Omniscience v1.1 metrics for each of 12 releases |
| New, unranked | 78 | Exact fields and units, with insufficient evidence of a shared protocol |
| Already published | 43 | Same AA model ID, setup, benchmark, field value, score and unit, with a changed locator |
| Held for identity review | 44 | Five configurations whose release dates differ from the catalog |
| Held for dataset review | 4 | [SciCode](https://artificialanalysis.ai/evaluations/scicode) remains under review |
| Held as revisions | 4 | MLCR for Claude Opus 5.5 and Grok 4.7, plus GDPval and Terminal-Bench Science for Grok 4.7 |
| Total | 209 | All staged observations accounted for |

The initial count of 150 new IDs missed 12 new-version scores. The source reused three fields for Claude Opus 5.5, Grok 4.7, Muse Wonder and Muse Wonder Full. Those 12 values now have v1.1 IDs. Of the original 150 new IDs, 102 passed review and 48 remain held.

## Model and setup checks

Each accepted row matched the catalog lab, normalized release name, release slug, release date, and the chart's exact model UUID and effort record. The row's own effort takes priority over the release default. Fable 5.2 and Opus 5.5 retain the Default Fallback suffix. Amazon Ergo and Inkling 2 Small have no published effort in this capture and retain separate unknown-effort configurations. The table records the publisher's evaluated releases. It makes no claim about undisclosed serving snapshots.

| Release | Setting | Scores |
| --- | --- | ---: |
| Inkling 2 Small | Unreported | 16 |
| Kimi K3.1 Pro | Max | 15 |
| Claude Fable 5.2 | Max, Default Fallback | 14 |
| DeepSeek V4.1 Flash 1017 | Max | 14 |
| Qwen4-Max | Xhigh | 13 |
| Gemini 4 Neon | Xhigh | 9 |
| Gemini 4 Hydrogen | Xhigh | 8 |
| Amazon Ergo | Unreported | 7 |
| Muse Wonder | Max | 6 |
| Muse Wonder Full | Max | 6 |
| Claude Opus 5.5 | Max, Default Fallback | 3 |
| Grok 4.7 | Xhigh | 3 |

Release dates can represent different milestones. Until the same checkpoint can be confirmed, these rows stay out of the catalog.

| Release | AA date | Catalog date | Scores held |
| --- | --- | --- | ---: |
| [Mistral Large 4](https://mistral.ai/news/mistral-large-4/) high and medium | Oct 29 | Oct 6 | 18 |
| [MiniMax M4](https://www.minimax.io/blog/m4) | Dec 3 | Dec 4 | 8 |
| [Gemini 4 Carbon](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-4-carbon-now-available/) | Oct 28 | Nov 10 | 10 |
| [GLM-5.4](https://z.ai/blog/glm-5.4?lang=en) | Dec 2 | Nov 23 | 8 |

## Metric and protocol checks

The [model chart](https://artificialanalysis.ai/models/mistral-large-4) identifies [Omniscience v1.1](https://artificialanalysis.ai/evaluations/omniscience). The question count changed from 6,000 to 3,000. For each row, accuracy times 3,000 recovers a whole number of correct responses. Multiplying the remaining count by the hallucination rate recovers a whole number of wrong answers. The difference divided by 30 reproduces the published net score. Net score, accuracy and hallucination rate each have their own comparison series. Lower hallucination rate is better. The previous unversioned results keep their original IDs.

Other measurements retain separate series per setup. Fractions use percent units after multiplication by 100. Elo and signed points retain the original scale. The field mapping keeps [AutomationBench objective completion](https://artificialanalysis.ai/evaluations/automationbench-aa) separate from full task success, [MLCR-AA](https://artificialanalysis.ai/evaluations/mlcr-aa) separate from other difficulty sets, and Terminal-Bench 4.0 separate from 4.1. The chart does not establish a measured v4.3.2 Intelligence Index for these rows. No composite scores were imported.

## Replay and display

The old collector generated October IDs for December chart data. The chart importer now scopes sources and new observations to the capture hash, requires an explicit version for Omniscience, skips matching published measurements and surfaces changed values for review. Replaying the pinned archive after promotion leaves 52 held candidates, including four conflicts with existing score IDs. No previously published observation is overwritten.

The [review receipt](../data/expansion/source-snapshots/aa/2026-12-12/report.json) includes the pinned hashes and disposition of each held ID. The [source fields](../data/expansion/source-snapshots/aa/2026-12-12/initialModels.json) retain the relevant chart fields for all 17 rows. The [approved subset](../data/expansion/source-snapshots/aa/2026-12-12/candidate.json) passed the hash and conflict checks before promotion.

All models now selects AA as the most-covered setup for several releases. The collapsed view retains labeled Vals and LiveBench cells from the same release, with each cell's own configuration in the drawer and CSV. Compare, expanded setups and effort filters keep configurations separate. The default Frontier selection is unchanged.

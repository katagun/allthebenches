import json
from pathlib import Path

from pipeline.schema import Dataset


ROOT = Path(__file__).parents[1]


def test_release_refresh_keeps_the_versioned_vals_index_and_original_evaluators():
    data = Dataset.model_validate_json((ROOT / "data/curated/dataset.json").read_text())
    config_to_model = {config.id: config.model_id for config in data.configurations}
    series = {item.id: item for item in data.series}
    vals_scores = {
        config_to_model[obs.configuration_id]: obs.value
        for obs in data.observations
        if obs.benchmark_id == "vals_index_v22"
        and obs.series_id == "series_vals_index_v22_overall"
        and obs.review_state == "reviewed"
        and obs.reporting_relationship == "evaluator_measurement"
    }
    assert len(vals_scores) == 12
    assert vals_scores["claude_fable52"] == 70.06
    assert vals_scores["amazon_ergo"] == 56.24
    assert vals_scores["inkling2_mini"] == 44.03
    assert series["series_vals_index_v22_overall"].comparability_status == "comparable"

    terminal_scores = {
        config_to_model[obs.configuration_id]: obs
        for obs in data.observations
        if obs.benchmark_id == "terminal_bench_41_adjusted"
    }
    assert terminal_scores["gemini4_neon"].reporting_relationship == "quoted_result"
    assert terminal_scores["gemini4_neon"].evaluator == "Artificial Analysis"
    assert terminal_scores["gemini4_hydrogen"].reporting_relationship == "self_report"
    assert terminal_scores["gemini4_neon"].series_id != terminal_scores["gemini4_hydrogen"].series_id

    preset = json.loads((ROOT / "data/presets/all_models_oct2026.json").read_text())
    assert {"vals_index_v22", "terminal_bench_41_adjusted"} <= set(preset["benchmark_ids"])
    assert "glm54_unscored" in preset["model_configuration_ids"]

#!/usr/bin/env python3
"""Scoring checks for the static risk desk."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import update  # noqa: E402


def test_bands() -> None:
    assert update.band_for(12) == "Calm"
    assert update.band_for(39) == "Elevated / Watch"
    assert update.band_for(60) == "High Alert"
    assert update.band_for(None) is None


def test_component_formulas() -> None:
    assert update.volume_score(1.0) == 50
    assert update.tone_score(-3) == 50
    assert abs(update.conflict_score(0.2, -1) - (0.7 * 20 + 0.3 * 10)) < 1e-9
    assert update.momentum_score(1.2) == 60


def test_theme_score_renormalises_missing() -> None:
    scored = update.theme_score(
        {
            "events": 10,
            "volumeRatio": 1.0,
            "avgTone": None,
            "conflictShare": None,
            "avgGoldstein": None,
            "momentumRatio": None,
        }
    )
    assert scored["score"] == 50.0
    assert scored["band"] == "Elevated / Watch"


def test_overall_ignores_subtheme() -> None:
    score = update.overall_score(
        {
            "china": 50,
            "pakistan": 50,
            "mideast": 50,
            "us": 50,
            "russia": 50,
            "indopacific": 50,
            "neighbourhood": 50,
            "usiranisrael": 100,
        }
    )
    assert score == 50.0


def test_headline_filters() -> None:
    mideast = update.THEME_BY_ID["mideast"]
    assert update.headline_fits_theme(mideast, "US and Israel strike Iran as tankers avoid Hormuz")
    pakistan = update.THEME_BY_ID["pakistan"]
    assert not update.headline_fits_theme(pakistan, "Avalanche hits Kashmir highway")
    assert update.headline_noise("India win T20 World Cup thriller")


if __name__ == "__main__":
    test_bands()
    test_component_formulas()
    test_theme_score_renormalises_missing()
    test_overall_ignores_subtheme()
    test_headline_filters()
    print("ok")

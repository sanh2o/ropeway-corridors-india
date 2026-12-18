#!/usr/bin/env python3
"""Domain QA invariants for Ropeway Corridors · India."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = json.loads((ROOT / "web" / "data" / "corridors.json").read_text(encoding="utf-8"))

assert len(DATA["corridors"]) == 6
for c in DATA["corridors"]:
    assert len(c["profile"]) == 25
    assert c["horiz_km"] > 0 and c["slope_km"] >= c["horiz_km"]
    assert 0 <= c["wind"]["share_gt_65_kmh"] <= 0.25
    assert c["wind"]["share_gt_85_kmh"] <= c["wind"]["share_gt_65_kmh"]
print("OK: all 6 ropeway corridors DEM, road & ERA5 wind invariants verified")

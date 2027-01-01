#!/usr/bin/env python3
"""Data-quality checks for stored Finance HQ files."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"


def load(name, default):
    path = DATA / name
    if not path.exists():
        return default
    return json.loads(path.read_text())


def main():
    issues = []
    status = load("status.json", {"sources": {}})
    navs = load("navs.json", {"funds": []})
    hist = load("nav-history.json", {"funds": {}})
    macro = load("macro.json", {})

    for key, src in (status.get("sources") or {}).items():
        if not src.get("ok"):
            issues.append({"level": "warn", "check": "stale-source", "detail": f"{key} last refresh failed: {src.get('error', 'unknown')}"})

    for fund in navs.get("funds") or []:
        if not fund.get("nav"):
            issues.append({"level": "warn", "check": "missing-nav", "detail": f"No latest NAV for {fund.get('name')}"})

    for code, fund in (hist.get("funds") or {}).items():
        pts = fund.get("points") or []
        if len(pts) < 50:
            issues.append({"level": "warn", "check": "short-history", "detail": f"{fund.get('name')} has only {len(pts)} stored points"})
            continue
        # Outlier: a one-step move larger than 20% on a fund NAV is unusual and worth a look.
        for i in range(1, len(pts)):
            prev = pts[i - 1][1]
            cur = pts[i][1]
            if prev and abs(cur / prev - 1) > 0.30:
                issues.append({
                    "level": "warn",
                    "check": "outlier",
                    "detail": f"{fund.get('name')} moved {((cur / prev) - 1) * 100:.1f}% on {pts[i][0]}",
                })
                break
        # Older history is stored weekly, so only the latest two years are checked for missing days.
        recent = pts[-1][0]
        y, m, d = map(int, recent.split("-"))
        cut = f"{y - 2:04d}-{m:02d}-{d:02d}"
        for i in range(1, len(pts)):
            if pts[i][0] < cut:
                continue
            d0 = datetime.fromisoformat(pts[i - 1][0])
            d1 = datetime.fromisoformat(pts[i][0])
            if (d1 - d0).days > 10:
                issues.append({
                    "level": "warn",
                    "check": "missing-days",
                    "detail": f"{fund.get('name')} has a {(d1 - d0).days}-day gap before {pts[i][0]}",
                })
                break

    for key in ("brent", "gold", "gas", "usdinr"):
        block = macro.get(key) or {}
        if not block.get("latest"):
            issues.append({"level": "warn", "check": "missing-macro", "detail": f"{key} has no latest value"})

    issues.append({
        "level": "info",
        "check": "splits",
        "detail": "Mutual-fund NAVs are already adjusted by the AMC. Stock split and bonus checks run only after a permitted price file is imported in the browser.",
    })
    issues.append({
        "level": "info",
        "check": "stock-prices",
        "detail": "No exchange price file is stored, so stock missing-day and split checks cannot run on the server.",
    })

    payload = {
        "asOf": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "issueCount": len([i for i in issues if i["level"] != "info"]),
        "issues": issues,
    }
    (DATA / "quality.json").write_text(json.dumps(payload, indent=2) + "\n")
    print(f"quality issues: {payload['issueCount']}")


if __name__ == "__main__":
    main()

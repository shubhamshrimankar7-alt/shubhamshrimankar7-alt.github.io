#!/usr/bin/env python3
"""Fetch permitted RSS headlines. Stores only headline, link, source and time."""

from __future__ import annotations

import json
import ssl
import time
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
UA = "FinanceHQ/1.0 (personal headline reader)"
CTX = ssl.create_default_context()

FEEDS = [
    {"source": "SEBI", "region": "India", "url": "https://www.sebi.gov.in/sebirss.xml"},
    {"source": "PIB", "region": "India", "url": "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=1"},
    {"source": "RBI", "region": "India", "url": "https://rbi.org.in/pressreleases_rss.xml"},
    {"source": "Federal Reserve", "region": "Global", "url": "https://www.federalreserve.gov/feeds/press_all.xml"},
    {"source": "BBC News", "region": "Global", "url": "https://feeds.bbci.co.uk/news/world/rss.xml"},
    {"source": "BBC News", "region": "Global", "url": "https://feeds.bbci.co.uk/news/business/rss.xml"},
]


def fetch(url: str) -> bytes:
    last = None
    for i in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/rss+xml, application/xml, text/xml, */*"})
            with urllib.request.urlopen(req, timeout=30, context=CTX) as resp:
                return resp.read()
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(2 ** i)
    raise RuntimeError(str(last))


def text_of(el) -> str:
    if el is None or el.text is None:
        return ""
    return " ".join(el.text.split())


def parse_time(raw: str) -> str:
    text = raw.replace(",", "")
    for fmt in ("%d %b %Y %z", "%d %b %Y", "%a %d %b %Y %H:%M:%S %z", "%a %d %b %Y %H:%M:%S %Z"):
        try:
            dt = datetime.strptime(text, fmt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat()
        except ValueError:
            continue
    try:
        return parsedate_to_datetime(raw).astimezone(timezone.utc).replace(microsecond=0).isoformat()
    except Exception:
        return raw


def parse_feed(blob: bytes, source: str, region: str) -> list[dict]:
    # Some endpoints return an HTML shell instead of RSS. Skip those.
    head = blob[:200].lstrip().lower()
    if head.startswith(b"<!doctype html") or head.startswith(b"<html"):
        raise RuntimeError("feed returned HTML, not RSS")
    root = ET.fromstring(blob)
    items = []
    for item in root.findall(".//item"):
        title = text_of(item.find("title"))
        link = text_of(item.find("link"))
        if not title or not link:
            continue
        raw_time = text_of(item.find("pubDate")) or text_of(item.find("published"))
        iso = ""
        if raw_time:
            iso = parse_time(raw_time)
        items.append({
            "headline": title,
            "link": link,
            "source": source,
            "time": iso,
            "region": region,
        })
    return items


def main() -> None:
    path = DATA / "news.json"
    previous = {"items": [], "sources": {}}
    if path.exists():
        previous = json.loads(path.read_text())
    collected = []
    sources = {}
    for feed in FEEDS:
        key = f"{feed['source']}|{feed['url']}"
        try:
            items = parse_feed(fetch(feed["url"]), feed["source"], feed["region"])
            if not items:
                raise RuntimeError("feed had no items")
            collected.extend(items[:25])
            sources[key] = {"ok": True, "count": len(items), "source": feed["source"]}
        except Exception as exc:  # noqa: BLE001
            sources[key] = {"ok": False, "error": str(exc), "source": feed["source"]}
            # Keep earlier headlines from this source if the new fetch fails.
            for old in previous.get("items") or []:
                if old.get("source") == feed["source"]:
                    collected.append(old)
    # De-duplicate by link, newest first.
    seen = set()
    unique = []
    for item in collected:
        link = item.get("link")
        if not link or link in seen:
            continue
        seen.add(link)
        unique.append({
            "headline": item.get("headline", ""),
            "link": link,
            "source": item.get("source", ""),
            "time": item.get("time", ""),
            "region": item.get("region", ""),
        })
    unique.sort(key=lambda x: x.get("time") or "", reverse=True)
    # Mix sources so one busy feed does not hide the others.
    buckets = {}
    for item in unique:
        buckets.setdefault(item["source"], []).append(item)
    mixed = []
    while buckets and len(mixed) < 80:
        for source in list(buckets):
            if buckets[source]:
                mixed.append(buckets[source].pop(0))
            if not buckets[source]:
                del buckets[source]
            if len(mixed) >= 80:
                break
    unique = mixed
    payload = {
        "asOf": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "note": "Only headline, link, source and time are stored. Open the link to read the story.",
        "sources": sources,
        "items": unique[:80],
    }
    if not payload["items"] and previous.get("items"):
        previous["stale"] = True
        previous["checkedAt"] = payload["asOf"]
        path.write_text(json.dumps(previous, indent=2) + "\n")
        print("news fetch failed; kept last good headlines")
        return
    path.write_text(json.dumps(payload, indent=2) + "\n")
    ok = sum(1 for s in sources.values() if s.get("ok"))
    print(f"news sources ok: {ok}/{len(FEEDS)}; items: {len(payload['items'])}")


if __name__ == "__main__":
    main()

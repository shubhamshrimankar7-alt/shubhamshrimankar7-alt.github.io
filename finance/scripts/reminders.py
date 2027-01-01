#!/usr/bin/env python3
"""Send optional reminders. Exits quietly when secrets are missing."""

from __future__ import annotations

import json
import os
import smtplib
import ssl
import urllib.parse
import urllib.request
from datetime import datetime
from email.message import EmailMessage
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
REMINDERS = ROOT / "data" / "reminders.yaml"


def parse_simple_yaml(text: str) -> list[dict]:
    items = []
    current = None
    for raw in text.splitlines():
        line = raw.strip()
        if line.startswith("- id:"):
            if current:
                items.append(current)
            current = {"id": line.split(":", 1)[1].strip()}
        elif current and ":" in line and not line.startswith("#"):
            key, val = line.split(":", 1)
            current[key.strip()] = val.strip()
    if current:
        items.append(current)
    return items


def due_today(items, today):
    due = []
    for item in items:
        if item.get("day") and int(item["day"]) == today.day:
            due.append(item)
        elif item.get("date") == today.isoformat():
            due.append(item)
    return due


def send_telegram(text: str) -> None:
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    chat = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
    if not token or not chat:
        return
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    data = urllib.parse.urlencode({"chat_id": chat, "text": text}).encode()
    urllib.request.urlopen(urllib.request.Request(url, data=data), timeout=30).read()


def send_email(text: str) -> None:
    host = os.environ.get("SMTP_HOST", "").strip()
    user = os.environ.get("SMTP_USER", "").strip()
    password = os.environ.get("SMTP_PASS", "").strip()
    to_addr = os.environ.get("REMINDER_EMAIL", "").strip()
    if not (host and user and password and to_addr):
        return
    msg = EmailMessage()
    msg["Subject"] = "Finance HQ reminder"
    msg["From"] = user
    msg["To"] = to_addr
    msg.set_content(text)
    port = int(os.environ.get("SMTP_PORT") or "587")
    with smtplib.SMTP(host, port, timeout=30) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        smtp.login(user, password)
        smtp.send_message(msg)


def main() -> None:
    secrets = [
        os.environ.get("TELEGRAM_BOT_TOKEN"),
        os.environ.get("TELEGRAM_CHAT_ID"),
        os.environ.get("SMTP_HOST"),
        os.environ.get("SMTP_USER"),
        os.environ.get("SMTP_PASS"),
        os.environ.get("REMINDER_EMAIL"),
    ]
    if not any(secrets):
        print("Reminder secrets are not set. Skipping.")
        return
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    items = parse_simple_yaml(REMINDERS.read_text())
    due = due_today(items, today)
    mood_path = ROOT / "data" / "mood.json"
    mood = ""
    if mood_path.exists():
        mood = json.loads(mood_path.read_text()).get("label", "")
    lines = [f"Finance HQ brief for {today.isoformat()}"]
    if mood:
        lines.append(f"Market mood: {mood}")
    if due:
        lines.append("Due today:")
        for item in due:
            lines.append(f"- {item.get('title')}: {item.get('note', '')}")
    else:
        lines.append("No dated reminder is due today.")
    text = "\n".join(lines)
    send_telegram(text)
    send_email(text)
    print("Reminder run finished.")


if __name__ == "__main__":
    main()

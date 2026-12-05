"""Read the pricing sheet and write only customer-facing fields to the site."""
import argparse
import csv
import io
import json
import math
from datetime import datetime, timezone
from pathlib import Path
import re
import sys
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
SHEET_ID = "1ZTMNFVlRzYNNPVlv6gaKygb7oi2-6jbk5MrBJ0exwJE"
SHEET_GID = "1688265588"
SHEET_URL = f"https://docs.google.com/spreadsheets/d/{SHEET_ID}/export?format=csv&gid={SHEET_GID}"
DESTINATION = ROOT / "data" / "catalog.json"


def number(value):
    if value is None or str(value).strip() == "":
        return None
    cleaned = re.sub(r"[,₩원\s]", "", str(value))
    try:
        result = float(cleaned)
    except ValueError:
        return None
    if not math.isfinite(result) or result < 0:
        return None
    return int(result) if result.is_integer() else result


def build_catalog(rows):
    headers = next((i for i, row in enumerate(rows) if row[:2] == ["코드", "대분류"]), None)
    if headers is None:
        raise ValueError("The expected pricing headers were not found.")
    if rows[headers][3] != "항목명" or rows[headers][14:19] != [f"Tier {i}" for i in range(1, 6)]:
        raise ValueError("Sheet column order changed. Review the mapping before publishing.")
    services, seen = [], set()
    for raw_row in rows[headers + 1:]:
        row = [str(value).strip() for value in raw_row] + [""] * max(0, 20 - len(raw_row))
        code = row[0]
        if not re.fullmatch(r"[A-Z]{2}-\d{2}(?:-\d+)?", code):
            continue
        if code in seen:
            raise ValueError(f"Duplicate service code: {code}")
        seen.add(code)
        if not row[1] or not row[3] or not row[6]:
            raise ValueError(f"Missing required service data: {code}")
        rate = number(row[9].replace("%", ""))
        if "%" in row[9] and rate is not None:
            rate /= 100
        if rate is not None and rate > 1:
            raise ValueError(f"Invalid rate: {code}")
        new_price = number(row[19])
        services.append({
            "id": code, "category": row[1], "type": row[2], "title": row[3],
            "group": row[4], "option": row[5], "billing": row[6], "unit": row[7],
            "price": new_price if new_price is not None else number(row[8]),
            "rate": rate, "rateBasis": row[10], "condition": row[11],
            "parentIds": [item.strip() for item in row[12].split(",") if item.strip()],
            "tiers": [value if value in ("포함", "택1") else "" for value in row[14:19]],
        })
    if not services:
        raise ValueError("The sheet contains no valid services.")
    return {"version": 1, "updatedAt": datetime.now(timezone.utc).isoformat(), "services": services}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--allow-cache", action="store_true", help="Keep a valid existing snapshot if Google is unavailable.")
    args = parser.parse_args()
    try:
        request = urllib.request.Request(SHEET_URL, headers={"User-Agent": "Junglemaker-Website/1.0"})
        with urllib.request.urlopen(request, timeout=30) as response:
            if "text/csv" not in response.headers.get("Content-Type", ""):
                raise ValueError("Google did not return a CSV pricing sheet.")
            rows = list(csv.reader(io.StringIO(response.read().decode("utf-8-sig"))))
        catalog = build_catalog(rows)
        DESTINATION.parent.mkdir(parents=True, exist_ok=True)
        temporary = DESTINATION.with_suffix(".tmp")
        temporary.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        temporary.replace(DESTINATION)
        print(f"Updated {len(catalog['services'])} pricing rows. Internal notes are excluded.")
    except Exception as error:
        if args.allow_cache and DESTINATION.exists():
            saved = json.loads(DESTINATION.read_text(encoding="utf-8"))
            if saved.get("services") and saved.get("updatedAt"):
                print(f"::warning::Sheet sync failed; retaining the previous snapshot and its original date. {error}")
                return
        print(f"Sheet sync failed: {error}", file=sys.stderr)
        raise SystemExit(1)


if __name__ == "__main__":
    main()

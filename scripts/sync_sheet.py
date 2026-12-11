"""Fetch the five public DB tabs (plus the optional DISCOUNT tab) and atomically update the validated catalog."""
import argparse
import csv
import io
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / 'data' / 'catalog.json'


def load_definition():
    result = subprocess.run(['node', '--input-type=module', '-e',
        "import {SHEET_ID,SHEETS,DISCOUNT_SHEET} from './assets/catalog.js'; console.log(JSON.stringify({id:SHEET_ID,sheets:SHEETS,discount:DISCOUNT_SHEET}));"],
        cwd=ROOT, check=True, capture_output=True, text=True)
    return json.loads(result.stdout)


def read_sheet(sheet_id, sheet):
    url = f"https://docs.google.com/spreadsheets/d/{sheet_id}/export?format=csv&gid={sheet['gid']}"
    request = urllib.request.Request(url, headers={'User-Agent': 'Junglemaker-Website/2.0'})
    with urllib.request.urlopen(request, timeout=45) as response:
        if 'text/csv' not in response.headers.get('Content-Type', ''):
            raise ValueError(f"{sheet['name']}: Google did not return CSV.")
        return sheet['name'], list(csv.reader(io.StringIO(response.read().decode('utf-8-sig'))))


def read_optional_sheet(sheet_id, name):
    """DISCOUNT 탭은 선택이에요. 탭이 아직 없거나(4xx) CSV 가 아니면 '없음'(None)으로 두고, 연결 자체가 실패하면 오류로 이어져요."""
    url = f"https://docs.google.com/spreadsheets/d/{sheet_id}/gviz/tq?tqx=out:csv&sheet={urllib.parse.quote(name)}"
    request = urllib.request.Request(url, headers={'User-Agent': 'Junglemaker-Website/2.0'})
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            if 'text/csv' not in response.headers.get('Content-Type', ''):
                return name, None
            return name, list(csv.reader(io.StringIO(response.read().decode('utf-8-sig'))))
    except urllib.error.HTTPError as error:
        if 400 <= error.code < 500:
            return name, None
        raise


def validate_cache():
    subprocess.run(['node', '--input-type=module', '-e',
        "import fs from 'node:fs'; import {validateCatalog} from './assets/catalog.js'; validateCatalog(JSON.parse(fs.readFileSync('data/catalog.json','utf8')));"],
        cwd=ROOT, check=True, capture_output=True, text=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--allow-cache', action='store_true', help='Keep the previous validated snapshot if sync fails.')
    args = parser.parse_args()
    try:
        definition = load_definition()
        with ThreadPoolExecutor(max_workers=5) as pool:
            source = dict(pool.map(lambda sheet: read_sheet(definition['id'], sheet), definition['sheets']))
        source.update([read_optional_sheet(definition['id'], definition['discount'])])
        result = subprocess.run(['node', str(ROOT / 'scripts' / 'compile_catalog.js')],
            input=json.dumps(source, ensure_ascii=False), capture_output=True, text=True)
        if result.returncode:
            raise ValueError(result.stderr.strip())
        catalog = json.loads(result.stdout)
        temporary = DESTINATION.with_suffix('.tmp')
        temporary.write_text(result.stdout, encoding='utf-8')
        temporary.replace(DESTINATION)
        print(f"Updated {len(catalog['services'])} services, {len(catalog['packages'])} packages and {len(catalog['tiers'])} tiers.")
    except Exception as error:
        if args.allow_cache and DESTINATION.exists():
            try:
                validate_cache()
            except Exception:
                pass
            else:
                print(f'::warning::DB sync failed; keeping the last validated snapshot and original timestamp. {error}')
                return
        print(f'DB sync failed: {error}', file=sys.stderr)
        raise SystemExit(1)


if __name__ == '__main__':
    main()

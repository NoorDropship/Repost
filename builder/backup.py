#!/usr/bin/env python3
import argparse
import json
import os
import pathlib
from datetime import datetime, timezone
from urllib.request import Request, urlopen

TABLES = ("stores", "products", "orders", "builder_stores")


def fetch_rows(base_url, api_key, table):
    url = f"{base_url}/rest/v1/{table}?select=*"
    request = Request(url, headers={"apikey": api_key, "Authorization": f"Bearer {api_key}"})
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def run_backup(base_url, api_key, out_dir):
    out = pathlib.Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    manifest = {"created_at": datetime.now(timezone.utc).isoformat(), "tables": {}}
    for table in TABLES:
        rows = fetch_rows(base_url.rstrip("/"), api_key, table)
        (out / f"{table}.json").write_text(json.dumps(rows, indent=2, ensure_ascii=False))
        manifest["tables"][table] = len(rows)
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2))
    return manifest


def main():
    parser = argparse.ArgumentParser(description="Export Dokkanio Supabase tables to JSON backups.")
    parser.add_argument("--out", default="backups")
    args = parser.parse_args()
    base_url = os.environ.get("SUPABASE_URL")
    api_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not base_url or not api_key:
        raise SystemExit("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.")
    manifest = run_backup(base_url, api_key, args.out)
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Compare one local Android video import with privately labeled order cards.

Labels are a local JSON object mapping order IDs to [accepted, completed]
timestamps (ISO 8601 with offset). Print counts, never labels or source IDs.
Snapshot Android SQLite and its WAL together with the app stopped.
"""
import argparse
from collections import Counter
from datetime import datetime
import json
from pathlib import Path
import re
import sqlite3


def instant(value):
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        raise ValueError("Label and saved times must have a time zone")
    return dt


def audit(rows, labels):
    expected = {key: tuple(map(instant, pair)) for key, pair in labels.items()}
    if not expected or any(len(pair) != 2 or pair[0] > pair[1] for pair in expected.values()):
        raise ValueError("Expected nonempty, chronological label pairs")
    seen = Counter()
    correct = set()
    wrong = incomplete = unlinked = 0
    for key, accepted, completed in rows:
        if not key:
            unlinked += 1
        else:
            seen[key] += 1
        if key and key in expected and accepted and completed:
            try:
                pair = instant(accepted), instant(completed)
            except ValueError:
                wrong += 1
                continue
            if pair == expected[key]:
                correct.add(key)
            else:
                wrong += 1
        elif key and key in expected:
            incomplete += 1
    actual = set(seen)
    return {
        "expected_orders": len(expected),
        "persisted_rows": sum(seen.values()) + unlinked,
        "distinct_matching_order_ids": len(actual & expected.keys()),
        "orders_with_exact_time_pair": len(correct),
        "missing_order_ids": len(expected.keys() - actual),
        "unexpected_order_ids": len(actual - expected.keys()),
        "duplicate_id_rows": sum(n - 1 for n in seen.values()),
        "unlinked_rows": unlinked,
        "incomplete_labeled_rows": incomplete,
        "wrong_labeled_pairs": wrong,
    }


def audit_passed(result):
    return result["orders_with_exact_time_pair"] == result["expected_orders"] and not any(
        result[key] for key in ("missing_order_ids", "unexpected_order_ids", "duplicate_id_rows",
                               "unlinked_rows", "incomplete_labeled_rows", "wrong_labeled_pairs")
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, required=True)
    parser.add_argument("--source-sha256", required=True)
    parser.add_argument("--labels", type=Path, required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[a-f0-9]{64}", args.source_sha256):
        parser.error("Expected a lowercase SHA-256 digest")
    try:
        labels = json.loads(args.labels.read_text(encoding="utf-8"))
        with sqlite3.connect(args.db.resolve().as_uri() + "?mode=ro", uri=True) as db:
            rows = db.execute(
                "SELECT yandex_order_id, accepted_at, completed_at FROM active_orders "
                "WHERE source_kind='video_import' AND source_id=?",
                ("video:" + args.source_sha256,),
            ).fetchall()
        result = audit(rows, labels)
    except (OSError, sqlite3.Error, TypeError, ValueError, AttributeError):
        parser.exit(2, "Could not read the Android snapshot or the private labels.\n")
    print(json.dumps(result, indent=2))
    return 0 if audit_passed(result) else 1


if __name__ == "__main__":
    raise SystemExit(main())

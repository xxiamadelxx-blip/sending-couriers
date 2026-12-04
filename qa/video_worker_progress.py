#!/usr/bin/env python3
"""Read only status and frame counters from a local Android WorkManager snapshot."""

import argparse
import io
import json
from pathlib import Path
import sqlite3
import struct

WORKER = "ru.courier.finance.VideoImportWorker"
MAX_FRAMES = 600
STATES = {0: "enqueued", 1: "running", 2: "succeeded", 3: "failed", 4: "blocked", 5: "cancelled"}


def parse_counters(payload):
    """The worker writes two integer keys in AndroidX Data v1; reject other layouts."""
    if payload is None:
        return None, None, "not_recorded"
    data = io.BytesIO(payload)

    def number(fmt):
        return struct.unpack(fmt, data.read(struct.calcsize(fmt)))[0]

    try:
        if number(">H") != 0xABEF or number(">H") != 1 or number(">i") != 2:
            return None, None, "unsupported"
        counters = {}
        for _ in range(2):
            if number(">B") != 3:
                return None, None, "unsupported"
            value = number(">i")
            size = number(">H")
            if size > 12:
                return None, None, "unsupported"
            key = data.read(size)
            if key not in (b"frames_done", b"frames_total") or key in counters:
                return None, None, "unsupported"
            counters[key] = value
        done, total = counters[b"frames_done"], counters[b"frames_total"]
        if data.read(1) or not 1 <= done <= total <= MAX_FRAMES:
            return None, None, "unsupported"
    except (struct.error, KeyError):
        return None, None, "unsupported"
    return done, total, "recorded"


def read_snapshot(path):
    with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True) as db:
        row = db.execute(
            "SELECT s.state, s.run_attempt_count, s.stop_reason, p.progress "
            "FROM workspec AS s LEFT JOIN workprogress AS p ON s.id=p.work_spec_id "
            "WHERE s.worker_class_name=? ORDER BY s.last_enqueue_time DESC, s.rowid DESC LIMIT 1",
            (WORKER,),
        ).fetchone()
    if row is None:
        return {"state": "not_queued"}
    state, attempts, stop_reason, payload = row
    done, total, progress = parse_counters(payload)
    return {
        "state": STATES.get(state, "unknown"),
        "attempts": attempts,
        "stop_reason": stop_reason,
        "frames_done": done,
        "frames_total": total,
        "progress": progress,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", required=True, type=Path)
    args = parser.parse_args()
    try:
        result = read_snapshot(args.db)
    except (sqlite3.Error, OSError):
        parser.exit(2, "Could not read the local WorkManager snapshot.\n")
    print(json.dumps(result, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

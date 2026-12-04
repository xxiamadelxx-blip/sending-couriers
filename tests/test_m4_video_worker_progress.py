from pathlib import Path
import sqlite3
import struct
import tempfile
import unittest

from qa.video_worker_progress import WORKER, parse_counters, read_snapshot


def counters(*pairs):
    return struct.pack(">HHi", 0xABEF, 1, len(pairs)) + b"".join(
        struct.pack(">BiH", 3, n, len(key)) + key for key, n in pairs
    )


class WorkerProgressTest(unittest.TestCase):
    def test_decodes_counters_in_either_order(self):
        for pairs in (
            ((b"frames_done", 7), (b"frames_total", 252)),
            ((b"frames_total", 252), (b"frames_done", 7)),
        ):
            self.assertEqual(parse_counters(counters(*pairs)), (7, 252, "recorded"))

    def test_missing_progress_is_not_implied_zero(self):
        self.assertEqual(parse_counters(None), (None, None, "not_recorded"))

    def test_rejects_truncation_duplicate_keys_and_invalid_totals(self):
        good = counters((b"frames_done", 7), (b"frames_total", 12))
        for bad in (
            good[:-1], good + b"x", b"arbitrary untrusted bytes",
            counters((b"frames_done", 7), (b"frames_done", 12)),
            counters((b"frames_done", 7), (b"frames_total", 4)),
            counters((b"frames_done", 7), (b"frames_total", 601)),
        ):
            self.assertEqual(parse_counters(bad), (None, None, "unsupported"))

    def test_reports_only_latest_import_status_never_worker_input_or_uuid(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "work.db"
            with sqlite3.connect(path) as db:
                db.executescript(
                    "CREATE TABLE workspec(id TEXT, worker_class_name TEXT, state INT, "
                    "run_attempt_count INT, stop_reason INT, last_enqueue_time INT, input BLOB);"
                    "CREATE TABLE workprogress(work_spec_id TEXT, progress BLOB);"
                )
                for jid, worker, stamp in (("old", WORKER, 1), ("new", WORKER, 2), ("other", "Other", 3)):
                    db.execute("INSERT INTO workspec VALUES(?,?,1,2,-256,?,?)", (jid, worker, stamp, b"private"))
                payload = counters((b"frames_done", 42), (b"frames_total", 100))
                db.execute("INSERT INTO workprogress VALUES('new',?)", (payload,))
            self.assertEqual(read_snapshot(path), {
                "state": "running", "attempts": 2, "stop_reason": -256,
                "frames_done": 42, "frames_total": 100, "progress": "recorded",
            })

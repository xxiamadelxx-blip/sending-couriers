import contextlib
import io
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from qa.video_time_pair_audit import audit, audit_passed, main


class TimePairAuditTest(unittest.TestCase):
    def setUp(self):
        self.labels = {"a": ["2026-01-03T11:00:00+03:00", "2026-01-03T11:30:00+03:00"],
                       "b": ["2026-01-03T11:01:00+03:00", "2026-01-03T11:30:00+03:00"]}
        self.a = ("a", "2026-01-03T08:00:00Z", "2026-01-03T08:30:00Z")
        self.b = ("b", "2026-01-03T08:01:00Z", "2026-01-03T08:30:00Z")

    def test_exact_pairs_allow_same_completion_minute_and_offset_conversion(self):
        self.assertTrue(audit_passed(audit([self.a, self.b], self.labels)))

    def test_same_total_does_not_allow_replacing_an_order_with_duplicate(self):
        result = audit([self.a, self.a], self.labels)
        self.assertEqual(2, result["persisted_rows"])
        self.assertEqual(1, result["missing_order_ids"])
        self.assertEqual(1, result["duplicate_id_rows"])
        self.assertFalse(audit_passed(result))

    def test_correct_pair_cannot_mask_conflicting_row(self):
        result = audit([self.a, self.b, ("a", self.b[1], self.a[2])], self.labels)
        self.assertEqual(2, result["orders_with_exact_time_pair"])
        self.assertEqual(1, result["wrong_labeled_pairs"])
        self.assertFalse(audit_passed(result))

    def test_no_guessing_time_or_id(self):
        result = audit([("a", None, self.a[2]), (None, *self.b[1:]), ("other", *self.b[1:])], self.labels)
        for key in ("incomplete_labeled_rows", "unlinked_rows", "unexpected_order_ids"):
            self.assertEqual(1, result[key])
        self.assertFalse(audit_passed(result))

    def test_cli_selects_only_target_video_and_never_prints_labels(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            snapshot = root / "snapshot.sqlite"
            label_file = root / "labels.json"
            label_file.write_text(json.dumps(self.labels), encoding="utf-8")
            key = "a" * 64
            with sqlite3.connect(snapshot) as db:
                db.execute(
                    "CREATE TABLE active_orders (yandex_order_id, accepted_at, completed_at, source_kind, source_id)"
                )
                db.executemany("INSERT INTO active_orders VALUES (?, ?, ?, ?, ?)", [
                    (*self.a, "video_import", "video:" + key),
                    (*self.b, "video_import", "video:" + key),
                    (*self.a, "legacy_state", "video:" + key),
                    ("private-unrelated", None, None, "video_import", "video:" + "b" * 64),
                ])
            stdout = io.StringIO()
            args = ["audit", "--db", str(snapshot), "--labels", str(label_file),
                    "--source-sha256", key]
            with patch("sys.argv", args), contextlib.redirect_stdout(stdout):
                self.assertEqual(0, main())
            output = stdout.getvalue()
            self.assertEqual(2, json.loads(output)["orders_with_exact_time_pair"])
            self.assertNotIn("private-unrelated", output)
            self.assertNotIn(self.labels["a"][0], output)

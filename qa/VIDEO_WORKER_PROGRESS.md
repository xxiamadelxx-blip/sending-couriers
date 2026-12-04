# Local Android video worker progress

Use this QA-only reader when a private offline import has not reached SQLite acceptance.
It reports the latest native import's state, attempt count and completed/scheduled frame counters.
It does not read worker inputs or print order IDs, source hashes, timestamps or OCR text.
No progress record means Android has not provided a number for this attempt; it does not mean zero frames.

1. In a disposable Android emulator you control, take a local snapshot of the app's
   WorkManager database (`no_backup/androidx.work.workdb`) and its matching WAL, if present.
   A live SQLite backup is preferable; if copies race a writer, retry the snapshot.
   Do not stop or restart the app just to sample active work.
2. Run `python3 qa/video_worker_progress.py --db SNAPSHOT`. Keep the snapshot private.
3. Compare samples from the **same numbered attempt**. A new attempt can restart frame counts.
   If a worker stalls, use an emulator stack sample to distinguish decoding or OCR from persistence.
4. A completed worker does not prove correct times or deduplication. Use
   [the persisted time-pair audit](VIDEO_TIME_PAIR_AUDIT.md) to check that separately.

On AndroidX WorkManager upgrades, rerun `python3 -m unittest discover -s tests -p test_m4_video_worker_progress.py`
and check the reader on a live synthetic import. Unrecognized payload layouts are reported as unsupported
instead of guessed.

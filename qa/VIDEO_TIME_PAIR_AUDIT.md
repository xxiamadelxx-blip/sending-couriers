# Offline video time-pair replay

The release oracle is the stored orders after the actual Android import, not the
number of visible list rows, OCR candidates, or matching amounts. Use a
disposable emulator or local QA device, never clear data on the owner's phone.
Keep real recordings, labels, databases, screenshots and OCR text out of Git
and external CI. The audit prints counts only.

1. For a known clip, independently label each visible order ID and its start
   and completion, with explicit time zones, as a JSON object mapping keys to
   the two ISO 8601 timestamps. Mark unreadable source fields separately; do
   not use the importer output to construct the labels used to test it.
2. Install the exact signed APK on a clean emulator, remove network access, and
   select the clip in the video importer. Wait for its completion result.
3. Stop the app on the emulator, snapshot its private facts DB
   (`courier_facts_v1.db`) and its WAL, if present, in the same directory.
   Run:
   ```sh
   python3 qa/video_time_pair_audit.py --db /private/snapshot/courier_facts_v1.db \
     --labels /private/labels.json --source-sha256 "$CLIP_SHA256"
   ```
4. Repeat the same video on the same local app instance, take another snapshot
   and run the same audit again. A repeated import must not add rows.
5. On a failure, separate explicitly visible source details, independently
   recognized candidates and stored rows. Don't relax chronology, invented
   IDs or time guessing to increase the success count.

A host OCR/parser replay may localize a failure, but it does not prove that the
Android frame extractor, OCR engine and database together saved the same pairs.

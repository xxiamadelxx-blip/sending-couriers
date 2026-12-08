#!/usr/bin/env bash
# Device helpers shared by every M4/M6 screen assertion.

read_probe_window() {
  # A failed dump must not reuse the previous Activity's success marker.
  timeout 5s adb shell rm -f "$window" >/dev/null 2>&1 || return 1
  timeout 12s adb shell uiautomator dump "$window" >/dev/null 2>&1 || return 1
  timeout 5s adb shell cat "$window" 2>/dev/null
}

launcher_anr_wait_coords() {
  python3 -c '
import re, sys, xml.etree.ElementTree as ET
try:
    root = ET.parse(sys.stdin).getroot()
except ET.ParseError:
    sys.exit(1)
nodes = [node for node in root.iter("node") if node.get("package") == "android"]
titles = {"Quickstep isn\x27t responding", "Pixel Launcher isn\x27t responding"}
if not any(node.get("text") in titles for node in nodes):
    sys.exit(1)
for node in nodes:
    if node.get("resource-id") != "android:id/aerr_wait" or node.get("text") != "Wait":
        continue
    bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
    if bounds:
        x1, y1, x2, y2 = map(int, bounds.groups())
        if x1 < x2 and y1 < y2:
            print((x1+x2)//2, (y1+y2)//2)
            sys.exit(0)
sys.exit(1)
'
}

wait_for_marker() {
  local success_marker="$1" failure_marker="$2" attempts="$3"
  local attempt screen coords tap_x tap_y
  for ((attempt=0; attempt<attempts; attempt++)); do
    screen=$(read_probe_window || true)
    if grep -Fq "$failure_marker" <<<"$screen"; then
      printf '%s\n' "$screen"
      fail_with_diagnostics
      return 1
    fi
    if grep -Fq "package=\"$package\"" <<<"$screen" && grep -Fq "$success_marker" <<<"$screen"; then
      printf '%s\n' "$screen"
      return 0
    fi
    if [[ "$screen" == *'android:id/aerr_wait'* ]] && coords=$(launcher_anr_wait_coords <<<"$screen"); then
      read -r tap_x tap_y <<<"$coords"
      echo "Launcher ANR covers the probe; tapping its Wait action and checking $success_marker again."
      timeout 8s adb shell input tap "$tap_x" "$tap_y" || true
    fi
    sleep 2
  done
  echo "Timed out waiting for Activity screen marker: $success_marker"
  fail_with_diagnostics
  return 1
}

#!/usr/bin/env python3
"""Black-box smoke test of the signed release APK on a real Android emulator."""

import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from decimal import Decimal, InvalidOperation


ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "qa-results"
OUT.mkdir(exist_ok=True)
OLD_APK = ROOT / "qa" / "Courier-Finance-1.7.8.apk"
OLD_HASH = "e6b24ecddf0c728f146b85522e86b2d2b9b340af006b9da4908c0b157f500644"
APK = ROOT / "qa" / "Courier-Finance-1.7.11.apk"
EXPECTED = "0daa53d8fa79bfd2d19c4c0a16c36a065c24ee0cbb390fec3ca0ef302b50ef58"
PACKAGE = "ru.courier.finance"
ACTIVITY = f"{PACKAGE}/.MainActivity"
NO_WORK_HISTORY_LABEL = "Пока мало данных о рабочем времени"
launcher_anr_generation = 0


def adb(*args, binary=False, check=True):
    proc = subprocess.run(["adb", *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if check and proc.returncode:
        raise RuntimeError(f"adb {' '.join(args)}: {proc.stderr.decode(errors='replace')}")
    return proc.stdout if binary else proc.stdout.decode(errors="replace")


def dump(name):
    """Read fresh Android UI; retry missing snapshots without accepting stale UI."""
    path = "/sdcard/window.xml"
    for attempt in range(4):
        dump_result = adb("shell", f"rm -f {path} && uiautomator dump {path}")
        xml = adb("exec-out", "cat", path, check=False)
        (OUT / f"{name}.xml").write_text(xml)
        if xml.strip() in ("", f"cat: {path}: No such file or directory"):
            failure = "UiAutomator did not produce the fresh hierarchy"
            (OUT / f"{name}-missing-{attempt}.txt").write_text(dump_result + "\n" + xml)
            time.sleep(0.5)
            continue
        root = ET.fromstring(xml)
        if root.tag != "hierarchy":
            raise ET.ParseError(f"Unexpected Android UI root: {root.tag}")
        if not dismiss_launcher_anr(root):
            return root
        failure = "Android launcher ANR covered the app"
        (OUT / f"{name}-launcher-anr-{attempt}.xml").write_text(xml)
    raise RuntimeError(f"{failure}: {name} after four attempts")


def screenshot(name):
    time.sleep(2)
    (OUT / f"{name}.png").write_bytes(adb("exec-out", "screencap", "-p", binary=True))


def find_node(root, name):
    for node in root.iter("node"):
        if node.get("text", "") == name or node.get("content-desc", "") == name:
            return node
    return None


def find_action_node(root, name):
    """Find a visible control by its exact label or visible title prefix.

    WebView accessibility on Android can flatten a button's title and subtitle
    into a single node text value (for example, ``Импорт JSON Восстановить
    записи из копии``), or append the selected period after a colon. Prefer an
    exact or title-prefix clickable node. Some WebView versions expose the
    combined title as a non-clickable text child; its on-screen bounds still
    identify the button's hit area. Ignore hidden zero-bounds text so it cannot
    intercept an action lookup.
    """
    nodes = list(root.iter("node"))

    def labels(node):
        return tuple(re.sub(r"\s+", " ", node.get(key, "")).strip()
                     for key in ("content-desc", "text") if node.get(key))

    def visible(node):
        bounds = list(map(int, re.findall(r"\d+", node.get("bounds", ""))))
        return len(bounds) == 4 and bounds[2] > bounds[0] and bounds[3] > bounds[1]

    def title_prefix(label):
        return re.match(rf"^{re.escape(name)}(?=[\s:–—-])", label) is not None

    for node in nodes:
        if (node.get("clickable") == "true" and visible(node)
                and any(label == name for label in labels(node))):
            return node
    for node in nodes:
        if node.get("clickable") == "true" and visible(node) and any(
                title_prefix(label) for label in labels(node)):
            return node
    for node in nodes:
        if node.get("clickable") != "true" and visible(node) and any(
                label == name for label in labels(node)):
            return node
    for node in nodes:
        if node.get("clickable") != "true" and visible(node) and any(
                title_prefix(label) for label in labels(node)):
            return node
    return None


def ensure_theme(name):
    """Set and verify the app theme, retrying only a tap lost to launcher ANR."""
    if name not in ("light", "dark"):
        raise ValueError(f"Unsupported theme: {name}")
    toggle = "Включить дневную тему" if name == "light" else "Включить ночную тему"
    expected = "Включить ночную тему" if name == "light" else "Включить дневную тему"
    root = dump("theme-current")
    before_tap = launcher_anr_generation
    if find_node(root, toggle) is not None:
        tap_node(toggle)
    verified = dump("theme-verified")
    if find_node(verified, expected) is None:
        if launcher_anr_generation == before_tap:
            raise AssertionError(f"Theme was not applied: {name}")
        current_toggle = find_node(verified, toggle)
        if (current_toggle is None or current_toggle.get("package") != PACKAGE
                or current_toggle.get("enabled") != "true"):
            raise AssertionError(f"Launcher ANR changed the screen before theme retry: {name}")
        print("Retrying theme toggle lost under the Android launcher dialog", flush=True)
        tap_node(toggle)
        verified = dump("theme-verified-after-launcher-retry")
    if find_node(verified, expected) is None:
        raise AssertionError(f"Theme was not applied: {name}")


def dismiss_launcher_anr(root):
    """Wait for the Android launcher; never interact with an app error dialog."""
    global launcher_anr_generation
    nodes = list(root.iter("node"))
    launcher_titles = ("Pixel Launcher isn't responding", "Quickstep isn't responding")
    title = next((node for node in nodes
                  if node.get("package") == "android"
                  and node.get("resource-id") == "android:id/alertTitle"
                  and node.get("text") in launcher_titles), None)
    if title is None:
        return False
    button = next((node for node in nodes
                   if node.get("package") == "android"
                   and node.get("resource-id") == "android:id/aerr_wait"
                   and node.get("text") == "Wait"), None)
    if button is None:
        return False
    coords = list(map(int, re.findall(r"\d+", button.get("bounds", ""))))
    if len(coords) != 4 or coords[0] >= coords[2] or coords[1] >= coords[3]:
        return False
    adb("shell", "input", "tap", str((coords[0] + coords[2]) // 2), str((coords[1] + coords[3]) // 2))
    launcher_anr_generation += 1
    time.sleep(1)
    return True


def wait_node(name, seconds=20):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            root = dump("current")
            if dismiss_launcher_anr(root):
                continue
            found = find_node(root, name)
            if found is None:
                # WebView may publish a visible title plus its subtitle as one
                # accessible name. Reuse the same title-prefix fallback used
                # by tap_node so waiters can observe that real action.
                found = find_action_node(root, name)
            if found is not None:
                return root, found
        except (ET.ParseError, RuntimeError):
            pass
        time.sleep(1)
    raise AssertionError(f"UI node not found: {name}")


def wait_home(seconds=20):
    """Wait for an actual loaded home; tolerate transient UiAutomator dump failure.

    A failed accessibility snapshot is not evidence of app failure. Keep the
    bounded wait and still require visible Home + absence of the slot form.
    """
    end = time.monotonic() + seconds
    last_snapshot_error = None
    while time.monotonic() < end:
        try:
            root = dump("home-current")
        except (RuntimeError, ET.ParseError) as error:
            last_snapshot_error = error
            time.sleep(1)
            continue
        if dismiss_launcher_anr(root):
            continue
        home_heading = find_node(root, "Рабочий ритм")
        if home_heading is None:
            home_heading = find_node(root, "Steady Income")
        if (find_node(root, "Главная") is not None
                and home_heading is not None
                and find_node(root, "Сохранить слот") is None):
            return root
        time.sleep(1)
    if last_snapshot_error is not None:
        raise AssertionError(
            f"Home was not observed within {seconds}s; latest Android XML dump failed: {last_snapshot_error}"
        ) from last_snapshot_error
    raise AssertionError("Home screen was not observed within the wait timeout")


def _tap_node_center(node, description):
    coords = list(map(int, re.findall(r"\d+", node.get("bounds", ""))))
    if len(coords) != 4 or coords[0] >= coords[2] or coords[1] >= coords[3]:
        raise AssertionError(f"No usable bounds for {description}: {node.attrib}")
    adb("shell", "input", "tap", str((coords[0] + coords[2]) // 2),
        str((coords[1] + coords[3]) // 2))


def _documentsui_row(root, name):
    title = find_node(root, name)
    if (title is None or title.get("package") not in
            ("com.android.documentsui", "com.google.android.documentsui")
            or title.get("resource-id") != "android:id/title"
            or title.get("enabled") != "true"):
        return None
    return title


def _tap_documentsui_row(root, name):
    """Select only the exact, enabled file row in Android's document picker."""
    title = _documentsui_row(root, name)
    if title is None:
        raise AssertionError(f"Document picker row is missing or changed: {name}")
    parent_by_child = {child: parent for parent in root.iter() for child in parent}
    target = title
    parent = parent_by_child.get(title)
    while parent is not None:
        if (parent.get("package") == title.get("package")
                and parent.get("clickable") == "true"
                and parent.get("enabled") == "true"):
            target = parent
            break
        parent = parent_by_child.get(parent)
    _tap_node_center(target, f"DocumentsUI row {name}")


def _tap_documentsui_open_action(root):
    """Confirm a selected row on picker builds that expose an Open button."""
    labels = {"open", "select", "choose", "done", "открыть", "выбрать", "готово"}
    for node in root.iter("node"):
        label = (node.get("text") or node.get("content-desc") or "").strip().casefold()
        if (node.get("package") in ("com.android.documentsui", "com.google.android.documentsui")
                and node.get("enabled") == "true" and node.get("clickable") == "true"
                and label in labels):
            _tap_node_center(node, "DocumentsUI Open action")
            return True
    return False


def _documentsui_diagnostic(root):
    packages = {"com.android.documentsui", "com.google.android.documentsui"}
    attributes = ("text", "content-desc", "class", "package", "resource-id", "clickable",
                  "enabled", "selected", "checked", "focused", "bounds")
    return [{key: node.get(key) for key in attributes if node.get(key) is not None}
            for node in root.iter("node") if node.get("package") in packages
            and any(node.get(key) for key in ("text", "content-desc", "selected", "checked"))]


def tap_node(name):
    end = time.monotonic() + 20
    root = None
    node = None
    while time.monotonic() < end:
        try:
            root = dump("current")
            if dismiss_launcher_anr(root):
                continue
            # Keep the older text-node fallback for Android controls whose
            # clickable parent exposes a different label than its child.
            node = find_action_node(root, name)
            if node is None:
                node = find_node(root, name)
            if node is not None:
                coords = list(map(int, re.findall(r"\d+", node.get("bounds", ""))))
                if len(coords) != 4 or coords[2] <= coords[0] or coords[3] <= coords[1]:
                    node = None
            if node is not None:
                break
        except (ET.ParseError, RuntimeError):
            pass
        time.sleep(1)
    if node is None:
        raise AssertionError(f"Clickable UI node not found: {name}")
    coords = list(map(int, re.findall(r"\d+", node.get("bounds", ""))))
    if len(coords) != 4 or coords[2] <= coords[0] or coords[3] <= coords[1]:
        raise AssertionError(f"No bounds for {name}: {node.attrib}")
    adb("shell", "input", "tap", str((coords[0] + coords[2]) // 2), str((coords[1] + coords[3]) // 2))



def tap_visible_node(name, attempts=16, direction="down"):
    """Scroll a requested control above the fixed navigation before tapping it.

    Android exposes off-screen WebView controls in UiAutomator's tree. Tapping
    their stale/off-screen bounds can hit the fixed FAB, so only tap after the
    control is fully inside the viewport and above the bottom navigation.
    ``direction`` describes page movement, allowing a caller to return to a
    control near the top after moving down to lower controls.
    """
    if direction not in ("up", "down"):
        raise ValueError(f"Unsupported scroll direction: {direction}")
    dimensions = re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size"))
    if not dimensions:
        raise AssertionError("Unable to read emulator screen size")
    width, height = map(int, dimensions[-1])
    safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "-", name).strip("-") or "target"
    for attempt in range(attempts):
        root = dump(f"scroll-{safe_name}-{attempt}")
        node = find_node(root, name)
        nav = find_node(root, "Главная")
        bounds = list(map(int, re.findall(r"\d+", node.get("bounds", "")))) if node is not None else []
        nav_bounds = list(map(int, re.findall(r"\d+", nav.get("bounds", "")))) if nav is not None else []
        safe_bottom = min(height, nav_bounds[1]) if len(nav_bounds) == 4 else height
        if (len(bounds) == 4 and bounds[2] > bounds[0] and bounds[3] > bounds[1]
                and bounds[0] >= 0 and bounds[2] <= width
                and bounds[1] >= 0 and bounds[3] <= safe_bottom):
            tap_node(name)
            return
        start_y = min(int(height * .78), safe_bottom - 32)
        end_y = int(height * .30)
        if start_y <= end_y:
            start_y, end_y = int(height * .72), int(height * .25)
        if direction == "up":
            start_y, end_y = end_y, start_y
        adb("shell", "input", "swipe", str(width // 2), str(start_y),
            str(width // 2), str(end_y), "350")
    raise AssertionError(f"UI node did not enter the visible area above bottom navigation: {name}")


def form_input_point(root, index, minimum_visible_pixels=144):
    """Return a tap point only when the input is exposed inside the scroll pane."""
    fields = [n for n in root.iter("node") if n.get("class") == "android.widget.EditText"
              and n.get("package") == PACKAGE]
    if len(fields) < 7 or index >= len(fields):
        return None
    scroll = next((n for n in root.iter("node") if n.get("class") == "android.view.View"
                   and n.get("scrollable") == "true"), None)
    save = find_node(root, "Сохранить слот")

    def parse_bounds(node):
        return list(map(int, re.findall(r"\d+", node.get("bounds", "")))) if node is not None else []

    sb, fb, pb = map(parse_bounds, (scroll, fields[index], save))
    if any(len(bounds) != 4 for bounds in (sb, fb, pb)):
        return None
    if fb[2] <= fb[0] or fb[3] <= fb[1] or sb[2] <= sb[0] or sb[3] <= sb[1]:
        return None
    top, bottom = max(sb[1], fb[1]), min(sb[3], pb[1], fb[3])
    if fb[0] < sb[0] or fb[2] > sb[2] or bottom - top < minimum_visible_pixels:
        return None
    return (fb[0] + fb[2]) // 2, (top + bottom) // 2


def tap_form_input(index, attempts=8):
    """Scroll an input clear of the fixed save action before tapping it."""
    for attempt in range(attempts):
        root = dump(f"editing-{index}-{attempt}")
        point = form_input_point(root, index)
        if point is not None:
            adb("shell", "input", "tap", str(point[0]), str(point[1]))
            return
        if index == 2:
            fields = [n for n in root.iter("node") if n.get("class") == "android.widget.EditText"
                      and n.get("package") == PACKAGE]
            scrollables = [n for n in root.iter("node") if n.get("class") == "android.view.View"
                           and n.get("scrollable") == "true"]
            scroll = scrollables[0] if scrollables else None
            save = find_node(root, "Сохранить слот")
            diagnostics = {
                "attempt": attempt,
                "fieldCount": len(fields),
                "target": fields[index].attrib if len(fields) > index else None,
                "fields": [{"text": n.get("text"), "content-desc": n.get("content-desc"),
                            "resource-id": n.get("resource-id"), "bounds": n.get("bounds")}
                           for n in fields],
                "scrollables": [{"bounds": n.get("bounds"), "content-desc": n.get("content-desc"),
                                 "resource-id": n.get("resource-id")}
                                for n in scrollables],
                "save": save.attrib if save is not None else None,
            }
            print("FORM_INPUT_GEOMETRY " + json.dumps(diagnostics, ensure_ascii=False), flush=True)
        scroll = next((n for n in root.iter("node") if n.get("class") == "android.view.View"
                       and n.get("scrollable") == "true"), None)
        bounds = (list(map(int, re.findall(r"\d+", scroll.get("bounds", ""))))
                  if scroll is not None else [])
        if len(bounds) != 4 or bounds[2] <= bounds[0] or bounds[3] - bounds[1] < 96:
            raise AssertionError(f"Slot form scroll area missing while locating input {index}")
        x = (bounds[0] + bounds[2]) // 2
        adb("shell", "input", "swipe", str(x), str(bounds[3] - 32),
            str(x), str(bounds[1] + 32), "350")
    raise AssertionError(f"Slot form input {index} did not enter the visible area")


def form_input_focused(root, index):
    """Return whether the requested slot input, rather than another field, has focus."""
    fields = [n for n in root.iter("node") if n.get("class") == "android.widget.EditText"
              and n.get("package") == PACKAGE]
    return len(fields) > index >= 0 and fields[index].get("focused") == "true"


def wait_for_form_input_focus(index, seconds=5):
    """Wait for Android to focus the tapped field before sending text or Back."""
    end = time.monotonic() + seconds
    last_target = None
    while time.monotonic() < end:
        try:
            root = dump(f"focus-{index}")
        except (RuntimeError, ET.ParseError):
            time.sleep(.25)
            continue
        fields = [n for n in root.iter("node") if n.get("class") == "android.widget.EditText"
                  and n.get("package") == PACKAGE]
        last_target = fields[index] if len(fields) > index >= 0 else None
        if form_input_focused(root, index):
            return root
        time.sleep(.25)
    target = ({key: last_target.get(key) for key in ("resource-id", "bounds", "focused")}
              if last_target is not None else None)
    raise AssertionError(
        f"Slot form input {index} did not receive focus within {seconds}s; target={target}"
    )


def fill_field(index, value):
    for attempt in range(2):
        tap_form_input(index)
        wait_for_form_input_focus(index)
        before_input = launcher_anr_generation
        # Numeric form fields may already contain a default value (for example
        # orders=0). Replace the whole value instead of appending to it.
        adb("shell", "input", "keycombination", "113", "29")  # Ctrl+A
        adb("shell", "input", "text", str(value))
        if index == 2 and value == 0:
            screenshot("ime-rest-reward")
            dump("ime-rest-reward")
        adb("shell", "input", "keyevent", "4")
        root = dump(f"filled-{index}" if attempt == 0 else f"filled-{index}-retry")
        fields = [n for n in root.iter("node") if n.get("class") == "android.widget.EditText"
                  and n.get("package") == PACKAGE]
        shown = fields[index].get("text") if len(fields) > index else None
        save = find_node(root, "Сохранить слот")
        if len(fields) >= 7 and shown == str(value):
            if save is None:
                raise AssertionError("Leaving the input closed the slot form instead of the keyboard")
            return
        # A system overlay can consume input, including a default "0" that was
        # not blank. Retry once only after the exact launcher dialog was
        # observed and the same slot form/input list is still on screen.
        if (attempt == 0 and len(fields) >= 7 and save is not None
                and launcher_anr_generation != before_input):
            print(f"Retrying input {index} lost under the Android launcher dialog", flush=True)
            continue
        raise AssertionError(f"Input {index} did not retain {value}: {shown if shown is not None else 'missing'}")


def pick_document(name, result, seconds=30):
    """Retry at most twice, only on the same system file row after launcher ANR."""
    picker = dump("document-selection-before")
    _tap_documentsui_row(picker, name)
    before_wait = launcher_anr_generation
    for attempt in range(3):
        try:
            return wait_node(result, seconds)
        except AssertionError:
            if launcher_anr_generation == before_wait:
                raise
            picker = dump("document-selection-retry")
            if _documentsui_row(picker, name) is None:
                raise
            if attempt == 2:
                print("DOCUMENT_PICKER_AFTER_LAUNCHER_ANR " + json.dumps(
                    _documentsui_diagnostic(picker), ensure_ascii=False), flush=True)
                raise
            print(f"Retrying document selection after Android launcher ANR ({attempt + 1}/2)",
                  flush=True)
            before_wait = launcher_anr_generation
            # Some DocumentsUI builds leave a selected row on screen until the
            # user presses Open. If no enabled Open action is exposed, click
            # the same verified row again using its clickable parent bounds.
            if not _tap_documentsui_open_action(picker):
                _tap_documentsui_row(picker, name)


def add_slot(hours=None, orders=None, reward=0):
    print(f"Add slot: {hours=} {orders=} {reward=}", flush=True)
    tap_node("Добавить слот")
    wait_node("Сохранить слот")
    if hours is not None:
        fill_field(0, hours)
    if orders is not None:
        fill_field(1, orders)
    fill_field(2, reward)
    tap_node("Сохранить слот")
    wait_home()


def set_forecast_active_hours(current, target, *, wait_seconds=4):
    """Set active hours using 30-minute controls and verify every native readback.

    A retry is permitted only when the exact Quickstep/Pixel launcher ANR was
    observed and the same Forecast control is still present afterward.
    """
    try:
        current = Decimal(str(current).replace(",", "."))
        target = Decimal(str(target).replace(",", "."))
        step = Decimal("0.5")
    except (InvalidOperation, ValueError) as error:
        raise ValueError("Forecast plan hours must be numeric") from error
    if not current.is_finite() or not target.is_finite():
        raise ValueError("Forecast plan hours must be finite")
    distance = target - current
    if distance % step:
        raise ValueError("Forecast target must use 30-minute steps")

    def read_active_hours(root):
        fields = [node for node in root.iter("node")
                  if node.get("class") == "android.widget.EditText"
                  and node.get("package") == PACKAGE]
        if len(fields) != 2:
            raise AssertionError(f"Expected two Forecast duration inputs, found {len(fields)}")
        try:
            value = Decimal((fields[0].get("text") or "").replace(",", "."))
        except InvalidOperation as error:
            raise AssertionError(f"Invalid active-hours value: {fields[0].get('text')!r}") from error
        return value

    start = read_active_hours(dump("forecast-duration-initial"))
    if start != current:
        raise AssertionError(f"Active-hours value changed before adjustment: expected {current}, found {start}")

    while current != target:
        direction = Decimal("1") if target > current else Decimal("-1")
        expected = current + direction * step
        label = "Активные часы: плюс 30 минут" if direction > 0 else "Активные часы: минус 30 минут"
        retries = 0
        before_generation = launcher_anr_generation
        tap_node(label)
        deadline = time.monotonic() + max(0, wait_seconds)

        while True:
            root = dump("forecast-duration-step")
            actual = read_active_hours(root)
            if actual == expected:
                current = actual
                break

            control = find_node(root, label)
            bounds = [int(value) for value in re.findall(r"-?\d+", control.get("bounds", ""))] \
                if control is not None else []
            if (control is None or control.get("clickable") != "true" or len(bounds) != 4
                    or bounds[2] <= bounds[0] or bounds[3] <= bounds[1]):
                raise AssertionError("Forecast screen changed during slider update")

            if launcher_anr_generation != before_generation:
                if retries >= 1:
                    raise AssertionError(f"Active-hours control did not reach {expected} after launcher ANR retry")
                retries += 1
                print("Retrying active-hours step after observed Android launcher ANR", flush=True)
                before_generation = launcher_anr_generation
                tap_node(label)
                deadline = time.monotonic() + max(0, wait_seconds)
                continue

            if time.monotonic() >= deadline:
                raise AssertionError(f"Active-hours control did not reach {expected}; found {actual}")
            time.sleep(.25)

    return current


def open_rest_history():
    """Confirm the history screen, not merely that a navigation tap was sent."""
    before_tap = launcher_anr_generation
    tap_visible_node("Записи периода")
    try:
        wait_node("История")
    except AssertionError:
        if launcher_anr_generation == before_tap:
            raise
        source = dump("rest-history-retry-source")
        totals = find_node(source, "Итоги периода")
        entry = find_node(source, "Записи периода")
        if (totals is None or entry is None or totals.get("package") != PACKAGE
                or entry.get("package") != PACKAGE or entry.get("enabled") != "true"):
            raise
        print("Retrying history navigation lost under the Android launcher dialog", flush=True)
        tap_visible_node("Записи периода")
        wait_node("История")
    return dump("rest-history")


def assert_zero_reward_in_history(root):
    texts = [re.sub(r"\s+", " ", n.get("text") or n.get("content-desc") or "").strip()
             for n in root.iter("node") if n.get("package") == PACKAGE]
    visible = [t for t in texts if t]
    assert "История" in visible, "Rest slot was not checked on the history screen"
    assert ("Вознаграждение", "0 ₽") in zip(visible, visible[1:]), "Zero reward did not persist"


def main():
    assert hashlib.sha256(OLD_APK.read_bytes()).hexdigest() == OLD_HASH, "Previous APK hash mismatch"
    assert hashlib.sha256(APK.read_bytes()).hexdigest() == EXPECTED, "APK hash mismatch"
    assert "emulator" in adb("devices"), "No emulator attached"
    adb("shell", "wm", "size", "1080x2400")
    adb("shell", "wm", "density", "480")
    adb("shell", "settings", "put", "system", "font_scale", "1.0")
    time.sleep(8)  # Let the system launcher finish cold boot before driving WebView.
    adb("install", "-r", str(OLD_APK))
    print("Installed 1.7.8", flush=True)
    adb("shell", "am", "force-stop", PACKAGE)
    adb("shell", "am", "start", "-n", ACTIVITY)
    wait_node("Главная", 45)
    add_slot(reward=0)
    tap_node("Период")
    assert_zero_reward_in_history(open_rest_history())
    tap_node("Главная")
    add_slot(hours=4, orders=8, reward=1200)
    add_slot(hours=5, orders=10, reward=2000)
    screenshot("00-three-slots-before-upgrade")
    adb("install", "-r", str(APK))
    print("Updated to 1.7.11", flush=True)
    adb("shell", "am", "force-stop", PACKAGE)
    adb("shell", "am", "start", "-n", ACTIVITY)
    wait_node("Главная", 45)
    tap_node("Период")
    root = dump("after-upgrade-period")
    visible = " ".join(n.get("text", "") for n in root.iter("node"))
    assert "9 ч" in visible and "18" in visible, "Slots were lost or not summed after APK upgrade"
    tap_node("Записи периода")
    history = re.sub(r"\s+", " ", " ".join(n.get("text", "") for n in dump("after-upgrade-history").iter("node")))
    assert "9 ч · 18 заказов" in history and "3 200" in history, "Day totals changed after APK upgrade"
    tap_node("Главная")
    screenshot("01-home-360-dark")

    pages = [("Период", "02-period-360-dark"), ("Прогноз", "03-forecast-360-dark"),
             ("Настройки", "04-settings-360-dark"), ("Добавить слот", "05-slot-360-dark")]
    for tab, picture in pages:
        tap_node(tab)
        time.sleep(1)
        root = dump(picture.removesuffix(".png"))
        text = " ".join((n.get("text", "") + " " + n.get("content-desc", "")) for n in root.iter("node"))
        if tab == "Добавить слот":
            assert "Сохранить слот" in text or "Выплачено" in text, "Slot form did not open"
        else:
            assert tab in text, f"{tab} screen did not open"
        if tab == "Прогноз":
            deadline = time.monotonic() + 25
            while "Готовим прогноз" in text and time.monotonic() < deadline:
                time.sleep(1)
                root = dump("forecast-ready")
                text = " ".join(n.get("text", "") for n in root.iter("node"))
            assert "Готовим прогноз" not in text, "Forecast Worker did not finish after APK upgrade"
            import_button = find_node(root, "Импортировать отчёт")
            home_tab = find_node(root, "Главная")
            assert import_button is not None and home_tab is not None, "Forecast import or navigation is missing"
            import_bottom = list(map(int, re.findall(r"\d+", import_button.get("bounds", ""))))[3]
            nav_top = list(map(int, re.findall(r"\d+", home_tab.get("bounds", ""))))[1]
            assert import_bottom <= nav_top - 12, f"Forecast import overlaps navigation: {import_bottom=} {nav_top=}"
        screenshot(picture)
        if tab == "Настройки":
            for _ in range(3):
                adb("shell", "input", "swipe", "540", "1770", "540", "550", "360")
            assert find_node(dump("settings-version"), "Версия 1.7.11") is not None, "Settings version differs from APK"
            tap_node("Главная")
            tap_node("Настройки")
            screenshot("04-settings-reopened-360-dark")

    adb("shell", "input", "keyevent", "4")
    adb("shell", "wm", "size", "1170x2532")
    adb("shell", "wm", "density", "480")
    tap_node("Главная")
    time.sleep(1)
    screenshot("06-home-390-dark")
    tap_node("Включить дневную тему")
    time.sleep(1)
    screenshot("07-home-390-light")
    adb("shell", "am", "force-stop", PACKAGE)
    adb("shell", "am", "start", "-n", ACTIVITY)
    wait_node("Включить ночную тему", 30)
    screenshot("08-home-390-light-restarted")
    assert adb("shell", "pidof", PACKAGE).strip(), "App process died"
    logs = adb("logcat", "-d", "-t", "4000")
    (OUT / "logcat.txt").write_text(logs)
    assert not re.search(r"FATAL EXCEPTION:[\s\S]{0,300}ru\.courier\.finance", logs), "Native crash in logcat"
    (OUT / "result.json").write_text(json.dumps({"result": "PASS", "apkSha256": EXPECTED,
                                                  "screens": [x.name for x in OUT.glob("*.png")]}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        try:
            screenshot("failure")
            (OUT / "failure.xml").write_text(adb("exec-out", "cat", "/sdcard/window.xml", check=False))
            (OUT / "logcat.txt").write_text(adb("logcat", "-d", "-t", "4000", check=False))
        finally:
            (OUT / "result.json").write_text(json.dumps({"result": "FAIL", "error": str(exc)}, ensure_ascii=False))
        raise

"""Probe the real Android overlay + consent lifecycle; no private data or OCR claims."""
import json
import re
import subprocess
import time
from xml.etree import ElementTree

PKG = "ru.courier.finance.m4probe"
WINDOW = "/sdcard/m4-capture-window.xml"


def adb(*args, timeout=15):
    return subprocess.check_output(["adb", *args], text=True, timeout=timeout)


def wait_for(label, check, seconds=45):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            result = check()
            # ElementTree treats a leaf node as false when it has no children.
            # Android Settings exposes permission rows as leaf nodes, so only
            # explicit None/False should mean that the predicate is pending.
            if result is not None and result is not False:
                return result
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired,
                ElementTree.ParseError, json.JSONDecodeError):
            pass
        time.sleep(1)
    raise AssertionError(label)


def screen():
    adb("shell", "rm", "-f", WINDOW)
    message = adb("shell", "uiautomator", "dump", WINDOW)
    if "dumped to" not in message:
        return []
    nodes = list(ElementTree.fromstring(adb("shell", "cat", WINDOW)).iter("node"))
    if dismiss_launcher_anr(nodes):
        return []
    return nodes


def dismiss_launcher_anr(nodes):
    """Wait for a system launcher ANR without touching app or permission UI."""
    title = any(node.get("package") == "android"
                and node.get("resource-id") == "android:id/alertTitle"
                and node.get("text") in ("Pixel Launcher isn't responding",
                                          "Quickstep isn't responding")
                for node in nodes)
    if not title:
        return False
    wait = next((node for node in nodes
                 if node.get("package") == "android"
                 and node.get("resource-id") == "android:id/aerr_wait"
                 and node.get("text") == "Wait" and center(node)), None)
    if wait is None:
        return False
    tap(center(wait))
    time.sleep(1)
    return True


def point(nodes, package, texts=(), ids=()):
    labels = {label.casefold() for label in texts}
    for node in nodes:
        if node.get("package") != package:
            continue
        if not (node.get("text", "").casefold() in labels or node.get("resource-id") in ids):
            continue
        result = center(node)
        if result:
            return result


def center(node):
    m = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
    if m:
        x1, y1, x2, y2 = map(int, m.groups())
        if x1 < x2 and y1 < y2:
            return (str((x1+x2)//2), str((y1+y2)//2))


def has_overlay():
    windows = adb("shell", "dumpsys", "window", "windows")
    return any(f"package={PKG}" in item and "ty=APPLICATION_OVERLAY" in item
               for item in re.split(r"(?m)^  Window #", windows))


def journal():
    return json.loads(adb("exec-out", "run-as", PKG, "cat",
                          "no_backup/live-order-capture.json"))


def press(key):
    adb("shell", "input", "keyevent", key)


def system_choice(texts):
    return point(screen(), "com.android.systemui", texts)


def settings_switch(nodes):
    switches = [n for n in nodes if n.get("package") == "com.android.settings"
                and n.get("class", "").endswith("Switch") and n.get("checkable") == "true"]
    target_labels = ("display over other apps", "allow display over other apps")
    targeted = [n for n in switches if any(label in " ".join((n.get("text", ""),
                                      n.get("content-desc", ""))).casefold()
                                      for label in target_labels)]
    if len(targeted) == 1 and center(targeted[0]):
        return targeted[0]
    return switches[0] if len(switches) == 1 and center(switches[0]) else None


def overlay_setting(nodes):
    switch = settings_switch(nodes)
    if switch is not None:
        return switch
    # Android 15 exposes the overlay preference as a labelled row instead of
    # a checkable Switch node. Use the actual per-app control, never the
    # generic "Display over other apps" page heading.
    for label in ("Allow display over other apps",):
        for node in nodes:
            if node.get("package") == "com.android.settings" and node.get("text", "").casefold() == label.casefold() and center(node):
                return node
    # Some Android 15 builds expose the per-app setting as a clickable row
    # named "Display over other apps" instead of a Switch or the longer label.
    # Require the app identity and permission state, and never select the
    # non-clickable section heading in the global app list.
    app_visible = any(n.get("package") == "com.android.settings"
                      and n.get("text", "").casefold() in ("courier income", PKG.casefold())
                      for n in nodes)
    state_visible = any(n.get("package") == "com.android.settings"
                        and n.get("text", "").casefold() in ("not allowed", "allowed")
                        for n in nodes)
    if app_visible and state_visible:
        for node in nodes:
            if (node.get("package") == "com.android.settings"
                    and node.get("text", "").casefold() == "display over other apps"
                    and node.get("clickable") == "true" and center(node)):
                return node


def overlay_app_row(nodes):
    """Find this app in Android's overlay-access list, not the page heading."""
    if overlay_setting(nodes) is not None:
        return None
    for node in nodes:
        if (node.get("package") == "com.android.settings"
                and node.get("text", "").casefold() in ("courier income", PKG.casefold())
                and center(node)):
            return node


def settings_target(nodes):
    """Return the app-specific permission control or app row to open."""
    toggle = overlay_setting(nodes)
    if toggle is not None:
        return ("control", toggle)
    row = overlay_app_row(nodes)
    return ("app", row) if row is not None else None


def overlay_permission_allowed(output):
    return bool(re.search(r"(?:SYSTEM_ALERT_WINDOW|android:system_alert_window):\s*allow\b",
                          output, re.IGNORECASE))


def overlay_allowed():
    return overlay_permission_allowed(adb("shell", "cmd", "appops", "get", PKG,
                                          "SYSTEM_ALERT_WINDOW"))


def tap(coords):
    adb("shell", "input", "tap", *coords)


def open_app_consent():
    options = ("Продолжить", "Открыть разрешения")
    nodes = wait_for("Neither app permission prompt appeared",
                     lambda: (lambda n: n if point(n, PKG, options) else None)(screen()))
    accept = point(nodes, PKG, ("Продолжить",))
    if accept:
        return accept
    tap(point(nodes, PKG, ("Открыть разрешения",)))

    def read_settings_target():
        return settings_target(screen())

    kind, target = wait_for("Overlay Settings did not show the QA app or its switch", read_settings_target)
    if kind == "app":
        tap(center(target))
        target = wait_for("QA app overlay control missing", lambda: overlay_setting(screen()))
    if not overlay_allowed():
        tap(center(target))
    wait_for("Overlay permission did not turn on in Settings", overlay_allowed)
    print("LIVE CAPTURE OVERLAY PERMISSION VERIFIED IN SETTINGS")
    for _ in range(3):
        press("KEYCODE_BACK")
        try:
            return wait_for("Returned to Settings rather than the capture prompt",
                            lambda: point(screen(), PKG, ("Продолжить",)), seconds=7)
        except AssertionError:
            pass
    raise AssertionError("App did not offer consent after overlay permission")


def main():
    adb("shell", "am", "force-stop", PKG)
    adb("shell", "cmd", "connectivity", "airplane-mode", "enable")
    adb("shell", "svc", "wifi", "disable")
    adb("shell", "svc", "data", "disable")
    press("KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    adb("shell", "am", "start", "-W", "-n", f"{PKG}/ru.courier.finance.CaptureLifecycleProbeActivity")
    tap(open_app_consent())
    # Once the user-facing system dialog is visible, never grant capture via
    # appops or an injected token: all permissions come from the normal UI.
    accept_text = ("Start", "Start now", "Share", "Start sharing", "Start recording")
    single_text = ("A single app", "Share one app")
    whole_text = ("Entire screen", "Share entire screen")
    wait_for("System consent not visible", lambda: system_choice(single_text + whole_text + accept_text))
    single = system_choice(single_text)
    if single:
        adb("shell", "input", "tap", *single)
        whole = wait_for("Full-display option missing", lambda: system_choice(whole_text))
        adb("shell", "input", "tap", *whole)
    accept = wait_for("System consent button missing", lambda: system_choice(accept_text))
    adb("shell", "input", "tap", *accept)

    wait_for("Actual overlay never attached", has_overlay)
    before = journal()
    assert before["slotId"] == "2025-lock-probe" and before["id"] and not before["finished"]
    press("KEYCODE_SLEEP")
    wait_for("Display never slept", lambda: "mWakefulness=Asleep" in adb("shell", "dumpsys", "power"))
    wait_for("Overlay remains attached during screen-off", lambda: not has_overlay())
    # Allow Android's system lock handler to revoke the projection if this
    # image implements that policy, then wake without issuing new consent.
    time.sleep(6)
    press("KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")

    def outcome():
        latest = journal()
        assert latest["id"] == before["id"] and latest["slotId"] == before["slotId"]
        projection = adb("shell", "dumpsys", "media_projection")
        if latest["finished"]:
            assert "Android завершил захват" in latest["status"], latest["status"]
            if not has_overlay() and PKG not in projection:
                return "SYSTEM_REVOKED_JOURNAL_RETAINED (overlay did not return)"
        elif has_overlay() and PKG in projection:
            return "OVERLAY_RESUMED_SAME_PROJECTION"

    print("LIVE CAPTURE LIFECYCLE OUTCOME:", wait_for("No valid post-lock state", outcome))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        try:
            nodes = screen()
            print("Probe screen labels:", [(n.get("package"), n.get("text")) for n in nodes if n.get("text")])
            print("Probe Settings nodes:", [n.attrib for n in nodes
                  if n.get("package") == "com.android.settings"
                  and (n.get("text") or n.get("content-desc"))])
        except (subprocess.SubprocessError, ElementTree.ParseError):
            pass
        raise
    finally:
        press("KEYCODE_WAKEUP")

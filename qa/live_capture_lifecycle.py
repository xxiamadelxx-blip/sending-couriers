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
            if result:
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
    return list(ElementTree.fromstring(adb("shell", "cat", WINDOW)).iter("node"))


def point(nodes, package, texts=(), ids=()):
    for node in nodes:
        if node.get("package") != package:
            continue
        if not (node.get("text") in texts or node.get("resource-id") in ids):
            continue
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


def main():
    adb("shell", "am", "force-stop", PKG)
    adb("shell", "cmd", "connectivity", "airplane-mode", "enable")
    adb("shell", "svc", "wifi", "disable")
    adb("shell", "svc", "data", "disable")
    adb("shell", "cmd", "appops", "set", PKG, "SYSTEM_ALERT_WINDOW", "allow")
    press("KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    adb("shell", "am", "start", "-W", "-n", f"{PKG}/ru.courier.finance.CaptureLifecycleProbeActivity")
    accept = wait_for("App did not offer consent", lambda: point(screen(), PKG, ("Продолжить",)))
    adb("shell", "input", "tap", *accept)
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
            return "Android revoked capture; safely kept the same journal" if not has_overlay() else None
        if has_overlay() and PKG in projection:
            return "Same active projection and overlay returned after wake"

    print("LIVE CAPTURE LIFECYCLE PASS:", wait_for("No valid post-lock state", outcome))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        try:
            nodes = screen()
            print("Probe screen labels:", [(n.get("package"), n.get("text")) for n in nodes if n.get("text")])
        except (subprocess.SubprocessError, ElementTree.ParseError):
            pass
        raise
    finally:
        press("KEYCODE_WAKEUP")

"""Keep the full-resolution Windows icons alive in the process serving the reader."""
import ctypes
from functools import lru_cache
from pathlib import Path
import sys
import time

import win32con
import win32gui
import pywintypes
from win32com.propsys import propsys


_WINDOW_ERRORS = (OSError, pywintypes.error, pywintypes.com_error)
_APP_ID = propsys.PSGetPropertyKeyFromName("System.AppUserModel.ID")


def is_reader(hwnd):
    """Exclude regular browser windows, even if a tab has the same title."""
    try:
        if win32gui.GetClassName(hwnd) != "Chrome_WidgetWin_1":
            return False
        if not win32gui.GetWindowText(hwnd).endswith(" · PCB Learn"):
            return False
        store = propsys.SHGetPropertyStoreForWindow(hwnd, propsys.IID_IPropertyStore)
        app_id = store.GetValue(_APP_ID).GetValue() or ""
        return app_id.startswith(("MSEdge.", "Chrome.")) and ".127.0.0.1_/" in app_id
    except _WINDOW_ERRORS:
        return False


def reader_windows():
    """Find local app windows only when a new reader page is loading."""
    handles = set()

    def collect(hwnd, _):
        if is_reader(hwnd):
            handles.add(hwnd)

    win32gui.EnumWindows(collect, None)
    return handles


@lru_cache(maxsize=None)
def load_icon(size):
    """Share one HICON per pixel size until the local server exits."""
    source = sys.executable if getattr(sys, "frozen", False) else Path(__file__).parent / "artwork" / "pcb-learn.ico"
    icon = ctypes.c_void_p()
    result = ctypes.windll.shell32.SHDefExtractIconW(str(source), 0, 0, ctypes.byref(icon), None, size)
    if result != 0 or not icon.value:
        raise OSError("Cannot load the reader icon")
    return icon.value


def update_window(hwnd):
    """Restore the native icon if the browser replaced it with a scaled favicon."""
    dpi = ctypes.windll.user32.GetDpiForWindow(hwnd)
    if not dpi:
        return
    for slot, metric in ((win32con.ICON_BIG, win32con.SM_CXICON), (win32con.ICON_SMALL, win32con.SM_CXSMICON)):
        size = ctypes.windll.user32.GetSystemMetricsForDpi(metric, dpi)
        icon = load_icon(size)
        flags = win32con.SMTO_ABORTIFHUNG
        current = win32gui.SendMessageTimeout(hwnd, win32con.WM_GETICON, slot, 0, flags, 100)[1]
        if current != icon:
            win32gui.SendMessageTimeout(hwnd, win32con.WM_SETICON, slot, icon, flags, 100)


class ReaderIcons:
    """Track only the windows opened after this server started."""

    def __init__(self):
        self.existing = reader_windows()
        self.tracked = set()
        self.discover_until = 0
        self.next_check = 0

    def page_loaded(self):
        # The page title and the browser's app ID are assigned asynchronously.
        self.discover_until = time.monotonic() + 6

    def poll(self):
        now = time.monotonic()
        discovering = now < self.discover_until
        if now >= self.next_check:
            if discovering:
                self.tracked.update(reader_windows() - self.existing)
            self.tracked = {h for h in self.tracked if is_reader(h)}
            for hwnd in self.tracked:
                try:
                    update_window(hwnd)
                except _WINDOW_ERRORS:
                    # A window may close or stop responding between the two messages.
                    continue
            self.next_check = now + (0.3 if discovering else 2)
        return 0.3 if discovering else 2

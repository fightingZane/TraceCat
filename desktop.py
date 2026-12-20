"""Run the Windows reader alongside the loopback server."""
import os
import subprocess
import sys
import webbrowser
from pathlib import Path

from library import BASE, HOME


def open_browser(url):
    if sys.platform == 'win32':
        for base in ('PROGRAMFILES(X86)', 'PROGRAMFILES', 'LOCALAPPDATA'):
            for name in ('Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'):
                browser = Path(os.environ.get(base, '')) / name
                if browser.is_file():
                    try:
                        subprocess.Popen([str(browser), '--app=' + url, '--window-size=1420,930',
                                          '--no-first-run'], close_fds=True)
                        return
                    except OSError:
                        continue
    webbrowser.open(url)


def open_app(url):
    """Return the process so the one-file launcher keeps its extracted DLLs alive."""
    if sys.platform == 'win32':
        folder = BASE / ('host' if getattr(sys, 'frozen', False) else 'build/window')
        exe = folder / 'ReaderWindow.exe'
        if exe.is_file():
            try:
                # This GUI executable needs a normal first ShowWindow even if its
                # launcher was started without a console.
                startup = subprocess.STARTUPINFO()
                startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
                startup.wShowWindow = 1
                return subprocess.Popen([str(exe), url, str((HOME / 'WebView2').resolve())],
                                        cwd=folder, startupinfo=startup, close_fds=True)
            except OSError:
                pass
    open_browser(url)


def open_secondary(url):
    """A second invocation reuses HTTP but owns its own copy of the native host."""
    window = open_app(url)
    if window and window.wait() != 0:
        open_browser(url)

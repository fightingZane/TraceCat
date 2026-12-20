"""Build the x64 WinForms host from a local, pinned WebView2 NuGet package."""
import os
from pathlib import Path
import shutil
import subprocess


ROOT = Path(__file__).resolve().parents[1]
SDK_VERSION = "1.0.4370.26"


def build():
    compiler = Path(os.environ["SystemRoot"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    cache = Path(os.environ.get("NUGET_PACKAGES") or Path.home() / ".nuget/packages")
    sdk = cache / "microsoft.web.webview2" / SDK_VERSION
    references = [sdk / "lib/net462" / f"Microsoft.Web.WebView2.{name}.dll"
                  for name in ("Core", "WinForms")]
    files = [*references, sdk / "build/native/x64/WebView2Loader.dll",
             sdk / "LICENSE.txt", sdk / "NOTICE.txt"]
    for file in [compiler, *files]:
        if not file.is_file():
            raise FileNotFoundError(file)

    output = ROOT / "build/window"
    output.mkdir(parents=True, exist_ok=True)
    exe = output / "ReaderWindow.exe"
    subprocess.run([
        compiler, "/nologo", "/target:winexe", "/platform:x64", "/optimize+",
        "/codepage:65001", "/warnaserror+", "/reference:System.Windows.Forms.dll",
        "/reference:System.Drawing.dll", *[f"/reference:{path}" for path in references],
        f"/win32icon:{ROOT / 'artwork/pcb-learn.ico'}", f"/win32manifest:{ROOT / 'tools/window.manifest'}",
        f"/out:{exe}", ROOT / "tools/ReaderWindow.cs"
    ], cwd=ROOT, check=True)
    for file in files:
        shutil.copyfile(file, output / file.name)
    print(f"{exe} (WebView2 {SDK_VERSION}, x64)")


if __name__ == "__main__":
    build()

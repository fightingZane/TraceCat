"""Export one standalone lesson containing only the fictional circuit."""
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from library import webpage


if __name__ == "__main__":
    destination = Path(os.environ.get("PCB_LEARN_OPEN_DIST", ROOT / "dist")) / "离线讲义"
    destination.mkdir(parents=True, exist_ok=True)
    path = destination / "demo.html"
    path.write_bytes(webpage("demo", offline=True, standalone=True))
    print(path)

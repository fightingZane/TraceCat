"""Package the public TraceCat logo for the web view and Windows launcher."""
from pathlib import Path

from PIL import Image


def draw():
    root = Path(__file__).resolve().parents[1]
    with Image.open(root / "artwork/tracecat.png") as source:
        icon = source.convert("RGBA")
    icon.resize((128, 128), Image.Resampling.LANCZOS).save(root / "assets/icon.png")
    icon.save(root / "artwork/tracecat.ico",
              sizes=[(n, n) for n in (16, 20, 24, 32, 40, 48, 64, 96, 128, 256)])


if __name__ == "__main__":
    draw()

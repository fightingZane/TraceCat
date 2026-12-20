"""Draw the demo's circuit icon from simple primitives at all Windows icon sizes."""
from pathlib import Path

from PIL import Image, ImageDraw


def draw():
    root = Path(__file__).resolve().parents[1]
    ink = "#093D42"
    mint = "#76F5CB"
    gold = "#FFCA60"
    icon = Image.new("RGBA", (512, 512))
    pen = ImageDraw.Draw(icon)
    pen.rounded_rectangle((8, 8, 504, 504), radius=108, fill=ink)
    for route in ([(124, 132), (215, 132), (297, 214), (388, 214)],
                  [(124, 298), (215, 298), (297, 380), (388, 380)]):
        pen.line(route, fill=mint, width=34, joint="curve")
        for x, y in (route[0], route[-1]):
            pen.ellipse((x-49, y-49, x+49, y+49), fill=gold)
            pen.ellipse((x-18, y-18, x+18, y+18), fill=ink)
    (root / "artwork").mkdir(exist_ok=True)
    icon.resize((128, 128), Image.Resampling.LANCZOS).save(root / "assets/icon.png")
    icon.save(root / "artwork/pcb-learn.ico",
              sizes=[(n, n) for n in (16, 20, 24, 32, 40, 48, 64, 96, 128, 256)])


if __name__ == "__main__":
    draw()

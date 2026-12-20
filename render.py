"""Bounded, uniformly scaled PCB and schematic previews for coordinate overlays."""

from collections import Counter
from functools import lru_cache
from math import ceil, isfinite, sqrt
from time import monotonic

from PIL import Image, ImageDraw, ImageFont

import pro


@lru_cache(maxsize=64)
def _font(size, bold):
    for name in ("msyhbd.ttc" if bold else "msyh.ttc", "simhei.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


class Canvas:
    def __init__(self, points, pad, scale, color):
        if not points or any(not isfinite(v) or abs(v) > 1e7 for p in points for v in p):
            raise ValueError("没有可显示的范围")
        xs, ys = zip(*points)
        x0, y0 = min(xs)-pad[0], min(ys)-pad[1]
        w, h = max(xs)+pad[2]-x0, max(ys)+pad[3]-y0
        self.s = min(scale, 4300 / max(w, h), sqrt(12_000_000 / (w*h)))
        self.align = [-self.s*x0, -self.s*y0, self.s]
        self.image = Image.new("RGB", (ceil(w*self.s), ceil(h*self.s)), color)
        self.draw = ImageDraw.Draw(self.image)

    def pixel(self, pt):
        x, y = round(self.align[0]+pt[0]*self.s), round(self.align[1]+pt[1]*self.s)
        if abs(x) > 100000 or abs(y) > 100000:
            raise ValueError("图形范围异常")
        return x, y

    def line(self, pts, color="#15354a", width=.75):
        if len(pts) > 1:
            self.draw.line([self.pixel(p) for p in pts], fill=color, width=max(1, min(60, round(width*self.s))),
                           joint="curve")

    def dot(self, pt, radius, color, fill=True):
        x, y = self.pixel(pt)
        r = min(2000, abs(radius*self.s))
        self.draw.ellipse((x-r, y-r, x+r, y+r), outline=color, fill=color if fill else None,
                          width=max(1, round(self.s*.6) if not fill else 1))

    def label(self, pt, value, color, size, anchor="lm", bold=False, bg=None):
        if not value:
            return
        text = str(value)[:42].replace("\n", " ").replace("\r", " ")
        f = _font(min(54, max(8, round(self.s * size))), bold)
        xy = self.pixel(pt)
        self.draw.text(xy, text, fill=color, font=f, anchor=anchor, stroke_width=2 if bg else 0, stroke_fill=bg)


def _symbol(canvas, c, sym, ref):
    pinattrs = pro.attrs(sym)

    def xy(x, y):
        return pro.point(c["x"], c["y"], -(c.get("rotation") or 0), -x if c.get("isMirror") else x, y)

    for kind in ("RECT", "POLY", "ARC", "CIRCLE"):
        for obj in sym.get(kind, {}).values():
            if not pro.in_part(sym, c, obj):
                continue
            if kind == "RECT":
                x, y, u, v = (obj[k] for k in ("dotX1", "dotY1", "dotX2", "dotY2"))
                canvas.line([xy(x,y), xy(x,v), xy(u,v), xy(u,y), xy(x,y)])
            elif kind == "POLY":
                canvas.line([xy(p["x"], p["y"]) for p in obj["points"]])
            elif kind == "CIRCLE":
                canvas.dot(xy(obj["centerX"], obj["centerY"]), obj["radius"], "#15354a", False)
            else:
                x, y, mx, my, u, v = (obj[k] for k in ("startX", "startY", "referX", "referY", "endX", "endY"))
                qx, qy = 2*mx-(x+u)/2, 2*my-(y+v)/2
                canvas.line([xy(x*(1-t)**2+2*t*(1-t)*qx+u*t*t, y*(1-t)**2+2*t*(1-t)*qy+v*t*t)
                             for t in (i/12 for i in range(13))])
    for key, pin in sym.get("PIN", {}).items():
        if not pro.in_part(sym, c, pin):
            continue
        length = pin.get("length") or 0
        x, y = xy(pin["x"], pin["y"])
        u, v = xy(*pro.point(pin["x"], pin["y"], -(pin.get("rotation") or 0), length, 0))
        if length:
            canvas.line([(x,y), (u,v)], "#b64125")
        if not length or not ref or len(sym["PIN"]) <= 2:
            continue
        num, name = pinattrs[key].get("Pin Number"), pinattrs[key].get("Pin Name")
        if abs(u-x) > abs(v-y):
            canvas.label(((x+u)/2, y-2.5), num, "#b64125", 4.3, "mm", bg="#fffdf7")
            if name and name != num:
                canvas.label((u+(2 if u>x else -2), v), name, "#15354a", 4.15, "lm" if u>x else "rm")
        else:
            canvas.label((x+1, (y+v)/2), num, "#b64125", 4.1, bg="#fffdf7")


def _sheet(docs, name, doc, data, deadline):
    attrs = pro.attrs(doc)
    wires = [((o["startX"], o["startY"]), (o["endX"], o["endY"]))
             for o in doc["LINE"].values() if o.get("lineGroup")]
    counts = Counter(p for segment in wires for p in segment)
    points = list(counts)
    for item in data["parts"].values():
        if item["page"] == name and item["sy"]:
            points.append(tuple(item["sy"]))
            for pin in item["pins"].values():
                if pin[2]:
                    points.append(tuple(pin[2]))
                    counts[tuple(pin[2])] += 1
    bg, wire = "#fffdf7", "#108269"
    canvas = Canvas(points, (68, 55, 95, 60), 4, bg)
    for a, b in wires:
        canvas.line([a,b], wire, .85)
    for key, c in doc["COMPONENT"].items():
        if monotonic() > deadline:
            raise TimeoutError()
        a = attrs[key]
        sym = docs.get(a.get("Symbol"), {})
        if a.get("Designator") or sym.get("PIN"):
            _symbol(canvas, c, sym, a.get("Designator"))
    for p, count in counts.items():
        if count >= 3:
            canvas.dot(p, 1.45, wire)
    visible = set()
    visible_nets = {o.get("parentId") for o in doc["ATTR"].values()
                    if o.get("valueVisible") and o.get("key") in ("Name", "Global Net Name")}
    for obj in doc["ATTR"].values():
        k = obj.get("key")
        # Some newer power symbols inherit visibility from the library.
        inherited = (k == "Global Net Name" and obj.get("valueVisible") is None
                     and obj.get("parentId") not in visible_nets)
        if k not in ("NET", "Name", "Global Net Name", "Designator") or not (obj.get("valueVisible") or inherited):
            continue
        text = str(obj.get("value") or "")
        x, y = obj.get("x"), obj.get("y")
        if x is None or y is None or not text:
            continue
        owner = obj.get("parentId")
        a = attrs[owner]
        if text.startswith("="):
            field = text.strip("={}")
            lib = pro.getmeta(docs.get(a.get("Device"), {})).get("attributes") or {}
            text = a.get(field) or lib.get(field)
        if k == "Designator":
            visible.add(owner)
            canvas.label((x, y-3), text, "#174585", 5.8, bold=True, bg=bg)
        elif k == "NET" or not a.get("Designator"):
            canvas.label((x, y-3), text, "#006956", 5.0, bold=True, bg=bg)
        else:
            canvas.label((x, y-2.5), text, "#3a566b", 4.8, bg=bg)
    for key, c in doc["COMPONENT"].items():
        if key not in visible and attrs[key].get("Designator"):
            canvas.label((c["x"], c["y"]-7), attrs[key]["Designator"], "#174585", 5.5, "mm", True, bg)
    return canvas


def _pcb(data, pcb, deadline):
    points, edges = [], []
    for p in data["parts"].values():
        points.append(p["xy"][:2])
        for info in p["pins"].values():
            if info[3]:
                points.append(info[3][:2])
    for poly in pcb["POLY"].values():
        edge = poly.get("path")
        if poly.get("layerId") != 11 or not edge or len(edge) < 5:
            continue
        if edge[0] == "R" and not edge[5]:
            a, b = pro.mm(edge[1],edge[2]), pro.mm(edge[1]+edge[3], edge[2]-edge[4])
            edges.append(("rect", a, b, (edge[6] or 0)*.0254))
        elif edge[2] == "L":
            a, b = pro.mm(*edge[:2]), pro.mm(*edge[3:5])
            edges.append(("line", a, b, 0))
        else:
            continue
        points.extend([a, b])
    for lines in data["traces"].values():
        for seg in lines:
            points.extend([seg[1:3], seg[3:5]])
    canvas = Canvas(points, (2.5, 2.5, 2.5, 2.5), 86, "#0c262f")
    for kind, a, b, radius in edges:
        if kind == "rect":
            canvas.draw.rounded_rectangle([canvas.pixel(a), canvas.pixel(b)], radius=round(radius*canvas.s),
                                          outline="#9eccb1", width=3, fill="#123841")
        else:
            canvas.line([a,b], "#9eccb1", .05)
    for lines in data["traces"].values():
        for layer, x, y, u, v, w in lines:
            canvas.line([(x,y), (u,v)], "#478882" if layer == 1 else "#476e9f", max(.028, w))
    for via in pcb["VIA"].values():
        xy = pro.mm(via["centerX"], via["centerY"])
        canvas.dot(xy, via["viaDiameter"]*.0127, "#6da69b")
        canvas.dot(xy, via["holeDiameter"]*.0127, "#0c262f")
    labels = []
    for key, p in data["parts"].items():
        if monotonic() > deadline:
            raise TimeoutError()
        pts = []
        for pin, (_, _, _, geom) in p["pins"].items():
            if not geom:
                continue
            x, y, w, h, hole = geom
            w, h = w or .2, h or .2
            pts.extend([(x-w/2, y-h/2), (x+w/2, y+h/2)])
            canvas.draw.rounded_rectangle([canvas.pixel(pts[-2]), canvas.pixel(pts[-1])],
                                          radius=min(60, round(min(w,h)*canvas.s*.18)),
                                          fill="#e1b471" if pin in ("1", "A1") else "#a5cfba")
            if hole:
                canvas.dot((x,y), min(w,h)*.19, "#0d2a30")
        if pts:
            xs, ys = zip(*pts)
            left, top, right, bottom = min(xs), min(ys), max(xs), max(ys)
            canvas.draw.rectangle([canvas.pixel((left-.08, top-.08)), canvas.pixel((right+.08, bottom+.08))],
                                  outline="#73978e")
            size = min(.82, max(.32, (right-left)/(len(key)*.68)))
        else:
            size = .5
        labels.append((p["xy"][:2], p["ref"].removeprefix("焊盘"), size))
    for pt, label, size in labels:
        canvas.label(pt, label, "#edfff7", size, "mm", True, "#0a2d35")
    return canvas


def previews(data, docs, pages, pcb, folder, deadline):
    names = ([data["pcb"]] if pcb else []) + list(pages)
    for i, name in enumerate(names):
        try:
            if monotonic() > deadline:
                raise TimeoutError()
            if name == data["pcb"]:
                canvas = _pcb(data, pcb, deadline)
            else:
                canvas = _sheet(docs, name, pages[name], data, deadline)
            path = folder / f"page{i}.png"
            canvas.image.save(path, compress_level=3)
            data["images"][name] = f"{folder.name}/{path.name}"
            data["align"][name] = canvas.align
            canvas.image.close()
        except (ArithmeticError, LookupError, TypeError, ValueError, OSError, AttributeError):
            data["limits"].append(f"「{name}」预览生成超时或图形不完整，仅显示可用的定位信息。")
    if data["images"]:
        data["limits"].append("预览按工程坐标重绘，省略部分文字、曲线、铺铜与丝印。核对细节请打开原工程。")

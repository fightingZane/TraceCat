"""Teach the drawing in its own page coordinates, independent of PCB assignments."""

from collections import defaultdict
from math import hypot, isfinite
import re
from statistics import median

from analyze import LESSONS, identify, ground, power, anonymous


def _valid(*values):
    return all(isinstance(v, (int, float)) and abs(v) < 1e10 and isfinite(v) for v in values)


def sheet_hints(pages):
    """Keep small diagram frames and captions when importing, never full annotation text."""
    hints = {}
    for page, doc in pages.items():
        frames, titles = [], []
        for rect in doc.get("RECT", {}).values():
            x, y, u, v = [rect.get(k) for k in ("dotX1", "dotY1", "dotX2", "dotY2")]
            if _valid(x, y, u, v) and x != u and y != v:
                frames.append([min(x,u), min(y,v), max(x,u), max(y,v)])
            if len(frames) >= 256:
                break
        for obj in doc.get("TEXT", {}).values():
            x, y, name = obj.get("x"), obj.get("y"), str(obj.get("value") or "").strip()
            if _valid(x, y) and re.fullmatch(r"[\w+\-· /&()（）.]{2,32}", name):
                titles.append([x, y, name])
            if len(titles) >= 256:
                break
        if frames or titles:
            hints[page] = {"frames": frames, "titles": titles}
    return hints


def _split(refs, coords, threshold, depth=0):
    """Cut through page whitespace. A dense group remains intact even on a busy sheet."""
    best = (threshold, None, 0)
    if len(refs) >= 2 and depth < 20:
        for axis in [1, 0]:
            order = sorted(refs, key=lambda r: coords[r][axis])
            for i, (a,b) in enumerate(zip(order, order[1:]), 1):
                gap = coords[b][axis] - coords[a][axis]
                if gap > best[0]:
                    best = gap, order, i
    _, order, idx = best
    if order:
        yield from _split(order[:idx], coords, threshold, depth+1)
        yield from _split(order[idx:], coords, threshold, depth+1)
    else:
        yield refs


def _kind(ref, part):
    pins = [str(a[1] or "").upper() for a in part["pins"].values()]
    kind = identify(ref, part, pins)
    return {"port": "io", "mos": "load", "button": "setup", "tvs": "buffer"}.get(kind, kind)


def _box(refs, coords, parts):
    points = [coords[r] for r in refs]
    for r in refs:
        points.extend(e[2][:2] for e in parts[r]["pins"].values() if e[2] and len(e[2]) >= 2 and _valid(*e[2][:2]))
    xs, ys = zip(*points)
    return min(xs), min(ys), max(xs), max(ys)


def _gap(x, y, box):
    left, top, right, bottom = box
    return hypot(max(left-x, 0, x-right), max(top-y, 0, y-bottom))


def _nearby(refs, coords, parts, scale):
    """Break dense unframed layouts into local circuits, without following power rails."""
    if len(refs) <= 4 or len(refs) > 1000:
        return [refs]
    kinds = {r: _kind(r, parts[r]) for r in refs}
    anchors = [r for r in refs if kinds[r] in LESSONS and
               kinds[r] not in {"buffer", "led", "mount", "pad", "unknown"}]
    if len(anchors) < 2:
        return [refs]
    # Bound the nearest-neighbour search. The electrical signal only refines a
    # geometric match. Identical labels on distant drawings cannot join them.
    signals, groups = {}, {}
    radius = scale * 7
    for r in refs:
        signals[r] = {e[0] for e in parts[r]["pins"].values() if e[0] and e[2]
                      and not ground(e[0]) and not power(e[0])}
    for anchor in anchors:
        x, y = coords[anchor]
        # A socket drawn next to a chip can be part of its local circuit.
        near = next((a for a in groups if hypot(coords[a][0]-x, coords[a][1]-y) < scale*2.5
                     and signals[a] & signals[anchor]), None)
        if near:
            groups[near].append(anchor)
        else:
            groups[anchor] = [anchor]
    bounds = {a: _box(group, coords, parts) for a, group in groups.items()}
    assigned = {r for group in groups.values() for r in group}
    other = []
    for r in refs:
        if r in assigned:
            continue
        x, y = coords[r]
        best, score = None, radius
        for a, box in bounds.items():
            d = _gap(x, y, box)
            if d >= radius:
                continue
            if signals[r] & signals[a]:
                d *= .35
            if d < score:
                score, best = d, a
        if best is None:
            other.append(r)
        else:
            groups[best].append(r)
    return list(groups.values()) + (list(_split(other, coords, scale*3)) if other else [])


def _groups(coords, hints, scale, parts):
    remaining = dict(coords)
    titles = list(hints.get("titles", []))
    for x,y,u,v in sorted(hints.get("frames", []), key=lambda b:(b[2]-b[0])*(b[3]-b[1])):
        refs = [r for r,(cx,cy) in remaining.items() if x <= cx <= u and y <= cy <= v]
        if not refs:
            continue
        labels = [t for t in titles if x <= t[0] <= u and y <= t[1] <= v]
        label = min(labels, key=lambda t:(not t[2].endswith(("电路", "接口", "模块")), len(t[2]))) if labels else None
        for r in refs:
            del remaining[r]
        for t in labels:
            titles.remove(t)
        yield refs, label[2] if label else "", "原图分框 · 用途推断"
    if remaining:
        groups = [group for refs in _split(list(remaining), coords, scale*3.75)
                  for group in _nearby(refs, coords, parts, scale)]
        boxes = [_box(group, coords, parts) for group in groups]
        main_kinds = [_kind(group[0], parts[group[0]]) for group in groups]
        labels = {}
        for x,y,label in titles:
            if not (re.search("[\u4e00-\u9fff]", label) or re.fullmatch(r"[a-zA-Z][\w-]{1,15}", label)):
                continue
            # Legend text often sits below a block or between rows. Avoid
            # assigning a caption to an unrelated chip in a neighbouring row.
            target = next((kinds for regex,kinds in (
                (r"降压|稳压|电源", {"buck","ldo","switching","supply"}),
                (r"晶振", {"clock"}), (r"TF卡|SD卡", {"sd"}),
                (r"BOOT|按键", {"setup"}), (r"OV\d{4}", {"io","camera"}),
                (r"IP53\d\d", {"bank"}),
            ) if re.search(regex, label, re.I)), None)
            distance, idx = min(((_gap(x, y, b), i) for i,b in enumerate(boxes)
                                 if not target or main_kinds[i] in target),
                                default=(float("inf"), None))
            if distance < scale*4 and (idx not in labels or distance < labels[idx][0]):
                labels[idx] = (distance, label)
        counts = defaultdict(int)
        for i, refs in enumerate(groups):
            if i in labels:
                caption = labels[i][1]
                counts[caption] += 1
                number = counts[caption]
                yield refs, caption if number == 1 else f"{caption} · {number}", "邻近图注 · 范围推断"
            else:
                yield refs, "", "按图纸位置推断"


def _summary(parts, refs, source, title="", purpose="", how="", check="", nets=""):
    pins = defaultdict(list)
    kinds = {}
    for r in refs:
        part = parts[r]
        entries = part["pins"]
        kinds[r] = _kind(r, part)
        for k, entry in entries.items():
            if entry[0] and entry[2]:
                pins[entry[0]].append(f"{r}.{k}")
    lines = sorted(pins, key=lambda n:(ground(n), len(pins[n])<2, power(n), anonymous(n), -len(pins[n])))
    hot = [n for n in nets.split() if n in pins] or [n for n in lines if not ground(n)][:6] or lines[:1]
    focus = max(refs, key=lambda r:(kinds[r] in LESSONS, kinds[r] not in {"pad", "buffer", "led", "io"}, len(parts[r]["pins"])))
    category = kinds[focus]
    if category == "cap" and any(ground(n) for n in pins) and any(power(n) for n in pins):
        category = "buffer"
    name, task, detail = LESSONS.get(category, LESSONS["unknown"])
    if not purpose:
        refs = [focus] + [r for r in refs if r != focus]
        if not pins:
            purpose = "能看到图中的符号位置，未找到可确认的连线。"
            how = "画在一起只说明它们在图上靠近。请打开原图核实有没有连线或同名标记。"
        elif category not in LESSONS:
            name = "局部连接"
            purpose = f"先从 {focus} 看起，核对 {hot[0]} 上有哪些引脚。"
    if not check:
        if hot:
            a, *others = pins[hot[0]]
            check = f"点 {a}，沿 {hot[0]} " + (f"找到 {others[0]}。" if others else "查看同名连接。")
        else:
            check = f"点 {focus} 查看符号和型号，回到原图核对是否有遗漏的引脚。"
    return dict(title=title or f"{focus} · {name}", parts=refs, nets=hot,
                purpose=purpose or f"{focus} 可能用于{task}。", how=how or detail,
                check=check, source=source)


def build_regions(data):
    """Return one ordered list per sheet. Only drawn symbols or pin positions are eligible."""
    parts, meta = data["parts"], data.get("meta", {})
    curated = data.get("regionNotes", {}) if meta.get("curated") else {}
    coords = {p:{} for p in data.get("sheets", [])}
    sizes = defaultdict(list)
    for r, part in parts.items():
        page = part.get("page")
        if page not in coords:
            continue
        pts = [e[2][:2] for e in part["pins"].values() if e[2] and len(e[2]) >= 2 and _valid(*e[2][:2])]
        xy = part.get("sy")
        if xy and len(xy) >= 2 and _valid(*xy[:2]):
            coords[page][r] = xy[:2]
        elif pts:
            coords[page][r] = [median(row) for row in zip(*pts)]
        if len(pts) == 2:
            d = hypot(pts[0][0]-pts[1][0], pts[0][1]-pts[1][1])
            if d > 0:
                sizes[page].append(d)
    result = {}
    for page, points in coords.items():
        out = result[page] = []
        for title, keys, nets, purpose, how, check in curated.get(page, []):
            refs = [r for r in keys.split() if points.pop(r, None) is not None]
            if refs:
                out.append(_summary(parts, refs, "按图纸分区整理", title, purpose, how, check, nets))
        scale = median(sizes[page]) if len(sizes[page]) >= 3 else 20
        hints = data.get("sheetHints", {}).get(page, {})
        groups = sorted(_groups(points, hints, min(40,max(16,scale)), parts),
                        key=lambda g:min((points[r][1],points[r][0]) for r in g[0]))
        for refs, title, source in groups:
            out.append(_summary(parts, refs, source, title))
    return result

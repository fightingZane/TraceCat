"""Read closed EasyEDA board outlines and via positions for the SVG viewer."""

from collections import defaultdict
from itertools import islice
import json
from math import atan2, cos, hypot, isfinite, pi, radians, sin, tan, tau


MAX_TOKENS = 65536
MAX_EDGES = 8192
MAX_VIAS = 12000
MAX_FILL_TOKENS = 350000
BAD_DATA = (ArithmeticError, AttributeError, LookupError, TypeError, ValueError)


def _number(value):
    if type(value) not in (float, int) or not isfinite(value) or abs(value) > 1_000_000:
        raise ValueError("Invalid coordinate")
    return value


def _mm(x, y):
    # Match pro.mm exactly, including the vertical reflection and precision.
    return round(_number(x) * .0254, 4), round(-_number(y) * .0254, 4)


def _segments(path, project=_mm):
    """Return (start, end, angle in SVG coordinates) triples for a complete record."""
    if path[0] == "R":
        if len(path) not in (6, 7) or _number(path[5]) != 0:
            raise ValueError("Unsupported rectangle")
        x, y, w, h = map(_number, path[1:5])
        radius = _number(path[6]) if len(path) == 7 else 0
        if min(w, h) <= 0 or not 0 <= 2 * radius <= min(w, h) + .0001:
            raise ValueError("Invalid rectangle")
        a, b = _mm(x, y)
        c, d = _mm(x + w, y - h)
        r = min(round(radius * .0254, 4), (c - a) / 2, (d - b) / 2)
        # A rounded rectangle alternates four lines with four quarter circles.
        pts = [(a+r,b), (c-r,b), (c,b+r), (c,d-r), (c-r,d), (a+r,d), (a,d-r), (a,b+r)]
        pts = [(round(px, 5), round(py, 5)) for px, py in pts]
        return [(p, q, 90 if i % 2 else 0) for i, (p, q) in
                enumerate(zip(pts, pts[1:] + pts[:1])) if p != q]
    if path[0] == "CIRCLE":
        x, y, r = map(_number, path[1:])
        if r <= 0:
            raise ValueError("Invalid circle")
        left, right = _mm(x-r, y), _mm(x+r, y)
        return [(left, right, 180), (right, left, 180)]

    last = project(*path[:2])
    edges = []
    i = 2
    while i < len(path):
        op = path[i]
        i += 1
        if op not in ("L", "ARC"):
            raise ValueError("Unknown edge type")
        # L may introduce a whole polyline with several consecutive x,y pairs.
        while True:
            angle = 0
            if op == "ARC":
                angle = -_number(path[i])
                if not .001 <= abs(angle) <= 359.999:
                    raise ValueError("Invalid arc")
                i += 1
            point = project(path[i], path[i+1])
            i += 2
            if point != last:
                edges.append((last, point, angle))
            elif angle:
                raise ValueError("Zero length arc")
            last = point
            if op == "ARC" or i == len(path) or isinstance(path[i], str):
                break
    return edges


def _rings(edges):
    """Keep only unambiguous closed loops. Never bridge gaps by adding a chord."""
    incident = defaultdict(list)
    for i, (a, b, _) in enumerate(edges):
        incident[a].append(i)
        incident[b].append(i)
    used = set()
    for first, (start, _, _) in enumerate(edges):
        if first in used:
            continue
        ring = []
        point, i = start, first
        while i not in used and len(incident[point]) == 2:
            used.add(i)
            a, b, angle = edges[i]
            if point == b:
                a, b, angle = b, a, -angle
            ring.append((a, b, angle))
            point = b
            if point == start:
                yield ring
                break
            if len(incident[point]) != 2:
                break
            x, y = incident[point]
            i = y if x == i else x


def _arc(a, b, angle):
    """Endpoint arc with exact extrema at any cardinal directions it crosses."""
    theta = radians(angle)
    dx, dy = b[0] - a[0], b[1] - a[1]
    radius = hypot(dx, dy) / (2 * abs(sin(theta / 2)))
    if not 0 < radius < 1_000_000:
        raise ValueError("Invalid radius")
    shift = .5 / tan(theta / 2)
    cx = (a[0] + b[0]) / 2 - dy * shift
    cy = (a[1] + b[1]) / 2 + dx * shift
    start = atan2(a[1] - cy, a[0] - cx)
    extrema = []
    for t in (0, pi/2, pi, 3*pi/2):
        distance = (t - start if theta > 0 else start - t) % tau
        if distance < abs(theta):
            extrema.append((cx + radius*cos(t), cy + radius*sin(t)))
    area2 = radius**2 * (theta - sin(theta))
    r = round(radius, 7)
    return f"A{r} {r} 0 {int(abs(angle)>180)} {int(angle>0)}", extrema, area2


def _draw(ring):
    first = ring[0][0]
    commands = [f"M{first[0]} {first[1]}"]
    points, area2 = [], 0
    for a, b, angle in ring:
        area2 += a[0]*b[1] - b[0]*a[1]
        points.append(b)
        op = "L"
        if angle:
            op, extra, correction = _arc(a, b, angle)
            points.extend(extra)
            area2 += correction
        commands.append(f"{op} {b[0]} {b[1]}")
    if abs(area2) < .00001:
        raise ValueError("Degenerate outline")
    return " ".join(commands) + " Z", points


def _geometry(pcb):
    edges = []
    tokens = 0
    for i, poly in enumerate(pcb.get("POLY", {}).values()):
        if i >= MAX_TOKENS:
            return "", None
        if not isinstance(poly, dict) or poly.get("layerId") != 11:
            continue
        path = poly.get("path")
        if not isinstance(path, list) or not path:
            continue
        tokens += len(path)
        if tokens > MAX_TOKENS:
            return "", None
        try:
            edges.extend(_segments(path))
        except BAD_DATA:
            continue
        if len(edges) > MAX_EDGES:
            return "", None
    paths, points = [], []
    for ring in _rings(edges):
        try:
            path, pts = _draw(ring)
        except BAD_DATA:
            continue
        paths.append(path)
        points.extend(pts)
    if not paths:
        return "", None
    xs, ys = zip(*points)
    return " ".join(paths), [round(v, 4) for v in (min(xs), min(ys), max(xs), max(ys))]


def _filled_mm(x, y):
    # Cached pour results use 10 mil per unit in both supported record formats.
    return round(_number(x) * .254, 6), round(-_number(y) * .254, 6)


def _copper(pcb):
    """POUR only identifies the net and layer. Geometry must come from POURED."""
    groups = defaultdict(list)
    metadata = pcb.get("POUR", {})
    budget = MAX_FILL_TOKENS
    for rid, record in islice(pcb.get("POURED", {}).items(), 8192):
        try:
            parent = record.get("parentId")
            if parent is None:
                # epro2 serializes the reference as a two-element JSON key.
                if not isinstance(rid, str) or len(rid) > 1024:
                    continue
                kind, parent = json.loads(rid)
                if kind != "POURED":
                    continue
            pour = metadata[parent]
            net, layer = pour["netName"], pour["layerId"]
            if not isinstance(net, str) or not net or type(layer) != int or layer not in (1, 2, *range(15, 47)):
                continue
            for shape in record["pourFill"]:
                budget -= 1
                if budget < 0:
                    return dict(groups)
                # Hatched strokes are open and cannot be treated as filled contours.
                if shape.get("fill") is not True or shape.get("strokeWidth"):
                    continue
                paths = []
                for path in shape["path"]:
                    budget -= len(path) + 1
                    if budget < 0:
                        return dict(groups)
                    if not isinstance(path, list) or not path or isinstance(path[0], str):
                        raise ValueError("Unknown copper path")
                    if (len(path) >= 5 and abs(_number(path[0]) - _number(path[-2])) < 1e-8
                            and abs(_number(path[1]) - _number(path[-1])) < 1e-8):
                        path = path[:-2] + path[:2]
                    ring = _segments(path, _filled_mm)
                    if not ring or ring[0][0] != ring[-1][1]:
                        raise ValueError("Unclosed copper path")
                    paths.append(_draw(ring)[0])
                # One compound even-odd path per fill. Never drop a single hole.
                if paths:
                    groups[net].append([layer, " ".join(paths)])
        except BAD_DATA:
            continue
    return dict(groups)


def extract(pcb):
    """Invalid optional artwork must not prevent a board's electrical import."""
    result = {"path": "", "bounds": None, "vias": [], "netVias": {}, "pours": {}}
    if not isinstance(pcb, dict):
        return result
    vias = pcb.get("VIA")
    if isinstance(vias, dict):
        for via in islice(vias.values(), MAX_VIAS):
            try:
                x, y = _mm(via["centerX"], via["centerY"])
                outer = round(_number(via["viaDiameter"]) * .0254, 4)
                bore = round(_number(via["holeDiameter"]) * .0254, 4)
                if 0 < bore < outer:
                    item = [x, y, outer, bore]
                    result["vias"].append(item)
                    net = via.get("netName")
                    if isinstance(net, str) and net:
                        result["netVias"].setdefault(net, []).append(item)
            except BAD_DATA:
                continue
    try:
        result["path"], result["bounds"] = _geometry(pcb)
        result["pours"] = _copper(pcb)
    except BAD_DATA:
        pass
    return result

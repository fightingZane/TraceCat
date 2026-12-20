'''Read EasyEDA Pro records and correlate schematic nets with board pads.'''
from collections import Counter, defaultdict

import json
import math
import re



def natural(s):
    return [int(x) if x.isdigit() else x for x in re.split(r'([0-9]+)', str(s))]


def getmeta(doc):
    return next(iter(doc.get('META', {}).values()), {})


def title(doc):
    return getmeta(doc).get('title') or ''


def attrs(doc):
    result = defaultdict(dict)
    for item in doc.get('ATTR', {}).values():
        result[item.get('parentId')][item.get('key')] = item.get('value')
    return result


def load(z):
    files = [i for i in z.infolist() if i.filename.lower().endswith('.epru')]
    if len(files) != 1 or files[0].file_size > 512 * 1024**2:
        raise ValueError('需要一个可读的 .epru 文件，且大小不超过 512 MB。请检查工程版本或分开导出。')
    docs, kind = {}, {}
    doc = None
    with z.open(files[0]) as stream:
        for num, raw in enumerate(stream, 1):
            if not raw.strip():
                continue
            try:
                a, b = raw.decode('utf-8-sig').rstrip('\r\n').split('||', 1)
                head = json.loads(a)
                body = json.loads(b.removesuffix('|') or 'null')
                t, rid = head['type'], head.get('id', '_')
                if t == 'DOCHEAD':
                    uid = body['uuid']
                    kind[uid] = body['docType']
                    doc = docs[uid] = defaultdict(dict)
                if doc is None or t not in {'META','ATTR','COMPONENT','PART','WIRE','PAD_NET','PIN','PAD','LINE','VIA','POLY','CIRCLE','RECT','ARC','TEXT','POUR','POURED'}:
                    continue
                if body is None:
                    doc[t].pop(rid, None)
                else:
                    doc[t][rid] = body
            except (ValueError, KeyError, TypeError) as err:
                raise ValueError(f'第 {num} 行记录格式未识别，请另存为可读版本或导出原图。') from err
    # Cached segments of deleted wires may survive in the record stream.
    # If the page has a WIRE table, only its surviving groups are electrical.
    for uid, doc in docs.items():
        if kind[uid] == "SCH_PAGE" and "WIRE" in doc:
            wires = doc["WIRE"]
            doc["LINE"] = {k: v for k, v in doc["LINE"].items() if v.get("lineGroup") in wires}
    return docs, kind


def empty(path):
    return dict(source=path.name, board=path.stem, pcb='', sheets=[], parts={}, ends={},
                aliases={}, traces={}, sl={}, images={}, limits=[], audit={})


def marked_value(*records):
    for record in records:
        value = record.get('Value')
        if value and not str(value).startswith('='):
            return str(value)
        name = str(record.get('Name') or '').strip()
        if re.fullmatch(r'(?i)(?:[0-9]+(?:[.,][0-9]+)?|[.][0-9]+)\s*(?:[fpnuµμmkgr]|meg)?(?:[0-9]+)?\s*(?:ohms?|Ω|Ω|F|H|hz|V|A)?', name):
            return name
    return ''


def drilled(o):
    hole = o.get('hole')
    if not isinstance(hole, dict):
        return False
    return (hole.get('width') or 0) > 0 or (hole.get('height') or 0) > 0


def point(x, y, angle, u, v):
    a = math.radians(angle or 0)
    return (x + u * math.cos(a) - v * math.sin(a), y + u * math.sin(a) + v * math.cos(a))


def mm(x, y):
    return [round(x * .0254, 4), round(-y * .0254, 4)]


def read_sheets(docs, pages):
    parent, symbols, lines = {}, [], []

    def root(v):
        parent.setdefault(v, v)
        while v != parent[v]:
            parent[v] = parent[parent[v]]
            v = parent[v]
        return v

    def join(x, y):
        parent[root(x)] = root(y)

    def flag(pt, label):
        if label and not str(label).startswith('='):
            join(pt, (None, str(label)))

    sym_cache = {}
    for name, doc in pages.items():
        sa = attrs(doc)

        def xy(x, y):
            return (name, round(x, 3), round(y, 3))

        for obj in doc['LINE'].values():
            if not obj.get('lineGroup'):
                continue
            a, b = xy(obj['startX'], obj['startY']), xy(obj['endX'], obj['endY'])
            join(a, b)
            flag(a, sa[obj['lineGroup']].get('NET'))
            lines.append((a, b))
        for i, c in doc['COMPONENT'].items():
            a = {**(c.get('attrs') or {}), **sa[i]}
            sym_id = a.get('Symbol')
            sym = docs.get(sym_id, {})
            if sym_id not in sym_cache:
                sym_cache[sym_id] = attrs(sym)
            pin_attrs = sym_cache[sym_id]
            dev = getmeta(docs.get(a.get('Device'), {})).get('attributes') or {}
            loc = xy(c['x'], c['y'])
            pins, pts = defaultdict(list), []
            for k, v in sym.get('PIN', {}).items():
                if not in_part(sym, c, v):
                    continue
                u = -v['x'] if c.get('isMirror') else v['x']
                pt = xy(*point(c['x'], c['y'], -(c.get('rotation') or 0), u, v['y']))
                pts.append(pt)
                if a.get('Designator'):
                    n = str(pin_attrs[k].get('Pin Number', ''))
                    pins[n].append((pt, pin_attrs[k].get('Pin Name') or ''))
                elif title(sym) != 'Short-Symbol':
                    flag(pt, a.get('Global Net Name') or a.get('Name') or dev.get('Global Net Name'))
            if title(sym) == 'Short-Symbol' and len(pts) == 2:
                join(*pts)
            if a.get('Designator'):
                symbols.append((a, loc, pins, i))
    labels = defaultdict(set)
    for k in list(parent):
        if k[0] is None:
            labels[root(k)].add(k[1])
    return symbols, lines, labels, root




def in_part(sym, component, row):
    return (len(sym.get("PART", {})) <= 1 or not row.get("partId")
            or component.get("partId") == row["partId"])


def unique(name, used, suffix=" · "):
    if name not in used:
        return name
    j = 2
    while f"{name}{suffix}{j}" in used:
        j += 1
    return f"{name}{suffix}{j}"


def part(docs, b, ref, symbol=None, xy=None):
    a, loc = symbol[:2] if symbol else ({}, None)
    dev = getmeta(docs.get(b.get("Device") or a.get("Device"), {}))
    lib = dev.get("attributes") or {}
    fp = docs.get(b.get("Footprint") or a.get("Footprint") or lib.get("Footprint"), {})
    model = (a.get("Manufacturer Part") or b.get("Manufacturer Part")
             or lib.get("Manufacturer Part") or dev.get("title") or "")
    value = marked_value(a, b, lib)
    name = str(a.get("Name") or "")
    if name and not name.startswith("=") and not marked_value({"Name": name}) and not lib.get("Manufacturer Part"):
        model = name
    return dict(ref=ref, uid=b.get("Unique ID") or "", page=loc[0] if loc else "",
                sy=list(loc[1:]) if loc else None, xy=xy, value=str(value), model=str(model),
                lib=str(lib.get("Value") or ""), fp=title(fp), pins={}), fp.get("PAD", {})


def schematic(data, docs, pages):
    symbols, lines, labels, root = read_sheets(docs, pages)
    parts, ends = data["parts"], data["ends"]
    groups = defaultdict(list)
    counts = Counter(str(a["Designator"]) for a, *_ in symbols)
    for symbol in symbols:
        a, loc, pins, i = symbol
        r = str(a["Designator"])
        key = unique(r if counts[r] == 1 else f"{r}@{a.get('Unique ID') or i}", parts)
        p, _ = part(docs, a, r, symbol)
        parts[key] = p
        for n, pinlist in pins.items():
            for pt, label in pinlist:
                k = unique(n or "未编号", p["pins"], "~")
                p["pins"][k] = ["", label, list(pt[1:]), None]
                groups[root(pt)].append([key, k])
    nets, generated, conflicts = {}, 0, 0
    occupied = {n for ns in labels.values() for n in ns}
    for g, pairs in groups.items():
        if len(labels[g]) > 1:
            conflicts += 1
        if len(labels[g]) == 1:
            name = next(iter(labels[g]))
        elif len(pairs) >= 2:
            generated += 1
            name = unique(f"图线{generated}", occupied)
            occupied.add(name)
        else:
            continue
        nets[g] = name
        ends[name] = pairs
        for key, pin in pairs:
            parts[key]["pins"][pin][0] = name
    link(data, lines, nets, root)
    data["limits"].append("本页没有可可靠匹配的 PCB。连接按原理图端点和网络标签推导，图线编号是临时名称。")
    if conflicts:
        data["limits"].append(f"{conflicts} 组连线同时存在多个名称，未以其中任何一个名称标记。")
    data["audit"].update(symbols=len(symbols), orphanPads=0, linkedNets=len(nets))


def link(data, lines, good, root):
    for a, b in lines:
        n = good.get(root(a))
        if n and a != b:
            data["sl"].setdefault(n, {}).setdefault(a[0], []).append([*a[1:], *b[1:]])


def components(pcb):
    pa = attrs(pcb)
    return {i: {**(c.get("attrs") or {}), **pa[i]} for i, c in pcb["COMPONENT"].items()}


def match(components, symbols):
    """Only use an unambiguous reference, agreeing UID and device where present."""
    byref = defaultdict(list)
    for symbol in symbols:
        byref[symbol[0]["Designator"]].append(symbol)
    counts = Counter(b.get("Designator") for b in components.values())
    ids = Counter((b.get("Designator"), b.get("Unique ID")) for b in components.values())
    found = {}
    for i, b in components.items():
        ref, uid = b.get("Designator"), b.get("Unique ID")
        if not ref or ids[(ref, uid)] > 1:
            continue
        candidates = []
        for symbol in byref[ref]:
            a = symbol[0]
            if uid and a.get("Unique ID"):
                if uid != a["Unique ID"]:
                    continue
            elif counts[ref] > 1:
                continue
            if a.get("Device") and b.get("Device") and a["Device"] != b["Device"]:
                continue
            candidates.append(symbol)
        if len(candidates) == 1:
            found[i] = candidates[0]
    return found


def geometry(c, obj):
    if not obj or c.get("layerId") not in (1, 2) or "centerX" not in obj or "centerY" not in obj:
        return None
    x, y = point(c["x"], c["y"], c.get("angle"), obj["centerX"],
                 obj["centerY"] * (-1 if c["layerId"] == 2 else 1))
    spec = obj.get("defaultPad") or {}
    w, h = spec.get("width") or 0, spec.get("height") or 0
    if ((c.get("angle") or 0) + (obj.get("padAngle") or 0)) % 180 == 90:
        w, h = h, w
    return mm(x, y) + [round(w*.0254, 4), round(h*.0254, 4), drilled(obj)]


def board(data, docs, pages, pcb):
    symbols, lines, labels, root = read_sheets(docs, pages)
    parts, ends = data["parts"], data["ends"]
    cc = components(pcb)
    found = match(cc, symbols)
    counts = Counter(a.get("Designator") for a in cc.values())
    groups, reverse, pads = defaultdict(set), defaultdict(set), defaultdict(list)
    ignored = orphans = 0
    for key, val in pcb["PAD_NET"].items():
        cid, pn, pad_id = key if isinstance(key, tuple) else json.loads(key)[1:4]
        net = str(val.get("padNet") or "")
        if cid not in cc:
            orphans += 1
        elif not pn and not net:
            ignored += 1
        else:
            pads[cid].append((str(pn or ""), pad_id, net))
    for i, b in cc.items():
        c = pcb["COMPONENT"][i]
        r = str(b.get("Designator") or f"#{i}")
        key = unique(r if counts[r] <= 1 else f"{r}@{b.get('Unique ID') or i}", parts)
        coords = mm(c["x"], c["y"]) + [c.get("layerId")]
        p, fpads = part(docs, b, r, found.get(i), coords)
        parts[key] = p
        pins = found[i][2] if i in found else {}
        for n, pad_id, net in sorted(pads[i], key=lambda item: natural(item[0])):
            pin = unique(n or "未编号", p["pins"], "~")
            obj = fpads.get(pad_id)
            if not obj or str(obj.get("num")) != n:
                matching = [v for v in fpads.values() if str(v.get("num")) == n]
                obj = matching[0] if len(matching) == 1 else None
            geom = geometry(c, obj)
            pt, label = pins[n][0] if len(pins.get(n, [])) == 1 else (None, "")
            p["pins"][pin] = [net, label if label != n else "", list(pt[1:]) if pt else None, geom]
            if net:
                ends.setdefault(net, []).append([key, pin])
                if pt:
                    g = root(pt)
                    groups[g].add(net)
                    reverse[net].add(g)
    for i, obj in pcb["PAD"].items():
        key = unique(f"焊盘{i}", parts)
        n, net = str(obj.get("num") or "未编号"), str(obj.get("netName") or "")
        geom = geometry(dict(x=0, y=0, layerId=1), obj)
        if geom:
            parts[key] = dict(ref=key, uid=i, page="", xy=geom[:2]+[obj.get("layerId")], sy=None,
                              value="", model="独立焊盘", lib="", fp="单个焊盘", pins={n:[net, "", None, geom]})
            if net:
                ends.setdefault(net, []).append([key, n])
    good = {g: next(iter(ns)) for g, ns in groups.items()
            if len(ns) == 1 and len(reverse[next(iter(ns))]) == 1}
    for g, n in good.items():
        data["aliases"][n] = sorted(labels[g] - {n} - set(ends), key=natural)
    link(data, lines, good, root)
    for line in pcb["LINE"].values():
        n = line.get("netName")
        if n and n in ends:
            data["traces"].setdefault(n, []).append([line.get("layerId"), *mm(line["startX"], line["startY"]),
                                                     *mm(line["endX"], line["endY"]), round((line.get("width") or 0)*.0254, 4)])
    data["audit"].update(symbols=len(symbols), orphanPads=orphans, ignoredPads=ignored, linkedNets=len(good))
    limits = data["limits"]
    if ignored:
        limits.append(f"{ignored} 条无脚号也无线名的记录未计入电气引脚。")
    if orphans:
        limits.append(f"{orphans} 条焊盘记录找不到对应器件，已跳过。")
    if not pages:
        limits.append("没有可靠配对的原理图，只按 PCB 查线。")
    elif len(found) != len(cc) or len(found) != len(symbols) or len(good) != len(ends):
        limits.append(f"原理图有 {len(symbols)} 个器件，匹配到 {len(found)} 个。{len(good)} 组网络能与 PCB 一一对应，其他请核对原图。")
    if not data["traces"]:
        limits.append("未读到带线名的铜线段。同名焊盘并不代表已经布线。")

"""Convert the line-array EasyEDA Pro archive to the document model used by pro.py."""

import json
import re
from collections import defaultdict


def _rows(archive, member):
    with archive.open(member) as stream:
        for num, line in enumerate(stream, 1):
            if not line.strip():
                continue
            try:
                row = json.loads(line.decode("utf-8-sig"))
                if not isinstance(row, list) or not row:
                    raise ValueError()
                yield row
            except ValueError as exc:
                raise ValueError(f"{member} 第 {num} 行不是有效的工程记录") from exc


def _sheet(rows, doc):
    # Old sheets and symbol files use upward-positive Y, new pages use downward-positive Y.
    part, ox, oy = None, 0, 0
    for row in rows:
        kind, key = row[:2]
        if kind == "HEAD":
            ox, oy = key.get("originX") or 0, key.get("originY") or 0
        elif kind == "PART":
            part = key
            doc[kind][key] = dict(title=key)
        elif kind == "ATTR":
            attr = {"NUMBER": "Pin Number", "NAME": "Pin Name"}.get(row[3], row[3])
            doc[kind][key] = dict(parentId=row[2], key=attr, value=row[4], valueVisible=row[6],
                                  x=row[7], y=-row[8] if row[8] is not None else None, rotation=row[9])
        elif kind == "COMPONENT":
            doc[kind][key] = dict(partId=row[2], x=row[3], y=-row[4], rotation=row[5],
                                  isMirror=row[6], attrs=row[7] or {})
        elif kind == "WIRE":
            for path in row[2]:
                for i in range(2, len(path) - 1, 2):
                    x, y, u, v = path[i-2:i+2]
                    lines = doc["LINE"]
                    lines[len(lines)] = dict(lineGroup=key, startX=x, startY=-y, endX=u, endY=-v)
        elif kind == "PIN":
            doc[kind][key] = dict(partId=part, x=row[4]-ox, y=oy-row[5], length=row[6], rotation=row[7])
        elif kind == "RECT":
            doc[kind][key] = dict(partId=part, dotX1=row[2]-ox, dotY1=oy-row[3],
                                  dotX2=row[4]-ox, dotY2=oy-row[5])
        elif kind == "POLY":
            pts = [dict(x=x-ox, y=oy-y) for x, y in zip(row[2][::2], row[2][1::2])]
            doc[kind][key] = dict(partId=part, points=pts)
        elif kind in ("CIRCLE", "ELLIPSE"):
            doc["CIRCLE"][key] = dict(partId=part, centerX=row[2]-ox, centerY=oy-row[3], radius=row[4])
        elif kind == "ARC":
            doc[kind][key] = dict(partId=part, startX=row[2]-ox, startY=oy-row[3],
                                  referX=row[4]-ox, referY=oy-row[5], endX=row[6]-ox, endY=oy-row[7])
        elif kind == "TEXT":
            doc[kind][key] = dict(x=row[2], y=-row[3], value=row[5])


def _pcb(rows, doc):
    for row in rows:
        kind, key = row[:2]
        if kind == "ATTR":
            doc[kind][key] = dict(parentId=row[3], key=row[7], value=row[8])
        elif kind == "COMPONENT":
            doc[kind][key] = dict(layerId=row[3], x=row[4], y=row[5], angle=row[6], attrs=row[7] or {})
        elif kind == "PAD_NET":
            doc[kind][(key, str(row[2] or ""), row[4])] = dict(padNet=row[3])
        elif kind == "PAD":
            hole, pad = row[9], row[10]
            w, h = pad[1:3] if pad and len(pad) >= 3 and pad[0] != "POLY" else (0, 0)
            doc[kind][key] = dict(netName=row[3], layerId=row[4], num=row[5], centerX=row[6],
                                  centerY=row[7], padAngle=row[8], defaultPad=dict(width=w, height=h),
                                  hole=dict(width=hole[1]) if row[4] == 12 and hole else None)
        elif kind == "LINE":
            doc[kind][key] = dict(netName=row[3], layerId=row[4], startX=row[5], startY=row[6],
                                  endX=row[7], endY=row[8], width=row[9])
        elif kind == "VIA":
            doc[kind][key] = dict(netName=row[3], centerX=row[5], centerY=row[6], holeDiameter=row[7], viaDiameter=row[8])
        elif kind == "POUR" and len(row) >= 5:
            doc[kind][key] = dict(netName=row[3], layerId=row[4])
        elif kind == "POURED" and len(row) >= 6:
            doc[kind][key] = dict(parentId=row[2], pourFill=[
                dict(strokeWidth=row[3], fill=row[4], path=row[5])])
        elif kind == "POLY" and row[4] == 11:
            doc[kind][key] = dict(layerId=11, path=row[6])


def load(archive):
    """Resolve by actual archive entries, retaining pages and PCBs without a board record."""
    names = archive.namelist()
    project = next((p for p in names if p.rsplit("/", 1)[-1].lower() == "project.json"), None)
    root = project[:-12] if project else ""
    meta = json.loads(archive.read(project)) if project else {}
    docs, kinds = {}, {}

    def new(key, kind, **props):
        doc = defaultdict(dict)
        doc["META"]["META"] = props
        docs[key], kinds[key] = doc, kind
        return doc

    for key, device in meta.get("devices", {}).items():
        new(key, "DEVICE", **device)
    sch_board, pcb_board = {}, {}
    for idx, (name, rec) in enumerate(meta.get("boards", {}).items()):
        bid = f"board:{idx}"
        new(bid, "BOARD", title=name)
        if rec.get("schematic"):
            sch_board[rec["schematic"]] = bid
        if rec.get("pcb"):
            pcb_board[rec["pcb"]] = bid

    for entry in names:
        if not entry.startswith(root):
            continue
        rel = entry[len(root):]
        hit = re.fullmatch(r"(SYMBOL|FOOTPRINT|PCB)/([^/]+)\.(esym|efoo|epcb)", rel, re.I)
        if hit:
            kind, uid = hit[1].upper(), hit[2]
            if kind == "PCB":
                label = meta.get("pcbs", {}).get(uid, uid)
                doc = new(uid, kind, title=label, board=pcb_board.get(uid))
            else:
                label = meta.get(kind.lower()+"s", {}).get(uid, {}).get("title") or uid
                doc = new(uid, kind, title=label)
            (_sheet if kind == "SYMBOL" else _pcb)(_rows(archive, entry), doc)
            continue
        hit = re.fullmatch(r"SHEET/([^/]+)/([^/]+)\.esch", rel, re.I)
        if hit:
            sch, page_id = hit.groups()
            info = meta.get("schematics", {}).get(sch, {})
            if sch not in docs:
                new(sch, "SCH", board=sch_board.get(sch), title=info.get("name") or sch)
            record = next((s for s in info.get("sheets", []) if str(s["id"]) == page_id), {})
            doc = new(rel, "SCH_PAGE", schematic=sch, title=record.get("name") or f"P{page_id}", zIndex=page_id)
            _sheet(_rows(archive, entry), doc)
    return docs, kinds

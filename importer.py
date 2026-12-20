"""Offline import of EasyEDA Pro archives. No archive path is ever extracted."""

from collections import Counter, defaultdict
import json
from pathlib import Path, PureWindowsPath
from tempfile import mkdtemp
from time import monotonic
from zipfile import BadZipFile, ZipFile
import zlib

import legacy
import outline
import pro
import render
import sheet_regions


def _read(path):
    suffix = path.suffix.lower()
    if suffix not in {".epro", ".epro2"}:
        raise ValueError("请选择嘉立创 EDA 的 .epro 或 .epro2 工程。")
    if path.stat().st_size > 256 * 1024**2:
        raise ValueError("工程压缩包超过 256 MB，请分板导出。")
    with ZipFile(path) as archive:
        members = archive.infolist()
        if len(members) > 25000 or sum(f.file_size for f in members) > 512 * 1024**2:
            raise ValueError("工程文件过多或展开后超过 512 MB，请分板导出。")
        seen = set()
        for entry in members:
            name = PureWindowsPath(entry.filename)
            if name.anchor or ".." in name.parts or ":" in entry.filename or entry.flag_bits & 1:
                raise ValueError("工程包含不安全路径或加密条目，无法导入。")
            if not entry.is_dir():
                if name in seen:
                    raise ValueError("压缩包中存在同名文件，无法确定有效版本。")
                seen.add(name)
        return (pro if suffix == ".epro2" else legacy).load(archive)


def _views(path, docs, kinds):
    # Associate a sheet only if it has an unambiguous component on that PCB.
    # Detached pages remain individually searchable, never merged by coordinate.
    pages = []
    page_by_board = defaultdict(list)
    for sid, kind in kinds.items():
        if kind == "SCH_PAGE":
            sch = pro.getmeta(docs[sid]).get("schematic")
            board_id = pro.getmeta(docs.get(sch, {})).get("board")
            if board_id:
                page_by_board[board_id].append(sid)
            pages.append(sid)
    if len(pages) + sum(t == "PCB" for t in kinds.values()) > 256:
        raise ValueError("图页过多，请将工程拆分后再导入。")
    attached = set()
    for pid, kind in kinds.items():
        if kind != "PCB":
            continue
        pcb = docs[pid]
        if not pcb["COMPONENT"] and not pcb["PAD"]:
            continue
        bid = pro.getmeta(pcb).get("board")
        pname = pro.title(pcb) or pid
        names, used = {}, {pname}
        for sid in sorted(page_by_board[bid], key=lambda k: pro.natural(pro.getmeta(docs[k]).get("zIndex") or 0)):
            name = pro.unique(pro.title(docs[sid]) or sid, used)
            names[name] = sid
            used.add(name)
        candidates = {n: docs[k] for n, k in names.items()}
        symbols = pro.read_sheets(docs, candidates)[0]
        matching = {loc[0] for _, loc, *_ in pro.match(pro.components(pcb), symbols).values()}
        selected = {n: d for n, d in candidates.items() if n in matching}
        attached.update(names[n] for n in selected)
        data = pro.empty(path)
        data.update(id=pid, mode="board", board=pro.title(docs.get(bid, {})) or pname,
                    pcb=pname, sheets=list(selected), align={})
        pro.board(data, docs, selected, pcb)
        data["outline"] = outline.extract(pcb)
        if len(selected) < len(candidates):
            data["limits"].append("工程中另有未和本板器件对上的图页，已单独处理。")
        yield data, selected, pcb

    for sid in pages:
        if sid in attached:
            continue
        doc = docs[sid]
        name = pro.title(doc) or sid
        selected = {name: doc}
        data = pro.empty(path)
        data.update(id=sid, mode="schematic", board=name, sheets=[name], align={})
        pro.schematic(data, docs, selected)
        if data["parts"] or doc["LINE"]:
            yield data, selected, None


def _audit(data):
    parts = data["parts"]
    data["parts"] = dict(sorted(parts.items(), key=lambda item: pro.natural(item[0])))
    counts = Counter(p["ref"] for p in parts.values())
    pins = [info for p in parts.values() for info in p["pins"].values()]
    audit = data["audit"]
    audit.update(parts=len(parts), sheetMatches=sum(bool(p["sy"]) for p in parts.values()),
                 pads=len(pins), namedPads=sum(map(len, data["ends"].values())),
                 nets=len(data["ends"]), lines=sum(map(len, data["traces"].values())),
                 padsWithXY=sum(bool(p[3]) for p in pins), pinsWithXY=sum(bool(p[2]) for p in pins),
                 aliases=sum(map(len, data["aliases"].values())),
                 duplicateRefs=[r for r, count in counts.items() if count > 1])
    if audit["duplicateRefs"]:
        data["limits"].append("重名位号以 @ 后的编号区分。同号焊盘以 ~ 后的编号区分。")
    if data["pcb"] and len(pins) > audit["padsWithXY"]:
        data["limits"].append(f"有 {len(pins) - audit['padsWithXY']} 个焊盘缺少可靠坐标，未绘制落点。")
    if not pins:
        data["limits"].append("未读到可查询的引脚，已保留可识别的器件位置。")
    # Reject NaN / Infinity and invalid encodings before storing any preview.
    json.dumps(data, ensure_ascii=False, allow_nan=False).encode("utf-8")


def parse(path: Path, output_dir: Path) -> list[dict]:
    """Return each PCB and each unattached schematic. Preview paths are relative to output_dir."""
    path, output_dir = Path(path), Path(output_dir)
    try:
        docs, kinds = _read(path)
        views = list(_views(path, docs, kinds))
        if not views:
            raise ValueError("没有识别到含器件或连接线的 PCB 或原理图，请检查工程版本。")
        used = set()
        for data, _, _ in views:
            data["board"] = pro.unique(data["board"], used)
            used.add(data["board"])
            _audit(data)
    except (BadZipFile, zlib.error, EOFError, NotImplementedError, RuntimeError) as exc:
        raise ValueError("工程压缩包损坏、被加密或格式不受支持。") from exc
    except (KeyError, IndexError, TypeError, AttributeError, OverflowError, UnicodeError, json.JSONDecodeError) as exc:
        raise ValueError("工程记录缺少必要字段，或格式与当前版本不兼容。") from exc
    output_dir.mkdir(parents=True, exist_ok=True)
    deadline = monotonic() + 18
    for data, pages, pcb in views:
        data["sheetHints"] = sheet_regions.sheet_hints(pages)
        folder = Path(mkdtemp(prefix="view-", dir=output_dir))
        render.previews(data, docs, pages, pcb, folder, deadline)
    return [item[0] for item in views]

"""A fictional two-lamp circuit. Generate the entire example from these records.

The small archive exercises the reader's import format. It is a teaching fixture,
not a manufacturer project or an EDA file intended for production.
"""
from functools import lru_cache
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from importer import parse

TITLE = "双灯指示板"
META = dict(id="demo", group="虚构教学示例", title=TITLE, curated=True,
            source="demo.py", count=7, mode="board")
SHEET = "两条并联支路"
BOARD = "双灯布局"

# Coordinates are in teaching-grid units. Each item has two pins.
PARTS = {
    "J1":   (35, 115, "Connector", "", ("+5V", "GND"), ("V+", "GND")),
    "C1":   (108, 131, "Capacitor", "100 nF", ("+5V", "GND"), ("", "")),
    "R1":   (253, 75, "Resistor", "1 kΩ", ("+5V", "GREEN_A"), ("", "")),
    "LED1": (346, 75, "LED-Green", "", ("GREEN_A", "GND"), ("A", "K")),
    "SW1":  (181, 175, "Switch", "", ("+5V", "SW_OUT"), ("IN", "OUT")),
    "R2":   (253, 175, "Resistor", "1 kΩ", ("SW_OUT", "AMBER_A"), ("", "")),
    "LED2": (346, 175, "LED-Amber", "", ("AMBER_A", "GND"), ("A", "K")),
}
# Split wires at every junction so each tap is an actual endpoint.
WIRES = {
    "+5V": [[(55, 75), (108, 75), (142, 75), (233, 75)],
            [(108, 75), (108, 111)], [(142, 75), (142, 175), (161, 175)]],
    "GREEN_A": [[(273, 75), (326, 75)]],
    "SW_OUT": [[(201, 175), (233, 175)]],
    "AMBER_A": [[(273, 175), (326, 175)]],
    "GND": [[(55, 155), (55, 240), (108, 240), (426, 240), (426, 175),
             (426, 75), (366, 75)], [(366, 175), (426, 175)], [(108, 151), (108, 240)]],
}


def archive():
    """Return a synthetic record stream in memory, including symbols and pads."""
    rows = []

    def encode(value):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))

    def write(kind, record_id=None, **fields):
        header = dict(type=kind, id=record_id or str(len(rows)))
        rows.append(encode(header) + "||" + encode(fields) + "|")

    def doc(kind, key, title, **fields):
        write("DOCHEAD", uuid=key, docType=kind)
        write("META", title=title, **fields)

    def attr(owner, key, value, **fields):
        write("ATTR", parentId=owner, key=key, value=value, **fields)

    def poly(*points):
        write("POLY", points=[dict(x=x, y=y) for x, y in points])

    def pcb(x, y):
        return x * 4, -y * 4

    doc("BOARD", "board", TITLE)
    doc("SCH", "drawing", SHEET, board="board")
    for ref, (x, y, model, value, nets, names) in PARTS.items():
        pins = [(-20, 0, 0, 10), (20, 0, 180, 10)]
        doc("SYMBOL", "symbol-" + ref, model)
        if ref == "J1":
            pins = [(20, -40, 180, 12), (20, 40, 180, 12)]
            write("RECT", dotX1=-8, dotY1=-48, dotX2=8, dotY2=48)
            for dy in (-40, 40):
                write("CIRCLE", centerX=0, centerY=dy, radius=4)
        elif ref == "C1":
            pins = [(0, -20, -90, 17), (0, 20, 90, 17)]
            for dy in (-3, 3):
                poly((-10, dy), (10, dy))
        elif ref == "SW1":
            poly((-10, 0), (9, -8))
            for dx in (-10, 10):
                write("CIRCLE", centerX=dx, centerY=0, radius=1.5)
        elif ref.startswith("LED"):
            poly((-10, -9), (-10, 9), (10, 0), (-10, -9))
            poly((10, -9), (10, 9))
            for dx in (0, 6):
                poly((dx, -9), (dx + 7, -16), (dx + 3, -16))
                poly((dx + 7, -16), (dx + 7, -12))
        else:
            write("RECT", dotX1=-10, dotY1=-5, dotX2=10, dotY2=5)
        for i, (u, v, angle, length) in enumerate(pins, 1):
            write("PIN", str(i), x=u, y=v, rotation=angle, length=length)
            attr(str(i), "Pin Number", str(i))
            attr(str(i), "Pin Name", names[i-1])
        doc("FOOTPRINT", "foot-" + ref, "DEMO-" + model)
        for i, (u, v, _, _) in enumerate(pins, 1):
            # Center the connector body's PCB position between its two pads.
            a, b = pcb(0 if ref == "J1" else u, v)
            write("PAD", str(i), num=str(i), centerX=a, centerY=b,
                  defaultPad=dict(width=50, height=50),
                  hole=dict(width=24, height=24) if ref == "J1" else None)

    doc("SCH_PAGE", "page", SHEET, schematic="drawing")
    for ref, (x, y, model, value, nets, names) in PARTS.items():
        write("COMPONENT", ref, x=x, y=y)
        attr(ref, "Designator", ref, x=x-12, y=y-(55 if ref == "J1" else 19), valueVisible=True)
        attr(ref, "Symbol", "symbol-" + ref)
        attr(ref, "Manufacturer Part", model)
        if value:
            attr(ref, "Value", value)
            attr(ref, "Name", value, x=x-14, y=y+17, valueVisible=ref.startswith("R"))
    for net, routes in WIRES.items():
        write("WIRE", net, name=net)
        x, y = routes[0][0]
        attr(net, "NET", net, x=x+4, y=y-4, valueVisible=True)
        for route in routes:
            for (x, y), (u, v) in zip(route, route[1:]):
                write("LINE", lineGroup=net, startX=x, startY=y, endX=u, endY=v)

    doc("PCB", "layout", BOARD, board="board")
    write("POLY", layerId=11, path=["R", 0, 0, 1860, 1100, 0, 45])
    for ref, (x, y, model, value, nets, names) in PARTS.items():
        a, b = pcb(55 if ref == "J1" else x, y)
        write("COMPONENT", ref, x=a, y=b, layerId=1,
              attrs={"Designator": ref, "Footprint": "foot-" + ref})
        for i, net in enumerate(nets, 1):
            write("PAD_NET", encode(["PAD_NET", ref, str(i), str(i)]), padNet=net)
    for net, routes in WIRES.items():
        for route in routes:
            for a, b in zip(route, route[1:]):
                x, y = pcb(*a)
                u, v = pcb(*b)
                write("LINE", layerId=1, netName=net, startX=x, startY=y, endX=u, endY=v, width=14)
    stream = BytesIO()
    with ZipFile(stream, "w") as bundle:
        bundle.writestr(ZipInfo("demo.epru"), "\n".join(rows).encode("utf8"), compress_type=ZIP_DEFLATED)
    return stream.getvalue()


def module(key, title, purpose, how, source, result, path, check, chapter):
    tokens = path.split()
    return dict(id=key, title=title, purpose=purpose, how=how, input=source, output=result,
                parts=list(dict.fromkeys(tokens[::2])), nets=tokens[1::2],
                trace=[("n:" if i % 2 else "p:") + t for i, t in enumerate(tokens)],
                check=check, confidence="教学示例", chapters=[chapter])


@lru_cache(maxsize=1)
def example():
    """Build one immutable-by-convention base packet. Callers add per-page keys to a copy."""
    from library import packet
    study = dict(
        goal="两盏灯共用电源。沿着每条支路找一遍，看看为什么按下开关只会影响第二盏灯。",
        modules=[
            module("power-input", "找到电源和回路", "辨认两条支路共用的供电端和返回端。",
                   "J1 的两脚之间并联了一只电容。供电发生短时变化时，C1 可以吸收或释放少量电荷。",
                   "J1 的 1 脚", "两路共用的 +5V 和 GND", "J1 +5V C1 GND J1",
                   "查 C1 的两个引脚，看看它与 J1 是串联还是并联。", 1),
            module("led-always", "常亮的绿灯", "沿电阻和绿灯走完第一条支路。",
                   "R1 与 LED1 串联。按图示极性供电时，R1 限制流过 LED1 的电流，回路无需经过 SW1。",
                   "J1 的 1 脚", "LED1 指示供电", "J1 +5V R1 GREEN_A LED1 GND J1",
                   "在对照讲解里点 GREEN_A，核对 R1 的 2 脚和 LED1 的 1 脚。", 2),
            module("led-switch", "按下才亮的黄灯", "追踪开关控制的第二条支路。",
                   "SW1 断开时，电流无法沿第二支路形成回路。闭合后，电流通过 R2 和 LED2 返回 GND。",
                   "SW1 的两种状态", "LED2 显示开关是否闭合", "J1 +5V SW1 SW_OUT R2 AMBER_A LED2 GND J1",
                   "从 SW1 的 2 脚追到 R2，再查 LED2 阴极与哪盏灯共地。", 3),
        ],
        ports=["J1"],
        parts={"J1": "直流电源输入，1 脚接正端，2 脚接地。", "C1": "并接在电源两端的去耦电容。",
               "SW1": "常开按键，只串在黄灯支路。", "R1": "限制绿灯的电流。", "R2": "限制黄灯的电流。",
               "LED1": "绿灯，1 脚为阳极 A，2 脚为阴极 K。", "LED2": "黄灯，1 脚为阳极 A，2 脚为阴极 K。"},
        nets={"+5V": "共用正电源，分别送到 C1、R1 和 SW1。", "GND": "两盏灯和电容共用的返回端。",
              "GREEN_A": "R1 与绿灯阳极之间的连接。", "SW_OUT": "按键的输出端，连接下方支路的电阻。",
              "AMBER_A": "R2 与黄灯阳极之间的连接。"})
    # Only the explanation is authored. Both diagrams still use the parsed pins and nets.
    notes = [
        {
            "+5V": ("J1 的正端接到 C1 的 1 脚。", "电容在两端电压变化时储存或释放电荷，帮助减小短暂的电压波动。", "点 +5V，看看哪些支路和 C1 共用这条线。"),
            "GND": ("C1 的另一端接回 J1 的负端。", "这样 C1 就跨在电源两端。它充好电以后，灯的持续电流仍走各自的支路。", "沿 C1 的两脚回到 J1，确认两端分别接 +5V 和 GND。"),
        },
        {
            "+5V": ("电源正端直接接到绿灯支路的 R1。", "这一路绕开了开关，松开 SW1 也不会切断绿灯的供电。", "从 J1 的 1 脚走到 R1，途中需要经过 SW1 吗？"),
            "GREEN_A": ("R1 的另一端接绿灯的正极。", "R1 和绿灯串联，流过它们的电流一样大。R1 分担一部分电压，限制电流。", "点 GREEN_A，确认这条线上只有 R1 的 2 脚和 LED1 的 1 脚。"),
            "GND": ("绿灯的负极接回电源负端。", "这条返回线补齐了回路。只接正极，电流就无法持续流过灯。", "追到 J1 的 2 脚，检查整条绿灯支路是否经过开关。"),
        },
        {
            "+5V": ("电源正端接到按键的一侧。", "把开关串进黄灯这一路，就能单独控制黄灯，绿灯仍有自己的回路。", "对比 SW1 和 R1 的 1 脚，看看两条支路从哪里分开。"),
            "SW_OUT": ("按下 SW1，电源就通过按键接到 R2。", "R2 和黄灯串联，负责限制电流。松开按键，这条支路就断开了。", "点 SW1 的两脚，核对一侧是 +5V，另一侧是通向 R2 的 SW_OUT。"),
            "AMBER_A": ("R2 的另一端接黄灯的正极。", "灯有正负极。按图中的方向连接，按键闭合时电流才能正向流过黄灯。", "沿 AMBER_A 找到 LED2 的 1 脚，再看 2 脚接到哪条线。"),
            "GND": ("黄灯的负极接回电源负端。", "两盏灯共用返回线，各走各的支路。断开黄灯的开关，绿灯仍能形成回路。", "点 GND，找到 LED1、LED2 的 2 脚和 J1 的 2 脚。"),
        },
    ]
    for section, explanation in zip(study["modules"], notes, strict=True):
        section["notes"] = explanation
    lesson = dict(
        warnings=["本板完全虚构，图形和参数仅供读图练习。"],
        sources=["器件、连线、图形和讲解均由示例源码 demo.py 定义。"],
        chapters=[
            dict(title="先看两条支路在哪里分开", short="并联的起点", blocks=[
                "点 [[n:+5V]]，从 [[p:J1]] 的 1 脚向右读。上面一路经过 [[p:R1]]，下面一路先遇到 [[p:SW1]]。",
                {"image": SHEET, "caption": "在绿色连线上找到分叉点，沿两路一直追到地线。"},
                {"question": "两盏灯共地，说明它们串联吗？",
                 "answer": "不说明。两条支路分别跨接在相同的电源和地之间。顺着其中一路返回地线，全程不需要经过另一盏灯。"}]),
            dict(title="绿灯电流如何估算", short="读懂限流", blocks=[
                "假设绿灯导通时的压降约为 2 V，电源为 5 V，串联的 1 kΩ 电阻两端约为 3 V。",
                {"formula": "电流约为 (5 V − 2 V) ÷ 1 000 Ω = 3 mA"},
                "这个结果依赖假设的压降。换一种灯或改变温度后，实际电流也会改变。",
                {"route": ["[[p:R1]]", "[[n:GREEN_A]]", "[[p:LED1]]", "[[n:GND]]"]}]),
            dict(title="只改变一个开关", short="推演按键", blocks=[
                "先预测黄灯状态，再切换下面的按钮核对。",
                {"demo": "LED2", "states": [["松开", "SW1 断开，黄灯熄灭。", False],
                                             ["按下", "SW1 闭合，黄灯有了完整回路。", True]]},
                {"question": "若黄灯不亮，绿灯仍亮，先查哪条线？",
                 "answer": "先沿 [[n:SW_OUT]] 核对开关与 [[p:R2]]，再检查 [[n:AMBER_A]] 和黄灯极性。绿灯点亮只能说明它所在的支路有电流。"}])])
    with TemporaryDirectory() as folder:
        directory = Path(folder)
        project = directory / "demo.epro2"
        project.write_bytes(archive())
        data, = parse(project, directory / "images")
        data.update(source=META["source"], redrawn=True)
        result = packet(data, study, lesson, directory / "images", META["id"], META["group"], TITLE, curated=True)

    # Each stop consumes N consecutive nets in that module's walk. A shared
    # connector may appear in several walks, but only once on the schematic.
    result["guidePlan"] = [
        [
            ["电源的两端", 2, ["J1", "C1"],
             "从 J1 的正端和负端各追一根线。C1 跨在它们之间，能减小短暂的电压波动。"],
        ],
        [
            ["绿灯从哪里取电", 1, ["R1"],
             "电源分出一路直接接到 R1。沿这一路走，途中不会经过按键。"],
            ["限流并接回电源", 2, ["LED1", "R1"],
             "R1 限制流过绿灯的电流。绿灯的负极接回电源负端，接通电源就有了完整的回路。"],
        ],
        [
            ["按键控制哪一路", 1, ["SW1"],
             "沿着另一条支路，先遇到按键 SW1。松开按键，黄灯的供电就从这里断开。"],
            ["按下后电流怎么走", 2, ["R2", "SW1", "LED2"],
             "按下 SW1，电流从按键的 2 脚流过 R2，再到黄灯的正极。R2 负责限流。"],
            ["两盏灯在哪里汇合", 1, ["LED2", "LED1"],
             "两盏灯的负极都接到 GND。松开 SW1，绿灯仍有自己完整的回路。"],
        ],
    ]
    result["regionNotes"] = {SHEET: [
        ["电源与电容", "J1 C1", "+5V GND",
         "左侧的 J1 给两条支路供电，C1 帮助稳定供电电压。",
         "C1 的两脚分别接到 +5V 和 GND。供电电压突然变化时，电容可以暂时储存或释放电荷。",
         "点 C1 的两个引脚，核对它们分别连到 J1 的哪一脚。"],
        ["常亮支路", "R1 LED1", "GREEN_A +5V GND",
         "上方支路只有电阻和绿灯。接通电源，绿灯就能亮。",
         "R1 和 LED1 串联，流过它们的电流一样大。R1 限制这个电流，按键不在这条支路上。",
         "从 R1 的 2 脚沿 GREEN_A 找到 LED1 的正极，再看负极接回哪条线。"],
        ["按键支路", "SW1 R2 LED2", "SW_OUT AMBER_A +5V GND",
         "下方支路多了一个按键。按住 SW1，黄灯才会亮。",
         "按下时，SW1 接通电源，电流经过 R2 和 LED2 回到 GND。松开后，这条路断开，绿灯的回路仍然完整。",
         "沿 SW_OUT 从按键找到电阻，再沿 AMBER_A 找到黄灯。对照上方，哪一段多了一个开关？"],
    ]}
    return result

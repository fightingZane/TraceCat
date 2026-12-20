"""Build page-local reading steps from recorded pins. Never infer a copper route."""
import re

from analyze import ground, power, identify

def _explain(data, name, ends, kinds):
    """Give a conservative, pin-specific reading when no reviewed lesson exists."""
    pins = [data["parts"][r]["pins"][j] for r, j in ends]
    refs = list(dict.fromkeys(r for r, _ in ends))
    words = {str(pin[1] or "").upper() for pin in pins}
    net = name.upper()
    role = {kinds[r] for r in refs}
    left = ".".join(ends[0])
    right = ".".join(ends[-1])
    if len(refs) < 2:
        return (f"目前只在 {refs[0]} 上找到了 {name} 这组引脚。",
                "一颗器件可以留出备用脚。缺少另一端的连接记录，不能确定它把信号送给谁。",
                f"点 {left}，核对脚名和同网端点，看看有没有其他器件出现。")
    who = f"{refs[0]} 和 {refs[-1]}"
    check = f"从 {left} 找到 {right}，核对两脚的线名是否都是 {name}。"
    if "NC" in words or (not ground(name) and "GND" in words and net not in ("BAT-", "B-")):
        return (f"{who} 标在同一条线上，但脚名和线名需要复核。",
                "插座有时会借用原有脚位传别的信号。不能只看外形或脚名来判断用途。", check)
    if ground(name):
        return (f"{who} 在这条地线上共用电压参考。", "电流要有返回的路。信号两端还需要用同一基准来比较电压。", check)
    if net in ("BAT-", "B-"):
        return (f"{who} 接在电池负端一侧。", "保护开关可能串在电池负端和板上地线之间。分开标记，才能查清回流是否经过保护。",
                f"先在 {left} 和 {right} 上找 {name}，再比较附近的 GND 有没有经过器件。")
    if net in ("BAT+", "VBAT", "B+"):
        return (f"这一路把 {who} 接到电池正端。", "同一个电池端既可以接收充电电流，也可以给负载供电。仅凭一条线看不出当前方向。", check)
    if words & {"SW", "LX", "PH"} and "coil" in role:
        return (f"{who} 之间是开关脚和电感相连的位置。", "开关让电感交替储能和放能，配合电容才能让输出平稳。这里的电压会反复变化。", check)
    if power(name):
        outputs = [r for (r, _), pin in zip(ends, pins) if str(pin[1]).upper().startswith("VOUT")]
        inputs = [r for (r, _), pin in zip(ends, pins) if str(pin[1]).upper() in ("VIN", "VBUS", "VDD", "AVDD")]
        if outputs:
            return (f"{outputs[0]} 的输出脚接在 {name} 上，这一路可把电送给后级。", "把后级接在输出侧，才能用到芯片处理后的电压。输入端和输出端要分开查。", check)
        if inputs:
            return (f"{inputs[0]} 通过供电脚接入 {name}。", "芯片需要从这一路取得工作电能。线名提示设计用途，不能据此认定实际电压。", check)
        return (f"按线名判断，{who} 共用 {name} 这一路电源。", "并接在同一电源上的支路能各自取电。要找供电来源，还要看哪颗芯片的输出接在这里。", check)
    if net in ("EN", "CE", "ENABLE") or words & {"EN", "CE", "ENABLE"}:
        return ("这段把开关命令送到使能脚，控制芯片是否工作。", "单独的控制脚只需判断电平，控制信号不用承担负载的全部电流。", check)
    if net in ("#CHG", "CHG", "STAT", "#PG", "PG") or words & {"STAT", "PG"}:
        return (f"{who} 通过这条状态线传递工作信息。", "状态脚能把芯片内部的判断引出来，外部指示灯或控制器就可以读到变化。", check)
    if net in ("CC1", "CC2"):
        return (f"{name} 多用于识别 Type-C 连接状态。", "插头正反插时接触的引脚不同，两条 CC 线让接口能分别检测两种方向。", check)
    if net in ("OSC_IN", "OSC_OUT") or "clock" in role:
        return (f"{who} 之间的这根线可能参与产生时钟。", "时钟给芯片提供稳定的节拍。晶体电路需要配合芯片的输入和输出两端才能振荡。", check)
    if net in ("NRST", "RESET", "BOOT0", "BOOT1"):
        return (f"{name} 可能控制芯片复位或决定怎样开始运行。", "复位和启动选择脚需要有明确的电平，否则上电时可能读到不确定的状态。", check)
    if re.search(r"(?:^|_)(SDA|SCL|MOSI|MISO|SCK|CS\d*|TXD?|RXD?|CAN[HL]|SWDIO|SWCLK)(?:_|$)", net):
        return (f"{who} 可能通过 {name} 交换数据或同步节拍。", "通信双方需要分清数据、时钟和方向。还要结合相邻信号和程序才能判断传输内容。", check)
    if "mos" in role and ("G" in words or "GATE" in words):
        return ("这根线把控制电压送到开关管的栅极。", "栅极和源极之间的电压差能控制开关通断，让小信号决定大电流的通路。", check)
    if "led" in role and "res" in role:
        return (f"{who} 之间连接了指示灯和电阻。", "如果电阻串在灯的支路上，流过灯的电流也要经过电阻，这样就能限制电流。", check)
    if "res" in role:
        r = next(r for r in refs if kinds[r] == "res")
        return (f"这段信号接到电阻 {r} 的一端。", "电阻串在线上可以限制电流，接到电源或地则可能用于设定默认电平。要看另一端才能区分。",
                f"从 {left} 找到 {right}，点 {r} 看另一端接的是电源、地还是信号脚。")
    return (f"{who} 共用这根线，图中把它标成 {name}。",
            "两端共用一个电气节点，一端的电平变化就可能被另一端读到。谁发送、谁接收还要看引脚配置。", check)


def build_walk(data):
    parts = data["parts"]
    kinds = {r: identify(r, p, [str(a[1] or "").upper() for a in p["pins"].values()])
                             for r, p in parts.items()}
    lessons = []
    for mod in data["study"]["modules"]:
        trace = mod.get("trace", [])
        result = []
        for i, token in enumerate(trace):
            if not token.startswith("n:") or token[2:] not in data["ends"]:
                continue
            name = token[2:]
            endpoints = data["ends"][name]
            groups = {}
            for ref, k in endpoints:
                if ref in parts and k in parts[ref]["pins"] and parts[ref]["pins"][k][0] == name:
                    groups.setdefault(ref, []).append([ref, k])
            refs = [trace[j][2:] for j in (i-1, i+1) if 0 <= j < len(trace)
                    and trace[j].startswith("p:") and trace[j][2:] in groups]
            # Single-sided traces can use an actual same-net pin as a second reading aid.
            example = False
            if len(refs) == 1:
                candidates = [r for r in groups if r not in refs]
                extra = next((r for r in candidates if kinds[r] in {"port", "mcu", "ldo", "charge", "boost", "buck"}),
                             next(iter(candidates), None))
                example = extra is not None
                if extra in groups and extra not in refs:
                    refs.insert(0 if i == 0 else len(refs), extra)
            ends = [pin for r in dict.fromkeys(refs) for pin in groups[r]]
            if ends and name in mod.get("notes", {}):
                what, why, check = mod["notes"][name]
            elif ends:
                what, why, check = _explain(data, name, ends, kinds)
            else:
                what, why, check = ("本段缺少匹配的引脚资料。", "没有端点依据，暂时无法判断为什么这样接。", "请核对原工程中的网络和引脚。")
            result.append(dict(name=name, ends=ends, what=what, why=why, check=check, example=example))
        lessons.append(result)
    return lessons

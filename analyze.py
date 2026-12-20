"""Explain the design intent suggested by local netlist data.

Parts and net names are preserved verbatim. A trace alternates component and net
keys for inspection. It is not a simulation or a statement of PCB continuity.
"""

from collections import defaultdict, deque
from math import dist
import re


def unique(items):
    return list(dict.fromkeys(x for x in items if x))


def brief(items, count=3):
    values = unique(items)
    return "、".join(values[:count]) + (f"等 {len(values)} 项" if len(values) > count else "")


def ground(name):
    return bool(re.fullmatch(r"(?:[APDS]?GND\d*|GND[A-Z]|VSS[A-Z]?|0V)", name, re.I))


def power(name):
    return bool(re.fullmatch(r"(?:[APD]?V(?:CC|DD|BAT|BUS|IN|OUT|SYS|REF)[A-Z0-9+_-]*|"
                             r".+_V(?:CC|DD)|BAT[+-]?|B[+-]|P?[+-]?\d+(?:\.\d+)?V\d*(?:_.*)?)", name, re.I))


def signal(name):
    return not (ground(name) or power(name))


def anonymous(name):
    return bool(re.fullmatch(r"(?:\$\d+N\d+|图线\d+|NET_?\d+|N\$\d+)", name, re.I))


# Keep the rule based on the actual package or model ahead of the designator.
# Some libraries use a U prefix for resistors, capacitors and even connectors.
def identify(ref, part, pin_names):
    name = ref.upper().split("@")[0]
    desc = " ".join(str(part.get(k) or "") for k in ("model", "lib", "fp", "value")).upper()
    has = lambda pattern: re.search(pattern, desc)
    is_ref = lambda pattern: re.fullmatch(pattern + r"\d*", name)
    pins = set(pin_names)
    if has(r"螺丝|MOUNTING[-_ ]?HOLE|SCREW|安装孔|定位孔|FIDUCIAL") or is_ref(r"(?:MH|SCREW)"):
        return "mount"
    if has(r"TEST[-_ ]?POINT|单个焊盘|独立焊盘|测试点") or is_ref("TP"):
        return "pad"
    if has(r"TF-SMD|MICRO[-_ ]?SD|TF卡|SD[-_ ]?CARD") or {"DAT0", "CMD", "CLK"} <= pins:
        return "sd"
    if has(r"CONN|HDR-|HEADER|FPC|WAFER|排针|排母|插座|接线端子|烧录|TYPE[- ]?C|USB[-_ ]?[ABC]|XT[36]0") or is_ref(r"(?:J|P|CN|USB|CON)"):
        return "port"
    if has(r"CRYSTAL|晶振|石英|(?:K|M)HZ") or is_ref("Y"):
        return "clock"
    if has(r"LED[-_0-9 ]|发光二极管") or is_ref("LED"):
        return "led"
    if has(r"NTC|SDNT|热敏"):
        return "ntc"
    if has(r"光耦|OPTO|PC817|EL817|TLP\d"):
        return "opto"
    if has(r"SW[-_]SMD|SWITCH|按键|拨码") or is_ref(r"(?:SW|KEY)"):
        return "button"
    if has(r"TVS|SM[BAC]J|SM712|TPD\dE|ESD|PESD"):
        return "tvs"
    if has(r"BZT|ZENER|稳压二极管"):
        return "zener"
    if has(r"\bFILTER|共模|DLW\d"):
        return "filter"
    if has(r"\bCAP[-_ ]|贴片电容|MLCC|\bC0[2468]0[235]|\d+\s*[NPUMµ]F\b") or is_ref(r"(?:C|EC)"):
        return "cap"
    if has(r"电阻|\bRES[-_ ]|\bR0[2468]0[235]|Ω") or is_ref(r"(?:R|RN)"):
        return "res"
    if has(r"IND[-_]SMD|INDUCTOR|电感|\d+\s*[NUMµ]H\b") or is_ref("L"):
        return "coil"
    if is_ref("FB") or has(r"磁珠|FERRITE"):
        return "bead"
    if is_ref("F") or has(r"FUSE|保险丝"):
        return "fuse"
    if is_ref("D") or has(r"DIODE|二极管|SOD-"):
        return "diode"
    if {"G", "S", "D"} <= pins or has(r"MOSFET|AO340[01]|CJ2310"):
        return "mos"
    if is_ref("Q") or {"B", "C", "E"} <= pins:
        return "transistor"
    if has(r"STM32|GD32|CH32|ATMEGA|ESP32|MSP430|RP20[34]0|NRF52|单片机") or len([p for p in pins if re.match(r"P[A-K]\d", p)]) > 5:
        return "mcu"
    if has(r"MAX16054"):
        return "toggle"
    if has(r"IP530|IP531|IP532"):
        return "bank"
    if has(r"BQ25|TP405|MCP738|IP232|充电") or {"ISET", "VSET", "TS"} <= pins:
        return "charge"
    if has(r"DW0[17]|FS312|电池保护"):
        return "battery_guard"
    if has(r"TPS259|电子保险") or {"ILM", "OVLO"} <= pins:
        return "efuse"
    if has(r"MA(?:600|730|732|702)|AS(?:504[78]|5600)|MT6701|磁编码"):
        return "angle"
    if has(r"BMI0?88|ICM[-_ ]?\d{4}|MPU[-_ ]?\d{4}|BMI270|陀螺仪"):
        return "imu"
    if {"CANH", "CANL"} <= pins or has(r"TJA10[45]|SN65HVD23|MCP256[12]|CAN收发"):
        return "can"
    if {"RO", "DI", "A", "B"} <= pins or has(r"MAX3?485|SP3485|RS[-_ ]?485"):
        return "rs485"
    if has(r"CH34[012]|CP210|FT232"):
        return "usb_serial"
    if has(r"TPS61\d|MT3608|升压"):
        return "boost"
    if has(r"TPS54\d|MP1605|MP1584|MP2276|LM2596|降压"):
        return "buck"
    if has(r"\bLDO|ME62[01]|AMS1117|AP2112|XC620|TLV7\d") or is_ref("LDO"):
        return "ldo"
    if {"SW", "VIN"} <= pins or {"SW", "FB"} <= pins:
        return "switching"
    if {"VIN", "VOUT"} <= pins:
        return "supply"
    if has(r"EEPROM|W25Q|AT24C|GD25Q"):
        return "memory"
    if has(r"LM358|LM324|OPA\d|运放"):
        return "amp"
    if has(r"DRV88|TB6612|L298|电机驱动"):
        return "driver"
    if is_ref(r"(?:IC|U)") or has(r"QFN|QFP|SOIC|SOP-|BGA"):
        return "ic"
    return "unknown"


# Explain each circuit as a task, then describe its operating principle.
LESSONS = {
    "charge": ("电池充电", "控制送进电池的电流和电压", "充电芯片会随着电池状态调整充电速度。看设置脚连的电阻和状态脚连的灯，可分清哪一边在设参数，哪一边在报状态。"),
    "battery_guard": ("电池保护", "在电池状态异常时限制充放电", "保护芯片检查电池两端的电压，必要时切断通路。电池负端和板上的地可能隔着开关，要分开看。"),
    "bank": ("充电与升压供电", "管理外部供电、电池和输出之间的能量流动", "有外部输入时可以给电池充电。使用电池时，开关和电感反复存放能量，抬高输出电压。按键和灯是另一组控制、显示信号。"),
    "boost": ("升压供电", "从较低的电压得到较高的电压", "开关接通时电感储存能量，关断时电感和电源一起向输出送能量。芯片根据反馈脚测得的电压，调整每次开关的导通时间。"),
    "buck": ("降压供电", "把较高的供电电压降下来", "芯片快速接通、断开输入，电感让电流平缓变化，输出电容减小电压起伏。反馈脚把结果送回芯片调整。"),
    "ldo": ("线性稳压", "给需要较低电压的零件提供稳定电源", "芯片比较输出电压和内部基准，调节内部器件，让输出接近目标值。输入和输出的电压差乘以负载电流，大致就是芯片要散掉的热功率。"),
    "switching": ("开关变换", "用开关和储能元件改变供电电压", "找开关脚接到哪只电感，再看电感另一头接输入还是输出，才能分清升压或降压。"),
    "supply": ("电源通路", "把电从输入脚送到输出脚", "VIN、VOUT 标出了两端。是否调压、能带多大负载要看具体芯片。"),
    "efuse": ("电子保险", "在电源异常时保护下游零件", "芯片监测电源，超过设定范围时可限制电流或关断。故障脚可以把异常报告给指示灯或控制器。"),
    "toggle": ("按键控制开关", "让短暂的按压变成能保持的开关状态", "按键刚接触时可能反复通断。控制芯片先排除这些小抖动，再切换并保持输出，让后级知道该开还是关。"),
    "enable": ("电源开关控制", "用一根控制线决定后级是否工作", "EN 是使能脚。电阻或开关改变这个脚的电压，从而允许或禁止芯片工作。高电平还是低电平有效要查手册。"),
    "mcu": ("主控与程序", "读取输入、执行程序，再控制其他零件", "主控按时钟的节拍工作。沿信号线能找到它可能读写的对象，实际做了什么要看固件。"),
    "clock": ("时钟节拍", "为数字芯片提供稳定节拍", "晶体配合芯片内的振荡电路产生周期信号。两端的负载电容会影响起振和频率。"),
    "angle": ("磁角度检测", "把磁场方向变成可读取的角度数据", "磁铁旋转时，传感器感受到的磁场方向随之变化。传感器把方向换成数字，主控再通过信号线读取。"),
    "imu": ("运动感知", "测量加速度或转动快慢", "传感器把运动变成数字，主控可以连续读取这些数来估计姿态。实际启用了哪些测量要看配置。"),
    "camera": ("摄像头接口", "传输图像数据和摄像头控制信号", "像素数据线运送颜色或亮度，时钟告诉接收端何时读取，同步线标出一行或一帧的边界。"),
    "sd": ("存储卡接口", "让控制器读写存储卡", "命令线告诉卡要做什么，数据线运送内容，时钟让两边步调一致。卡里存什么取决于程序。"),
    "memory": ("数据存储", "保存程序或数据", "控制器发出地址和读写命令，存储芯片再接收或返回数据。"),
    "can": ("CAN 通信", "把板内的发送、接收信号和外部总线互相转换", "收发器把逻辑信号变成两根线之间的电压差。接收时比较两根线，可减小同时影响两根线的干扰。"),
    "rs485": ("RS-485 通信", "让板上的串行数据沿一对线传输", "收发器用 A、B 两根线的电压差表达数据。方向控制脚决定什么时候发送、什么时候接收。"),
    "usb_serial": ("USB 转串口", "让 USB 设备和串口设备交换数据", "转换芯片把 USB 数据包和逐位发送的串口信号互相翻译。"),
    "driver": ("电机驱动", "用控制信号调节电机得到的电流", "驱动芯片内部有一组电子开关，按输入信号改变电机两端的电压。"),
    "amp": ("模拟信号处理", "对连续变化的电压进行处理", "比较两只输入脚，看看输出有没有绕回输入。反馈接法会改变放大倍数或比较方式。"),
    "load": ("负载开关", "用小信号控制较大的负载电流", "开关管的控制脚接收电信号，改变另外两脚之间的导通状态。控制线和负载电流要分开看。"),
    "opto": ("光耦传信", "用光把控制信号传到另一侧", "输入侧的发光二极管发光，输出侧的光敏器件接收光并改变导通状态。两侧若共用同一条地线，整块板仍有电连接。"),
    "step": ("步进控制接口", "把步进脉冲和方向信号送到外部驱动器", "驱动器通过脉冲计数确定步数，通过方向线选择旋转方向。每个脉冲对应的角度还取决于电机与驱动器的配置。"),
    "servo": ("舵机接口", "引出舵机的控制线和供电线", "舵机接收控制指令，再由内部电路驱动电机。图上的线名不能确定实际脉冲宽度。"),
    "hall": ("霍尔检测接口", "接入外部磁场传感器的信号", "磁场变化会改变传感器的输出。接到采样脚可能读连续电压，接到普通输入脚也可能只读开关状态。"),
    "sonic": ("测距接口", "引出触发和回波信号", "发出触发信号后等待回波。两者的时间差可以用来估算距离。"),
    "debug": ("下载与调试", "让调试器和主控交换指令与数据", "调试器通过时钟和数据等信号读写主控，帮助下载程序、查找错误。"),
    "setup": ("启动与设置", "在启动或配置时选择工作方式", "开关选择电路的连接方式，电阻让未操作时的电平有默认值。具体哪一档对应什么功能要看程序和原图。"),
    "led": ("状态指示", "把电路状态变成能看到的灯光", "电流沿正确方向通过发光二极管时灯会亮。串联电阻可以限制电流。灯亮代表什么要看另一端由谁控制。"),
    "usb": ("USB 外形接口", "把外部线缆接到板内电路", "先分清供电、地和信号。Type-C 的 CC 脚常用来识别连接方式，接口外形本身不能证明它在传 USB 数据。"),
    "serial": ("串口接口", "让两个设备逐位交换数据", "发送线送出数据，接收线读取数据。要正确通信，还要核对速率和电平。"),
    "i2c": ("I²C 接口", "让多个器件共用时钟和数据线", "时钟线规定节拍，数据线传地址和内容。总线空闲时通常靠上拉电阻拉高。"),
    "spi": ("SPI 接口", "按时钟节拍在芯片间交换数据", "控制端用片选指定通信对象，再用时钟协调发送和读取。"),
    "battery": ("电池连接", "把电池接到供电或充电电路", "先找电池正端和负端，再分别追到充电、电源或保护元件。不同名字的负端要分开核对。"),
    "power": ("供电接口", "让供电和回流线接到板外", "看同一组电源线还接了哪只芯片的输入脚或输出脚，才能判断电从哪边来。"),
    "io": ("外部信号连接", "在板内和板外之间引出信号", "同一接口可以同时带有信号、供电和地。沿每一根信号线找另一端，才能判断它在传什么。"),
    "pad": ("焊接与测量", "把板内的线引到可接触的位置", "测试点把一组网络引到裸露的金属位置，独立焊盘也可能用于接线。具体用途以装配说明为准。"),
    "buffer": ("电源滤波与保护", "减小供电起伏或吸收短暂尖峰", "跨接在供电和地之间的电容能短时间存放电荷，保护二极管则可能在电压突升时导通。"),
    "mount": ("机械安装", "给安装、固定或定位留出位置", "机械孔用来定位或固定电路板，只有找到有线名的焊盘才能判断它还接了哪条线。"),
    "ic": ("芯片周边", "从脚名和外围连线辨认芯片任务", "先区分供电与信号，再查型号对应的引脚表。当前线索不足以判定具体功能。"),
    "unknown": ("局部连接", "查清这组零件之间的联系", "先沿同名线找两端，再看中间隔着什么元件。缺少明确的脚名或型号时，保留多种可能。"),
    "remote": ("远处的独立区域", "区分距离主板较远且没有原理图对应的零件", "这些零件与主板之间有明显的空间间隔。先单独查看，不能仅凭线名相同就认为两片区域之间有铜线。"),
}


PASSIVE = {"cap", "coil", "diode", "tvs", "zener", "res", "ntc", "fuse", "bead", "filter", "unknown"}
CONVERT = {"ldo", "buck", "boost", "switching", "supply", "efuse", "charge", "bank"}
PORT_TYPES = [
    ("camera", r"DCMI|CAMERA|MIPI_CSI"), ("debug", r"SWD|SWCLK|JTAG|烧录"),
    ("can", r"CAN\d*_?[HL]\b"), ("rs485", "485"), ("step", "STEP+ER"),
    ("servo", "SERVO"), ("hall", "HALL"), ("sonic", "SONIC|ECHO"),
    ("i2c", r"I2C|SDA|SCL"), ("spi", r"SPI|MOSI|MISO"), ("serial", r"U?S?ART\d|\b[RT]XD?\b"),
    ("enable", r"\bEN\b"),
]
NET_TYPES = [
    (r"SWDIO|SWCLK|JTAG", "连接调试器，帮助下载程序或检查主控。"),
    (r"OSC|XTAL", "和主控的时钟有关，沿它找晶体与配套电容。"),
    (r"BOOT|RESET|NRST", "关系到芯片如何启动或重新开始运行。"),
    (r"CC[12]\b", "可能用于识别 Type-C 插线方向和供电角色，先核对接法。"),
    (r"CAN\d*_?[HL]\b|485_?\d*[AB]\b", "总线信号的一半，找到另一半，成对看。"),
    (r"DCMI", "摄像头接口的一根线，用来传图像、时钟或控制信息。"),
    (r"SDIO|SDMMC", "存储卡接口的一根线。CLK 给节拍，CMD 传命令，D 加数字传数据。"),
    (r"SDA|SCL", "两线通信常见标记。SDA 运数据，SCL 给节拍。"),
    (r"MISO|CIPO", "通常由外设向控制器返回数据。"),
    (r"MOSI|COPI", "通常由控制器把数据送到外设。"),
    (r"SCK|SCLK|SPI", "串行通信的一根线。时钟脚负责节拍，片选脚指定通信对象。"),
    (r"UART|USART|[TR]XD?\b", "可能用于串行收发。TX 表示发送，RX 表示接收，方向要看以哪端为准。"),
    (r"STE[P]+ER|PULSE|_DIR", "可能控制步进驱动器。脉冲告诉它走几步，方向线告诉它往哪走。"),
    (r"ELECTROMAGNET", "接到电磁铁一侧，沿它找控制通断的开关管。"),
    (r"ADC|HALL", "可能用来读取传感器的电压或开关状态。"),
    (r"SERVO", "可能向舵机传递位置等控制指令。"),
    (r"#?CHG|#PG|STAT|FLT", "通常用于报告充电、电源或故障状态。"),
    (r"\bEN\b|ENABLE", "可能是使能信号，控制另一部分电路是否工作。"),
    (r"\bFB\b", "把部分输出电压送回芯片，帮助它调节输出。"),
    (r"\bSW\b", "可能是开关变换的节点。看看有没有接电感。"),
    (r"KEY|BUTTON", "可能把按键动作传到控制脚。"),
]


class Board:
    def __init__(self, d):
        self.parts = d.get("parts", {})
        self.alias = d.get("aliases", {})
        self.links = {n: [] for n in d.get("ends", {}) if n}
        self.names, self.kind, self.nets, self.pins = {}, {}, {}, {}
        for r, part in self.parts.items():
            pinmap = defaultdict(list)
            self.pins[r] = pinmap
            tags = []
            for number, pin in part.get("pins", {}).items():
                n, label = pin[0], (pin[1] or "") if len(pin) > 1 else ""
                tags.append(label.upper())
                if n:
                    pinmap[n].append((number, label))
                    self.links.setdefault(n, [])
            self.kind[r] = identify(r, part, tags)
            self.names[r] = str(part.get("model") or part.get("lib") or part.get("value") or part.get("fp") or "")
            self.nets[r] = list(pinmap)
            for n in pinmap:
                self.links[n].append(r)
        self.remote = self.distant_cluster()
        self.groups, self.owner = defaultdict(list), {}
        self.assign()

    def distant_cluster(self):
        # A detached unpaired group can share names with the actual board.
        # Require a conspicuous empty gap and many parts on each side.
        coords = [(r, p["xy"]) for r, p in self.parts.items() if p.get("xy")]
        if len(coords) < 12 or not any(self.parts[r].get("page") for r, _ in coords):
            return set()
        for i in (0, 1):
            pairs = sorted((xy[i], r) for r, xy in coords)
            gap, pivot = max((b[0]-a[0], j) for j, (a, b) in enumerate(zip(pairs, pairs[1:]), 1))
            if gap > max(15, (pairs[-1][0]-pairs[0][0]) * .45) and 5 <= pivot <= len(coords)-5:
                for side in (pairs[:pivot], pairs[pivot:]):
                    if all(not self.parts[r].get("page") for _, r in side):
                        return {r for _, r in side}
        return set()

    def labels(self, n):
        return " ".join([n, *self.alias.get(n, [])])

    def net_on(self, r, pattern):
        return [n for n, entries in self.pins[r].items()
                if any(re.fullmatch(pattern, label, re.I) for _, label in entries)]

    def endpoint(self, r, n):
        number, label = self.pins[r][n][0]
        tag = f"（{label}）" if label and str(number) != label else ""
        return f"{r} 的 {number} 脚{tag}"

    def nearby(self, r, n):
        return [u for u in self.links[n] if u != r and (u in self.remote) == (r in self.remote)]

    def distance(self, a, b):
        p, q = self.parts[a], self.parts[b]
        if p.get("xy") and q.get("xy"):
            return dist(p["xy"][:2], q["xy"][:2])
        if p.get("page") == q.get("page") and p.get("sy") and q.get("sy"):
            return dist(p["sy"], q["sy"])
        return float("inf")

    def put(self, r, kind, key=""):
        self.owner[r] = (kind, key)
        self.groups[kind, key].append(r)

    def port_kind(self, r):
        nets = self.nets[r]
        if any("DCMI" in n for n in nets):
            return "camera"
        if len(nets) > 14:
            return "io"
        if self.is_usb(r) and any(re.fullmatch("D[PN][A-Z]", n, re.I) for n in nets):
            return "usb"
        wires = " ".join(self.labels(n) for n in nets).upper()
        text = " ".join([r, self.names[r], wires]).upper()
        for k, pattern in PORT_TYPES:
            if re.search(pattern, wires if k == "debug" else text):
                return k
        if self.is_usb(r):
            return "usb"
        # BAT- is also a common return for signal and power connectors.
        named_battery = re.fullmatch(r"(?:V?BAT(?:T(?:ERY)?)?|电池)\d*", r.split("@")[0], re.I)
        positive = any(re.fullmatch(r"(?:V?BAT|B)\+", n, re.I) for n in nets)
        negative = any(re.fullmatch(r"(?:V?BAT|B)-", n, re.I) for n in nets)
        if named_battery or "电池" in self.names[r] or (
                positive and negative and not any(signal(n) and not anonymous(n) for n in nets)):
            return "battery"
        if nets and all(not signal(n) for n in nets):
            return "power"
        return "io"

    def is_usb(self, r):
        return self.kind[r] == "port" and bool(re.search(
            r"USB|TYPE[-_ ]?C", r + self.names[r] + str(self.parts[r].get("fp") or ""), re.I))

    def assign(self):
        for r, k in self.kind.items():
            nets = self.nets[r]
            if r in self.remote:
                self.put(r, "remote")
            elif k == "pad":
                self.put(r, "battery" if any(re.fullmatch(r"V?BAT[+-]?", n, re.I) for n in nets) else "pad")
            elif k == "button":
                touches_toggle = any(self.kind[u] == "toggle" for n in nets if signal(n) for u in self.nearby(r, n))
                self.put(r, "toggle" if touches_toggle else "setup")
            elif k in ("mos", "transistor"):
                self.put(r, "load", r)
            elif k == "opto":
                # A series resistor may be the only route from an optocoupler to the named line.
                trail = [b for n in nets if signal(n) for a in self.nearby(r, n)
                         if self.kind[a] == "res" for b in self.nets[a] if signal(b)]
                self.put(r, "step" if any("STEP" in self.labels(n).upper() for n in trail) else "opto")
            elif k not in PASSIVE and k != "port":
                self.put(r, k, r if k in CONVERT | {"mcu", "ic", "angle", "imu", "driver", "memory", "amp", "usb_serial"} else "")

        for r, k in self.kind.items():
            if k != "port" or r in self.owner:
                continue
            category = self.port_kind(r)
            if category == "io" and len(self.nets[r]) <= 6:
                switch = next((u for n in self.nets[r] if signal(n) for u in self.nearby(r, n)
                               if self.kind[u] in ("mos", "transistor")), None)
                if switch:
                    self.put(r, *self.owner[switch])
                    continue
            self.put(r, category)

        # Grow functional groups through local nets only. A ground or supply
        # shared by dozens of ICs is a poor reason to put them in one module.
        for _ in range(4):
            found = []
            for r in self.parts:
                if r in self.owner:
                    continue
                choices = []
                for n in self.nets[r]:
                    if not signal(n) or len(self.links[n]) > 80:
                        continue
                    for u in self.nearby(r, n):
                        if u in self.owner:
                            k, key = self.owner[u]
                            weight = {"io": 7, "mcu": 6, "pad": 5, "led": 0, "clock": 0, "setup": 1}.get(k, 2)
                            choices.append((weight, self.distance(r, u), k, key))
                if choices:
                    found.append((r, *min(choices)[2:]))
            if not found:
                break
            for item in found:
                self.put(*item)

        for r in self.parts:
            if r in self.owner:
                continue
            rails = [n for n in self.nets[r] if power(n)]
            if rails and self.kind[r] in {"cap", "tvs", "fuse", "bead", "zener", "diode"}:
                self.put(r, "buffer", rails[0])
            else:
                self.put(r, "unknown", self.parts[r].get("page") or "")

    def power_io(self, r):
        vin = self.net_on(r, r"VIN|IN|V[+]IN|VBUS")
        vout = self.net_on(r, r"OUT|VOUT(?:\s*\(TAB\))?|SYS")
        for sw in self.net_on(r, r"SW|LX|PH"):
            coils = [u for u in self.nearby(r, sw) if self.kind[u] == "coil"]
            far = [n for u in coils for n in self.nets[u] if n != sw and not ground(n)]
            if self.kind[r] in ("buck", "switching") and not vout:
                vout = [n for n in far if n not in vin]
            if self.kind[r] == "boost" and not vin:
                vin = far
        if self.kind[r] == "bank":
            vin += self.net_on(r, r"BAT")
        return unique(vin), unique(vout)

    def io(self, category, anchor, nets):
        signals = [n for n in nets if signal(n)]
        rails = [n for n in nets if power(n)]
        main = [n for n in signals if not anonymous(n)] or signals
        if category in CONVERT:
            vin, out = self.power_io(anchor)
            return vin, out
        if category == "battery_guard":
            return [n for n in rails if "+" in n], self.net_on(anchor, r"S1|S2")
        if category == "toggle":
            return self.net_on(anchor, "IN"), self.net_on(anchor, "OUT")
        if category == "load":
            return self.net_on(anchor, "G|B"), self.net_on(anchor, "D|C")
        if category == "can":
            return self.net_on(anchor, "D|TXD|R|RXD"), [n for n in signals if re.search(r"CAN\d*_?[HL]$", n, re.I)]
        if category == "rs485":
            return self.net_on(anchor, "RO|DI"), self.net_on(anchor, "A|B")
        if category == "step":
            return [n for n in main if any("STEP" in a.upper() for a in self.alias.get(n, []))], [n for n in main if "STEP" in n.upper()]
        if category == "enable":
            other = [n for n in self.nets[anchor] if signal(n) and not re.fullmatch(r"EN|CC[12]", n, re.I)]
            return other, [n for n in signals if n.upper() == "EN"]
        if category == "led":
            return [n for n in main if not anonymous(n)] or rails or signals, []
        if category == "camera":
            return [n for n in main if "I2C" in n], [n for n in main if "DCMI" in n]
        if category == "clock":
            return [n for n in main if "OUT" in n], [n for n in main if "IN" in n]
        if category in {"power", "battery", "buffer"}:
            return rails, [n for n in nets if ground(n)]
        if category == "remote":
            return [], []
        if category == "io" and not rails:
            return main, []
        return rails, main

    def follow_one(self, r, n, kinds, allowed):
        """Follow a specific series element, for example a gate resistor or an inductor."""
        for u in self.nearby(r, n):
            if self.kind[u] not in kinds or u not in allowed or len(self.nets[u]) != 2:
                continue
            other = next(b for b in self.nets[u] if b != n)
            if ground(other):
                continue
            yield u, other

    def route(self, refs, anchor, left, right):
        """Find an inspection path using only measured incidences, never a guessed wire."""
        if not self.nets[anchor]:
            return ["p:" + anchor]
        allowed = set(refs)
        first = [n for n in left if n in self.nets[anchor]]
        last = [n for n in right if n not in first]
        category = self.owner[anchor][0]
        if category in {"buffer", "power", "battery", "pad", "remote"}:
            n = next((x for x in self.nets[anchor] if not ground(x)), self.nets[anchor][0])
            near = self.nearby(anchor, n)
            trace = ["p:" + anchor, "n:" + n]
            if near:
                u = min(near, key=lambda u: (self.kind[u] in PASSIVE, self.kind[u] == "pad", self.distance(anchor, u)))
                trace.append("p:" + u)
            return trace
        if category == "battery_guard":
            pins = self.net_on(anchor, "S1|S2")
            if len(pins) > 1:
                return ["n:" + pins[0], "p:" + anchor, "n:" + pins[1]]
        if category == "buck" and first:
            for n in self.net_on(anchor, "SW|LX|PH"):
                for coil, output in self.follow_one(anchor, n, {"coil"}, allowed):
                    if output in last:
                        return ["n:" + first[0], "p:" + anchor, "n:" + n, "p:" + coil, "n:" + output]
        prefix = (["n:" + first[0]] if first else []) + ["p:" + anchor]
        if category == "toggle" and first and last:
            button = next((r for r in self.nearby(anchor, first[0]) if self.kind[r] == "button"), None)
            if button:
                prefix.insert(0, "p:" + button)
            for res, output in self.follow_one(anchor, last[0], {"res"}, allowed):
                return prefix + ["n:" + last[0], "p:" + res, "n:" + output]
        if category == "load" and first:
            for res, source in self.follow_one(anchor, first[0], {"res"}, allowed):
                if signal(source):
                    prefix = ["n:" + source, "p:" + res] + prefix
                    break
        if category == "step":
            for n in self.nets[anchor]:
                if not signal(n):
                    continue
                for res, source in self.follow_one(anchor, n, {"res"}, allowed):
                    if source in left:
                        prefix = ["n:" + source, "p:" + res, "n:" + n, "p:" + anchor]
        if category == "led":
            for n in self.nets[anchor]:
                if not signal(n):
                    continue
                for res, source in self.follow_one(anchor, n, {"res"}, allowed):
                    end = next((b for b in self.nets[anchor] if b != n and not ground(b)), None)
                    return ["n:" + source, "p:" + res, "n:" + n, "p:" + anchor] + (["n:" + end] if end else [])
                driver = next((u for u in self.nearby(anchor, n) if self.kind[u] not in PASSIVE), None)
                if driver:
                    return ["p:" + driver, "n:" + n, "p:" + anchor]
        queue, seen = deque([(anchor, prefix)]), {anchor}
        fallback = prefix
        while queue:
            r, route = queue.popleft()
            options = sorted(self.nets[r], key=lambda n: (n not in last, not signal(n), anonymous(n)))
            for n in options:
                if "n:" + n in route:
                    continue
                path = route + ["n:" + n]
                neighbors = [u for u in self.nearby(r, n) if u not in seen]
                if n in last or not last:
                    if neighbors and not ground(n):
                        nxt = min(neighbors, key=lambda u: (self.kind[u] in PASSIVE, u not in allowed, self.distance(r, u)))
                        return path + ["p:" + nxt]
                    if n in last:
                        return path
                if len(path) > len(fallback):
                    fallback = path
                if signal(n) and len(path) < 10:
                    for u in neighbors:
                        if u in allowed and self.kind[u] in PASSIVE | {"opto", "led"}:
                            seen.add(u)
                            queue.append((u, path + ["p:" + u]))
        return fallback


    def usb_note(self, r):
        if not self.is_usb(r):
            return ""
        vbus = self.net_on(r, "VBUS")
        data = self.net_on(r, r"D[Pn+-]\d*")
        custom = [n for n in self.net_on(r, "GND")
                  if not ground(n) and not re.fullmatch(r"V?BAT-|B-|[A-Z]*GND[_-]\d+", n, re.I)]
        pin = f"VBUS 接 {brief(vbus)}。" if vbus else ""
        if data:
            pin += f"数据位置接 {brief(data)}。"
        if custom:
            pin += f"标作 GND 的脚接到 {brief(custom)}。"
        if any(re.search(r"(?:^|[+_])(?:[6-9]|[1-9]\d+)V", n) for n in vbus):
            return f"注意，{r} 的 {pin}这是特殊接法，切勿按普通 USB 口接电脑。"
        if custom or any("USB" not in n.upper() for n in data):
            return f"{r} 的{pin}可能是自定义接口，先核对线序和电压。"
        return pin

    def explain_part(self, r):
        k, nets = self.kind[r], self.nets[r]
        group = self.owner[r][0]
        val = self.parts[r].get("value") or ""
        desc = self.names[r] if not val or val == self.names[r] else f"{val} {self.names[r]}"
        header = f"{r}（{desc}）" if desc else r
        rails = [n for n in nets if power(n)]
        sig = [n for n in nets if signal(n)]
        gnd = [n for n in nets if ground(n)]
        focus = (sig or rails or gnd or [None])[0]
        peers = self.nearby(r, focus) if focus else []
        neighbor = min(peers, key=lambda u: (self.kind[u] in PASSIVE, self.distance(r, u)), default=None)
        relation = f"沿 {focus} 可找到{self.endpoint(neighbor, focus)}。" if neighbor else ""
        tied = f"接到 {brief(nets, 4)}。" if nets else "未读到带线名的引脚，实际接法待确认。"
        roles = {
            "ntc": "是负温度系数热敏电阻。温度升高时阻值减小，配合分压电路可把温度变化变为电压变化。",
            "tvs": "可能是瞬态抑制二极管。出现电压尖峰时它能短暂分流，限制两端电压。",
            "zener": "可能用来限制两端的电压，先看哪一脚朝向电源。",
            "coil": "是电感，电流流过时会把能量存进磁场，减缓电流变化。",
            "diode": "是二极管，电流容易沿一个方向通过，反方向较难通过。",
            "led": "是发光二极管，正向电流流过时发光。灯的具体含义要追到控制端确认。",
            "filter": "可能用来减弱信号线上的高频干扰。内部哪两脚相通要对照器件图。",
            "bead": "可能是磁珠，常让直流电通过并减弱高频干扰。",
            "fuse": "可能是保险元件，用来限制异常大电流造成的损害。",
            "button": "是开关，改变触点之间是否相通。不同位置的接法要查触点图。",
            "port": "是连接口。" + self.usb_note(r),
            "pad": "是测试点或接线焊盘，方便接触这条线。",
            "mos": "可作为电子开关。栅极 G 相对源极 S 的电压影响漏极 D 与源极之间的通断。",
            "transistor": "可能是开关管，用较小的控制信号影响另一路电流。",
            "cap": "是电容，会短暂存放电荷，减缓两端电压变化。",
            "res": "是电阻，常用来限制电流、分配电压或设定默认电平。",
            "unknown": "的具体类型还不能确定。"
        }
        role = roles.get(k, "可能负责" + LESSONS.get(k, LESSONS["unknown"])[1] + "。")
        if k == "cap" and rails and gnd:
            role = f"跨接在 {rails[0]} 与地之间，可能用于电源去耦。负载电流突变时，电容可以短暂提供电流，减小电压波动。"
        if k == "cap" and group == "clock":
            role = "可能给晶体提供合适的负载电容，帮助时钟稳定工作。"
        if k == "res":
            labels = {tag.upper() for n in sig for u in self.nearby(r, n) for _, tag in self.pins[u][n]}
            if group == "led" and any(self.kind[u] == "led" for u in peers):
                role = "可能串在指示灯旁，限制通过灯的电流。"
            elif labels & {"FB", "VSENSE"}:
                role = "接在电压反馈脚上，可能和另一只电阻一起决定输出电压。"
            elif labels & {"CC1", "CC2"} and gnd:
                role = "把 Type-C 的识别脚拉向地，可能用来告诉对端这里需要供电。"
            elif labels & {"ISET", "VSET", "ILM", "TS"}:
                role = "连到参数设置或检测脚，阻值会影响芯片的工作条件。"
            elif len(sig) == 2 and group in ("can", "rs485", "setup") and re.match(r"120(?:R|Ω|$)", str(val)):
                role = "可能是总线终端电阻，帮助减少信号在线缆末端反弹。"
            elif sig and (rails or gnd) and not re.match(r"^0(?:R|Ω|$)", str(val)):
                target = (gnd or rails)[0]
                role = f"把 {brief(sig)} 通过电阻连到 {target}，另一端没人驱动时电压会向它靠近。"
            elif labels & {"G"}:
                role = "接到开关管的栅极，可限制切换瞬间的充放电电流。"
        if not nets and k != "mount":
            role = "按型号或符号推测，" + role
        if group == "remote":
            role += "它远离已配对区域，跨区连接需复核。"
        if k == "mount" and not nets:
            tied = "没有读到电气连接。"
        return header + role + tied + relation

    def explain_net(self, n):
        refs = self.links[n]
        labels = self.labels(n).upper()
        alias = f"图上也标作 {brief(self.alias[n])}。" if self.alias.get(n) else ""
        if ground(n):
            role = "是这组电路的电压参考，也常是电流的回路。不同名称的地需分别核对。"
        elif n.upper() in ("BAT-", "B-"):
            role = "可能是电池负端。与 GND 分开标记时，要找两者之间有没有保护开关。"
        elif power(n):
            role = "看起来是供电线。名字提示设计意图，具体电压要靠测量确认。"
        else:
            role = next((text for pattern, text in NET_TYPES if re.search(pattern, labels)), "")
            if not role:
                roles = unique(label for r in refs for _, label in self.pins[r][n] if label and not label.isdigit())
                role = (f"连到标有 {brief(roles)} 的脚，可从这些脚判断用途。" if roles
                        else "表示同组的电气连接，信号方向还要看器件和接法。")
        if anonymous(n):
            role = "是自动编号的线。" + role
        if len(refs) == 1:
            role += "这里只找到一个零件，不能据此判断已接到其他电路。"
        if any(u in self.remote for u in refs) and any(u not in self.remote for u in refs):
            role += "两个相距较远的区域都用了这个名字，需单独核对。"
        ordered = sorted(refs, key=lambda u: (u in self.remote, self.kind[u] in PASSIVE, self.kind[u] == "pad"))
        ends = brief([self.endpoint(u, n) for u in ordered[:3]])
        return n + " " + role + alias + (f"可查看{ends}。" if ends else "还没有对应的零件。")

    def module(self, index, key, refs):
        k, _ = key
        title, purpose, how = LESSONS[k]
        anchor = next((r for r in refs if self.kind[r] == k), refs[0])
        nets = unique(n for r in refs for n in self.nets[r])
        left, right = self.io(k, anchor, nets)
        trace = self.route(refs, anchor, left, right)
        trace_nets = [item[2:] for item in trace if item.startswith("n:")]
        trace_refs = [item[2:] for item in trace if item.startswith("p:")]
        priority = unique([*trace_nets, *left, *right, *(n for n in nets if not anonymous(n) and not ground(n)), *nets])
        evidence = [self.endpoint(anchor, n) + " 接 " + n for n in priority if n in self.nets[anchor]][:3]
        if k in CONVERT and left and right:
            title += f" · {brief(left, 2)} → {right[0]}"
        elif k == "buffer" and left:
            title = f"{left[0]} 的滤波与保护"
        elif k == "load":
            title += " · " + (right or [anchor])[0]
            if right and "ELECTROMAGNET" in right[0]:
                title = "电磁铁开关 · " + right[0]
            if self.net_on(anchor, "S") and any(ground(n) for n in self.net_on(anchor, "S")):
                how += "这里源极接地，开关管控制的是负载回到地的那一段。"
        elif key[1] and k != "unknown":
            title += f" · {anchor}"
        if k == "step" and any(self.kind[r] == "opto" for r in refs):
            how += LESSONS["opto"][2]
        if k in {"usb", "rs485", "step", "servo", "serial", "hall", "sonic", "i2c", "debug", "enable"}:
            note = next((self.usb_note(r) for r in refs if self.usb_note(r)), "")
            if note:
                how += note
        if k == "remote":
            evidence = [f"这片区域有 {len(refs)} 个零件，包括 {brief(refs)}"]
        elif self.names[anchor] and self.kind[anchor] not in PASSIVE:
            evidence.insert(0, f"图中 {anchor} 标为 {self.names[anchor]}")
        if evidence:
            how += " " + "，".join(evidence) + "。"
        if trace_nets:
            check = "按顺序点 " + " → ".join(t[2:] for t in trace) + "，逐段看高亮线是否落在对应的脚上。这是查图顺序。"
        else:
            check = f"先在图上找到 {anchor}，核对型号、封装和是否存在带线名的焊盘。"
        directions = {
            "led": ("控制端或电源", "灯的亮灭"),
            "clock": ("芯片内的振荡电路", "稳定的时钟节拍"),
            "mount": ("安装位置", "固定或对齐板子"),
            "remote": ("跨区连接待核对", "跨区连接待核对"),
            "setup": ("开关位置", "配置脚的电平"),
            "opto": ("输入侧电流", "另一侧开关状态"),
            "load": ("控制脚电平", "负载通断"),
            "buffer": ("供电起伏", "减小波动"),
        }
        default_in, default_out = directions.get(k, ("输入端待核对", "输出端待核对"))
        inp = brief(left) or default_in
        out = brief(right) or default_out
        if k in {"buffer", "battery", "power"}:
            inp = brief(left) or "供电端待核对"
            out = default_out if k == "buffer" else "相连的电源支路，方向待核对"
        if k in {"can", "rs485"}:
            inp, out = "逻辑侧 " + inp, "总线侧 " + out + "（双向）"
        if k in {"mcu", "io", "serial", "camera", "i2c", "spi", "debug", "usb", "pad", "sd", "angle", "imu", "setup", "opto", "hall", "sonic", "unknown", "ic"} and right:
            out = "相关信号 " + out
        uncertain = k in {"ic", "remote", "unknown"} or not self.nets[anchor] or (k in CONVERT and not (left and right))
        if not self.nets[anchor] and k != "mount":
            how = "没有读到这只器件的有效连线，以下只说明可能的用途。" + how
        return dict(id=f"{k}-{index}", title=title, purpose=purpose, how=how, input=inp, output=out,
                    parts=unique([*refs, *trace_refs]), nets=priority[:12], trace=trace, check=check,
                    confidence="待确认" if uncertain else "推断")

    def result(self):
        order = ["power", "usb", "battery", "charge", "battery_guard", "bank", "toggle", "enable", "boost",
                 "buck", "ldo", "efuse", "mcu", "clock", "angle", "camera", "imu", "sd", "can", "rs485",
                 "load", "step", "driver", "opto", "servo", "hall", "sonic", "setup", "serial", "i2c", "spi",
                 "debug", "led", "io", "pad", "buffer", "mount", "remote", "unknown"]
        groups = sorted(self.groups, key=lambda key: order.index(key[0]) if key[0] in order else 20)
        modules = [self.module(i, key, self.groups[key]) for i, key in enumerate(groups, 1)]
        focus = [k for (k, _), m in zip(groups, modules) if m["confidence"] == "推断"]
        focus = sorted(unique(focus), key=lambda k: 0 if k in {"angle", "camera", "imu", "step", "bank", "driver", "toggle", "load"} else 2 if k in {"battery", "power", "usb", "io", "pad", "buffer", "clock"} else 1)
        goals = [LESSONS[k][0] for k in focus]
        if goals:
            goal = "从型号和接线看，这块板可能涉及" + brief(goals, 5) + "。"
            if self.remote:
                goal += "远离主板的那组零件已单独列出。"
            if any("切勿" in self.usb_note(r) for r in self.parts):
                goal += "有 USB 外形的接口采用特殊电压标记，切勿直接接电脑。"
        else:
            goal = "现有型号和连线不足以推断整板任务，请先核对图纸与引脚。"
        return dict(goal=goal, modules=modules, parts={r: self.explain_part(r) for r in self.parts},
                    nets={n: self.explain_net(n) for n in self.links},
                    ports=[r for r, k in self.kind.items() if k in ("port", "sd", "pad")])


def analyze(d: dict) -> dict:
    """Build a local teaching guide without changing the parsed board."""
    return Board(d).result()

<div align="center">

<img src="artwork/tracecat.png" width="82" height="82" alt="TraceCat">

# TraceCat

**点一下原理图上的引脚，在 PCB 上找到同一根线。**

[![下载 TraceCat.exe · Windows x64](docs/download.svg)](https://github.com/fightingZane/TraceCat/releases/latest/download/TraceCat.exe)

[下载 30 秒宣传片](https://github.com/fightingZane/TraceCat/releases/download/v1.0.0/TraceCat.mp4)　·　[版本说明与文件校验](https://github.com/fightingZane/TraceCat/releases/latest)　·　[从源码运行](#从源码运行)

[![点击下载完整宣传片，查看双灯板元件查询与同步追线演示](docs/preview.gif)](https://github.com/fightingZane/TraceCat/releases/download/v1.0.0/TraceCat.mp4)

</div>

## 双击就能开始

下载 [TraceCat.exe](https://github.com/fightingZane/TraceCat/releases/latest/download/TraceCat.exe)，在 Windows x64 上双击运行。无需安装 Python 或配置模型密钥。程序优先使用系统 WebView2，无法启动独立窗口时会尝试本机浏览器。

第一次打开会看到一块虚构的双灯指示板。也可以把嘉立创 EDA 专业版的 `.epro` 或 `.epro2` 文件拖进窗口，在本机完成解析，再导出可离线打开的 HTML 讲义。

## 从一个按键开始

打开内置的**双灯指示板**。这是一块用代码生成的虚构电路，有两条并联的支路。为什么松开按键后，只有黄灯会熄灭？

1. 在 **部件查询** 点开关 `SW1`，或按 `/` 搜索 `SW1.2`。右侧浮窗显示引脚和相连的器件。点另一个元件可直接换对象，按 Esc 关闭。
2. 进入 **原理讲解 → PCB 讲解**，点「按下才亮的黄灯」。画面自动移到开关。点「下一段」，跟着注释看电流怎样从 `SW1` 的 2 脚经过限流电阻 `R2`，到达黄灯 `LED2` 的正极。「展开原理」可以查看具体引脚和走线。
3. 在 **原理图讲解** 选「两条并联支路」这页，点「按键支路」。对照上方的「常亮支路」，可以看到绿灯的电流绕开了开关，所以松开按键只会切断黄灯的回路。
4. 在 **对照讲解** 的「功能目录」选「按下才亮的黄灯」。用「按功能」看一段电路，切到「逐线看」核对 `SW_OUT` 如何连接 `SW1.2` 和 `R2.1`。点任一侧的引脚或线，另一侧会自动定位。关掉「自动跟随」可以只看高亮。关闭查询浮窗会回到原步骤。

![双灯指示板的对照讲解，两张图同步标出按键、限流电阻和黄灯，注释指向 R2](docs/demo.png)

| 想做什么 | 从哪里进 |
| --- | --- |
| 按功能、类别、页码或接口找引脚 | 部件查询 → 分类索引 |
| 看整块板的模块和走线 | 原理讲解 → PCB 讲解 |
| 选图纸页，按图纸上的分区读 | 原理讲解 → 原理图讲解 |
| 一步一步核对焊盘与原理图 | 原理讲解 → 对照讲解 |
| 看整板分工、精读内容和解析依据 | 原理讲解 → 更多资料，内容随工程变化 |

## 从源码运行

推荐使用 Windows 11 x64、Python 3.13 和 PowerShell。首次启动时，未构建桌面窗口的源码版使用本机浏览器。

```powershell
git clone https://github.com/fightingZane/TraceCat.git
cd TraceCat
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py
```

需要手动选择浏览器时，运行 `.\.venv\Scripts\python.exe app.py --no-open --port 18726 --status url.txt`，打开 `url.txt` 中的本机地址。按 Ctrl+C 停止该服务。

点「导入工程」或拖入文件。单个文件上限 64 MiB，暂不支持加密包。多板工程会分开显示。按住拖动平移，滚轮缩放，点「全图」复位。使用「导出讲义」保存可独立打开的 HTML。

## 测试与构建

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -B tools/offline.py
```

第二条命令生成 `dist/离线讲义/demo.html`。如果想从导入入口测试同一电路，运行下面的命令，在当前目录生成一份虚构工程。

```powershell
.\.venv\Scripts\python.exe -c "from pathlib import Path; import demo; Path('demo.epro2').write_bytes(demo.archive())"
```

构建 Windows 独立程序还需要 .NET Framework 4.x 的 x64 C# 编译器、.NET SDK 和 WebView2 Runtime。构建脚本从 NuGet 缓存读取指定版本的 WebView2 SDK。首次构建可用下列命令准备缓存并打包。

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-build.txt
dotnet new classlib -o build/sdk
dotnet add build/sdk package Microsoft.Web.WebView2 --version 1.0.4370.26
.\.venv\Scripts\python.exe -B tools/build.py
```

生成的程序位于 `dist/TraceCat.exe`。WebView2 窗口不可用时会尝试系统浏览器。

## 数据与判断边界

- 原文件只读。解析结果默认保存在 `%LOCALAPPDATA%\PCB-Learn-Open\projects`，可用 `PCB_LEARN_OPEN_HOME` 修改数据根目录。本机服务只监听回环地址，不提供多用户认证。
- 缓存与讲义可能包含文件名、器件、网络、坐标和预览。公开分享前请自行核对内容。仓库仅附虚构示例。
- 自动讲解来自位号、型号、引脚和连接关系。箭头表示读图顺序。整条网络高亮时可能包含其他分支。缺少布线记录时只能标出已知的端点。
- 原理图按页独立分区，优先参考图中的分框和标题。缺少明确分框时，程序根据器件在图上的位置和连接关系推测分区，结果可能与设计者的意图有出入。
- 接线关系不能证明实际电平、固件行为或实物导通。请用原始 EDA 工程和实测结果核对关键结论。

## 源码导航

- `importer.py`、`legacy.py`、`pro.py`、`render.py` 解析工程与预览。
- `analyze.py` 按功能归类，`walk.py` 从网络两端生成追线步骤，`demo.py` 定义示例和逐段讲解。
- `sheet_regions.py` 识别每页原理图的分区，`assets/guide.js` 控制分段讲解、画面定位和图上注释。
- `library.py` 管理本机工程和离线导出，`app.py` 启动服务，`assets/` 包含交互界面，`tools/ReaderWindow.cs` 实现 Windows 窗口。

[MIT License](LICENSE)

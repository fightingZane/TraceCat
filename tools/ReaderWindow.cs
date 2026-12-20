using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyTitle("TraceCat")]
[assembly: AssemblyProduct("TraceCat · PCB 学习台")]

internal static class Program
{
    private static string logFolder;
    private static int exitCode;

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern int SetCurrentProcessExplicitAppUserModelID(string appId);

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            logFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PCB-Learn-Open");
            if (args.Length != 2 || String.IsNullOrWhiteSpace(args[1]))
                throw new ArgumentException("Expected a local URL and a WebView2 data directory.");
            var profile = new DirectoryInfo(args[1]);
            if (profile.Parent == null) throw new ArgumentException("Invalid WebView2 data directory.");
            logFolder = profile.Parent.FullName;

            Uri url;
            if (!args[0].StartsWith("http://127.0.0.1:", StringComparison.Ordinal) ||
                !Uri.TryCreate(args[0], UriKind.Absolute, out url) || url.Host != "127.0.0.1" ||
                url.UserInfo.Length != 0 || url.Port < 1 || url.AbsolutePath != "/" ||
                !args[0].StartsWith("http://127.0.0.1:" + url.Port + "/", StringComparison.Ordinal))
                throw new ArgumentException("Expected the TraceCat loopback URL.");

            SetCurrentProcessExplicitAppUserModelID(Environment.GetEnvironmentVariable("PCB_LEARN_OPEN_APP_ID") ?? "TraceCat.Open.Reader");
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += (sender, e) => Fail(e.Exception);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Run(url, profile.FullName);
        }
        catch (Exception ex)
        {
            Log(ex);
            return 1;
        }
        return exitCode;
    }

    // Resolve SDK types inside the exception boundary, including missing DLLs.
    private static void Run(Uri url, string profile)
    {
        CoreWebView2Environment.SetLoaderDllFolderPath(AppDomain.CurrentDomain.BaseDirectory);
        using (var window = new ReaderWindow(url, profile))
        using (var context = new ApplicationContext())
        {
            window.FormClosed += delegate { context.ExitThread(); };
            window.Start();
            Application.Run(context);
        }
    }

    internal static void Log(Exception error)
    {
        try
        {
            Directory.CreateDirectory(logFolder);
            File.AppendAllText(Path.Combine(logFolder, "window-error.log"),
                DateTime.Now.ToString("s") + " " + error + Environment.NewLine);
        }
        catch (Exception) { } // An unwritable profile must not cause another dialog.
    }

    internal static void Fail(Exception error)
    {
        if (exitCode != 0) return;
        exitCode = 1;
        Log(error);
        Application.ExitThread();
    }
}

internal sealed class ReaderWindow : Form
{
    private readonly Uri startUrl;
    private readonly string profile;
    private WebView2 view;
    private readonly Timer startup = new Timer { Interval = 30000 };
    private CoreWebView2 core;
    private bool loaded, ready;
    private int dpi = 96;
    private string lastState;

    internal ReaderWindow(Uri url, string userDataFolder)
    {
        startUrl = url;
        profile = userDataFolder;
        Text = "TraceCat";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleMode = AutoScaleMode.None;
        StartPosition = FormStartPosition.Manual;
        FormBorderStyle = FormBorderStyle.None;
        Bounds = Screen.FromPoint(Cursor.Position).WorkingArea;
        view = new WebView2 { Dock = DockStyle.Fill };
        Controls.Add(view);
        startup.Tick += delegate { startup.Stop(); Program.Fail(new TimeoutException("WebView2 startup timeout.")); };
    }

    internal void Start()
    {
        dpi = (int)GetDpiForWindow(Handle);
        var work = Screen.FromHandle(Handle).WorkingArea;
        int w = Math.Min(ScalePx(1420), work.Width * 96 / 100);
        int h = Math.Min(ScalePx(930), work.Height * 96 / 100);
        Bounds = new Rectangle(work.X + (work.Width - w) / 2, work.Y + (work.Height - h) / 2, w, h);
        SetTheme(Object.Equals(0, Microsoft.Win32.Registry.GetValue(
            @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
            "AppsUseLightTheme", 1)));
        Environment.SetEnvironmentVariable("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", view.DefaultBackgroundColor.ToArgb().ToString("X8"));
        startup.Start();
        BeginInvoke(new Action(InitializeBrowser));
    }

    private async void InitializeBrowser()
    {
        try
        {
            // Different one-file launches extract the host under different paths.
            // Keep existing reading sessions alive when their browser profile is busy.
            CoreWebView2Environment env;
            for (int slot = 0; ; slot++)
            {
                string folder = slot == 0 ? profile : profile + "-window-" + slot;
                try
                {
                    env = await CoreWebView2Environment.CreateAsync(null, folder);
                    if (IsDisposed) return;
                    if (view.Handle == IntPtr.Zero) throw new InvalidOperationException("WebView2 window creation failed.");
                    await view.EnsureCoreWebView2Async(env);
                    break;
                }
                catch (COMException error)
                {
                    const int ResourceBusy = unchecked((int)0x800700AA);
                    if (error.ErrorCode != ResourceBusy || slot >= 2 || IsDisposed) throw;
                    // Retrying with another environment requires a new control.
                    var previous = view;
                    view = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = previous.DefaultBackgroundColor };
                    Controls.Remove(previous);
                    previous.Dispose();
                    Controls.Add(view);
                }
            }
            if (IsDisposed) return;
            core = view.CoreWebView2;
            view.AllowExternalDrop = true;
            var settings = core.Settings;
            settings.IsNonClientRegionSupportEnabled = true;
            settings.AreDefaultContextMenusEnabled = false;
            settings.AreBrowserAcceleratorKeysEnabled = false;
            settings.AreDevToolsEnabled = false;
            settings.AreHostObjectsAllowed = false;
            settings.IsStatusBarEnabled = false;
            settings.IsGeneralAutofillEnabled = false;
            settings.IsPasswordAutosaveEnabled = false;
            settings.IsBuiltInErrorPageEnabled = false;
            settings.IsWebMessageEnabled = true;
            view.KeyDown += (sender, e) =>
            {
                if (e.KeyCode != Keys.F5 && e.KeyData != (Keys.Control | Keys.R)) return;
                e.Handled = true;
                BeginInvoke(new Action(core.Reload));
            };
            core.PermissionRequested += (sender, e) => e.State = CoreWebView2PermissionState.Deny;
            core.LaunchingExternalUriScheme += (sender, e) => e.Cancel = true;
            core.FrameNavigationStarting += (sender, e) => e.Cancel = true;
            core.NavigationStarting += (sender, e) =>
            {
                if (Local(e.Uri)) return;
                e.Cancel = true;
                if (e.IsUserInitiated && !e.IsRedirected) OpenLink(e.Uri);
            };
            core.NewWindowRequested += (sender, e) =>
            {
                e.Handled = true;
                if (e.IsUserInitiated) OpenLink(e.Uri);
            };
            core.DownloadStarting += (sender, e) =>
            {
                string url = e.DownloadOperation.Uri;
                if (!Local(url) || new Uri(url).AbsolutePath != "/export") e.Cancel = true;
            };
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All,
                CoreWebView2WebResourceRequestSourceKinds.All);
            core.WebResourceRequested += (sender, e) =>
            {
                string url = e.Request.Uri;
                if (!Local(url) && !url.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
                    e.Response = env.CreateWebResourceResponse(null, 403, "Forbidden", "");
            };
            core.WebMessageReceived += OnMessage;
            core.DocumentTitleChanged += delegate
            {
                if (Local(core.Source) && !String.IsNullOrWhiteSpace(core.DocumentTitle))
                    Text = core.DocumentTitle;
            };
            core.ProcessFailed += (sender, e) =>
            {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                    Program.Fail(new InvalidOperationException("WebView2 " + e.ProcessFailedKind));
            };
            core.NavigationCompleted += (sender, e) =>
            {
                // A download cancels its own navigation. Only gate the initial document.
                if (loaded) return;
                startup.Stop();
                if (!e.IsSuccess || !Local(core.Source))
                {
                    Program.Fail(new InvalidOperationException("Navigation failed: " + e.WebErrorStatus));
                    return;
                }
                loaded = true;
                Show();
                view.Focus();
            };
            core.Navigate(startUrl.AbsoluteUri);
        }
        catch (Exception ex) { Program.Fail(ex); }
    }

    private bool Local(string value)
    {
        Uri uri;
        return Uri.TryCreate(value, UriKind.Absolute, out uri) && uri.Scheme == Uri.UriSchemeHttp &&
               uri.UserInfo.Length == 0 && uri.Host == startUrl.Host && uri.Port == startUrl.Port;
    }

    private void OpenLink(string value)
    {
        Uri uri;
        if (!Local(core.Source) || !Uri.TryCreate(value, UriKind.Absolute, out uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
            uri.UserInfo.Length != 0 || uri.Host.Length == 0) return;
        if (Local(value)) { core.Navigate(uri.AbsoluteUri); return; }
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception ex) { Program.Log(ex); }
    }

    private void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!Local(e.Source) || !Local(core.Source)) return;
        string message;
        try { message = e.TryGetWebMessageAsString(); }
        catch (ArgumentException) { return; }
        switch (message)
        {
            case "ready":
                ready = true;
                lastState = null;
                SendState();
                break;
            case "minimize": WindowState = FormWindowState.Minimized; break;
            case "maximize":
                WindowState = WindowState == FormWindowState.Maximized
                            ? FormWindowState.Normal : FormWindowState.Maximized;
                break;
            case "close": BeginInvoke(new Action(Close)); break;
            case "dark": SetTheme(true); break;
            case "light": SetTheme(false); break;
        }
    }

    private void SendState()
    {
        if (!ready || WindowState == FormWindowState.Minimized || !Local(core.Source)) return;
        var state = WindowState == FormWindowState.Maximized ? "host-maximized" : "host-normal";
        if (state == lastState) return;
        core.PostWebMessageAsString(state);
        lastState = state;
    }

    private void SetTheme(bool dark)
    {
        BackColor = dark ? Color.FromArgb(22, 37, 44) : Color.White;
        view.DefaultBackgroundColor = dark ? Color.FromArgb(14, 24, 30) : Color.FromArgb(244, 246, 247);
        int mode = dark ? 1 : 0, noBorder = -2;
        DwmSetWindowAttribute(Handle, 20, ref mode, 4);      // DWMWA_USE_IMMERSIVE_DARK_MODE
        DwmSetWindowAttribute(Handle, 34, ref noBorder, 4);  // DWMWA_BORDER_COLOR, Windows 11+
    }

    protected override void Dispose(bool disposing)
    {
        ready = false;
        if (disposing) startup.Dispose();
        base.Dispose(disposing);
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(IntPtr hwnd);

    [StructLayout(LayoutKind.Sequential)]
    private struct MinMaxInfo
    {
        public Point reserved, maxSize, maxPosition, minTrack, maxTrack;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WindowRect
    {
        public int left, top, right, bottom;
    }

    private int ScalePx(int dip) { return (dip * dpi + 48) / 96; }

    private const int WS_THICKFRAME = 0x00040000;

    // WinForms uses CreateParams when restoring a saved client size. Advertising a frame
    // there after creation adds its thickness again, although WM_NCCALCSIZE removed it.
    protected override CreateParams CreateParams
    {
        get
        {
            var p = base.CreateParams;
            p.Style |= 0x000B0000; // WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX
            if (!IsHandleCreated) p.Style |= WS_THICKFRAME;
            return p;
        }
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        Padding = new Padding(WindowState == FormWindowState.Normal ? ScalePx(4) : 0);
        SendState();
    }

    // WebView2 owns a child HWND. Keep a thin native rim so edge hit tests reach this form.
    private int HitTest(IntPtr packed)
    {
        if (WindowState != FormWindowState.Normal) return 1;
        long coords = packed.ToInt64();
        var p = PointToClient(new Point((short)coords, (short)(coords >> 16)));
        int rim = Padding.Left;
        bool left = p.X < rim, right = p.X >= ClientSize.Width - rim;
        if (p.Y < rim) return left ? 13 : right ? 14 : 12;                         // HTTOP*
        if (p.Y >= ClientSize.Height - rim) return left ? 16 : right ? 17 : 15;  // HTBOTTOM*
        return left ? 10 : right ? 11 : 1;                                       // HTLEFT/RIGHT/CLIENT
    }

    protected override void WndProc(ref Message m)
    {
        switch (m.Msg)
        {
            case 0x0083: // WM_NCCALCSIZE: extend content over the native caption
                m.Result = IntPtr.Zero;
                return;
            case 0x0084: // WM_NCHITTEST
                m.Result = (IntPtr)HitTest(m.LParam);
                return;
            case 0x007C: // WM_STYLECHANGING: preserve native resize and snap on style updates
                base.WndProc(ref m);
                if (m.WParam.ToInt64() == -16) // GWL_STYLE, STYLESTRUCT.styleNew
                    Marshal.WriteInt32(m.LParam, 4, Marshal.ReadInt32(m.LParam, 4) | WS_THICKFRAME);
                return;
            case 0x0024: // WM_GETMINMAXINFO: all coordinates relative to the active monitor
                base.WndProc(ref m);
                var info = (MinMaxInfo)Marshal.PtrToStructure(m.LParam, typeof(MinMaxInfo));
                var screen = Screen.FromHandle(m.HWnd);
                var work = screen.WorkingArea;
                info.maxPosition = new Point(work.Left - screen.Bounds.Left, work.Top - screen.Bounds.Top);
                info.maxSize = new Point(work.Width, work.Height);
                info.minTrack = new Point(Math.Min(ScalePx(580), work.Width), Math.Min(ScalePx(410), work.Height));
                Marshal.StructureToPtr(info, m.LParam, false);
                return;
            case 0x02E0: // WM_DPICHANGED: adopt Windows' suggested bounds
                dpi = (int)(m.WParam.ToInt64() & 0xffff);
                var rect = (WindowRect)Marshal.PtrToStructure(m.LParam, typeof(WindowRect));
                Bounds = Rectangle.FromLTRB(rect.left, rect.top, rect.right, rect.bottom);
                return;
        }
        base.WndProc(ref m);
    }
}

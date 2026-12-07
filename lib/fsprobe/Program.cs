// fsprobe — 全屏判定探针（常驻，只吐 JSON，不画窗口）
//
// 用法：
//   fsprobe.exe --watch      常驻，状态变化时向 stdout 吐一行 JSON，另外每 2 秒
//                            吐一次心跳行；从 stdin 读到 probe 立刻回一行当前状态
//   fsprobe.exe --once       判一次，输出一行 JSON，退出
//
// 为什么要有这个进程：
//   Node 没有 Win32 绑定，装原生模块不适合随 Hana App 分发；PowerShell 每次冷启动
//   带 Add-Type 要 1.2–1.5 秒，太慢。编译成 20 KB 的 .NET Framework 小程序，单次
//   判定 90 毫秒左右，Windows 10/11 自带运行时。
//
// 编译（本机 .NET Framework 4.x 自带 csc）：
//   csc /nologo /codepage:65001 /target:exe /optimize+ /out:fsprobe.exe Program.cs
//
// 判据两条合起来用：
//   1. SHQueryUserNotificationState 返回 2（忙）、3（Direct3D 独占全屏）、4（演示模式）
//      → 微软这个接口本来就是给「这时候别弹通知」用的，独占全屏的游戏会落到 3
//   2. 前台窗口盖满所在显示器整块、没有标题栏、也不是桌面壳 → 无边框全屏
//      这一条兜住浏览器全屏看视频那种：系统仍然报「可接收通知」，但画面已经被占满
//
// 输出字段：
//   fullscreen  是否该静默（两条判据任一成立）
//   level       0 正常 / 1 无边框全屏 / 2 独占或系统免打扰
//   quns        Windows 通知状态的原始值
//   covers      窗口是否盖满整块屏
//   caption     窗口有没有标题栏
//   app         前台进程名
//   title       前台窗口标题
//   reason      这次是按哪条判据判的（给人看的一句话）

using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

class FsProbe
{
    [StructLayout(LayoutKind.Sequential)]
    struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }

    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int idx);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr mon, ref MONITORINFO mi);
    [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);

    static readonly object gate = new object();
    static string lastLine = "";

    static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);

        bool once = false;
        foreach (string a in args)
        {
            if (a == "--once") once = true;
        }

        if (once)
        {
            Console.WriteLine(Sample());
            return 0;
        }

        // 常驻：先吐一行当前状态，别让父进程启动后干等
        string first = Sample();
        lock (gate) { lastLine = first; }
        Write(first);

        bool running = true;

        // stdout 走到头：父进程没了，自己收摊，别留孤儿进程
        Thread reader = new Thread(() =>
        {
            try
            {
                string line;
                while ((line = Console.In.ReadLine()) != null)
                {
                    if (line.Trim() == "probe")
                    {
                        Write(Sample());
                    }
                    else if (line.Trim() == "quit")
                    {
                        running = false;
                        Environment.Exit(0);
                    }
                }
            }
            catch { }
            running = false;
            Environment.Exit(0);
        });
        reader.IsBackground = true;
        reader.Start();

        int tick = 0;
        while (running)
        {
            Thread.Sleep(400);
            tick++;
            string line = Sample();

            bool changed;
            lock (gate)
            {
                changed = line != lastLine;
                if (changed) lastLine = line;
            }

            // 变了立刻说；没变每 2 秒补一次心跳，父进程据此判断我还活着
            if (changed || tick % 5 == 0) Write(line);
        }
        return 0;
    }

    static void Write(string line)
    {
        try
        {
            Console.Out.WriteLine(line);
            Console.Out.Flush();
        }
        catch { Environment.Exit(0); }
    }

    static string Sample()
    {
        IntPtr hwnd = GetForegroundWindow();
        IntPtr shell = GetShellWindow();

        int q;
        SHQueryUserNotificationState(out q);

        RECT rect;
        GetWindowRect(hwnd, out rect);

        MONITORINFO mi = new MONITORINFO();
        mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
        GetMonitorInfo(MonitorFromWindow(hwnd, 2), ref mi);

        int style = GetWindowLong(hwnd, -16);
        bool caption = (style & 0x00C00000) != 0;
        bool covers = rect.Left <= mi.rcMonitor.Left && rect.Top <= mi.rcMonitor.Top
                   && rect.Right >= mi.rcMonitor.Right && rect.Bottom >= mi.rcMonitor.Bottom;

        string app = "";
        string title = "";
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        try
        {
            Process p = Process.GetProcessById((int)pid);
            app = p.ProcessName;
            title = p.MainWindowTitle ?? "";
        }
        catch { }

        int level = 0;
        string reason = "前台是普通窗口";

        if (q == 3) { level = 2; reason = "系统报告 Direct3D 独占全屏"; }
        else if (q == 2) { level = 2; reason = "系统报告正忙（全屏应用或演示）"; }
        else if (q == 4) { level = 2; reason = "系统报告演示模式"; }
        else if (covers && !caption && hwnd != shell) { level = 1; reason = "窗口盖满整屏且无标题栏"; }

        bool fullscreen = level > 0;

        StringBuilder sb = new StringBuilder(256);
        sb.Append('{');
        sb.Append("\"fullscreen\":").Append(fullscreen ? "true" : "false");
        sb.Append(",\"level\":").Append(level);
        sb.Append(",\"quns\":").Append(q);
        sb.Append(",\"covers\":").Append(covers ? "true" : "false");
        sb.Append(",\"caption\":").Append(caption ? "true" : "false");
        sb.Append(",\"app\":\"").Append(Esc(app)).Append('"');
        sb.Append(",\"title\":\"").Append(Esc(Shorten(title, 120))).Append('"');
        sb.Append(",\"reason\":\"").Append(Esc(reason)).Append('"');
        sb.Append('}');
        return sb.ToString();
    }

    static string Shorten(string s, int n)
    {
        if (string.IsNullOrEmpty(s)) return "";
        return s.Length <= n ? s : s.Substring(0, n);
    }

    static string Esc(string s)
    {
        if (string.IsNullOrEmpty(s)) return "";
        return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\n", " ").Replace("\r", " ");
    }
}

# 替你点在某个窗口里点击用的 sidecar
#
# 一行 JSON 请求，一行 JSON 响应。给「替你点」App 用。
# 两套解释器都能跑：机器上有 PowerShell 7 就用 7，没有就用 Windows 自带的 5.1。
# 两边的 .NET 不是一回事，程序集名字和引用方式都不同，所以下面按版本分支。
#
# 设计底线（跟 Hana 内置 computer 工具的区别就在这三条）：
#   1. 不动系统光标（不调 SetCursorPos / mouse_event / SendInput）
#   2. 不抢键盘焦点（不调 SetForegroundWindow / SetFocus）
#   3. 所有输入必须带目标窗口 hwnd，坐标只在这个窗口里解释
#
# 能力来源：UI Automation pattern 优先，其次目标窗口消息（PostMessage / WM_SETTEXT）。
# 做不到就明说做不到，绝不偷偷退回真实鼠标。

$ErrorActionPreference = 'Stop'

# 控制台编码：Node 侧统一 UTF-8，中文不能乱。
# 5.1 默认是系统 ANSI，不设就会把中文打成乱码。
try {
  [Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
  [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
} catch { }

$script:psFlavor = if ($PSVersionTable.PSEdition -eq 'Core') { 'core' } else { 'desktop' }

# 5.1（.NET Framework）里叫 System.Drawing，7（.NET 9）里叫 System.Drawing.Common。
# 名字给错就是一句「找不到程序集」，所以这里必须先分岔。
if ($script:psFlavor -eq 'core') { Add-Type -AssemblyName System.Drawing.Common } else { Add-Type -AssemblyName System.Drawing }
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName WindowsBase
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$csSource = @'
using System;
using System.Text;
using System.Threading;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class QShou
{
    // ── DPI ───────────────────────────────────────────────────────
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern IntPtr GetThreadDpiAwarenessContext();
    [DllImport("user32.dll")] static extern int GetAwarenessFromDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern int GetDpiForWindow(IntPtr hwnd);

    public static string ApplyDpi()
    {
        // -4 = DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2
        try { if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return "per-monitor-v2"; } catch { }
        // 设不上不一定是失败：pwsh 7 的 exe 清单已经声明过 DPI 感知，
        // 这时 SetProcessDpiAwarenessContext 返回 false，但实际已经是高的那档。
        // 所以去问一句现在真实是哪一档，别把已经够用的情况报成 system。
        try
        {
            int awareness = GetAwarenessFromDpiAwarenessContext(GetThreadDpiAwarenessContext());
            if (awareness == 2) return "per-monitor";
            if (awareness == 1) return "system";
            if (awareness == 0) return "unaware";
        } catch { }
        try { if (SetProcessDPIAware()) return "system"; } catch { }
        return "none";
    }

    // ── 窗口枚举与属性 ────────────────────────────────────────────
    delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLengthW(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out int lpdwProcessId);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);
    [DllImport("user32.dll")] static extern IntPtr ChildWindowFromPointEx(IntPtr hWndParent, POINT pt, uint flags);
    [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT point);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr hWnd, ref POINT lpPoint);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }

    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
    [DllImport("kernel32.dll")] static extern ulong GetTickCount64();
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);

    public static IntPtr RootOf(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return IntPtr.Zero;
        IntPtr root = GetAncestor(hwnd, 2); // GA_ROOT
        return root == IntPtr.Zero ? hwnd : root;
    }

    public static string Title(IntPtr hwnd)
    {
        int len = GetWindowTextLengthW(hwnd);
        if (len <= 0) return "";
        StringBuilder sb = new StringBuilder(len + 2);
        GetWindowTextW(hwnd, sb, sb.Capacity);
        return sb.ToString();
    }

    public static string ClassName(IntPtr hwnd)
    {
        StringBuilder sb = new StringBuilder(256);
        GetClassNameW(hwnd, sb, sb.Capacity);
        return sb.ToString();
    }

    public static int[] Rect(IntPtr hwnd)
    {
        RECT r;
        // 优先 DWM 扩展边框：GetWindowRect 在 Win10+ 会把看不见的阴影算进去
        if (DwmGetWindowAttribute(hwnd, 9 /*DWMWA_EXTENDED_FRAME_BOUNDS*/, out r, Marshal.SizeOf(typeof(RECT))) == 0)
        {
            if (r.Right - r.Left > 0 && r.Bottom - r.Top > 0)
                return new int[] { r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top };
        }
        if (GetWindowRect(hwnd, out r))
            return new int[] { r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top };
        return new int[] { 0, 0, 0, 0 };
    }

    public static int Pid(IntPtr hwnd)
    {
        int pid;
        GetWindowThreadProcessId(hwnd, out pid);
        return pid;
    }

    public static IntPtr[] TopWindows()
    {
        List<IntPtr> list = new List<IntPtr>();
        EnumWindows(delegate(IntPtr h, IntPtr l) { list.Add(h); return true; }, IntPtr.Zero);
        return list.ToArray();
    }

    public static long IdleMs()
    {
        LASTINPUTINFO li = new LASTINPUTINFO();
        li.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
        if (!GetLastInputInfo(ref li)) return -1;
        ulong now = GetTickCount64();
        uint last = li.dwTime;
        // dwTime 是 32 位 tick，做回绕处理
        uint nowLow = (uint)(now & 0xFFFFFFFF);
        uint diff = nowLow - last;
        return (long)diff;
    }

    // ── 输入消息 ──────────────────────────────────────────────────
    [DllImport("user32.dll", SetLastError = true)] static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, string lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, StringBuilder lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern uint MapVirtualKey(uint uCode, uint uMapType);

    const uint WM_SETTEXT = 0x000C;
    const uint WM_GETTEXT = 0x000D;
    const uint WM_GETTEXTLENGTH = 0x000E;
    const uint WM_KEYDOWN = 0x0100;
    const uint WM_KEYUP = 0x0101;
    const uint WM_CHAR = 0x0102;
    const uint WM_MOUSEMOVE = 0x0200;
    const uint WM_LBUTTONDOWN = 0x0201;
    const uint WM_LBUTTONUP = 0x0202;
    const uint WM_LBUTTONDBLCLK = 0x0203;
    const uint WM_RBUTTONDOWN = 0x0204;
    const uint WM_RBUTTONUP = 0x0205;
    const uint WM_RBUTTONDBLCLK = 0x0206;
    const uint WM_MOUSEWHEEL = 0x020A;
    const int MK_LBUTTON = 0x0001;
    const int MK_RBUTTON = 0x0002;

    public static IntPtr ChildAt(IntPtr root, int screenX, int screenY)
    {
        if (root == IntPtr.Zero) return IntPtr.Zero;
        POINT p;
        p.X = screenX;
        p.Y = screenY;
        if (!ScreenToClient(root, ref p)) return root;
        // CWP_SKIPINVISIBLE(1) | CWP_SKIPTRANSPARENT(2)
        IntPtr child = ChildWindowFromPointEx(root, p, 0x0001 | 0x0002);
        return child == IntPtr.Zero ? root : child;
    }

    static int MakeLParam(int x, int y) { return (y << 16) | (x & 0xFFFF); }

    public static void PostClick(IntPtr hwnd, int screenX, int screenY, bool right, int count)
    {
        if (count < 1) count = 1;
        POINT p;
        p.X = screenX;
        p.Y = screenY;
        if (!ScreenToClient(hwnd, ref p)) throw new Exception("ScreenToClient 失败");
        int lp = MakeLParam(p.X, p.Y);
        uint down = right ? WM_RBUTTONDOWN : WM_LBUTTONDOWN;
        uint up = right ? WM_RBUTTONUP : WM_LBUTTONUP;
        uint dbl = right ? WM_RBUTTONDBLCLK : WM_LBUTTONDBLCLK;
        int mk = right ? MK_RBUTTON : MK_LBUTTON;
        PostMessage(hwnd, WM_MOUSEMOVE, IntPtr.Zero, new IntPtr(lp));
        Thread.Sleep(6);
        int clicks = (count == 2) ? 2 : 1;
        for (int i = 0; i < clicks; i++)
        {
            uint msg = (i == 1) ? dbl : down;
            PostMessage(hwnd, msg, new IntPtr(mk), new IntPtr(lp));
            Thread.Sleep(24);
            PostMessage(hwnd, up, IntPtr.Zero, new IntPtr(lp));
            Thread.Sleep(45);
        }
    }

    public static void PostScroll(IntPtr hwnd, int screenX, int screenY, int delta)
    {
        // WM_MOUSEWHEEL 的 lParam 是屏幕坐标，不是客户区
        int lp = MakeLParam(screenX, screenY);
        int wp = (delta << 16);
        if (!PostMessage(hwnd, WM_MOUSEWHEEL, new IntPtr(wp), new IntPtr(lp)))
            throw new Exception("滚轮消息投递失败");
    }

    public static void PostDrag(IntPtr hwnd, int x1, int y1, int x2, int y2, int steps)
    {
        if (steps < 2) steps = 2;
        POINT a;
        a.X = x1; a.Y = y1;
        if (!ScreenToClient(hwnd, ref a)) throw new Exception("ScreenToClient 失败");
        int lp1 = MakeLParam(a.X, a.Y);
        PostMessage(hwnd, WM_MOUSEMOVE, IntPtr.Zero, new IntPtr(lp1));
        PostMessage(hwnd, WM_LBUTTONDOWN, new IntPtr(MK_LBUTTON), new IntPtr(lp1));
        Thread.Sleep(16);
        for (int i = 1; i <= steps; i++)
        {
            POINT p;
            p.X = x1 + (x2 - x1) * i / steps;
            p.Y = y1 + (y2 - y1) * i / steps;
            if (!ScreenToClient(hwnd, ref p)) continue;
            PostMessage(hwnd, WM_MOUSEMOVE, new IntPtr(MK_LBUTTON), new IntPtr(MakeLParam(p.X, p.Y)));
            Thread.Sleep(12);
        }
        POINT b;
        b.X = x2; b.Y = y2;
        if (ScreenToClient(hwnd, ref b))
            PostMessage(hwnd, WM_LBUTTONUP, IntPtr.Zero, new IntPtr(MakeLParam(b.X, b.Y)));
    }

    // BM_CLICK：让按钮自己发命令，跳过命中测试和鼠标状态机
    public static void PostBmClick(IntPtr hwnd)
    {
        PostMessage(hwnd, 0x00F5, IntPtr.Zero, IntPtr.Zero);
    }

    public static void PostKey(IntPtr hwnd, int vk, bool down)
    {
        int scan = (int)MapVirtualKey((uint)vk, 0);
        int lParam = 1 | (scan << 16);
        if (!down) lParam |= (1 << 30) | unchecked((int)(1u << 31));
        uint msg = down ? WM_KEYDOWN : WM_KEYUP;
        if (!PostMessage(hwnd, msg, new IntPtr(vk), new IntPtr(lParam)))
            throw new Exception("按键消息投递失败");
    }

    public static string GetText(IntPtr hwnd)
    {
        int len = (int)SendMessageW(hwnd, WM_GETTEXTLENGTH, IntPtr.Zero, IntPtr.Zero);
        if (len <= 0) return "";
        if (len > 100000) len = 100000;
        StringBuilder sb = new StringBuilder(len + 2);
        SendMessageW(hwnd, WM_GETTEXT, new IntPtr(sb.Capacity), sb);
        return sb.ToString();
    }

    public static bool SetText(IntPtr hwnd, string text)
    {
        SendMessageW(hwnd, WM_SETTEXT, IntPtr.Zero, text);
        Thread.Sleep(40);
        return GetText(hwnd) == text;
    }

    public static void PostText(IntPtr hwnd, string text)
    {
        foreach (char ch in text)
        {
            PostMessage(hwnd, WM_CHAR, new IntPtr((int)ch), new IntPtr(1));
            Thread.Sleep(4);
        }
    }

    // ── 截图 ──────────────────────────────────────────────────────
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);
    [DllImport("user32.dll")] static extern IntPtr GetWindowDC(IntPtr hwnd);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hwnd, IntPtr hdc);

    static bool LooksBlank(Bitmap bmp)
    {
        int cx = bmp.Width / 2, cy = bmp.Height / 2;
        int[][] pts = new int[][] {
            new int[] { 4, 4 }, new int[] { cx, 4 }, new int[] { bmp.Width - 5, 4 },
            new int[] { 4, cy }, new int[] { cx, cy }, new int[] { bmp.Width - 5, cy },
            new int[] { 4, bmp.Height - 5 }, new int[] { cx, bmp.Height - 5 }, new int[] { bmp.Width - 5, bmp.Height - 5 },
        };
        foreach (int[] p in pts)
        {
            try
            {
                Color c = bmp.GetPixel(p[0], p[1]);
                if (c.R > 10 || c.G > 10 || c.B > 10) return false;
            }
            catch { }
        }
        return true;
    }

    // 先试 PrintWindow（被遮挡也能拿到内容），不成就退回屏幕拷贝
    public static string CapturePng(string path, IntPtr hwnd, int x, int y, int w, int h)
    {
        if (hwnd != IntPtr.Zero && w > 0 && h > 0)
        {
            try
            {
                using (Bitmap bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb))
                {
                    bool ok;
                    using (Graphics g = Graphics.FromImage(bmp))
                    {
                        IntPtr hdc = g.GetHdc();
                        try { ok = PrintWindow(hwnd, hdc, 2 /*PW_RENDERFULLCONTENT*/); }
                        finally { g.ReleaseHdc(hdc); }
                    }
                    if (ok && !LooksBlank(bmp))
                    {
                        bmp.Save(path, ImageFormat.Png);
                        return "printwindow";
                    }
                }
            }
            catch { }
        }
        using (Bitmap bmp = new Bitmap(Math.Max(1, w), Math.Max(1, h), PixelFormat.Format32bppArgb))
        {
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.CopyFromScreen(x, y, 0, 0, new Size(Math.Max(1, w), Math.Max(1, h)), CopyPixelOperation.SourceCopy);
            }
            bmp.Save(path, ImageFormat.Png);
        }
        return "screen";
    }
}
'@

# .NET 9 把 System.Drawing 拆成了一堆子程序集，光给名字解析不到，
# 得把运行时目录里真实存在的 dll 路径一条条列出来。
# 找不到的那个直接跳过，不让它把整段编译拖死。
if ($script:psFlavor -eq 'core') {
  # .NET 9 把 System.Drawing 拆成一堆子程序集，光给 System.Drawing.Common 会连 Bitmap 都找不到。
  # 另外注意：一旦传了 -ReferencedAssemblies，默认引用集就被顶掉，连 List<> 都不认了，
  # 所以 System.Runtime / System.Collections 这些得自己补回来。
  # 这里用程序集名而不是路径：名字由运行时解析到共享框架目录，路径方案在多版本机器上会错。
  $refs = @(
    'System.Drawing.Common',
    'System.Drawing.Primitives',
    'System.Windows.Forms',
    'System.Windows.Forms.Primitives',
    'System.Private.Windows.Core',
    'System.Runtime',
    'System.Collections',
    'System.Threading.Thread',
    'System.Runtime.InteropServices',
    'System.Text.Encoding.Extensions'
  )
  Add-Type -TypeDefinition $csSource -ReferencedAssemblies $refs
} else {
  Add-Type -TypeDefinition $csSource -ReferencedAssemblies System.Drawing, System.Windows.Forms
}

$script:dpiMode = [QShou]::ApplyDpi()
$script:paused = $false
$script:pauseReason = ''

# ── UIA：命中策略 ─────────────────────────────────────────────────
# 跟 DSH 那个插件的差别在这里：不是先序遍历撞第一个能点的，
# 而是把所有包含该点的元素按面积从小到大排，最小的那个才最像用户真正想点的。

function Get-UiaRoot([IntPtr]$hwnd) {
  try {
    $el = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
    return $el
  } catch { return $null }
}

function Get-UiaHit($root, [int]$x, [int]$y, [int]$limit = 3000) {
  if ($null -eq $root) { return @() }
  $hits = New-Object System.Collections.ArrayList
  try {
    $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  } catch { return @() }
  $n = [Math]::Min($all.Count, $limit)
  for ($i = 0; $i -lt $n; $i++) {
    try {
      $cur = $all.Item($i)
      $r = $cur.Current.BoundingRectangle
      if ($r.IsEmpty) { continue }
      if ($r.Width -le 0 -or $r.Height -le 0) { continue }
      if ($x -lt $r.Left -or $x -ge $r.Right -or $y -lt $r.Top -or $y -ge $r.Bottom) { continue }
      $area = $r.Width * $r.Height
      # 不要写 (try {} catch {}) 当表达式用：PowerShell 不支持，整段会被外层 catch 吃掉
      $nm = ''
      $ty = ''
      try { $nm = [string]$cur.Current.Name } catch { }
      try { $ty = [string]$cur.Current.ControlType.ProgrammaticName } catch { }
      [void]$hits.Add([pscustomobject]@{
        Element = $cur
        Area = [double]$area
        Name = $nm
        Type = $ty
      })
    } catch { continue }
  }
  # 面积小的排前面：叶子控件优先于容器
  return @($hits | Sort-Object Area)
}

function Invoke-UiaPattern($el, [bool]$allowToggle = $true) {
  # 顺序有讲究：Invoke 是真"点"，Toggle 会翻转状态，SelectItem 只选中。
  try {
    $p = $el.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
    $p.Invoke()
    return @{ ok = $true; pattern = 'Invoke' }
  } catch { }
  try {
    $p = $el.GetCurrentPattern([System.Windows.Automation.LegacyIAccessiblePattern]::Pattern)
    $p.DoDefaultAction()
    return @{ ok = $true; pattern = 'LegacyDoDefault' }
  } catch { }
  if ($allowToggle) {
    try {
      $p = $el.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
      $p.Toggle()
      return @{ ok = $true; pattern = 'Toggle' }
    } catch { }
  }
  try {
    $p = $el.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)
    $p.Select()
    return @{ ok = $true; pattern = 'Select' }
  } catch { }
  return @{ ok = $false; pattern = $null }
}

function Try-UiaClick([IntPtr]$root, [int]$x, [int]$y) {
  $el = Get-UiaRoot $root
  if ($null -eq $el) { return @{ ok = $false; reason = 'uia-no-window' } }
  $hits = Get-UiaHit $el $x $y
  if ($hits.Count -eq 0) { return @{ ok = $false; reason = 'uia-no-element' } }
  foreach ($h in $hits) {
    $r = Invoke-UiaPattern $h.Element $true
    if ($r.ok) {
      Start-Sleep -Milliseconds 140   # 让动作落地再返回，别报"成功"其实没发生
      return @{ ok = $true; via = 'uia'; pattern = $r.pattern; name = $h.Name; type = $h.Type }
    }
  }
  return @{ ok = $false; reason = 'uia-no-pattern'; name = $hits[0].Name; type = $hits[0].Type }
}

function Set-UiaText([IntPtr]$root, [int]$x, [int]$y, [string]$text, [bool]$replace) {
  $el = Get-UiaRoot $root
  if ($null -eq $el) { return @{ ok = $false; reason = 'uia-no-window' } }
  $hits = Get-UiaHit $el $x $y
  foreach ($h in $hits) {
    try {
      $vp = $h.Element.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
      $want = if ($replace) { $text } else { [string]$vp.Current.Value + $text }
      $vp.SetValue($want)
      Start-Sleep -Milliseconds 60
      # 回读比对才算 verified。Chromium 的地址栏有时会拒接 SetValue，
      # 不比对就报「已确认」，等于骗自己。
      $now = ''
      try { $now = [string]$vp.Current.Value } catch { }
      return @{ ok = $true; via = 'uia-value'; name = $h.Name; type = $h.Type; verified = ($now -eq $want); readBack = $now }
    } catch { continue }
  }
  return @{ ok = $false; reason = 'uia-no-value' }
}

# ── 状态 ──────────────────────────────────────────────────────────
function Get-PausedResult {
  if (-not $script:paused) { return $null }
  return @{ ok = $false; paused = $true; reason = 'paused'; note = '主人已经暂停输入，等她说继续再 resume' }
}

function Get-StatusResult {
  $fg = [QShou]::GetForegroundWindow()
  $cursor = New-Object QShou+POINT
  $hasCursor = [QShou]::GetCursorPos([ref]$cursor)
  return @{
    ok = $true
    paused = $script:paused
    pauseReason = $script:pauseReason
    dpiMode = $script:dpiMode
    edition = $script:psFlavor
    psVersion = [string]$PSVersionTable.PSVersion
    hotkey = ''
    lastUserInputAgeMs = [QShou]::IdleMs()
    foreground = @{
      hwnd = [long]$fg
      title = [QShou]::Title($fg)
      className = [QShou]::ClassName($fg)
      pid = [QShou]::Pid($fg)
    }
    cursor = if ($hasCursor) { @{ x = $cursor.X; y = $cursor.Y } } else { $null }
    version = '0.1.0'
  }
}

function Get-WindowsList {
  $fg = [long][QShou]::GetForegroundWindow()
  $myPid = $PID
  $rows = @()
  foreach ($h in [QShou]::TopWindows()) {
    try {
      if (-not [QShou]::IsWindowVisible($h)) { continue }
      $title = [QShou]::Title($h)
      if ([string]::IsNullOrWhiteSpace($title)) { continue }
      $p = [QShou]::Pid($h)
      if ($p -eq $myPid) { continue }
      $r = [QShou]::Rect($h)
      if ($r[2] -le 0 -or $r[3] -le 0) { continue }
      $procName = ''
      try { $procName = (Get-Process -Id $p -ErrorAction Stop).ProcessName } catch { $procName = '' }
      $rows += @{
        hwnd = [long]$h
        title = $title
        className = [QShou]::ClassName($h)
        process = $procName
        pid = $p
        rect = @{ x = $r[0]; y = $r[1]; w = $r[2]; h = $r[3] }
        iconic = [QShou]::IsIconic($h)
        foreground = ([long]$h -eq $fg)
      }
    } catch { continue }
  }
  return $rows
}

# ── 请求分发 ──────────────────────────────────────────────────────
function Invoke-Request($req) {
  $cmd = [string]$req.cmd

  switch ($cmd) {
    'ping' { return @{ pong = $true; version = '0.1.0' } }
    'status' { return Get-StatusResult }
    'windows' { return @{ windows = @(Get-WindowsList) } }

    'winInfo' {
      $h = [IntPtr][long]$req.hwnd
      if (-not [QShou]::IsWindow($h)) { return @{ ok = $false; reason = 'target-hwnd-invalid' } }
      $r = [QShou]::Rect($h)
      return @{
        ok = $true
        hwnd = [long]$h
        title = [QShou]::Title($h)
        className = [QShou]::ClassName($h)
        rect = @{ x = $r[0]; y = $r[1]; w = $r[2]; h = $r[3] }
        iconic = [QShou]::IsIconic($h)
        dpi = [QShou]::GetDpiForWindow($h)
      }
    }

    # 诊断用：列目标窗口下的 UIA 元素，看坐标和类型对不对得上
    'uiaList' {
      $h = [IntPtr][long]$req.hwnd
      if (-not [QShou]::IsWindow($h)) { return @{ ok = $false; reason = 'target-hwnd-invalid' } }
      $root = [QShou]::RootOf($h)
      $el = Get-UiaRoot $root
      if ($null -eq $el) { return @{ ok = $false; reason = 'uia-unavailable' } }
      $max = if ($req.max) { [int]$req.max } else { 40 }
      $all = $el.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
      $rows = @()
      $n = [Math]::Min($all.Count, $max)
      for ($i = 0; $i -lt $n; $i++) {
        try {
          $cur = $all.Item($i)
          $r = $cur.Current.BoundingRectangle
          $rows += @{
            name = [string]$cur.Current.Name
            type = [string]$cur.Current.ControlType.ProgrammaticName
            className = [string]$cur.Current.ClassName
            rect = @{ x = [int]$r.X; y = [int]$r.Y; w = [int]$r.Width; h = [int]$r.Height }
          }
        } catch { }
      }
      return @{ ok = $true; count = $all.Count; items = $rows }
    }

    'uiaHit' {
      $h = [IntPtr][long]$req.hwnd
      $root = [QShou]::RootOf($h)
      $el = Get-UiaRoot $root
      if ($null -eq $el) { return @{ ok = $false; reason = 'uia-unavailable' } }
      $hits = Get-UiaHit $el ([int]$req.x) ([int]$req.y)
      $rows = @()
      foreach ($hit in @($hits | Select-Object -First 6)) {
        $rows += @{ name = $hit.Name; type = $hit.Type; area = $hit.Area }
      }
      return @{ ok = $true; count = @($hits).Count; items = $rows }
    }

    'pause' { $script:paused = $true; $script:pauseReason = 'api'; return Get-StatusResult }
    'resume' { $script:paused = $false; $script:pauseReason = ''; return Get-StatusResult }

    'click' {
      $x = [int]$req.x; $y = [int]$req.y
      $right = ([string]$req.button -eq 'right')
      $count = if ($req.count) { [int]$req.count } else { 1 }
      $pz = Get-PausedResult; if ($null -ne $pz) { return $pz }
      $hwnd = [long]$req.hwnd
      if ($hwnd -eq 0) { return @{ ok = $false; reason = 'need-target-hwnd'; note = '必须给目标窗口 hwnd；只按坐标点会点到主人正在用的窗口' } }
      if (-not [QShou]::IsWindow([IntPtr]$hwnd)) { return @{ ok = $false; reason = 'target-hwnd-invalid'; hwnd = $hwnd } }

      $root = [QShou]::RootOf([IntPtr]$hwnd)
      $r = Try-UiaClick $root $x $y
      if ($r.ok) { $r['hwnd'] = [long]$root; return $r }

      $child = [QShou]::ChildAt($root, $x, $y)
      # 按钮类子窗口直接发 BM_CLICK，比模拟鼠标消息可靠得多：它跳过命中测试和
      # 按下/抬起的状态机，等于替用户把按钮按到底。也不经过窗口的鼠标过滤。
      $cls = [QShou]::ClassName($child)
      if (-not $right -and $cls -match 'BUTTON|Button') {
        [QShou]::PostBmClick($child)
        Start-Sleep -Milliseconds 60
        return @{ ok = $true; via = 'bm_click'; hwnd = [long]$child; target = [long]$root; className = $cls; verified = $false }
      }
      [QShou]::PostClick($child, $x, $y, $right, $count)
      Start-Sleep -Milliseconds 80
      return @{
        ok = $true; via = 'message'
        hwnd = [long]$child; target = [long]$root
        className = [QShou]::ClassName($child)
        verified = $false
        note = '窗口消息已投递；目标不一定处理，用 capture 确认'
      }
    }

    'type' {
      $text = [string]$req.text
      $replace = [bool]$req.replace
      # replace=true 且文字为空 = 清空输入框，这是个正当用法，不能当参数缺失拒掉
      if ([string]::IsNullOrEmpty($text) -and -not $replace) { return @{ ok = $false; reason = 'text-required' } }
      $pz = Get-PausedResult; if ($null -ne $pz) { return $pz }
      $hwnd = [long]$req.hwnd
      if ($hwnd -eq 0) { return @{ ok = $false; reason = 'need-target-hwnd'; note = '必须给目标窗口 hwnd；不会把文字打进主人当前聚焦的输入框' } }
      if (-not [QShou]::IsWindow([IntPtr]$hwnd)) { return @{ ok = $false; reason = 'target-hwnd-invalid'; hwnd = $hwnd } }

      $root = [QShou]::RootOf([IntPtr]$hwnd)
      $h = $root
      if ($null -ne $req.x -and $null -ne $req.y) {
        $h = [QShou]::ChildAt($root, [int]$req.x, [int]$req.y)
      }

      $cls = [QShou]::ClassName($h)
      if ($cls -match 'EDIT|Edit|TextBox|RichEdit') {
        $cur = [QShou]::GetText($h)
        $want = if ($replace) { $text } else { $cur + $text }
        $ok = [QShou]::SetText($h, $want)
        if ($ok) { return @{ ok = $true; via = 'wm_settext'; hwnd = [long]$h; target = [long]$root; verified = $true } }
      }

      if ($null -ne $req.x -and $null -ne $req.y) {
        $r = Set-UiaText $root ([int]$req.x) ([int]$req.y) $text $replace
        if ($r.ok) { $r['hwnd'] = [long]$h; $r['target'] = [long]$root; return $r }
      }

      [QShou]::PostText($h, $text)
      return @{ ok = $true; via = 'wm_char'; hwnd = [long]$h; target = [long]$root; verified = $false; note = '逐字符投递；目标不处理就换别的路子' }
    }

    'key' {
      $raw = [string]$req.keys
      if ([string]::IsNullOrWhiteSpace($raw)) { return @{ ok = $false; reason = 'keys-required' } }
      $pz = Get-PausedResult; if ($null -ne $pz) { return $pz }
      $hwnd = [long]$req.hwnd
      if ($hwnd -eq 0) { return @{ ok = $false; reason = 'need-target-hwnd' } }
      if (-not [QShou]::IsWindow([IntPtr]$hwnd)) { return @{ ok = $false; reason = 'target-hwnd-invalid'; hwnd = $hwnd } }

      $vks = @()
      foreach ($n in ($raw -split '\+')) { $vks += (Get-Vk $n) }
      foreach ($vk in $vks) { [QShou]::PostKey([IntPtr]$hwnd, [int]$vk, $true) }
      Start-Sleep -Milliseconds 20
      [Array]::Reverse($vks)
      foreach ($vk in $vks) { [QShou]::PostKey([IntPtr]$hwnd, [int]$vk, $false) }
      return @{ ok = $true; via = 'message'; hwnd = $hwnd; keys = $raw; verified = $false }
    }

    'scroll' {
      $x = [int]$req.x; $y = [int]$req.y
      $delta = if ($req.delta) { [int]$req.delta } else { -120 }
      $pz = Get-PausedResult; if ($null -ne $pz) { return $pz }
      $hwnd = [long]$req.hwnd
      if ($hwnd -eq 0) { return @{ ok = $false; reason = 'need-target-hwnd' } }
      if (-not [QShou]::IsWindow([IntPtr]$hwnd)) { return @{ ok = $false; reason = 'target-hwnd-invalid'; hwnd = $hwnd } }
      $root = [QShou]::RootOf([IntPtr]$hwnd)
      $child = [QShou]::ChildAt($root, $x, $y)
      [QShou]::PostScroll($child, $x, $y, $delta)
      return @{ ok = $true; via = 'message'; hwnd = [long]$child; target = [long]$root; delta = $delta; verified = $false }
    }

    'drag' {
      $x1 = [int]$req.x; $y1 = [int]$req.y
      $x2 = [int]$req.toX; $y2 = [int]$req.toY
      $duration = if ($req.durationMs) { [int]$req.durationMs } else { 400 }
      $pz = Get-PausedResult; if ($null -ne $pz) { return $pz }
      $hwnd = [long]$req.hwnd
      if ($hwnd -eq 0) { return @{ ok = $false; reason = 'need-target-hwnd' } }
      if (-not [QShou]::IsWindow([IntPtr]$hwnd)) { return @{ ok = $false; reason = 'target-hwnd-invalid'; hwnd = $hwnd } }
      $root = [QShou]::RootOf([IntPtr]$hwnd)
      $child = [QShou]::ChildAt($root, $x1, $y1)
      $steps = [Math]::Max(4, [Math]::Min(60, [int]($duration / 16)))
      [QShou]::PostDrag($child, $x1, $y1, $x2, $y2, $steps)
      return @{ ok = $true; via = 'message'; hwnd = [long]$child; target = [long]$root; verified = $false }
    }

    'capture' {
      $path = [string]$req.path
      if ([string]::IsNullOrWhiteSpace($path)) { return @{ ok = $false; reason = 'path-required' } }
      $dir = [System.IO.Path]::GetDirectoryName($path)
      if (-not [string]::IsNullOrWhiteSpace($dir)) { [System.IO.Directory]::CreateDirectory($dir) | Out-Null }

      $hwnd = [long]$req.hwnd
      $x = 0; $y = 0; $w = 0; $h = 0
      if ($hwnd -ne 0 -and [QShou]::IsWindow([IntPtr]$hwnd)) {
        $r = [QShou]::Rect([IntPtr]$hwnd)
        $x = $r[0]; $y = $r[1]; $w = $r[2]; $h = $r[3]
      }
      if ($req.rect) {
        $parts = ([string]$req.rect) -split ','
        if ($parts.Count -eq 4) {
          $x = [int]$parts[0]; $y = [int]$parts[1]; $w = [int]$parts[2]; $h = [int]$parts[3]
          $hwnd = 0
        }
      }
      if ($w -le 0 -or $h -le 0) {
        $fg = [QShou]::GetForegroundWindow()
        $r = [QShou]::Rect($fg)
        $x = $r[0]; $y = $r[1]; $w = $r[2]; $h = $r[3]; $hwnd = [long]$fg
      }
      if ($w -le 0 -or $h -le 0) { return @{ ok = $false; reason = 'no-capture-target' } }

      $src = [QShou]::CapturePng($path, [IntPtr]$hwnd, $x, $y, $w, $h)
      return @{ ok = $true; path = $path; source = $src; rect = @{ x = $x; y = $y; w = $w; h = $h } }
    }

    'shutdown' { return @{ ok = $true; stopping = $true } }
    default { throw "unknown command: $cmd" }
  }
}

function Get-Vk([string]$name) {
  $n = $name.Trim().ToLower()
  switch ($n) {
    'ctrl' { return 0x11 }
    'control' { return 0x11 }
    'shift' { return 0x10 }
    'alt' { return 0x12 }
    'win' { return 0x5B }
    'enter' { return 0x0D }
    'return' { return 0x0D }
    'esc' { return 0x1B }
    'escape' { return 0x1B }
    'tab' { return 0x09 }
    'space' { return 0x20 }
    'backspace' { return 0x08 }
    'delete' { return 0x2E }
    'del' { return 0x2E }
    'insert' { return 0x2D }
    'home' { return 0x24 }
    'end' { return 0x23 }
    'pageup' { return 0x21 }
    'pagedown' { return 0x22 }
    'up' { return 0x26 }
    'down' { return 0x28 }
    'left' { return 0x25 }
    'right' { return 0x27 }
    default {
      if ($n.Length -eq 1) { return [int][char]$n.ToUpper() }
      if ($n -match '^f([1-9]|1[0-2])$') { return 0x6F + [int]$Matches[1] }
      throw "unknown key: $name"
    }
  }
}

# ── 主循环 ────────────────────────────────────────────────────────
$ready = @{
  event = 'ready'
  pid = $PID
  dpi = $script:dpiMode
  edition = $script:psFlavor
  psVersion = [string]$PSVersionTable.PSVersion
  version = '0.1.0'
}
[Console]::Out.WriteLine((ConvertTo-Json $ready -Compress))
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  # 去掉可能落在行首的 BOM：某些重定向或管道会把它带进来，JSON 遇到它会直接解不动
  $line = $line.TrimStart([char]0xFEFF)

  $id = $null
  $stop = $false
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    $result = Invoke-Request $req
    if ($req.cmd -eq 'shutdown') { $stop = $true }
    $resp = @{ id = $id; ok = $true; result = $result }
  } catch {
    $resp = @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
  [Console]::Out.WriteLine((ConvertTo-Json $resp -Compress -Depth 12))
  [Console]::Out.Flush()
  if ($stop) { break }
}
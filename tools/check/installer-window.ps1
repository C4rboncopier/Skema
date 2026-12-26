# Finds the window of a running installer, takes pictures of it and presses its buttons.
# Dot-source it:  . tools/check/installer-window.ps1
Add-Type -ReferencedAssemblies System.Drawing @'
using System; using System.Collections.Generic; using System.Drawing; using System.Runtime.InteropServices; using System.Text;
public static class SetupWindow {
  public delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32")] static extern bool EnumWindows(Each e, IntPtr l);
  [DllImport("user32")] static extern bool EnumChildWindows(IntPtr p, Each e, IntPtr l);
  [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32", CharSet=CharSet.Unicode)] static extern IntPtr SendMessageW(IntPtr h, int m, IntPtr w, string l);
  [DllImport("user32", CharSet=CharSet.Unicode)] static extern IntPtr SendMessageW(IntPtr h, int m, IntPtr w, StringBuilder l);
  [DllImport("user32")] static extern bool PostMessageW(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32")] static extern int GetWindowThreadProcessId(IntPtr h, out int p);
  [DllImport("user32")] static extern bool PrintWindow(IntPtr h, IntPtr dc, int f);
  [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  public struct RECT { public int L, T, R, B; }
  static string Str(IntPtr h, bool cls) { var s = new StringBuilder(600); if (cls) GetClassNameW(h, s, 600); else SendMessageW(h, 13, (IntPtr)600, s); return s.ToString(); }
  public static IntPtr[] Tops(int pid) { var l = new List<IntPtr>(); EnumWindows((h, x) => { int p; GetWindowThreadProcessId(h, out p); if (p == pid && IsWindowVisible(h) && Str(h, true) == "#32770") l.Add(h); return true; }, IntPtr.Zero); return l.ToArray(); }
  public static string Text(IntPtr h) { return Str(h, false); }
  public static string[] Texts(IntPtr top) { var l = new List<string>(); EnumChildWindows(top, (h, x) => { var t = Str(h, false); if (IsWindowVisible(h) && t != "") l.Add(Str(h, true) + ": " + t); return true; }, IntPtr.Zero); return l.ToArray(); }
  public static IntPtr Child(IntPtr top, string cls, string text) { IntPtr f = IntPtr.Zero; EnumChildWindows(top, (h, x) => { if (IsWindowVisible(h) && Str(h, true) == cls && (string.IsNullOrEmpty(text) || Str(h, false) == text)) { f = h; return false; } return true; }, IntPtr.Zero); return f; }
  // A mouse press; Windows ignores BM_CLICK in a window that is not in front.
  public static void Press(IntPtr h) { PostMessageW(h, 0x201, (IntPtr)1, (IntPtr)0xE000E); PostMessageW(h, 0x202, IntPtr.Zero, (IntPtr)0xE000E); }
  public static bool Ticked(IntPtr h) { return (long)SendMessageW(h, 0xF0, IntPtr.Zero, (string)null) == 1; }
  public static void Close(IntPtr h) { PostMessageW(h, 0x10, IntPtr.Zero, IntPtr.Zero); }
  public static void Key(IntPtr h, int k) { PostMessageW(h, 0x100, (IntPtr)k, IntPtr.Zero); PostMessageW(h, 0x101, (IntPtr)k, IntPtr.Zero); }
  public static void Fill(IntPtr h, string t) { SendMessageW(h, 12, IntPtr.Zero, t); }
  [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, int f);
  public static void OnScreen(IntPtr h, string file) { // as Windows shows it, title bar included
    SetThreadDpiAwarenessContext((IntPtr)(-4)); SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 0x13); System.Threading.Thread.Sleep(400); RECT r; GetWindowRect(h, out r);
    using (var b = new Bitmap(r.R - r.L, r.B - r.T)) { using (var g = Graphics.FromImage(b)) g.CopyFromScreen(r.L, r.T, 0, 0, b.Size); b.Save(file); }
    SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x13);
  }
  public static string Shot(IntPtr h, string file) {
    SetThreadDpiAwarenessContext((IntPtr)(-4)); RECT r; GetWindowRect(h, out r);
    using (var b = new Bitmap(r.R - r.L, r.B - r.T)) { using (var g = Graphics.FromImage(b)) { var dc = g.GetHdc(); PrintWindow(h, dc, 2); g.ReleaseHdc(dc); } b.Save(file); }
    return (r.R - r.L) + "x" + (r.B - r.T);
  }
}
'@
function Wait-Setup([int]$Id, [scriptblock]$Until, [int]$Seconds = 25) {
  $end = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $end) {
    foreach ($h in [SetupWindow]::Tops($Id)) { if (& $Until $h) { return $h } }
    Start-Sleep -Milliseconds 100
  }
  throw "The window did not get there. It says: $([SetupWindow]::Tops($Id) | ForEach-Object { [SetupWindow]::Texts($_) -join ' | ' })"
}
function Test-Says([IntPtr]$Top, [string]$Text) { [bool]([SetupWindow]::Texts($Top) | Where-Object { $_ -like "*$Text*" }) }

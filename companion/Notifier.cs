using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

namespace RayWRT.Companion;

/// <summary>One Windows notification, for news that arrives while the window is in the background.</summary>
static class Notifier
{
    const int Message = 0x8000 + 71, Clicked = 0x405;

    public static async void Show(Window window, string title, string text)
    {
        var handle = new WindowInteropHelper(window).Handle;
        if (handle == IntPtr.Zero || HwndSource.FromHwnd(handle) is not { } source) return;
        ExtractIconEx(Environment.ProcessPath!, 0, out var large, out var small, 1);
        var d = new Data { size = Marshal.SizeOf<Data>(), window = handle, id = 71, flags = 0x1 | 0x2 | 0x4 | 0x10, message = Message, icon = small, tip = "RayWRT", info = text, title = title, infoFlags = 4, balloonIcon = large };
        IntPtr Hook(IntPtr h, int m, IntPtr w, IntPtr l, ref bool handled)
        {
            if (m == Message && ((int)l & 0xffff) is Clicked or 0x202) { if (window.WindowState == WindowState.Minimized) SystemCommands.RestoreWindow(window); window.Activate(); }
            return IntPtr.Zero;
        }
        source.AddHook(Hook);
        Shell_NotifyIcon(0, ref d);
        await Task.Delay(TimeSpan.FromSeconds(30));
        Shell_NotifyIcon(2, ref d);
        source.RemoveHook(Hook);
        DestroyIcon(large); DestroyIcon(small);
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Data
    {
        public int size; public IntPtr window; public int id, flags, message; public IntPtr icon;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string tip;
        public int state, stateMask;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string info;
        public int version;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string title;
        public int infoFlags; public Guid guid; public IntPtr balloonIcon;
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern bool Shell_NotifyIcon(int action, ref Data data);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int ExtractIconEx(string file, int index, out IntPtr large, out IntPtr small, int count);
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr icon);
}

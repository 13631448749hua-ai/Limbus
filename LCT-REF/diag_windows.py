# -*- coding: utf-8 -*-
"""诊断：窗口 133020 归属 + LCT 进程的全部窗口（含隐藏）"""
import ctypes
import ctypes.wintypes as w

user32 = ctypes.windll.user32
k32 = ctypes.windll.kernel32
LCT_PID = 27220
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000


def procname(pid):
    h = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not h:
        return '?'
    buf = ctypes.create_unicode_buffer(512)
    size = w.DWORD(512)
    k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size))
    k32.CloseHandle(h)
    return buf.value


res = []


@ctypes.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
def cb(h, l):
    pid = w.DWORD()
    user32.GetWindowThreadProcessId(h, ctypes.byref(pid))
    n = user32.GetWindowTextLengthW(h)
    buf = ctypes.create_unicode_buffer(n + 1) if n else None
    if n:
        user32.GetWindowTextW(h, buf, n + 1)
    cls = ctypes.create_unicode_buffer(128)
    user32.GetClassNameW(h, cls, 128)
    res.append((pid.value, h, buf.value if n else '', cls.value,
                bool(user32.IsWindowVisible(h))))
    return True


user32.EnumWindows(cb, 0)

print('--- window 133020 owner ---')
for pid, h, t, c, v in res:
    if h == 133020:
        print('pid', pid, 'proc', procname(pid))

print('--- windows owned by any LCT exe ---')
hits = [x for x in res if 'LCT' in procname(x[0]).upper()]
if not hits:
    print('(no window owned by any LCT exe)')
for pid, h, t, c, v in hits:
    print('pid', pid, 'hwnd', h, 'visible', v, 'title', repr(t[:50]), 'class', c)

print('--- visible windows whose title mentions LCT ---')
for pid, h, t, c, v in res:
    if v and ('LCT' in t or '终端' in t):
        print('pid', pid, 'proc', procname(pid), 'title', repr(t[:60]))

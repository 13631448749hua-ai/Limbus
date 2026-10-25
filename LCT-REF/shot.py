# -*- coding: utf-8 -*-
"""启动 LCT → 循环探测窗口 → 自动置前截图（全屏 + 裁剪窗口）"""
import ctypes
import ctypes.wintypes as w
import subprocess
import time

from PIL import ImageGrab

user32 = ctypes.windll.user32


def find_lct():
    hits = []

    @ctypes.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
    def cb(h, l):
        n = user32.GetWindowTextLengthW(h)
        if n and user32.IsWindowVisible(h):
            buf = ctypes.create_unicode_buffer(n + 1)
            user32.GetWindowTextW(h, buf, n + 1)
            if 'LCT' in buf.value:
                r = w.RECT()
                user32.GetWindowRect(h, ctypes.byref(r))
                hits.append((h, buf.value, (r.left, r.top, r.right, r.bottom)))
        return True

    user32.EnumWindows(cb, 0)
    return hits


p = subprocess.Popen([r'E:\LCT终端\LCT终端.exe'], cwd=r'E:\LCT终端')
print('pid', p.pid, 'waiting for window...')

found = None
for i in range(12):
    time.sleep(5)
    hits = find_lct()
    print(f'try {i}: {hits}')
    if hits:
        found = hits[0]
        break

if not found:
    print('TIMEOUT - no window')
    raise SystemExit(1)

h, title, rect = found
print('FOUND', repr(title), rect)
user32.SetForegroundWindow(h)
time.sleep(2)
full = ImageGrab.grab()
full.save(r'E:\limbussimPro\LCT-REF\lct-full.png')
crop = full.crop(rect)
crop.save(r'E:\limbussimPro\LCT-REF\lct-window.png')
print('saved full', full.size, 'crop', crop.size)

# -*- coding: utf-8 -*-
"""点击 LCT 的「立即创建」进入编辑器页并抓屏"""
import ctypes
import ctypes.wintypes as w
import subprocess
import sys
import time

user32 = ctypes.windll.user32
PW_RENDERFULLCONTENT = 2


class BMIH(ctypes.Structure):
    _fields_ = [('biSize', w.DWORD), ('biWidth', w.LONG), ('biHeight', w.LONG),
                ('biPlanes', w.WORD), ('biBitCount', w.WORD), ('biCompression', w.DWORD),
                ('biSizeImage', w.DWORD), ('biXPelsPerMeter', w.LONG),
                ('biYPelsPerMeter', w.LONG), ('biClrUsed', w.DWORD),
                ('biClrImportant', w.DWORD)]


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


def grab(hwnd, rect, path):
    W, H = rect[2] - rect[0], rect[3] - rect[1]
    hdc = user32.GetWindowDC(hwnd)
    mem = gdi = ctypes.windll.gdi32
    mem = gdi.CreateCompatibleDC(hdc)
    bmp = gdi.CreateCompatibleBitmap(hdc, W, H)
    gdi.SelectObject(mem, bmp)
    gdi32.SelectObject(mem, bmp)
    user32.PrintWindow(hwnd, mem, PW_RENDERFULLCONTENT)
    bmi = BMIH()
    bmi.biSize = ctypes.sizeof(BMIH)
    bmi.biWidth, bmi.biHeight, bmi.biPlanes, bmi.biBitCount = W, -H, 1, 32
    buf = ctypes.create_string_buffer(W * H * 4)
    gdi.GetDIBits(mem, bmp, 0, H, buf, ctypes.byref(bmi), 0)
    from PIL import Image
    img = Image.frombuffer('RGBA', (W, H), buf.raw, 'raw', 'BGRA', 0, 1).convert('RGB')
    img.save(path)
    gdi.DeleteObject(bmp)
    gdi.DeleteDC(mem)
    user32.ReleaseDC(hwnd, hdc)


def click(x, y):
    user32.SetCursorPos(x, y)
    time.sleep(0.2)
    # 左键按下/抬起
    user32.mouse_event(2, 0, 0, 0, 0)
    time.sleep(0.08)
    user32.mouse_event(4, 0, 0, 0, 0)


hits = find_lct()
if not hits:
    print('LCT window not found')
    sys.exit(1)
hwnd, title, rect = hits[0]
print('window', repr(title[:30]), rect)

# 「立即创建」按钮：窗口内坐标约 (627, 525)，窗口 rect 从 (-7,-7) 起
sx, sy = rect[0] + 627, rect[1] + 525
user32.SetForegroundWindow(hwnd)
time.sleep(0.5)
click(sx, sy)
print('clicked', sx, sy)
time.sleep(4)

hits = find_lct()
if hits:
    grab(hits[0][0], hits[0][2], r'E:\limbussimPro\LCT-REF\lct-editor.png')
    print('editor captured')
else:
    print('window gone after click')

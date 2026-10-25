# -*- coding: utf-8 -*-
"""用 PrintWindow 抓 LCT 窗口内容（无需前台、不怕遮挡）"""
import ctypes
import ctypes.wintypes as w
import time

from PIL import Image

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32

PW_RENDERFULLCONTENT = 2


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


hits = find_lct()
print('windows:', [(t[:30], r) for _, t, r in hits])
if not hits:
    raise SystemExit('LCT window not found')

hwnd, title, rect = hits[0]
time.sleep(1)

W, H = rect[2] - rect[0], rect[3] - rect[1]
hdc = user32.GetWindowDC(hwnd)
mem = gdi32.CreateCompatibleDC(hdc)
bmp = gdi32.CreateCompatibleBitmap(hdc, W, H)
gdi32.SelectObject(mem, bmp)
ok = user32.PrintWindow(hwnd, mem, PW_RENDERFULLCONTENT)
print('PrintWindow ok:', ok, 'size', W, H)

BITMAPINFOHEADER = struct_fmt = None
import struct


class BMIH(ctypes.Structure):
    _fields_ = [('biSize', w.DWORD), ('biWidth', w.LONG), ('biHeight', w.LONG),
                ('biPlanes', w.WORD), ('biBitCount', w.WORD), ('biCompression', w.DWORD),
                ('biSizeImage', w.DWORD), ('biXPelsPerMeter', w.LONG),
                ('biYPelsPerMeter', w.LONG), ('biClrUsed', w.DWORD),
                ('biClrImportant', w.DWORD)]


bmi = BMIH()
bmi.biSize = ctypes.sizeof(BMIH)
bmi.biWidth = W
bmi.biHeight = -H          # top-down
bmi.biPlanes = 1
bmi.biBitCount = 32
bmi.biCompression = 0      # BI_RGB
buf = ctypes.create_string_buffer(W * H * 4)
gdi32.GetDIBits(mem, bmp, 0, H, buf, ctypes.byref(bmi), 0)
img = Image.frombuffer('RGBA', (W, H), buf.raw, 'raw', 'BGRA', 0, 1).convert('RGB')
img.save(r'E:\limbussimPro\LCT-REF\lct-main.png')
print('saved lct-main.png', img.size)

gdi32.DeleteObject(bmp)
gdi32.DeleteDC(mem)
user32.ReleaseDC(hwnd, hdc)

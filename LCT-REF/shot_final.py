# -*- coding: utf-8 -*-
"""LCT 截图终版：启动 → 高频探测 → PrintWindow 抓屏（含退出时机记录）"""
import ctypes
import ctypes.wintypes as w
import subprocess
import time

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32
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
    if W <= 0 or H <= 0:
        return False
    hdc = user32.GetWindowDC(hwnd)
    mem = gdi32.CreateCompatibleDC(hdc)
    bmp = gdi32.CreateCompatibleBitmap(hdc, W, H)
    gdi32.SelectObject(mem, bmp)
    ok = user32.PrintWindow(hwnd, mem, PW_RENDERFULLCONTENT)
    bmi = BMIH()
    bmi.biSize = ctypes.sizeof(BMIH)
    bmi.biWidth, bmi.biHeight, bmi.biPlanes, bmi.biBitCount = W, -H, 1, 32
    buf = ctypes.create_string_buffer(W * H * 4)
    gdi32.GetDIBits(mem, bmp, 0, H, buf, ctypes.byref(bmi), 0)
    from PIL import Image
    img = Image.frombuffer('RGBA', (W, H), buf.raw, 'raw', 'BGRA', 0, 1).convert('RGB')
    img.save(path)
    gdi32.DeleteObject(bmp)
    gdi32.DeleteDC(mem)
    user32.ReleaseDC(hwnd, hdc)
    return ok


p = subprocess.Popen([r'E:\LCT终端\LCT终端.exe'], cwd=r'E:\LCT终端')
print('pid', p.pid)

saved_boot = False
shots = 0
gone = 0
for i in range(40):
    time.sleep(3)
    hits = find_lct()
    alive = p.poll() is None
    if hits:
        gone = 0
        hwnd, title, rect = hits[0]
        if not saved_boot:
            grab(hwnd, rect, r'E:\limbussimPro\LCT-REF\lct-boot.png')
            saved_boot = True
            print(f'[{i}] boot captured {rect}')
        elif i % 10 == 0:
            shots += 1
            grab(hwnd, rect, rf'E:\limbussimPro\LCT-REF\lct-t{shots}.png')
            print(f'[{i}] t{shots} captured')
    else:
        gone += 1
        if saved_boot and gone >= 2:
            print(f'[{i}] window gone for {gone} rounds, alive={alive}')
            break
        if not alive:
            print(f'[{i}] process exited before window')
            break

print('done, alive =', p.poll() is None)

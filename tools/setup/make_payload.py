# -*- coding: utf-8 -*-
"""把 electron-builder 产出的 win-unpacked 目录压成安装器载荷 payload.zip。

用法：
    python tools/setup/make_payload.py
然后：
    node tools/setup/build_setup.js
"""
import os
import time
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'electron', 'dist-electron', 'win-unpacked')
OUT = os.path.join(ROOT, 'tools', 'setup', 'payload.zip')
ICO = os.path.join(ROOT, '榮玲康胶队中小学管理系统.ico')
ICO_NAME = '学校师生学籍管理系统.ico'

if not os.path.isdir(SRC):
    raise SystemExit('找不到 win-unpacked，先跑：electron-builder --config electron/electron-builder.json')

if os.path.exists(OUT):
    os.remove(OUT)

t0 = time.time()
n = 0
with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for root, dirs, files in os.walk(SRC):
        for f in files:
            full = os.path.join(root, f)
            z.write(full, os.path.relpath(full, SRC))
            n += 1
    if os.path.exists(ICO):
        z.write(ICO, ICO_NAME)
        n += 1

print('files %d, size %.1f MB, %.0fs' % (n, os.path.getsize(OUT) / 1024 / 1024, time.time() - t0))

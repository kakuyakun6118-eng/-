#!/usr/bin/env python3
"""歴史の事件の一枚絵を取り込む(Version 70)。
  python3 tools/events_import.py <画像のあるフォルダ>
ファイル名(拡張子を除く)が「ev_<事件のID>」のものを、幅480の16:9に切り出した WebP にして public/events/ に置く。"""
import os, sys
from PIL import Image
ROOT = os.path.join(os.path.dirname(__file__), '..')
src = sys.argv[1] if len(sys.argv) > 1 else None
if not src or not os.path.isdir(src): sys.exit('使い方: python3 tools/events_import.py <画像のあるフォルダ>')
dst = os.path.join(ROOT, 'public', 'events'); os.makedirs(dst, exist_ok=True)
n = 0
for name in sorted(os.listdir(src)):
    base, ext = os.path.splitext(name)
    if ext.lower() not in ('.webp', '.png', '.jpg', '.jpeg') or not base.startswith('ev_'): continue
    im = Image.open(os.path.join(src, name)).convert('RGB'); w, h = im.size
    tw, th = (w, round(w * 9 / 16)) if h >= w * 9 / 16 else (round(h * 16 / 9), h)
    im = im.crop(((w - tw) // 2, (h - th) // 2, (w - tw) // 2 + tw, (h - th) // 2 + th)).resize((480, 270), Image.LANCZOS)
    im.save(os.path.join(dst, base + '.webp'), 'WEBP', quality=82, method=6); n += 1
print('取り込んだ一枚絵:', n)

# -*- coding: utf-8 -*-
"""compress.py — 大图批量压缩（V2，由 import-assets.mjs 调用）

策略（视觉优先）：
  · .png  大图 → .webp **无损**（UI 素材零损失，通常省 30~60%）
  · .webp 大图 → 重编码 quality=80（有损，源头再压，通常再省 20~35%）
  · .jpg  大图 → 重编码 quality=82
用法：python compress.py <清单json>   （清单 = [{rel, ext}]，rel 相对项目根）
输出：同名 .out.json = [{oldRel, newRel, bytes}]（node 端据此更新 manifest）
"""
import json, sys, os
from PIL import Image

list_file = sys.argv[1]
# ⚠ 脚本在 tools/official/ 下，项目根要往上**两层**（曾只去一层 → 拼出 tools/core/ 不存在）
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
items = json.load(open(list_file, encoding='utf-8'))
out = []
for it in items:
    rel = it['rel']
    ext = (it['ext'] or '').lower()
    # rel 是相对 assets/official/ 的（如 core/chibi/xxx.png），要补上这一段
    p = os.path.join(ROOT, 'assets', 'official', rel.replace('/', os.sep))
    try:
        im = Image.open(p)
        im.load()
        base, _ = os.path.splitext(p)
        if ext == '.png':
            new_p = base + '.webp'
            im.save(new_p, 'WEBP', lossless=True, method=4)
        elif ext == '.webp':
            new_p = p
            im.save(new_p, 'WEBP', quality=80, method=4)
        elif ext in ('.jpg', '.jpeg'):
            new_p = p
            im.save(new_p, 'JPEG', quality=82, optimize=True)
        else:
            out.append({'oldRel': rel, 'newRel': rel, 'bytes': os.path.getsize(p), 'skip': True})
            continue
        if os.path.abspath(new_p) != os.path.abspath(p) and os.path.exists(p):
            os.remove(p)
        new_rel = rel[:-len(ext)] + '.webp' if new_p != p else rel
        out.append({'oldRel': rel, 'newRel': new_rel.replace(os.sep, '/'), 'bytes': os.path.getsize(new_p)})
    except Exception as e:
        out.append({'oldRel': rel, 'newRel': rel, 'bytes': -1, 'error': str(e)})
json.dump(out, open(list_file + '.out', 'w', encoding='utf-8'), ensure_ascii=False)
print('compressed', sum(1 for o in out if not o.get('skip') and not o.get('error')), '/', len(items))

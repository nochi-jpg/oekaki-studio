#!/usr/bin/env python3
"""src/ から 1ファイルの index.html をつくる"""
import pathlib
R = pathlib.Path(__file__).parent
S = R / 'src'
order = ['lib/pf.js', 'core.js', 'render.js', 'color.js', 'tools.js', 'input.js', 'storage.js', 'icons.js', 'ui.js', 'tutorial.js', 'main.js']
js = '\n'.join((S / f).read_text(encoding='utf-8') for f in order)
css = (S / 'style.css').read_text(encoding='utf-8')
html = (S / 'template.html').read_text(encoding='utf-8')
assert '</script' not in js.replace('<\\/script', '')
html = html.replace('/*CSS*/', css).replace('/*JS*/', js)
(R / 'index.html').write_text(html, encoding='utf-8')
print('index.html', len(html.encode()) // 1024, 'KB')

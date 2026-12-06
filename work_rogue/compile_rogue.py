#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""roguelike.html 빌드 — work_rogue 조각을 하나의 독립 HTML로 합친다."""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def read(p):
    with open(os.path.join(HERE, p), encoding='utf-8') as f:
        return f.read()


shell = read('shell.html')
shell = shell.replace('/*__CSS__*/', read('app.css'))
shell = shell.replace('/*__DATA__*/', read('pokedex.js') + '\n' + read('data.js'))
shell = shell.replace('/*__ENGINE__*/', read('engine.js'))
shell = shell.replace('/*__UI__*/', read('ui.js'))
out = os.path.join(ROOT, 'roguelike.html')
with open(out, 'w', encoding='utf-8') as f:
    f.write(shell)
print('built', out, len(shell), 'chars')

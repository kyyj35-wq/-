#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""평문 소스 조각들을 games_backup/royale.html.bak 하나로 합친다.

  work_tmp/royale_src/01_head.html    <head> + 스타일
  work_tmp/royale_src/02_body.html    본문 UI
  work_tmp/royale_src/03_core.js      코어(저장·접근성·사운드)
  work_tmp/royale_src/04_cards.js     카드 도감
  work_tmp/royale_src/05_battle.js    전투 엔진
  work_tmp/royale_src/06_ui.js        화면 UI

  결과: games_backup/royale.html.bak  (공개 저장소에 커밋하지 않는다 — .gitignore)
"""
import os

SRC_DIR = 'work_tmp/royale_src'
OUT = 'games_backup/royale.html.bak'
JS_PARTS = ['03_core.js', '04_cards.js', '05_battle.js', '06_ui.js', '07_pvp.js']


def read(name):
    with open(os.path.join(SRC_DIR, name), 'r', encoding='utf-8') as f:
        return f.read()


def main():
    head = read('01_head.html')
    body = read('02_body.html')
    js = '\n\n'.join(read(p).strip() for p in JS_PARTS)
    html = head.rstrip('\n') + '\n' + body.rstrip('\n') + '\n<script>\n' + js + '\n</script>\n</body>\n</html>\n'
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(html)
    print('wrote', OUT, len(html), 'chars')
    assert html.count('<script>') == 1, 'game script block must be exactly one'
    assert html.count('</script>') == 3, 'expect joycon + spirit-core + game script endings'
    assert '__ROYALE_VERSION__' in html and '__ROYALE_BUILD__' in html


if __name__ == '__main__':
    main()

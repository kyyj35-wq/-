#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""스피릿 로얄 BGM 렌더러 (구 파일 — 2026-11-30 대체됨)

기존 84BPM·3겹(arrangement) 버전은 최강자들·듀얼 BGM 에 비해 너무 얇아서
`render_royale_bgm_hq.py` 의 풀 편곡(스트링·브라스·성가대·팀파니·피아노)으로 갈아 끼웠다.
이 파일은 예전 명령(`python3 render_royale_bgm.py`)을 그대로 써도 새 곡이 나오도록
HQ 렌더러로 넘겨 준다. 실제 곡은 render_royale_bgm_hq.py 에 있다.
"""
import os
import runpy
import sys

if __name__ == '__main__':
    sys.argv[0] = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'render_royale_bgm_hq.py')
    runpy.run_path(sys.argv[0], run_name='__main__')

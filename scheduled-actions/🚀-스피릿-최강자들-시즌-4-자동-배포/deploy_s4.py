#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""스피릿 최강자들 시즌 4 자동 배포 (2026-12-27 00:00 KST)

games_backup/ 의 검증된 산출물 3개를 저장소 kyyj35-wq/- 에 올리고,
GitHub Pages 라이브에서 새 빌드가 실제로 서빙되는지 확인한다.

  · champions.html            ← games_backup/champions-s4-ready.html  (v4.11.0-S4)
  · audio/training-ground-bgm.mp3 ← games_backup/training-ground-bgm.mp3
  · index.html (허브 카드 문구)  ← games_backup/index-s4-ready.html

--check 로 실행하면 올리지 않고 확인만 한다(해시·원격 상태·권한).
"""
import base64
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.request

REPO = 'kyyj35-wq/-'
BRANCH = 'main'
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # workspace root
LIVE = 'https://kyyj35-wq.github.io/-/champions.html'
MARK = '4.11.0-S4-20261227'

# (저장소 경로, 로컬 산출물, 로컬 sha256, 커밋 메시지, 배포 전 원격 blob sha(기준본))
# 기준본과 원격이 다르면 그 사이에 다른 수정이 들어간 것이므로 덮어쓰지 않고 멈춘다.
FILES = [
    ('champions.html', 'games_backup/champions-s4-ready.html',
     'cb6bf45da036dfa04e86bac74a165ab5c26526b9358cd1584c964fafec79eb1e',
     '스피릿 최강자들 v4.11.0-S4 시즌 4 「쌍성의 공명」 (v4.10.19 자동 가챠 · v4.10.18 16차 완결 정령 151종 3D 모델 포함)',
     'c19997d033a06f6237874a95abedc766ae3a425e'),
    ('audio/training-ground-bgm.mp3', 'games_backup/training-ground-bgm.mp3',
     'f279b8fc92e2b6f86470be242bc76379eb7e5397846175d976f7a1365cc51fd6',
     '수련장 전용 BGM 추가 (시즌 4)',
     None),
    ('audio/spirit-lab-bgm.mp3', 'audio/spirit-lab-bgm.mp3',
     '28962fa3916fad1e552bc846a238a0a40c2c55d2119107bbb6a0b675f1628895',
     '정령 능력연구소 전용 BGM 추가 (v4.10.2)',
     None),
    ('index.html', 'games_backup/index-s4-ready.html',
     'a324d0ffce17fdd538219c058fa0f07522b6dcc624fce556ab0e3d20123482fa',
     '허브 카드 문구를 시즌 4로 갱신',
     'e69b6b22c3bfb37fc7bda3c703dcd781bf97516e'),
]

CHECK = '--check' in sys.argv


def sh(args):
    p = subprocess.run(args, capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError('%s 실패: %s' % (' '.join(args), (p.stderr or p.stdout)[:400]))
    return p.stdout


def local_sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def remote_sha(path):
    """원격 파일의 blob sha. 없으면 None(새 파일로 올린다)."""
    p = subprocess.run(['gh', 'api', 'repos/%s/contents/%s?ref=%s' % (REPO, path, BRANCH), '--jq', '.sha'],
                       capture_output=True, text=True)
    if p.returncode != 0:
        if 'HTTP 404' in (p.stderr or '') or 'Not Found' in (p.stderr or ''):
            return None
        raise RuntimeError('GET %s 실패: %s' % (path, (p.stderr or p.stdout)[:300]))
    return p.stdout.strip()


def git_blob_sha(path):
    """로컬 파일의 git blob 해시 — 원격 sha와 같으면 내용이 동일하다."""
    data = open(path, 'rb').read()
    h = hashlib.sha1()
    h.update(b'blob %d\0' % len(data))
    h.update(data)
    return h.hexdigest()


def put(path, local, message, sha=None):
    data = base64.b64encode(open(local, 'rb').read()).decode()
    payload = {'message': message, 'content': data, 'branch': BRANCH}
    if sha:
        payload['sha'] = sha
    body = json.dumps(payload)
    p = subprocess.run(['gh', 'api', '-X', 'PUT', 'repos/%s/contents/%s' % (REPO, path),
                        '--input', '-'], input=body, capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError('PUT %s 실패: %s' % (path, (p.stderr or p.stdout)[:400]))
    return json.loads(p.stdout)


def verify_live(wait_s=300):
    deadline = time.time() + wait_s
    last = ''
    while time.time() < deadline:
        try:
            url = LIVE + '?v=%d' % int(time.time())
            req = urllib.request.Request(url, headers={'User-Agent': 'spirit-deploy/4.11.0',
                                                       'Cache-Control': 'no-cache'})
            with urllib.request.urlopen(req, timeout=30) as r:
                body = r.read().decode('utf-8', 'ignore')
                if r.status == 200 and MARK in body:
                    return True, 'HTTP 200 · %s 확인 · %d bytes' % (MARK, len(body))
                last = 'HTTP %s · 표식 없음' % r.status
        except Exception as e:
            last = str(e)[:120]
        time.sleep(15)
    return False, last


def main():
    report = {'mode': 'check' if CHECK else 'deploy', 'files': [], 'live': None}
    for target, local, want_sha, message, base_sha in FILES:
        path = os.path.join(ROOT, local)
        if not os.path.exists(path):
            raise SystemExit('산출물 없음: ' + path)
        got = local_sha(path)
        if got != want_sha:
            raise SystemExit('해시 불일치: %s (%s)' % (local, got))
        rsha = remote_sha(target)
        if base_sha and rsha and rsha != base_sha:
            entry = {'target': target, 'local': local, 'remote_sha': rsha, 'identical': False,
                     'blocked': '기준본과 원격이 다름 — 다른 수정이 들어갔으므로 덮어쓰지 않음'}
            report['files'].append(entry)
            print('  BLOCKED ' + target + '  기준본=' + base_sha[:10] + ' 원격=' + rsha[:10])
            report['blocked'] = True
            continue
        same = bool(rsha) and (rsha == git_blob_sha(path))
        entry = {'target': target, 'local': local, 'remote_sha': rsha, 'identical': same}
        if not CHECK and not same:
            res = put(target, path, message, rsha)
            entry['commit'] = (res.get('commit') or {}).get('sha', '')
        report['files'].append(entry)
        print(('  skip ' if same else ('  would-put ' if CHECK else '  put  ')) + target + '  remote=' + ((rsha or '신규')[:10]))

    try:
        perm = sh(['gh', 'api', 'repos/%s' % REPO, '--jq', '.permissions'])
        print('  permissions ' + perm.strip())
        report['permissions'] = json.loads(perm)
    except Exception as e:
        report['permissions'] = str(e)[:120]

    ok, detail = verify_live(wait_s=45 if CHECK else 420)
    report['live'] = {'ok': ok, 'detail': detail}
    print(('  LIVE OK  ' if ok else '  LIVE FAIL  ') + detail)
    print(json.dumps(report, ensure_ascii=False))
    if CHECK:
        return 0
    if report.get('blocked'):
        return 2
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())

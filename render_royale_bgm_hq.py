#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""스피릿 로얄 — BGM 전면 재편곡 (2026-11-30)

기존 render_royale_bgm.py 는 패드·베이스·단순 킥/햇 3~4겹이라
최강자들·듀얼 BGM 에 비해 확연히 얇았다. 이 파일은 render_duel_bgm 의
합성 악기·마스터링(스트링·첼로·브라스·성가대·팀파니·피아노·종)을 그대로 써서
두 곡을 풀 편곡으로 다시 만든다.

  audio/royale-lobby.mp3   「왕좌의 문」   A단조 · 76 BPM  · 24마디 (로비)
  audio/royale-battle.mp3  「스피릿 로얄」 D단조 · 132 BPM · 32마디 (전투)

- 모듈러 배치(Track) + 원형 필터 마스터라 버퍼 자체가 주기 신호 = 심리스 루프.
- 라우드니스 RMS -13dB, 피크 -0.5dB 아래, 192kbps 스테레오.

사용:  python3 render_royale_bgm_hq.py [lobby|battle|all]
"""
import os
import sys

import numpy as np

import render_duel_bgm as D

SR = D.SR
m2f = D.m2f


# =====================================================================
# 로비 — 「왕좌의 문」 A단조 76BPM 24마디 (Am | F | C | G)
# =====================================================================
def build_lobby():
    bpm = 76.0
    T = D.Track(24, bpm, 4)

    # (루트 midi, 화음 midi, 화음이름)
    prog = [(45, [57, 60, 64]),   # Am
            (41, [53, 57, 60]),   # F
            (36, [55, 60, 64]),   # C
            (43, [55, 59, 62])]   # G

    # A 테마 (8마디): 4마디씩 같은 화음 두 번
    melA = [
        (0, 76, 2), (2, 72, 1), (3, 71, 1), (4, 72, 1.5), (5.5, 69, .5), (6, 67, 1), (7, 69, 1),
        (8, 72, 2), (10, 69, 1), (11, 67, 1), (12, 69, 1.5), (13.5, 72, .5), (14, 74, 2),
        (16, 72, 1), (17, 76, 1), (18, 79, 2), (20, 77, 1), (21, 76, 1), (22, 74, 1), (23, 72, 1),
        (24, 74, 2), (26, 71, 1), (27, 74, 1), (28, 76, 2), (30, 74, 1), (31, 71, 1),
    ]
    melB = [
        (0, 81, 1), (1, 79, 1), (2, 76, 1.5), (3.5, 72, .5), (4, 76, 1), (5, 79, 1), (6, 81, 2),
        (8, 79, 1.5), (9.5, 77, .5), (10, 76, 2), (12, 72, 1), (13, 74, 1), (14, 76, 2),
        (16, 76, 1), (17, 79, 1), (18, 84, 2), (20, 83, 1), (21, 79, 1), (22, 76, 1), (23, 72, 1),
        (24, 74, 1), (25, 76, 1), (26, 79, 2), (28, 81, 2), (30, 79, 1), (31, 74, 1),
    ]

    for bar in range(24):
        root, chord = prog[bar % 4]
        b0 = bar * 4
        intro = bar < 4
        outro = bar >= 20

        # ── 현악 패드: 2마디 길게 깔린다
        if bar % 2 == 0:
            for j, interval in enumerate((0, 12)):
                for cn in chord:
                    T.place(D.strings(m2f(cn + interval), 8 * T.spb * 0.98,
                                      0.055 if intro else 0.062, brightness=2200),
                            b0, pan=-0.10 + 0.06 * j)
            for cn in (chord[0] + 12, chord[1] + 12):
                T.place(D.choir(m2f(cn), 8 * T.spb * 0.95, 0.038 if intro else 0.045),
                        b0, pan=0.15)

        # ── 첼로 + 서브 베이스: 1박·3박 심장박동
        T.place(D.cello(m2f(root), 1.85 * T.spb, 0.30), b0, pan=-0.08)
        T.place(D.cello(m2f(root), 1.05 * T.spb, 0.16), b0 + 2.5, pan=-0.08)
        T.place(D.sub_bass(m2f(root - 12), 3.7 * T.spb, 0.20), b0, pan=0.0)
        T.place(D.sub_bass(m2f(root), 1.6 * T.spb, 0.11), b0, pan=0.0)

        # ── 피아노 아르페지오 (화음을 풀어 8분)
        if not intro or bar >= 2:
            pattern = [chord[0], chord[1], chord[2], chord[1] + 12,
                       chord[2], chord[1], chord[0] + 12, chord[1]]
            for i in range(8):
                T.place(D.piano(m2f(pattern[i] + 12), 0.9 * T.spb, 0.085 if intro else 0.095),
                        b0 + i * 0.5, pan=0.22 if i % 2 else -0.18)

        # ── 스타카토 스트링: 2마디부터 8분 반주
        if bar >= 2:
            for i in range(8):
                cn = chord[[0, 2, 1, 2, 0, 2, 1, 2][i]]
                T.place(D.stacc(m2f(cn + 12), 0.34 * T.spb, 0.045 if intro else 0.058,
                                brightness=3000), b0 + i * 0.5, pan=0.28 if i % 2 else -0.28)

        # ── 브라스: 4마디 끝마다 짧게 받쳐 준다
        if bar % 4 == 3 and bar >= 4:
            T.place(D.brass(m2f(chord[0]), 1.3 * T.spb, 0.10, brightness=1700), b0 + 2, pan=0.05)
            T.place(D.brass(m2f(chord[2]), 1.3 * T.spb, 0.07, brightness=1700), b0 + 2, pan=-0.05)

        # ── 타악기
        if not intro:
            T.place(D.kick(0.30, 0.26), b0, pan=0.0)
            T.place(D.kick(0.20, 0.24), b0 + 2, pan=0.0)
            for i in range(8):
                T.place(D.hat(0.045 if i % 2 else 0.065, 0.05, open_=(i == 6 and bar % 8 == 7)),
                        b0 + i * 0.5, pan=0.18)
            if bar % 8 == 4:
                T.place(D.snare(0.10, 0.22), b0, pan=-0.12)
                T.place(D.snare(0.10, 0.22), b0 + 2, pan=-0.12)
        if bar % 4 == 0:
            T.place(D.timpani(m2f(root), 0.26, 1.3), b0, pan=-0.05)
        if bar == 3 or bar == 19:
            T.place(D.crash(0.13, 1.8), b0 + 3, pan=0.1)

        # ── 종 장식
        if bar % 4 == 2:
            T.place(D.glock(m2f(chord[2] + 24), 0.7, 0.045), b0 + 1.5, pan=0.3)

    # ── 멜로디: A(4~11마디) · B(12~19마디) · 아웃트로 상승(20~23)
    def put_melody(mel, start_bar, vol_lead, vol_piano):
        base = start_bar * 4
        for bt, midi, ln in mel:
            T.place(D.synth_lead(m2f(midi), ln * T.spb * 0.95, vol_lead, bright=2500, shape='tri', vib=0.0035),
                    base + bt, pan=0.05)
            T.place(D.piano(m2f(midi - 12), ln * T.spb * 0.9, vol_piano), base + bt, pan=-0.12)
            if int(bt) % 4 == 0:
                T.place(D.strings(m2f(midi), ln * T.spb * 0.95, vol_lead * 0.55, brightness=2600),
                        base + bt, pan=-0.2)

    put_melody(melA, 4, 0.075, 0.055)
    put_melody(melA, 12, 0.070, 0.050)
    put_melody(melB, 16, 0.078, 0.058)

    # 아웃트로: 화음을 오르는 아르페지오로 다음 루프(인트로)에 자연스럽게 넘긴다
    for i in range(8):
        bar = 20 + (i // 2) % 4
        root, chord = prog[bar % 4]
        f = m2f(chord[i % 3] + 12 + (12 if i >= 4 else 0))
        T.place(D.glock(f, 1.0, 0.055), bar * 4 + (i % 2) * 2, pan=0.25)
    T.place(D.crash(0.16, 2.0), 20 * 4, pan=0.1)
    T.place(D.timpani(m2f(45), 0.30, 1.6), 20 * 4, pan=-0.05)

    mix = T.buf()
    # 원형 리버브(버퍼 길이에 맞춘 IR) — 심리스 유지
    ir = D.make_ir(1.8, 0.55, 0.02, seed=11, damp=5000)
    for ch in range(2):
        wet = D.circular_reverb(mix[:, ch], ir)
        mix[:, ch] = mix[:, ch] * 0.80 + wet * 0.20
    return D.master(mix, -13.0)


# =====================================================================
# 전투 — 「스피릿 로얄」 D단조 132BPM 32마디 (Dm | Bb | F | C)
# =====================================================================
def build_battle():
    bpm = 132.0
    T = D.Track(32, bpm, 4)

    prog = [(38, [50, 53, 57]),   # Dm
            (34, [46, 50, 53]),   # Bb
            (41, [53, 57, 60]),   # F
            (36, [48, 52, 55])]   # C

    # B 테마 멜로디 (4마디 = 16박, Dm Bb F C)
    mel = [
        (0, 74, 1), (1, 77, 1), (2, 81, 1.5), (3.5, 79, .5), (4, 77, 2), (6, 74, 1), (7, 72, 1),
        (8, 74, 1), (9, 77, 1), (10, 82, 1.5), (11.5, 81, .5), (12, 79, 2), (14, 77, 2),
        (16, 77, 1), (17, 81, 1), (18, 84, 2), (20, 81, 1), (21, 79, 1), (22, 77, 2),
        (24, 76, 1), (25, 79, 1), (26, 84, 2), (28, 81, 1), (29, 79, 1), (30, 76, 2),
    ]

    for bar in range(32):
        root, chord = prog[bar % 4]
        b0 = bar * 4
        intro = bar < 2
        brk = 18 <= bar < 22
        climax = bar >= 22

        # ── 현악 오스티나토 (16분) — 전투의 추진력
        if not intro and not brk:
            for i in range(16):
                cn = chord[[0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2][i]]
                gain = 0.050 if i % 4 else 0.070
                T.place(D.stacc(m2f(cn + 12), 0.20 * T.spb, gain, brightness=3200),
                        b0 + i * 0.25, pan=0.25 if i % 2 else -0.25)
        elif brk:
            # 브레이크: 트레몰로 같은 긴 음
            for cn in chord:
                T.place(D.strings(m2f(cn + 12), 4 * T.spb, 0.055, brightness=2600, vib=0.004),
                        b0, pan=0.1)

        # ── 패드 + 성가대
        for cn in chord:
            T.place(D.pad(m2f(cn), 4 * T.spb * 0.98, 0.040 if not brk else 0.052, brightness=1700),
                    b0, pan=-0.05)
        if bar % 2 == 0:
            for cn in (chord[0] + 12, chord[1] + 12):
                T.place(D.choir(m2f(cn), 8 * T.spb * 0.95, 0.030 if not climax else 0.040),
                        b0, pan=0.18)

        # ── 베이스: 8분 구동
        for i in range(8):
            f = m2f(root - 12 if i % 4 == 0 else root)
            T.place(D.bass_saw(f, 0.42 * T.spb, 0.20, cut=520, sub=0.30), b0 + i * 0.5, pan=0.0)
        T.place(D.sub_bass(m2f(root - 12), 4 * T.spb * 0.95, 0.15), b0, pan=0.0)

        # ── 브라스 리프 (1박 · 2.5박)
        if not intro and not brk:
            T.place(D.brass(m2f(chord[0] + 12), 0.55 * T.spb, 0.10, brightness=2000), b0, pan=-0.1)
            T.place(D.brass(m2f(chord[2] + 12), 0.45 * T.spb, 0.075, brightness=2000), b0 + 1.5, pan=0.12)
            if bar % 4 == 3:
                T.place(D.brass(m2f(chord[1] + 12), 1.4 * T.spb, 0.09, brightness=1900), b0 + 2, pan=0.0)

        # ── 드럼
        if not brk:
            if not intro:
                T.place(D.kick(0.52, 0.30), b0, pan=0.0)
                T.place(D.kick(0.36, 0.28), b0 + 1.5, pan=0.0)
                T.place(D.kick(0.52, 0.30), b0 + 2, pan=0.0)
                T.place(D.snare(0.24, 0.24), b0 + 1, pan=-0.08)
                T.place(D.snare(0.26, 0.24), b0 + 3, pan=-0.08)
                for i in range(8):
                    T.place(D.hat(0.055 if i % 2 else 0.075, 0.05, open_=(i == 7 and bar % 4 == 3)),
                            b0 + i * 0.5, pan=0.2)
            T.place(D.timpani(m2f(root), 0.24 if not climax else 0.30, 0.9), b0, pan=-0.05)
            if bar % 8 == 0:
                T.place(D.crash(0.16, 1.8), b0, pan=0.12)
        else:
            # 브레이크: 팀파니만 심장처럼
            T.place(D.timpani(m2f(root), 0.34, 1.2), b0, pan=-0.05)
            T.place(D.timpani(m2f(root), 0.30, 1.0), b0 + 2, pan=-0.05)

        # ── 종 장식
        if bar % 4 == 2 and not intro:
            T.place(D.glock(m2f(chord[2] + 24), 0.6, 0.040), b0 + 2.5, pan=0.28)

    # ── 멜로디: A(2~17마디) · 클라이맥스(22~29) · 브레이크는 멜로디 없음
    def put_melody(start_bar, bars, vol):
        for b in range(bars):
            bar = start_bar + b
            if bar >= 32:
                break
            base = bar * 4
            for bt, midi, ln in mel:
                if bt >= 16:
                    continue
                T.place(D.synth_lead(m2f(midi), ln * T.spb * 0.92, vol, bright=2800, shape='saw', vib=0.004),
                        base + bt, pan=0.05)
                T.place(D.piano(m2f(midi - 12), ln * T.spb * 0.85, vol * 0.55), base + bt, pan=-0.14)

    put_melody(2, 8, 0.070)
    put_melody(10, 8, 0.080)
    put_melody(22, 8, 0.088)

    # 클라이맥스 마지막 2마디: 상승 아르페지오 + 크래시
    for i in range(8):
        bar = 30 + i // 4
        root, chord = prog[bar % 4]
        T.place(D.glock(m2f(chord[i % 3] + 24), 0.8, 0.05), bar * 4 + (i % 4), pan=0.3)
    T.place(D.crash(0.18, 2.0), 30 * 4, pan=0.1)

    mix = T.buf()
    ir = D.make_ir(1.4, 0.42, 0.015, seed=13, damp=5600)
    for ch in range(2):
        wet = D.circular_reverb(mix[:, ch], ir)
        mix[:, ch] = mix[:, ch] * 0.84 + wet * 0.16
    return D.master(mix, -13.0)


if __name__ == '__main__':
    os.makedirs('audio', exist_ok=True)
    os.makedirs('work_tmp/royale_bgm', exist_ok=True)
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    jobs = []
    if what in ('lobby', 'all'):
        jobs.append(('royale-lobby', build_lobby))
    if what in ('battle', 'all'):
        jobs.append(('royale-battle', build_battle))
    for name, fn in jobs:
        L = fn()
        wav = 'work_tmp/royale_bgm/%s.wav' % name
        mp3 = 'audio/%s.mp3' % name
        D.save_wav(wav, L)
        D.to_mp3(wav, mp3, '192k')
        D.report(mp3, L)

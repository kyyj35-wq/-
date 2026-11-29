#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
스피릿 로얄(royale.html) 전용 효과음 렌더러 — 2026-11-30

지금까지 로얄은 모든 효과음을 OscillatorNode 실시간 신스로만 냈기 때문에
다른 게임(최강자들·듀얼)의 MP3 효과음에 비해 얇고 8비트 전자음처럼 들렸다.
이 파일은 로얄의 전투·진화·챔피언·타워·크라운·상자 이벤트마다
레이어드 MP3 효과음을 새로 합성한다(render_sfx_mp3 의 재료·마감 규칙을 그대로 쓴다).

  audio/sfx/royale-*.mp3  (44.1kHz 스테레오 128kbps CBR)

  royale-tap       화면·버튼 누름 (따뜻한 나무 결 톡)
  royale-select    카드 선택 · 배치 확정 (두 음 차임)
  royale-error     실행 불가 안내 (낮은 두 번)
  royale-hit       근접 타격 (단단한 임팩트 + 중역)
  royale-arrow     원거리 발사 (휙 + 금속성 딸깍)
  royale-deploy    유닛 소환 (낮은 충격 + 소환진 상승 아르페지오)
  royale-evo       진화 소환 (팀파니 + 넓게 열리는 화음 + 상승하는 빛)
  royale-spell     마법 시전 (역재생 라이저 → 폭발 + 마법진 아르페지오)
  royale-tower     타워 붕괴 (거대한 저음 붕괴 + 잔해가 우수수 + 긴 잔향)
  royale-crown     크라운 획득 (3음 팡파르 + 종 + 반짝임)
  royale-elixir    엘릭서 충전 (짧은 유리방울 — 자주 나므로 작게)
  royale-legend    전설 카드 소환 (브라스 스웰 + 장조 화음 + 종, 챔피언보다 한 단계 아래)
  royale-champion  챔피언 소환 (팀파니 + 브라스 + 성가대, 가장 웅장)
  royale-ability   챔피언 능력 발동 (날카로운 반전 임팩트 + 금속)
  royale-chest     상자 개봉 (봉인 갈라짐 + 터지는 빛)
  royale-win       승리 팡파르 (브라스 화음 + 팀파니 + 크래시)
  royale-lose      패배 (하강하는 단조 + 낮은 드론)
  royale-reward    보상 획득 (종 세 개가 차례로)
  royale-levelup   카드 강화 · 진화 준비 완료 (상승 3음 + 반짝임)

원칙
- 타격·조작음은 어택 1~3ms, 지수 감쇠로 '때린 맛'을 살린다.
- 소환·진화·타워·승리는 여러 레이어(저음 임팩트 + 화음 + 벨 + 노이즈 + 리버브)를 겹쳐 공간감을 준다.
- 앞뒤 무음을 트림하고 피크를 -1.2dB로, 가장 센 200ms RMS를 -10dB 아래로 맞춰
  효과음끼리 체감 음량을 통일한다. 인코딩 뒤 피크를 다시 재서 -1dB 아래로 확인한다.
"""
import numpy as np
import os
import math

import render_sfx_mp3 as R

SR = R.SR
rng = np.random.default_rng(20261130)


# ------------------------------------------------------------------ 재료
def tick(freq=1500, dur=0.03, noise_amt=0.3):
    """나무·금속 딸깍."""
    n = int(round(dur * SR))
    t = R.t_of(dur)
    out = np.sin(2 * np.pi * freq * t) * np.exp(-t / 0.006)
    out += R.hp(R.noise(dur, 2000, 12000), 2500) * np.exp(-t / 0.003) * noise_amt
    return out / (np.max(np.abs(out)) + 1e-9)


def thump(f0=230, f1=58, dur=0.3, decay=0.08, click=0.5):
    """몸통이 있는 타격."""
    return R.kick(f0, f1, dur, decay, click)


def braam(freqs, dur, vol=0.16, attack=0.03, bright=0.8, vib=0.004):
    """브라스 화음 — 화음 하나를 통째로."""
    x = np.zeros(int(round(dur * SR)))
    for f in freqs:
        x = R.place(x, R.tone(f, dur, harm=7, bright=bright, vib=vib)
                    * R.adsr(int(round(dur * SR)), attack, dur * 0.55), 0.0, vol)
    return x / (np.max(np.abs(x)) + 1e-9)


def choir(freqs, dur, vol=0.12):
    """성가대 — 사인 배음만 겹쳐 부드러운 사람 목소리 결."""
    x = np.zeros(int(round(dur * SR)))
    for f in freqs:
        x = R.place(x, R.tone(f, dur, harm=4, bright=0.35, vib=0.005)
                    * R.adsr(int(round(dur * SR)), 0.18, dur * 0.6), 0.0, vol)
    return x / (np.max(np.abs(x)) + 1e-9)


def debris(dur, lo=400, hi=9000, decay=0.05):
    """잔해가 흩어지는 노이즈."""
    x = R.noise(dur, lo, hi)
    return x * np.exp(-R.t_of(dur) / decay)


# ------------------------------------------------------------------ 효과음
def royale_tap():
    d = 0.12
    x = np.zeros(int(round(d * SR)))
    x = R.place(x, R.tone(1180, 0.06, harm=2, bright=0.5) * R.adsr(int(round(0.06 * SR)), 0.0008, 0.014), 0.0, 0.72)
    x = R.place(x, R.tone(2360, 0.03, harm=1) * R.adsr(int(round(0.03 * SR)), 0.0005, 0.006), 0.0, 0.20)
    x = R.place(x, R.lp(R.noise(0.05, 300, 7000), 2600) * np.exp(-R.t_of(0.05) / 0.010), 0.0, 0.30)
    x = R.place(x, R.tone(196, 0.05, harm=3, bright=0.3) * R.adsr(int(round(0.05 * SR)), 0.001, 0.013), 0.0, 0.28)
    return R.stereo(R.trim_silence(x), 0.0)


def royale_select():
    d = 0.42
    x = np.zeros(int(round(d * SR)))
    x = R.place(x, R.bell(880.0, 0.28, 0.8), 0.0, 0.42)
    x = R.place(x, R.bell(1318.51, 0.30, 0.7), 0.055, 0.30)
    x = R.place(x, R.tone(440.0, 0.18, harm=3, bright=0.4) * R.adsr(int(round(0.18 * SR)), 0.004, 0.08), 0.0, 0.16)
    x = R.place(x, R.bp(R.noise(0.12, 4000, 14000) * np.exp(-R.t_of(0.12) / 0.03), 4000, 14000), 0.02, 0.10)
    return R.stereo(R.verb(x, 0.5, 0.22), 0.35, 0.4)


def royale_error():
    d = 0.46
    x = np.zeros(int(round(d * SR)))
    for at in (0.0, 0.15):
        blip = R.tone(216.0, 0.10, harm=5, bright=0.6) * R.adsr(int(round(0.10 * SR)), 0.004, 0.05)
        x = R.place(x, R.lp(blip, 1300), at, 0.55)
        x = R.place(x, R.lp(R.noise(0.06, 260, 2400) * np.exp(-R.t_of(0.06) / 0.02), 1900), at, 0.12)
    return R.stereo(R.trim_silence(x), 0.15)


def royale_hit():
    d = 0.34
    x = np.zeros(int(round(d * SR)))
    x = R.place(x, thump(235, 58, 0.26, 0.075, 0.5), 0.0, 0.95)
    x = R.place(x, R.bp(R.noise(0.10, 600, 3600) * np.exp(-R.t_of(0.10) / 0.020), 600, 3600), 0.0, 0.58)
    x = R.place(x, R.tone(380, 0.10, harm=4, bright=0.7) * R.adsr(int(round(0.10 * SR)), 0.001, 0.030), 0.0, 0.38)
    x = R.place(x, R.tone(96, 0.18, harm=3, bright=0.4) * R.adsr(int(round(0.18 * SR)), 0.001, 0.06), 0.004, 0.32)
    x = R.place(x, R.bell(1800, 0.08, 0.5), 0.0, 0.14)
    x = R.mid_boost(x, 780, 8.5, 1.7)
    return R.stereo(np.tanh(x * 1.45) * 0.86, 0.28, 0.35)


def royale_arrow():
    d = 0.36
    x = np.zeros(int(round(d * SR)))
    n = int(round(0.22 * SR))
    nz = R.noise(0.22, 900, 12000)
    w = np.sin(np.linspace(0, np.pi, n)) ** 1.8
    x = R.place(x, (R.bp(nz, 1200, 6500) * (1 - w * 0.5) + R.hp(nz, 5000) * w) * w, 0.0, 0.45)
    x = R.place(x, R.sweep(1500, 520, 0.14) * np.exp(-R.t_of(0.14) / 0.05), 0.05, 0.35)
    x = R.place(x, tick(2400, 0.03, 0.6), 0.20, 0.26)
    x = R.place(x, R.bell(1500, 0.12, 0.4), 0.20, 0.08)
    return R.stereo(R.trim_silence(x), 0.35, 0.45)


def royale_deploy():
    d = 1.35
    x = np.zeros(int(round(d * SR)))
    x = R.place(x, thump(160, 42, 0.55, 0.15, 0.35), 0.0, 0.85)
    x = R.place(x, R.bp(R.noise(0.35, 700, 10000) * np.exp(-R.t_of(0.35) / 0.11), 700, 10000), 0.0, 0.30)
    # 위로 솟는 소환진 — D단조 아르페지오
    for i, f in enumerate([293.66, 349.23, 440.00, 587.33, 698.46]):
        at = 0.04 + i * 0.05
        x = R.place(x, R.tone(f, 0.60, harm=5, bright=0.6) * R.adsr(int(round(0.60 * SR)), 0.008, 0.26), at, 0.17)
        x = R.place(x, R.bell(f * 2, 0.40, 0.55), at + 0.008, 0.06)
    x = R.place(x, R.tone(73.42, 0.95, harm=3, bright=0.35) * R.adsr(int(round(0.95 * SR)), 0.02, 0.42), 0.0, 0.22)
    return R.stereo(R.verb(x, 0.65, 0.26), 0.45, 0.6)


def royale_evo():
    d = 2.30
    x = np.zeros(int(round(d * SR)))
    x = R.place(x, thump(130, 34, 0.9, 0.26, 0.45), 0.0, 0.90)
    x = R.place(x, R.riser(0.9, lo=500, hi=15000), 0.0, 0.20)
    # 넓게 열리는 화음 (Dm add9)
    for i, f in enumerate([73.42, 146.83, 220.00, 293.66, 349.23, 440.00, 587.33, 698.46]):
        at = i * 0.045
        x = R.place(x, R.tone(f, 1.6, harm=7, bright=0.70, vib=0.004) * R.adsr(int(round(1.6 * SR)), 0.03, 0.80), at, 0.13)
        x = R.place(x, R.bell(f * 2, 0.9, 0.6), at + 0.02, 0.045)
    # 상승하는 빛의 아르페지오
    for i, f in enumerate([587.33, 698.46, 880.00, 1174.66, 1396.91, 1760.00]):
        x = R.place(x, R.bell(f, 0.7, 0.9), 0.25 + i * 0.06, 0.13)
    x = R.place(x, R.verb(R.bell(2637.02, 0.9, 0.6), 1.0, 0.4), 0.50, 0.08)
    x = R.place(x, R.bp(R.noise(0.8, 3000, 15000) * np.exp(-R.t_of(0.8) / 0.30), 3000, 15000), 0.05, 0.14)
    return R.stereo(R.verb(x, 1.0, 0.32), 0.55, 0.9)


def royale_spell():
    d = 1.50
    x = np.zeros(int(round(d * SR)))
    rev = R.riser(0.34, lo=600, hi=16000)[::-1].copy()
    x = R.place(x, rev * np.linspace(0.25, 1.0, len(rev)), 0.0, 0.35)
    x = R.place(x, thump(300, 62, 0.40, 0.12, 0.55), 0.34, 0.75)
    x = R.place(x, R.bp(R.noise(0.50, 900, 15000) * np.exp(-R.t_of(0.50) / 0.16), 900, 15000), 0.34, 0.35)
    for i, f in enumerate([440.00, 523.25, 659.25, 783.99, 880.00, 1046.50, 1318.51]):
        at = 0.36 + i * 0.045
        x = R.place(x, R.bell(f, 0.65, 0.95), at, 0.18)
        x = R.place(x, R.tone(f, 0.45, harm=4, bright=0.55) * R.adsr(int(round(0.45 * SR)), 0.005, 0.18), at, 0.07)
    x = R.place(x, R.tone(110.0, 1.0, harm=3, bright=0.4) * R.adsr(int(round(1.0 * SR)), 0.01, 0.45), 0.34, 0.25)
    return R.stereo(R.verb(x, 0.8, 0.30), 0.5, 0.7)


def royale_tower():
    d = 2.40
    x = np.zeros(int(round(d * SR)))
    x = R.place(x, thump(110, 26, 1.20, 0.38, 0.50), 0.0, 1.00)
    x = R.place(x, R.sweep(160, 30, 1.10, 'saw') * R.adsr(int(round(1.10 * SR)), 0.004, 0.45), 0.0, 0.42)
    # 잔해가 우수수
    for i, at in enumerate((0.02, 0.09, 0.16, 0.26, 0.38, 0.52, 0.70, 0.90, 1.15)):
        f = 900 + (i * 7 % 5) * 260
        x = R.place(x, R.bell(f, 0.30, 0.5), at, max(0.05, 0.20 - i * 0.016))
        x = R.place(x, R.bp(debris(0.16, 400, 8000, 0.05), 400, 8000), at, 0.16)
    x = R.place(x, R.lp(R.noise(1.40, 60, 3000) * np.exp(-R.t_of(1.40) / 0.50), 2200), 0.02, 0.28)
    x = R.place(x, R.tone(49.0, 1.6, harm=3, bright=0.3) * R.adsr(int(round(1.6 * SR)), 0.02, 0.70), 0.0, 0.30)
    return R.stereo(R.verb(np.tanh(x * 1.25) * 0.9, 0.9, 0.24), 0.5, 0.8)


def royale_crown():
    d = 1.60
    x = np.zeros(int(round(d * SR)))
    # 3음 팡파르 D-A-D
    for at, f, dur in ((0.00, 587.33, 0.16), (0.10, 880.00, 0.16), (0.20, 1174.66, 0.55)):
        x = R.place(x, R.tone(f, dur, harm=7, bright=0.85) * R.adsr(int(round(dur * SR)), 0.004, dur * 0.5), at, 0.28)
        x = R.place(x, R.bell(f * 2, dur * 0.9, 0.7), at, 0.10)
    for f in (587.33, 880.00, 1174.66):
        x = R.place(x, R.tone(f, 0.80, harm=6, bright=0.65) * R.adsr(int(round(0.80 * SR)), 0.01, 0.40), 0.20, 0.10)
    x = R.place(x, thump(150, 55, 0.35, 0.12, 0.30), 0.20, 0.35)
    x = R.place(x, R.bp(R.noise(0.50, 4000, 15000) * np.exp(-R.t_of(0.50) / 0.20), 4000, 15000), 0.20, 0.16)
    x = R.place(x, R.verb(R.bell(1760.0, 0.7, 0.6), 0.6, 0.3), 0.30, 0.10)
    return R.stereo(R.verb(x, 0.7, 0.28), 0.5, 0.7)


def royale_elixir():
    d = 0.22
    x = np.zeros(int(round(d * SR)))
    x = R.place(x, R.bell(1568.0, 0.18, 1.0), 0.0, 0.55)
    x = R.place(x, R.tone(3136.0, 0.08, harm=2, bright=0.8) * R.adsr(int(round(0.08 * SR)), 0.0008, 0.020), 0.0, 0.18)
    x = R.place(x, R.bp(R.noise(0.06, 4000, 14000) * np.exp(-R.t_of(0.06) / 0.012), 4000, 14000), 0.0, 0.12)
    return R.stereo(R.trim_silence(x), 0.3)


def royale_legend():
    """전설 카드 소환 — 챔피언보다 짧고 밝은 장조. 일반 소환과 확실히 구분된다."""
    d = 2.40
    x = np.zeros(int(round(d * SR)))
    x = R.place(x, thump(140, 40, 0.60, 0.16, 0.40), 0.0, 0.80)
    x = R.place(x, R.riser(0.70, lo=600, hi=15000), 0.0, 0.18)
    # 밝은 장조 화음이 위로 열린다 (D장조)
    for i, f in enumerate([146.83, 185.00, 220.00, 293.66, 369.99, 440.00]):
        at = i * 0.035
        x = R.place(x, R.tone(f, 1.4, harm=5, bright=0.70, vib=0.003)
                    * R.adsr(int(round(1.4 * SR)), 0.03, 0.70), at, 0.14)
        x = R.place(x, R.bell(f * 2, 0.80, 0.6), at + 0.02, 0.05)
    # 종 세 개가 차례로
    for i, f in enumerate([880.00, 1108.73, 1318.51]):
        x = R.place(x, R.bell(f, 0.70, 0.85), 0.08 + i * 0.07, 0.12)
    x = R.place(x, R.bp(R.noise(0.60, 3000, 15000) * np.exp(-R.t_of(0.60) / 0.24), 3000, 15000), 0.05, 0.12)
    x = R.place(x, R.verb(R.bell(1760.00, 0.8, 0.5), 0.9, 0.35), 0.45, 0.08)
    return R.stereo(R.verb(x, 0.9, 0.30), 0.5, 0.8)


def royale_champion():
    d = 3.00
    x = np.zeros(int(round(d * SR)))
    # 팀파니 두 방이 전장을 연다
    x = R.place(x, thump(98, 30, 0.9, 0.30, 0.40), 0.00, 0.95)
    x = R.place(x, thump(88, 28, 0.9, 0.30, 0.35), 0.42, 0.65)
    x = R.place(x, R.riser(1.10, lo=400, hi=16000), 0.05, 0.22)
    # 브라스 화음 (D장조) + 성가대
    x = R.place(x, braam([146.83, 185.00, 220.00, 293.66, 369.99], 1.9, 0.15, 0.05, 0.85), 0.10, 1.0)
    x = R.place(x, choir([146.83, 220.00, 293.66, 369.99], 2.0, 0.13), 0.14, 1.0)
    # 밝게 터지는 종 · 금관의 마무리
    for i, f in enumerate([587.33, 739.99, 880.00, 1174.66, 1479.98]):
        x = R.place(x, R.bell(f, 0.9, 0.8), 0.30 + i * 0.07, 0.13)
    x = R.place(x, R.bp(R.noise(0.7, 2500, 15000) * np.exp(-R.t_of(0.7) / 0.28), 2500, 15000), 0.30, 0.20)
    x = R.place(x, R.tone(73.42, 2.0, harm=3, bright=0.4) * R.adsr(int(round(2.0 * SR)), 0.02, 0.9), 0.0, 0.26)
    x = R.place(x, R.verb(R.bell(2349.32, 1.0, 0.5), 1.2, 0.4), 0.55, 0.08)
    return R.stereo(R.verb(np.tanh(x * 1.2) * 0.9, 1.2, 0.34), 0.55, 0.95)


def royale_ability():
    d = 1.05
    x = np.zeros(int(round(d * SR)))
    rev = R.riser(0.26, lo=500, hi=16000)[::-1].copy()
    x = R.place(x, rev * np.linspace(0.2, 1.0, len(rev)), 0.0, 0.40)
    x = R.place(x, thump(330, 60, 0.40, 0.13, 0.70), 0.26, 0.90)
    # 금속이 날카롭게 — 4개 배음이 서로 다른 감쇠
    t = R.t_of(0.50)
    shing = np.zeros(len(t))
    for k, (mul, g, dec) in enumerate(((1.0, 1.0, 0.18), (2.37, 0.55, 0.11), (4.11, 0.30, 0.06), (6.70, 0.16, 0.04))):
        shing += g * np.sin(2 * np.pi * 1850 * mul * (1 + 0.006 * k) * t) * np.exp(-t / dec)
    x = R.place(x, shing / (np.max(np.abs(shing)) + 1e-9), 0.26, 0.30)
    x = R.place(x, R.bp(R.noise(0.14, 900, 15000) * np.exp(-R.t_of(0.14) / 0.025), 900, 15000), 0.26, 0.40)
    for i, f in enumerate([880.00, 1174.66, 1567.98]):
        x = R.place(x, R.bell(f, 0.45, 0.9), 0.30 + i * 0.05, 0.16)
    x = R.place(x, R.tone(110.0, 0.6, harm=4, bright=0.5) * R.adsr(int(round(0.6 * SR)), 0.003, 0.18), 0.27, 0.28)
    return R.stereo(R.verb(np.tanh(x * 1.35) * 0.85, 0.5, 0.24), 0.45, 0.6)


def royale_chest():
    d = 1.60
    x = np.zeros(int(round(d * SR)))
    x = R.place(x, R.riser(0.42, lo=700, hi=15000), 0.0, 0.20)
    # 봉인이 갈라지는 순간
    x = R.place(x, R.bp(R.noise(0.18, 1200, 15000) * np.exp(-R.t_of(0.18) / 0.03), 1200, 15000), 0.40, 0.42)
    x = R.place(x, thump(260, 70, 0.28, 0.09, 0.45), 0.40, 0.55)
    # 빛이 터진다
    for i, f in enumerate([523.25, 659.25, 783.99, 1046.50, 1318.51]):
        x = R.place(x, R.bell(f, 0.55, 0.9), 0.46 + i * 0.05, 0.18)
        x = R.place(x, R.tone(f, 0.35, harm=3, bright=0.5) * R.adsr(int(round(0.35 * SR)), 0.004, 0.14), 0.46 + i * 0.05, 0.05)
    x = R.place(x, R.verb(R.bell(2637.02, 0.7, 0.5), 0.8, 0.3), 0.62, 0.09)
    x = R.place(x, R.bp(R.noise(0.40, 5000, 15000) * np.exp(-R.t_of(0.40) / 0.18), 5000, 15000), 0.46, 0.12)
    return R.stereo(R.verb(x, 0.8, 0.28), 0.5, 0.8)


def royale_win():
    d = 2.80
    x = np.zeros(int(round(d * SR)))
    # D장조 팡파르 — D F# A D
    seq = [(0.00, 293.66, 0.20), (0.12, 369.99, 0.20), (0.24, 440.00, 0.22), (0.36, 587.33, 0.90)]
    for at, f, dur in seq:
        x = R.place(x, R.tone(f, dur, harm=7, bright=0.85) * R.adsr(int(round(dur * SR)), 0.004, dur * 0.55), at, 0.26)
        x = R.place(x, R.bell(f * 2, dur * 0.8, 0.5), at, 0.08)
    # 마지막 화음 + 팀파니 + 크래시
    x = R.place(x, braam([293.66, 369.99, 440.00, 587.33], 1.4, 0.12, 0.015, 0.8), 0.36, 1.0)
    x = R.place(x, choir([293.66, 369.99, 440.00], 1.4, 0.10), 0.36, 1.0)
    x = R.place(x, thump(120, 45, 0.5, 0.16, 0.30), 0.36, 0.55)
    x = R.place(x, R.hp(R.noise(1.2, 3500, 15000), 3500) * np.exp(-R.t_of(1.2) / 0.55), 0.36, 0.16)
    x = R.place(x, R.verb(R.bell(1760.0, 0.9, 0.6), 0.9, 0.35), 0.50, 0.10)
    x = R.place(x, R.tone(146.83, 1.6, harm=3, bright=0.4) * R.adsr(int(round(1.6 * SR)), 0.02, 0.7), 0.36, 0.22)
    return R.stereo(R.verb(np.tanh(x * 1.15) * 0.9, 1.1, 0.26), 0.55, 0.8)


def royale_lose():
    d = 2.50
    x = np.zeros(int(round(d * SR)))
    # A → F → D → A(아래) 하강
    for i, (at, f) in enumerate([(0.00, 440.00), (0.24, 349.23), (0.48, 293.66), (0.72, 220.00)]):
        dur = 0.7 if i < 3 else 1.5
        x = R.place(x, R.tone(f, dur, harm=6, bright=0.5) * R.adsr(int(round(dur * SR)), 0.01, dur * 0.45), at, 0.26)
        x = R.place(x, R.tone(f * 2, dur * 0.7, harm=3, bright=0.3) * R.adsr(int(round(dur * 0.7 * SR)), 0.02, dur * 0.3), at, 0.05)
    x = R.place(x, choir([146.83, 220.00, 293.66], 1.6, 0.10), 0.72, 1.0)
    x = R.place(x, R.tone(73.42, 1.6, harm=3, bright=0.35) * R.adsr(int(round(1.6 * SR)), 0.03, 0.8), 0.72, 0.24)
    x = R.place(x, R.lp(R.noise(1.0, 100, 2000) * np.exp(-R.t_of(1.0) / 0.4), 1200), 0.72, 0.10)
    return R.stereo(R.verb(x, 0.9, 0.22), 0.4, 0.7)


def royale_reward():
    d = 0.95
    x = np.zeros(int(round(d * SR)))
    x = R.place(x, R.bell(1046.50, 0.55, 0.8), 0.0, 0.34)
    x = R.place(x, R.bell(1567.98, 0.50, 0.7), 0.07, 0.26)
    x = R.place(x, R.bell(2093.00, 0.35, 0.5), 0.13, 0.14)
    x = R.place(x, tick(2400, 0.03, 0.5), 0.02, 0.16)
    x = R.place(x, R.bp(R.noise(0.25, 6000, 14000) * np.exp(-R.t_of(0.25) / 0.06), 6000, 14000), 0.03, 0.12)
    x = R.place(x, R.tone(523.25, 0.45, harm=3, bright=0.5) * R.adsr(int(round(0.45 * SR)), 0.004, 0.20), 0.0, 0.12)
    return R.stereo(R.verb(x, 0.5, 0.26), 0.4, 0.4)


def royale_levelup():
    d = 1.20
    x = np.zeros(int(round(d * SR)))
    for i, (at, f) in enumerate(((0.00, 523.25), (0.10, 659.25), (0.20, 783.99), (0.30, 1046.50))):
        dur = 0.22 if i < 3 else 0.80
        x = R.place(x, R.tone(f, dur, harm=5, bright=0.65) * R.adsr(int(round(dur * SR)), 0.004, dur * 0.5), at, 0.24)
        x = R.place(x, R.bell(f * 2, dur * 0.8, 0.6), at, 0.09)
    x = R.place(x, R.bp(R.noise(0.45, 5000, 15000) * np.exp(-R.t_of(0.45) / 0.18), 5000, 15000), 0.30, 0.12)
    x = R.place(x, R.tone(261.63, 0.9, harm=3, bright=0.4) * R.adsr(int(round(0.9 * SR)), 0.01, 0.4), 0.30, 0.14)
    return R.stereo(R.verb(x, 0.6, 0.26), 0.45, 0.5)


def fit(x, ceil_db=-1.2, max_win_db=-10.0):
    """효과음끼리 체감 음량을 맞춘다 (듀얼과 같은 규칙)."""
    x = x - np.mean(x)
    pk = float(np.max(np.abs(x))) or 1.0
    x = x * (10 ** (ceil_db / 20.0) / pk)
    mono = x.mean(axis=1) if x.ndim > 1 else x
    win = min(len(mono), int(round(0.2 * SR)))
    if win > 64:
        e = np.convolve(mono ** 2, np.ones(win) / win, mode='valid')
        cur = 10 * math.log10(float(np.max(e)) + 1e-12)
        if cur > max_win_db:
            x = x * 10 ** ((max_win_db - cur) / 20.0)
    return x


# 이름, 함수, 설명, 체감 음량(1.0=기준)
SFX = [
    ('tap', royale_tap, '화면·버튼 누름', 0.70),
    ('select', royale_select, '카드 선택·배치 확정', 0.85),
    ('error', royale_error, '실행 불가 안내', 0.85),
    ('hit', royale_hit, '근접 타격', 0.95),
    ('arrow', royale_arrow, '원거리 발사', 0.80),
    ('deploy', royale_deploy, '유닛 소환', 1.00),
    ('evo', royale_evo, '진화 소환', 1.00),
    ('spell', royale_spell, '마법 시전', 0.95),
    ('tower', royale_tower, '타워 붕괴', 1.00),
    ('crown', royale_crown, '크라운 획득', 0.95),
    ('elixir', royale_elixir, '엘릭서 충전', 0.45),
    ('legend', royale_legend, '전설 카드 소환', 1.00),
    ('champion', royale_champion, '챔피언 소환', 1.00),
    ('ability', royale_ability, '챔피언 능력 발동', 1.00),
    ('chest', royale_chest, '상자 개봉', 1.00),
    ('win', royale_win, '승리 팡파르', 1.00),
    ('lose', royale_lose, '패배', 0.95),
    ('reward', royale_reward, '보상 획득', 0.90),
    ('levelup', royale_levelup, '카드 강화·진화 준비', 0.90),
]


if __name__ == '__main__':
    os.makedirs('audio/sfx', exist_ok=True)
    os.makedirs('work_tmp/royale_sfx', exist_ok=True)
    print('%-22s %6s %7s %7s %8s  %s' % ('file', 'sec', 'RMS', 'peak', 'KB', 'used for'))
    for name, fn, desc, level in SFX:
        x = fit(fn()) * level
        wav = 'work_tmp/royale_sfx/royale-%s.wav' % name
        mp3 = 'audio/sfx/royale-%s.mp3' % name
        gain = 1.0
        for _ in range(8):
            R.save_wav(wav, x * gain)
            R.encode_mp3(wav, mp3)
            rms, pk, dur = R.decode_peak(mp3)
            if pk <= -1.0:
                break
            gain *= 10 ** ((-1.2 - pk) / 20.0)
        print('%-22s %6.2f %7.2f %7.2f %8d  %s'
              % ('royale-' + name + '.mp3', dur, rms, pk, os.path.getsize(mp3) // 1024, desc))

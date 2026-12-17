# 🗿 스피릿 최강자들 v4.10.3 — 4종 맞춤 3D 모델 (2026-12-18)

레퍼런스 아트 4장(사용자가 구글 드라이브에 올린 PNG)을 바탕으로 `fire_2`(이그니라스)·
`legend_solar`(솔라 피닉스)·`legend_luna`(루나 리퍼)·`mythic_genesis`(제네시스)의 3D 모델을
정령 ID별 전용 빌더로 새로 그렸다. 나머지 정령은 기존 아키타입(9종) 모델을 그대로 쓴다.

| 빌드 | 파일 | 표식 |
|---|---|---|
| 라이브 | `champions.html` | `4.10.3-ORIGINAL-20261218` (시즌 3 유지) |
| 시즌 4 준비본 | `games_backup/champions-s4-ready.html` | `4.11.0-S4-20261227` (12-27 자동 배포용) |
| 테스트서버 | `champions-dev.html` | `4.11.0-S4-DEV` (시즌 4 강제 활성, 표식 유지) |

## 1. 레퍼런스 → 모델
| 정령 | 레퍼런스 특징 | 코드로 옮긴 것 |
|---|---|---|
| `fire_2` 이그니라스 | 4족 붉은 비늘 드래곤, 금빛 가슴·어깨 갑옷, 불타는 박쥐날개, 불꽃 철퇴 꼬리, 뿔 달린 용 머리·주황 눈 | 4다리(앞·뒤 굵기 차), 비늘 몸통·등 불꽃 가시, 금빛 흉갑(갈비 테 3장+보석)·견갑·가슴 옆판, 손가락 4개 박쥐날개막+불티, 3마디 뿔+금장 테, 가시 공 철퇴(8가시+화염 후광)를 몸 오른쪽 앞으로 감아 보이게 |
| `legend_solar` 솔라 피닉스 | 태양 문양 금빛 흉갑, 넓게 펼친 불꽃 깃털 날개, 긴 깃털 꼬리, 타오르는 머리 벼슬 | 금빛 흉갑 위 태양 원판+8광선+심장 보석+리벳, 금빛 정강이 갑주·발톱, 3겹 깃털 날개(안쪽 금빛→바깥 주황, 깃 끝 발광), 머리 벼슬 9장(뒤로 넘어가는 불꽃), 오른쪽 뒤로 흐르는 긴 꼬리깃 5+5장, 갈고리 부리 |
| `legend_luna` 루나 리퍼 | 검은·보라 갑주 사신, 초승달 뿔, 초승달 문양 은하수 박쥐날개, 양손 보랏빛 초승달 고리 | 검은 흉갑+V 보라 문양+심장 보석, 스커트 갑판 5장, 뾰족 견갑, 3마디 곡선 초승달 뿔+이마 초승달, 은하수 텍스처 날개막+초승달 문양 3개+날개 끝 갈고리 초승달, 양손 앞뒤 초승달 두 자루+고리, 찢어진 망토, 발치 검은 안개 |
| `mythic_genesis` 제네시스 | 은하수 무늬 4족 신수, 별빛 날개, 머리 위 황금 헤일로, 목·몸·다리·꼬리 황금 궤도 고리 | 은하수 텍스처 두 겹(성운 소용돌이)+표면 별 16+별가루 띠, 별빛 깃 3겹 날개+금장 뼈대·관절 고리, 금장 갈래 뿔, 청록 눈, 헤일로 두 겹+별 4, 목·몸통·허리·다리 4개·꼬리 2개 황금 고리, 오른쪽으로 휘어 오르는 꼬리 |

## 2. 구조 (나중에 .glb 로 교체하기 쉽게)
- `SPIRIT_MODELS = { fire_2:{kind:'code', build:…, glbPath:'models/fire_2.glb'}, … }` — 정령 ID 하나에 빌더 하나.
- 빌더 계약은 기존 아키타입과 동일: `build(look) → { g: THREE.Group, P: parts }`,
  parts 키는 `body·head·armL/armR·wingL/wingR·tail·weapon·floaters` — 숨쉬기·날갯짓·꼬리 흔들림·피격 점멸·기술 모션이 그대로 걸린다.
- `buildSpiritModel(look)` 이 glb → 전용 빌더 → 아키타입 순으로 고르고, 실패하면 조용히 다음 단계로 내려간다.
- **.glb 교체 훅**: `CH3D.swapGLB('fire_2', gltf.scene)` 한 줄이면 지금 무대에 서 있는 그 정령이 즉시 바뀐다
  (높이 정규화·바라보는 방향·점멸 동일). 본체 이름이 body·head·armL·armR·wingL·wingR·tail 이면 파츠 애니메이션까지 붙는다.
  `SPIRIT_MODELS[id].glbPath` 에 경로를 적어 두면 나중에 그 파일로 바로 갈아 끼울 수 있다.
- 공용 지오메트리: 박쥐 날개막(BufferGeometry)·깃털 판·초승달(두 원 교점 띠)·가는 고리·별/은하수/연기 텍스처를 한 번만 만들어 재사용.

## 3. 무대 크기·배치
- 전용 모델은 날개 폭이 커서 `look.wideCap`(1.58~1.62)으로 폭 여유를 주고,
  화면에 보이는 세계 폭(카메라 fov·camZ·aspect)의 94%를 넘지 않게 한 번 더 줄인다 → 휴대폰 390px에서도 날개가 화면 밖으로 나가지 않는다.
- 축소 하한을 전용 모델만 0.30까지 허용(기존 0.5). 정령별 `charBox` 실측: 휴대폰 높이 0.44~0.50, PC 0.55~0.74.
- 파츠 수: 이그니라스 229 · 솔라 피닉스 204 · 루나 리퍼 215 · 제네시스 255 (기존 아키타입 26~73).

## 4. 검증
- `test_v4102_stage2.py` PASS — 3D 가시성·정령별 구분(아키타입 6종 이상)·기술 모션·교체·2D 폴백·저사양·PC, 콘솔 오류 0, axe WCAG 2 A/AA 신규 위반 0.
- `test_v4102_e2e.py` 2회 연속 PASS — 기존 세이브 100% 호환(육성 필드 없음/있음 왕복), 11속성, 3D, AI, 능력연구소, 콘솔 0, axe 0.
- `deploy_s4.py --check` 종료 코드 0 (champions.html would-put · 오디오 skip · 권한 admin).
- 스크린샷: `browser/z_r7_*.png`(PC 900px 확대), `browser/w_m14_*.png`(휴대폰 390px), `browser/dev_v4103_battle.png`.

## 5. 파일
- 빌더 원본: `work_tmp/id3d/id_models.js`(헬퍼+4빌더), `_helpers.js`·`_builders.js`(분리 편집용)
- 패치/빌드: `work_tmp/id3d/patch_id3d.py`(앵커 패치, 재실행 안전) · `build_id3d.py`(암호화 빌드) · `shot.py`·`zoom4.py`·`dev_smoke.py`(검증)
- 백업: `games_backup/champions.html.before-v4103-2026-12-18`, `champions-dev.html.before-v4103-…`,
  `champions-s4-source.before-v4103-…`, `champions-s4-ready.before-v4103-…`
- 시즌 4 자동 배포: `scheduled-actions/🚀-스피릿-최강자들-시즌-4-자동-배포/deploy_s4.py` 의 기준 해시를 새 준비본으로 갱신(일정 재등록 없음).

## 6. 배포 기록 (2026-12-18 08:2x~08:5x)
- `kyyj35-wq/-` main: `champions.html` blob `3914e7a655…`(로컬 sha256 `2e905888…` = 라이브 서빙본 일치, 1,065,106 bytes),
  `champions-dev.html` blob `7f57b7b938…`(sha256 `32706f1b…`). 커밋 `4ae2947`·`5e3f1ef`(gh api PUT) + 문서 커밋 `592dfa6`.
- 라이브 확인: `https://kyyj35-wq.github.io/-/champions.html` 표식 `4.10.3-ORIGINAL-20261218` · dev `4.11.0-S4-DEV`.
- 실기(라이브) 390px 배틀 스크린샷 4장: `models/id3d_preview/live_v4103_*.png` (복사본 — `browser/` 는 48시간 후 정리됨).
  PC 900px 확대: `models/id3d_preview/z_pc16_*.png`, 휴대폰 전체 화면: `models/id3d_preview/w_m15_*.png`.
- 시즌 4 준비본: `games_backup/champions-s4-ready.html` sha256 `17c00d7d0e1cdd17…`, `deploy_s4.py` 기준 해시·기준 blob(`a3273725b8…`) 갱신, `--check` 종료 코드 0.
  **자동 배포 일정(12-27 00:00)은 재등록하지 않았다.**

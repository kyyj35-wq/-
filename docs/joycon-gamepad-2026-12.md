# 조이콘·게임패드 조작 — joycon.js (2026-12-15)

허브와 여섯 게임 전체에 공용 스크립트 **`joycon.js`** 하나로 닌텐도 스위치 조이콘(단일 L·R, 양손 페어)·프로콘·일반 게임패드 조작을 붙였다. 게임 본체(`*.html` 의 암호화 번들)와 분리된 파일이라, 이 스크립트가 실패해도 게임은 그대로 돈다.

## 붙인 곳

| 파일 | 방법 |
|---|---|
| `index.html` · `kart.html` · `rpg.html` | 평문 소스에 직접 `<script src="joycon.js" defer>` 한 줄 (백업 `*.before-joycon-2026-12-15`) |
| `champions.html` | `games_backup/champions.html.bak` head → `compile_champions.py` |
| `duel-core.html`(+`duel.html` 로더) | `games_backup/duel.html.bak` → `compile_duel.py` |
| `royale.html` | `games_backup/royale.html.bak` → `compile_royale.py` |
| `wordmon.html` | `games_backup/wordmon.html.bak` → `compile_wordmon.py` |
| `kart.html` 주행 훅 | `window.JOYCON_DRIVE = () => Race.active && !Race.paused` (kart 본문 스크립트 끝) |

게임 JS 는 손대지 않았으므로 암호화 번들은 head 한 줄만 늘었다(빌드 ID가 들어가는 로얄·워드몬·듀얼은 그 줄만 갱신).

## 버튼 매핑

| 동작 | full(프로콘·페어·일반) | 조이콘 R 하나 | 조이콘 L 하나 |
|---|---|---|---|
| 이동 | 십자 12~15 · 왼스틱 | 스틱 | 방향 0~3 · 스틱 · 십자 |
| 확인 | `ab` 설정(자동/닌텐도 A=1/엑스박스 A=0) | A(1) / B(0) | SR(5)·ZL(7) |
| 취소 | 위와 반대 | B(0) / A(1) | SL(4)·L(6) |
| 탭 이동 | L(4)·R(5) | SL(4)·SR(5) | 없음(십자로 하단 메뉴) |
| 설정 | +(9)·−(8) | +(9)·−(8) | −(8) |

Chromium 문서 기준: 가로로 쥔 단일 조이콘은 17버튼·2축으로 리매핑되어 방향 버튼이 0~3, SL/SR 이 4/5, L/ZL 이 6/7 에 온다. `pad.id` 에 `(L)`/`2006`, `(R)`/`2007`, `L+R` 가 있는지로 판별하고, 이름만 조이콘인 경우(`iOS` 종류)는 L 처럼 다룬다.

## 구조

- **폴링**: `requestAnimationFrame` + `navigator.getGamepads()`. `gamepadconnected/disconnected` 이벤트가 오지 않는 사파리를 위해 프레임에서도 연결/해제를 감지.
- **액션**: 프레임마다 논리 버튼(confirm/cancel/tabPrev/tabNext/plus/minus/zl/zr)과 방향(십자·스틱, 데드존 0.55)을 모아 **엣지에서만** 실행. 방향은 420ms 뒤부터 165ms 간격 반복.
- **포커스 이동**: 보이는 후보(`button, [role=button|tab|option|switch…], a[href], input, select, [tabindex], [onclick], [data-touch]`)를 모아 기하학적 최근접(주축 + 수직×1.9)으로 이동. 같은 중심의 겹친 요소는 작은(안쪽) 것만. `el.focus({preventScroll:true})` + `scrollIntoView(center, smooth)`.
- **모달 트랩**: `[aria-modal=true]`, `[role=dialog]`, `.modal*`/`.overlay` 류 중 보이고 조작 요소를 가진 가장 안쪽 요소를 root 로 삼아 후보를 제한.
- **B**: 설정창 → 열린 창의 닫기 버튼(`[data-close]`, `.modal-close`, `aria-label*="닫기"`, 글자 '닫기/취소') → Escape → 화면의 '뒤로' 조작(`[data-act="back"]`, `[data-back]`, 라벨에 '뒤로') → Escape.
- **카트 주행**: `window.JOYCON_DRIVE()` 가 true 인 동안만 스틱·십자 → `ArrowLeft/Right/Up/Down`, A → `ArrowUp` 유지, ZR·R → `Shift`, B → `i`, ZL → `x`, + → `Escape` 를 합성 KeyboardEvent 로 보낸다(kart 는 `window` keydown/keyup 을 그대로 처리). 모드가 꺼지면 눌린 키를 전부 뗀다.
- **접근성**: `#joycon-live`(role=status, aria-live=polite)로 연결·탭 이동·설정 안내를 낭독. 토스트는 `aria-hidden`. 설정창은 `role=dialog aria-modal=true` + 제목 포커스 + 내부 순환.
- **공개 API**: `JoyCon.isEnabled/setEnabled/openPanel/closePanel/announce/pads/snapshot/focusInfo/candidates/modalOpen`, 테스트용 `setDriveHook`.

## 검증

- `test_joycon_local_2026-12-15.py` — 로컬 114검사(허브·최강자들·카트·듀얼·로얄·워드몬·에테르 용사, 390/1280, 패드 없는 환경 회귀, 콘솔 오류 0).
- `e2e_joycon_live_2026-12-15.py` — 라이브 36검사(실배포본에서 포커스·클릭·모달·탭·조향·rpg 뒤로).

## 남은 일

- `o.apk`(오프라인 WebView 번들)·`rpg.apk` 는 빌드 시 `git ls-files` 를 복사하므로 **재빌드해야** 조이콘 지원이 들어간다. 온라인 `a.apk` 는 웹을 그대로 열어 자동 적용.
- iPadOS 전체화면에서는 WebKit 버그로 4~7번 버튼(L/R/ZL/ZR)이 안 들어온다 → 탭 이동은 십자로 하게 된다.

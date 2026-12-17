# 스피릿 최강자들 v4.10.0-ORIGINAL — 메가진화·다이맥스 제거와 오리지널 전환 (2026-12-16)

포켓몬 팬 게임 요소였던 **메가진화(메가스톤)**·**다이맥스(다이맥스 밴드, 거다이맥스)**를
코드·데이터·화면·효과음에서 전부 지우고, 배틀 기믹을 오리지널 각성 계열만 남긴 배포.
빌드는 예전과 같이 `compile_champions.py`(XOR + base64 + 런타임 복호화)로 한다.

## 1. 지운 것 (사용자 지시 범위)

| 영역 | 내용 |
|---|---|
| 데이터 | `SPECIES`·`EXTRA_SPECIES`·`RAID_MONS`·`LEGEND*`·`LINK_LEGEND`·`MYTHIC_GENESIS`·`S2/S3_SPECIES`·`DUELX_SPECIES`·보스 종 변환(`s2BossSpecies`·`s3BossSpecies`·`duelxBossSpecies`)·`TOWER_BOSSES`·`CH_BLADE_SPECIES` 의 `megaName` 전부 삭제 |
| 상태 | `STATE.megastones`·`STATE.dynabands`·`STATE.equippedMega`·`STATE.equippedDyna` 기본값 제거, `STATE.migratedNoMegaDyna` 신설 |
| 배틀 | `megaEquipped/megaActive/megaUsed`·`dynaEquipped/dynaActive/dynaTurns/preMaxHp/gmax`, `triggerMega()`·`triggerDynamax()`·`endDyna()`·`tickDyna()`·`maxMove()`, `effectiveStats(inst, megaActive)` 의 메가 배율, `calcDamage` 의 메가 공격·방어 배율, 스피드 배율, 교체 시 `endDyna` 호출, 보스 러시·무한 연전의 `BATTLE.dynaUsed` 초기화 |
| UI | 배틀의 메가진화·다이맥스·거다이맥스 버튼, `battleControlsHtml(moves, canMega)` 인자, 초상화 `megaglow`·`dynaglow`·`gmaxglow` 클래스와 CSS 키프레임, 이름 앞 '메가'·'🔴'·'🌟거다이맥스' 표기, 턴 표시 |
| 단축키 | M·5번 키 분기 삭제(초월 각성 A/7, 공명 R/8, 코스믹 K, 교체 S/6 은 그대로) |
| 상점·기믹 | `buyMegastone`·`equipMega`·`unequipMega`·`buyDynaband`·`equipDyna`·`unequipDyna`·`gmaxInfoHtml`·`GMAX` 상수, 상점 메가스톤 카드, 기믹 장착소를 **초월 각성·초월 공명 각성 전용**으로 재작성 |
| 코드·보상 | `CODES['MEGASTONE']`·`CODES['MEGA2']`, `redeemCode` 의 `reward.megastone`, 우편 보상 정의 `megastones`, 치트 `megastones`(→ `awaken_orbs`), 듀얼 아레나 교환소 `duelx_mega`(→ `duelx_awakenorb`) |
| 효과음 | `mega`·`chronosMega` MP3 매핑과 게인, `sfxMega`·`sfxMegaSynth`·`sfxChronosMega`·`sfxChronosMegaSynth`. 호출부는 의미가 맞는 기존 음으로 대체(`sfxAwaken`·`sfxResonance`·`sfxReward`·`sfxGacha`) |
| 3D | 상태 링에서 `mega`·`dyna` 제거, 변신 연출 테이블·다이맥스 분기 삭제, `applyFighter` 스케일·플래그 정리, `triggerMega/triggerDynamax` 래핑 해제 |
| 문구 | 도움말·처음 안내·홈 기믹 카드·상점 카테고리·연동 패키지·콜라보 보스명('메가 이그니라스'→'각성 이그니라스') |

## 2. 자동 환전 (1회성)

`migrateNoMegaDyna()` — `loadState()` 직후, `ownerCloudRestore()`, `ownerCloudResumeIfEmpty()` 에서 호출.

* 메가스톤 1개 / `equippedMega` 1기 / 유닛 `hasMega` 1기 → **다이아 300 + 각성의 오브 1**
* 다이맥스 밴드 1개 / `equippedDyna` 1기 / 유닛 `hasDyna` 1기 → **다이아 250 + 공명의 정수 1**
* 환전 후 `megastones`·`dynabands` 0, 장착 맵 비움, 유닛 `hasMega`·`hasDyna` 삭제,
  `migratedNoMegaDyna = true` 로 저장해 재실행 시 건너뛴다.
* 금액이 0이면 조용히 플래그만 남기고, 환전이 있으면 1.6초 뒤 토스트 + `srAnnounce` 로 안내한다.

## 3. 검증

* `e2e_champions_original_local_2026-12-16.py` — 60여 체크 전부 통과
  (환전 금액, 중복 환전 금지, 플래그 가드, 새 세이브, 기믹 장착소, 배틀·3D·낭독, 전 화면 잔재 0건, 코드·치트·교환소, PC 1280)
* `e2e_champions_3d_local_2026-12-13.py` — D 섹션을 오리지널 기준으로 갱신 후 전부 통과(3D·2D 폴백·콘솔 0)

## 4. 남은 일

* `o.apk`(오프라인 내장본)에는 이전 `champions.html` 이 들어 있어 재빌드가 필요하다.
* `games_backup/admin.html` 은 배포본보다 오래된 사본이라, 관리자 페이지의 메가스톤 지급 버튼은
  `admin.html`(배포본)만 직접 고쳤다. 다음에 admin 을 다시 컴파일할 때는 이 차이를 먼저 합쳐야 한다.

## 5. 핫픽스 v4.10.1-ORIGINAL (2026-12-17 19:5x, `f712fed`)

**증상** — 일반 소환에서 100층 타워 보스 10종이 나온다(사용자 신고).

**원인** — `pullOne()` 의 일반 소환 풀 필터에 `!s.towerOnly` 가 빠져 있었다.
`TOWER_BOSSES` 는 `stage:3, rarity:'legend'` 로 `SPECIES` 에 들어가는데, `rollRarity()` 가
3단계를 '에픽 10%' 칸으로 뽑기 때문에 같은 원소의 3단계 풀(속성별 1~4종)에 타워 보스가 섞였다.
20만 회 계측에서 **3.73%**(7,458회)가 타워 보스였다.

**같은 원인으로 함께 막은 것** — 획득 경로가 따로 있는 전용 한정 정령도 같은 필터에서 샜다.
콜라보 청람검객(`collabOnly`, 0.26%), 창조신 아르카나(`arcanaOnly`, 0.195% · 타워 100층 보상),
네온 크로노스(`linkOnly`, 0.195% · 계정 연동 한정). 무한 연전 풀(`s2EndlessPool`)과 같은 기준으로 맞췄다.

**수정** — `games_backup/champions.html.bak` 의 `pullOne()` 필터에
`!s.towerOnly && !s.collabOnly && !s.arcanaOnly && !s.linkOnly` 추가. 보유 유닛은 건드리지 않고
새로 뽑히는 풀에서만 뺀다. 표식 `app-build=4.10.1-ORIGINAL-20261217` · `CH3D` VERSION `4.10.1-ORIGINAL`.
원본 소스 백업: `games_backup/champions.html.bak.before-v4101-2026-12-17`,
직전 배포본: `games_backup/champions-v4.10.0-ORIGINAL-deployed-20261216.html`.

**검증** — `test_champions_v4101_hotfix_2026-12-17.py` 전부 통과(5만 회 누수 0, 등급 분포 60/30/10 유지,
전설 아스트라 1% 유지, 세이브 100% 유지, 전 화면 렌더, 타워 10층 보스 배틀, 콘솔 오류 0),
`verify_live_hotfix_2026-12-17.py` 로 라이브 실서비스 확인(HTTP 200 · 표식 · 10연차 타워 보스 0 · 배틀).

**시즌 4 준비본 동시 반영** — `build-s4/src4.html` = `games_backup/champions-s4-source.html` 에 같은 필터를
넣고 `compile_s4.py` 로 재컴파일 → `games_backup/champions-s4-ready.html`
(sha256 `7681aa23…af9f`, git blob `ac912e9a…74c`). `test_s4_local.py` 113검사 재통과,
준비본 10만 회 소환 누수 0. `deploy_s4.py` 의 champions.html 해시·기준본 blob
(`11ab233a…ffef`)과 `action.md` 표를 새 값으로 갱신하고 `--check` 통과.

**남은 일** — `o.apk`(오프라인 내장본)에 4.10.1 이 안 들어갔다(별도 결정). `index.html` 허브 카드에는
버전 표기가 없어 손대지 않았다.

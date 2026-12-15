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

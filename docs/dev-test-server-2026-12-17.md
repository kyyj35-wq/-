# 🧪 개발자 테스트서버 + 워드몬 개발자 탭 이전 (2026-12-17)

## 1. 개발자 테스트서버 `champions-dev.html` (4.11.0-S4-DEV)
- 정식 서버 `champions.html`(시즌 3 「심연의 성역」, 12-26 23:59까지)과 **별도 파일**로, 날짜와 무관하게
  시즌 4 「쌍성의 공명」이 즉시 켜진다(`getGlobalSeason()` 앞에 `DEV_TEST_SERVER` 분기, 14일 창을 계속 굴려 남은 일수 0 방지).
- 소스: `games_backup/champions-s4-source.html`(2026-12-17 타워보스 핫픽스 `!s.towerOnly` 반영본)
  → `work_tmp/devprev/compile_champions_dev.py` 로 암호화 컴파일.
- 표시: `<title>`·상단 바 `[개발자 테스트서버]`, `apple-mobile-web-app-title` "최강자들 테스트서버".
- 검증용 메타: `app-build=4.11.0-S4-DEV`, `app-season=시즌 4 쌍성의 공명`, `app-dev-preview=…시즌 4 강제 활성`.
- 구성: 신규 정령 10종 · 보스 러시 10단계 · 패스 30단계 · 무한 연전 버프 3종 · 픽업 2종 ·
  신규 기믹 「링크 레조넌스」 · 「정령 수련장」(전용 BGM `audio/training-ground-bgm.mp3`).
- 정식 `champions.html`·허브 `index.html`은 건드리지 않는다. 12-27 00:00 자동 배포
  (`scheduled-actions/🚀-스피릿-최강자들-시즌-4-자동-배포`)는 그대로 유효하고, 같은 BGM 파일이 이미
  올라가 있어 `deploy_s4.py --check` 에서 `skip` 으로 처리된다.

## 2. 어드민 「🧪 개발자 테스트서버」 섹션 (`admin.html` v3.10.0-DEV-TESTSRV)
- `admin.html?key=spirit2026admin` 상단(통계 카드 아래)에 배치, 바로가기 메뉴에도 링크.
- 「🧪 테스트서버 열기 (시즌 4)」 → `champions-dev.html` 새 탭.
- 「🔄 테스트서버 상태 확인」 → 파일을 읽어 `<meta>` 표식(빌드·시즌·프리뷰)을 `aria-live` 로 낭독.
- 시즌 3(정식)·시즌 4(테스트) 구분 문구, 같은 계정 저장소를 쓰니 dev 계정으로 테스트하라는 안내.

## 3. 워드몬 개발자 기능 → 어드민 이전 (`wordmon.html` v2.3.0)
- 게임 안의 `🛠️ 개발자` 탭, 비밀번호 잠금(`asdev`), 도구 10종, 설정의 "개발자 탭" 안내를 **전부 제거**.
- 어드민 「🎮 게임별 치트키 발송」 안에 `🔤 워드몬 배틀` 칸 추가: 파티 만렙 · 자원(종이·단어장·연필) ·
  메가스톤 6종 · 모든 단어 Lv.10 · 랭크/패스 · 퀘스트 전부 달성 · 구슬/메가스톤 +2 · 던전 스테이지 ·
  레이드 초기화 · **저장 데이터 완전 초기화**. 직접 입력(종이·던전 스테이지) 포함.
- 전달 경로는 다른 게임과 동일한 `spirit-cheats/queue/<아이디>` 대기열(`game:"wordmon"`, `action:"wm_*"`).
  워드몬은 접속 때 한 번만 읽어 적용하고 **적용한 항목만** 지운다(다른 게임·다른 대상 항목은 보존).
- `wm_wipe`(완전 초기화)는 대기열에서 지시를 먼저 지운 뒤 로컬·클라우드 세이브를 비우고 타이틀로 돌아간다
  (안 지우면 접속할 때마다 다시 초기화되므로).
- 게스트 플레이는 예전과 같다(코어가 저장을 막고, 대기열은 로그인 계정에만 적용).

## 4. 검증
- 로컬: `test_devprev_local_2026-12-17.py` — 워드몬 탭/점자/튜토리얼/선물 수신/초기화, 어드민 테스트서버·워드몬 도구,
  champions-dev 시즌 4 강제·BGM·링크 레조넌스(해금·발동·1회·45% 상한)·3만 회 소환 누수 0, axe WCAG 2 A/AA 0, 콘솔 오류 0.
- 라이브: `test_devprev_live_2026-12-17.py` — 4파일 HTTP 200 + 표식, 정식 서버는 시즌 3 유지.

## 5. 배포
- 커밋: `kyyj35-wq/-` main. `wordmon.html`·`admin.html`·`champions-dev.html`·`audio/training-ground-bgm.mp3`.

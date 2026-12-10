# 🎁 퀘스트 '모두 받기' 버튼 — 웹 게임 전체 (2026-12-10)

사용자 요청: "이벤트 퀘스트 모두 받는 버튼 추가해 웹 게임들 모두".
받을 수 있는 **퀘스트·미션·업적·이벤트 퀘스트 보상을 한 번에 받는 버튼**을 게임별로 넣었다.
기존 '모두 받기'(최강자들 시즌 패스·우편함, 듀얼 시즌 패스·선물, 로얄 트로피 길·상자)는 그대로 두었다.

## 1. 스피릿 최강자들 — `champions.html` (4.7.1-DUELX → **4.7.2-DUELX**, 2026-12-10)

새 버튼 4곳 (모두 `🎁 받을 수 있는 … 모두 받기 (N)` 형식, N은 지금 받을 수 있는 개수)

| 위치 | 화면 | 함수 | 지급 |
|---|---|---|---|
| 📋 미션 카테고리 상단 | `renderMission` | `s2ClaimAllMissions()` | 일일 5종·주간 5종 중 완료+미수령. 일일 다이아 60·XP 40, 주간 다이아 200·XP 150 |
| 🏅 시즌 랭크 카드 | `s2RankCardHtml`(시즌 카테고리) | `s2ClaimAllRankTiers()` | 도달한 S2_TIERS 보상(다이아·스페셜 티켓·공명의 정수) |
| 📖 도감 컬렉션 카드 | `dexCollectionCardHtml`(시즌 카테고리) | `dexClaimAll()` | 도달한 DEX_MILESTONES(다이아·강화조각·소환권) |
| 📋 이벤트 퀘스트 | `renderDuelx`(차원의 듀얼 아레나) | `duelxClaimAllQuests()` | 완료한 DUELX_QUESTS 20종의 콜라보 토큰·다이아·조각 |

- 지급 규칙은 개별 수령 함수(`s2ClaimMission`·`s2ClaimRankTier`·`dexClaim`·`duelxClaimQuest`)와 동일:
  target 이상 + 수령 기록에 없는 것만. 수령 기록(배열)에 넣은 뒤 저장하므로 **두 번 눌러도 중복 지급 없음**.
- 접근성: 실제 `<button>`, `aria-label="받을 수 있는 … 모두 받기, N개"`, 수령 뒤 `srAnnounce`로
  한 번에 받은 개수·재화를 한 문장 낭독. 화면도 즉시 다시 그려 N이 0으로 바뀐다.

## 2. 스피릿 듀얼 — `duel.html` + `duel-core.html` (2.0.3-DUEL → **2.0.4-DUEL**, 2026-12-10)

새 버튼 3곳

| 위치 | 화면 | 함수 | 지급 |
|---|---|---|---|
| 📋 시즌 미션 탭 맨 위 | `seasonMissionTabHtml` | `seasonClaimAllMissions()` | 일간·주간·시즌 미션 전부(다이아·골드·패스 XP) |
| 🏅 시즌 랭크 탭 | `seasonRankTabHtml` | `seasonClaimAllTiers()` | 도달한 SEASON_TIERS(다이아·골드) |
| 📜 콜라보 이벤트 퀘스트 | `renderCollab`(quest 탭) | `collabClaimAllQuests()` | 완료한 COLLAB_QUESTS 18종의 다이아·골드·가루·콜라보 팩·패스 XP |

- 미션 3종을 한 번에 받을 때 패스 XP는 합산해 한 번만 `seasonAddXp`(레벨업 안내 1회).
- 콜라보 퀘스트 보상 팩은 개별 수령과 같은 `grantInvPack(COLLAB_PACK_KEY, n)` / `seasonGrantPack`을 쓴다.
- 빌드 스크립트 `compile_duel.py`의 VERSION도 2.0.4로 올렸다(소스 상수와 어긋나면 빌드가 멈추는 가드).

## 3. 워드몬 배틀 — `wordmon.html` (2.1.0 → **2.1.1**, 2026-12-10)

새 버튼 3곳

| 위치 | 화면 | 함수 | 지급 |
|---|---|---|---|
| 🎯 일일 퀘스트 카드 | `buildMissionTab` | `claimAllQuests("daily")` | 완료한 DAILY_QUESTS(종이·단어장·연필) + 패스 XP 30/개 |
| 🗓️ 주간 퀘스트 카드 | `buildMissionTab` | `claimAllQuests("weekly")` | 완료한 WEEKLY_QUESTS + 패스 XP 30/개 |
| 🏆 시즌 패스 카드 | `buildMailTab` | `claimAllPassTiers()` | 도달 단계의 무료·프리미엄 보상(종이·단어장·연필·메가스톤) |

- 퀘스트 수령 전 `syncQuestDay()`로 날짜/주차를 먼저 맞춘다(자정·월요일 넘김 뒤 옛 진행으로 잘못 받지 않게).
- 일일을 한 번에 받으면 주간 「일일 퀘스트 5개 보상 받기」 카운터도 받은 개수만큼 오른다(개별 수령과 동일).
- 패스는 보상을 합산해 `grantRewards` 한 번 + 메가스톤은 개수만큼 지급. 낭독도 한 문장.

## 4. 손대지 않은 게임 (퀘스트/미션 수령 시스템이 없거나 이미 모두 받기)

- **스피릿 로얄 `royale.html`** — 퀘스트·미션·패스 없음. 트로피 길 `🎁 받을 수 있는 보상 모두 받기`와
  상자 `보상 모두 받기`가 이미 있어 그대로 뒀다(스테이지 첫 클리어 보상은 자동 지급).
- **스피릿 카트 `kart.html`** — 업적 6종이 달성 즉시 자동 지급(받기 버튼 없음), 일일 첫 레이스 보상도 자동.
- **에테르 용사 키우기 `rpg.html`** — 퀘스트·미션·업적·패스 없음. 일일 던전은 입장 즉시 보상,
  오프라인 보상은 1개짜리 버튼 하나뿐.

## 검증

- `test_claim_all_2026-12-10.py` — Playwright 헤드리스, **전 검사 통과(0 실패)**.
  - 390px 모바일 · 1280px PC, 콘솔 오류 0건, 가로 넘침 없음.
  - 게임별로 개수 표시 → 클릭 → 재화/기록 변화 → **두 번째 클릭 무지급** → 낭독 문구 → 세이브 저장까지 확인.
  - 실계정(`kyyj35`·`moki`)·실서버 무접촉: 게스트 세이브 + MantleDB 로컬 스텁.
- 기존 모두 받기 회귀: 최강자들 시즌 패스, 듀얼 시즌 패스 버튼이 그대로 있고 정상 동작함을 같은 테스트에서 확인.

---
sidebar_position: 1
title: 데이터 모델 · DB · 서버
description: "TrainerCardData, 6부위 CardSkinPart, CardProfileRules, DB 3종 테이블, CardSkinService 저장 트랜잭션 및 /카드스킨 명령어"
---

# 트레이너 카드 개요 — 데이터 모델 · DB · 서버

트레이너 카드(`trainercard`)는 플레이어의 프로필(`닉네임#태그`, 한마디 `bio`, 칭호, 대표 뱃지), 도감·플레이 통계, 대표 포켓몬 3마리 3D 쇼케이스, 그리고 부위별 커스텀 스킨을 결합해 보여 주고 꾸미는 도메인입니다.

---

## 1. 스킨 부위와 프로필 검증 규칙 (`src/common`)

### 6종 스킨 부위 (`CardSkinPart`)

각 스킨 이름은 `[a-z0-9_]{1,32}` 형식이며, `"default"` 는 DB 행 없이 누구나 사용할 수 있습니다. `perSlot = true` 인 부위는 포켓몬 전시 칸 3개(`SLOTS = 3`)마다 서로 다른 스킨을 지정할 수 있으며 패킷·DB 에는 `"a,b,c"` 문자열(`encodeSlots` / `decodeSlots`)로 직렬화됩니다.

| `CardSkinPart` | 폴더/DB 키 | 슬롯별 분리 (`perSlot`) | 역할 |
|---|---|---|---|
| `FRAME` | `"frame"` | 아니오 | 카드 전체 외곽 프레임 판 (밝음/어두움 톤 결정) |
| `BANNER` | `"banner"` | 아니오 | 상단 프로필 배너 (카드 밖으로 돌출되는 `.front.xml` 장식 지원) |
| `THEME` | `"theme"` | 아니오 | v2 카드 내부 색상 테마 (`themes.lss`) |
| `SHOWCASE` | `"showcase"` | **예 (3칸)** | 각 포켓몬 전시 칸의 배경 스킨 |
| `SLOT_FRAME` | `"slot_frame"` | **예 (3칸)** | v2 각 포켓몬 전시 칸의 전면 테두리 스킨 |
| `DIORAMA` | `"diorama"` | **예 (3칸)** | 3D 전시장에서 포켓몬 뒤에 배치하는 미니 건축물 (`ShowcaseDiorama`) |

### 공통 프로필 검증 (`CardProfileRules` & `CardTitles`)

클라이언트 입력 차단과 서버 저장 검증이 동일한 `CardProfileRules` 상수를 공유합니다.

- **닉네임#태그**: 닉네임 한글·영문·숫자·`_` `2..16`자, 태그 영문·숫자 `2..5`자 (`NameTag` 코어 규칙과 공유)
- **한마디 (`bio`)**: 최대 `3`줄(`BIO_MAX_LINES`), 줄바꿈 제외 최대 `60`자(`BIO_MAX_CHARS`), 제어문자 금지
- **대표 뱃지 (`featuredBadges`)**: 최대 `5`개(`FEATURED_BADGES_MAX`), 쉼표 구분 직렬화
- **칭호 (`CardTitles`)**: 서버 `CardTitles.available()` 에 포함된 키만 장착 허용

---

## 2. DB 테이블 구조 (`server/features/trainercard/db/`)

닉네임#태그는 코어 [`pichuhouse_player_data`](../../server/player-data.md) 에 저장되며, 카드 전용 꾸미기 데이터는 아래 세 테이블에 나뉘어 저장됩니다.

| 테이블명 | 기본 키 | 역할 |
|---|---|---|
| `pichuhouse_card_skin_owned` (`CardSkinOwnedTable`) | `(uuid, part, skin)` | 플레이어가 획득한 카드 스킨 목록 (`source`, `acquired_at` 포함) |
| `pichuhouse_card_skin_equipped` (`CardSkinEquippedTable`) | `uuid` | 현재 장착 중인 6부위 스킨 (`showcase`·`diorama`·`slot_frame` 은 `a,b,c` 저장) |
| `pichuhouse_card_profile` (`CardProfileTable`) | `uuid` | 한마디(`bio`), 선택 칭호(`title`), 대표 뱃지 목록(`featured_badges`) |

---

## 3. 서버 저장 트랜잭션 및 명령어 (`CardSkinService`)

1. 입력 형식(`CardSkinOwned.isValidName`, `NameTag`, `CardProfileRules`, `CardTitles.available()`)을 1차 검증합니다.
2. 단일 DB 트랜잭션 안에서 요청된 모든 부위·슬롯 스킨을 실제로 보유(`cardSkinOwned.owns`)하고 있는지 재확인합니다. **하나라도 미보유 스킨이 섞여 있으면 아무것도 변경하지 않고 거절**합니다.
3. 스킨·한마디·스타일 저장이 커밋된 뒤 `닉네임#태그` 가 기존 값과 달라졌으면 `NodapPlayerData.changeNameTag(nameTag)` 를 이어서 실행합니다.
4. 처리 후 최신 `SKINS` · `STYLE` · `PROFILE` 패킷을 다시 전송해 클라이언트 화면을 서버 기준값과 일치시킵니다.
5. **스킨 회수 시 자동 해제**: `CardSkinService.revoke(...)` 로 스킨을 회수할 때 장착 중이던 부위(또는 해당 슬롯)는 같은 트랜잭션 안에서 자동으로 `"default"` 로 되돌아갑니다(`resetIfEquipped`).

### 관리자 명령어 (`CardSkinCommand`, OP 2)

- `/카드스킨 지급 <플레이어> <부위> <스킨>` (`/cardskin give <target> <part> <skin>`)
- `/카드스킨 회수 <플레이어> <부위> <스킨>` (`/cardskin take <target> <part> <skin>`)
- `/카드스킨 목록 <플레이어>` (`/cardskin list <target>`)

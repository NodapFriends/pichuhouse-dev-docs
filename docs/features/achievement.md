---
sidebar_position: 6
title: 업적 시스템 (Achievement)
description: "Achievement(COUNT / STATE), 멀티서버 안전 누적 SQL(AchievementTable), 주기적 Flush · 실패 재시도 및 순차 티어 수령"
---

# 업적 시스템 (`server/features/achievement/`)

플레이어별 누적 횟수(`COUNT`) 또는 최고 기록(`STATE`)을 추적해 다단계(Tier 1, 2, 3, …) 목표 달성 알림과 보상 수령을 관리하는 서버 업적 엔진입니다. 퀘스트와 달리 별도 부여 절차가 없으며 **모든 플레이어가 모든 업적을 진행도 `0` 에서 자동으로 시작**합니다.

---

## 1. 업적 정의와 모드 (`Achievement` · `AchievementMode`)

| `AchievementMode` | 메모리 병합 (`merge`) | DB 반영 SQL (`AchievementTable.report`) | 적합한 업적 |
|---|---|---|---|
| `COUNT` | `current + reported` | `progress = progress + ?` | 누적 횟수 (포켓몬 포획 수, 블록 채굴 수, 거래 횟수 등) |
| `STATE` | `maxOf(current, reported)` | `progress = GREATEST(progress, ?)` | 최고 상태·기록 (최고 레벨, 도감 등록 수, 보유 금액 기록 등) |

```kotlin title="새 업적 정의 및 등록 패턴 (예시)"
object CatchTotalAchievement : Achievement(
    id = "catch_total",                     // [a-z0-9_]{1,64}, DB 영구 키 (변경 금지)
    mode = AchievementMode.COUNT,
    goals = listOf(10L, 100L, 1000L),       // 양수 오름차순. 새 단계는 반드시 맨 뒤에만 추가!
) {
    override fun init() {
        CobblemonEvents.POKEMON_CAPTURED.subscribe { event ->
            report(event.player, 1)
        }
    }
}

// AchievementService.ACHIEVEMENTS 리스트에 추가하면 자동 초기화·로드·저장됨
```

- **단계 추가 호환성**: `AchievementProgress.value` 는 최종 목표를 넘어도 자르지 않고 계속 누적됩니다. 추후 `goals` 맨 뒤에 새 단계(예: `5000L`)를 붙여도 기존 누적치가 그대로 이어집니다.
- **`STATE` 업적 초기 동기화 (`onLoaded`)**: `STATE` 모드 업적은 `onLoaded(player)` 를 오버라이드해 접속 시점의 현재 상태(예: 현재 생활 직업 레벨)를 한 번 `report` 해 두면 기존 유저도 즉시 달성 처리됩니다.

---

## 2. DB 스키마 및 멀티서버 안전성 (`pichuhouse_achievement`)

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `uuid` | `CHAR(36) NOT NULL` | 플레이어 UUID (`pichuhouse_player_data(uuid)` FK, `ON DELETE CASCADE`) |
| `achievement_id` | `VARCHAR(64) NOT NULL` | 업적 고유 ID (`PRIMARY KEY (uuid, achievement_id)`) |
| `progress` | `BIGINT NOT NULL DEFAULT 0` | 누적 또는 최고 진행도 |
| `claimed_tier` | `INT NOT NULL DEFAULT 0` | 보상을 수령한 마지막 단계 (`0` = 미수령, `1`부터 시작) |

- **순서 무관 누적 저장 (`pending` + 20틱 주기 Flush)**: `report()` 호출 시 메인 스레드 메모리를 즉시 갱신하고 `pending` 맵에 `mode.merge` 로 합산해 두었다가 `20틱(1초)`마다(및 `PLAYER_DATA_UNLOAD`, `onServerStop`) DB 에 절대값 덮어쓰기가 아닌 **`progress + ?` / `GREATEST(progress, ?)`** 로 반영합니다. 멀티서버 간 쓰기 순서가 뒤바뀌어도 기록이 덮어씌워지지 않으며, DB 쓰기 실패 시 접속 중인 플레이어의 `pending` 에 다시 되돌려 다음 주기에 재시도합니다.
- **순차 1회 수령 보장 (`claim`)**: `AchievementService.claim(player, achievement)` 는 항상 받을 수 있는 가장 앞 단계(`claimedTier + 1`) 하나만 시도하며, DB 트랜잭션에서 `WHERE claimed_tier = ?` (`tier - 1`) 조건부 UPDATE 로 중복 수령을 원천 차단합니다.

---

## 3. 업적 이벤트 (`AchievementEvents`)

| 이벤트 | 페이로드 | 주의사항 / 용도 |
|---|---|---|
| `AchievementEvents.REACHED` | `Reached(player, progress, tier)` | 단계 달성 순간 메인 스레드에서 발행(한 번에 여러 단계를 넘으면 단계별 호출). **저장 전 서버 크래시 시 재발행될 수 있으므로 알림·토스트 전용으로만 사용**하고 보상은 지급하지 않음 |
| `AchievementEvents.CLAIMED` | `Claimed(player, progress, tier)` | DB `claim` 이 성공 확정된 직후 **플레이어·단계당 정확히 1회** 메인 스레드에서 발행. 실제 재화·아이템·칭호 보상은 이 이벤트 구독자가 지급 |

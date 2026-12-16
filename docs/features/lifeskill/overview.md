---
sidebar_position: 1
title: 구조 · 진행도 · 동기화
description: "생활 직업 3계층(common · client · server) 구조, 레벨·티어 곡선, DB 스키마, Dirty 배치 저장·동기화 아키텍처"
---

# 생활 직업 개요 — 구조 · 진행도 · 동기화

생활 직업(`lifeskill`)은 채굴·농사·낚시 등 플레이어의 생활 활동에 누적 경험치, 티어 승급(돌파), 확률/수치형 특수 효과, 동행 포켓몬 보정을 부여하는 도메인입니다.

## 소스셋별 패키지 구성

| 소스셋 | 패키지 / 주요 클래스 | 역할 |
|---|---|---|
| `src/common` | `features/lifeskill/` (`LifeSkillIds`, `LifeSkillTier`, `LifeSkillRules`, `WorkAptitude`, `network/LifeSkillNetwork`) | 직업 ID·티어 상수, 누적 경험치 곡선, 포켓몬 종·타입별 작업 적합도 공식, RPC 패킷·페이로드 |
| `src/client` | `features/lifeskill/ClientLifeSkills` | 서버가 보낸 직업 진행도 스냅샷과 승급 결과를 `ObservableValue` / `EventSource` 로 보관하는 클라이언트 Model |
| `src/server` | `server/features/lifeskill/` (`LifeSkillService`, `LifeSkillBase`, `LifeSkillEffect`, `LifeSkillModifiers`, `LifeSkillEvents`, `db/LifeSkillTable`, `companion/WorkCompanions`, `tracking/PlacedBlockTracker`, `skills/*`) | 진행도 캐시·저장, 효과 발동·보정 파이프라인, 동행 포켓몬 계산, 설치 블록 추적, 개별 직업 구현 및 `/직업` 명령어 |
| `src/debug` | `server/debug/LifeSkillDebugCommand` | `/lifeskilldebug` 상태 강제 조작, 임시 보정 주입, 실시간 판정 추적(`LifeSkillTrace.sink`) |

---

## 레벨 · 티어 · 승급(돌파) 규칙 (`src/common`)

레벨 곡선과 티어 경계는 클라이언트도 동일한 진행도 바를 계산할 수 있도록 `src/common` 의 `LifeSkillRules` 와 `LifeSkillTier` 에 정의되어 있습니다.

- **시작 및 최대 레벨**: `Lv.1` 시작(`0 EXP`), 기본 최대 `Lv.50` (`LEVEL_CAPS = [10, 20, 30, 40, 50]`)
- **누적 경험치 공식 (`LifeSkillRules.requiredExp`)**:
  ```kotlin
  // Lv.1 은 0, 이후 50 * (level - 1)^2.2 반올림
  requiredExp(level) = Math.round(50.0 * (level - 1).toDouble().pow(2.2))
  ```
- **티어 및 동행 포켓몬 슬롯 (`LifeSkillTier`)**:

| 단계 (`stage`) | 티어 (`LifeSkillTier`) | 레벨 상한 (`levelCap`) | 동행 포켓몬 슬롯 (`companionSlots`) |
|---|---|---|---|
| `0` | `APPRENTICE` (견습) | `Lv.10` | `1` 마리 |
| `1` | `JOURNEYMAN` (숙련) | `Lv.20` | `1` 마리 |
| `2` | `EXPERT` (전문가) | `Lv.30` | `2` 마리 |
| `3` | `ARTISAN` (장인) | `Lv.40` | `2` 마리 |
| `4` | `MASTER` (마스터) | `Lv.50` | `3` 마리 |

- 현재 `stage` 의 `levelCap` 에 도달하면 더 이상 경험치가 쌓이지 않고 초과분은 버려집니다(`progress.expRoom == 0`).
- 상한에 도달한 상태(`isBreakthroughReady`)에서 해당 단계의 승급 재료(`LifeSkillBase.breakthroughCost(stage)`)를 인벤토리에 보유한 채 승급을 요청하면 재료를 소모하고 `stage` 가 `1` 올라 다음 상한이 열립니다.

---

## DB 스키마 (`pichuhouse_life_skill`)

`LifeSkillTable` (`server/features/lifeskill/db/LifeSkillTable.kt`)은 `(uuid, skill_id)` 복합 기본 키로 플레이어별 진행도를 저장합니다. `region` 컬럼을 두지 않으므로 멀티서버 환경에서도 모든 서버가 동일한 직업 진행도를 공유합니다.

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `uuid` | `CHAR(36) NOT NULL` | 플레이어 UUID (`pichuhouse_player_data(uuid)` FK, `ON DELETE CASCADE`) |
| `skill_id` | `VARCHAR(32) NOT NULL` | 직업 식별자 (`"miner"`, `"farmer"`, `"fisher"`) |
| `experience` | `BIGINT NOT NULL DEFAULT 0` | 누적 경험치 |
| `stage` | `INT NOT NULL DEFAULT 0` | 현재 돌파 단계 (`0..maxStage`) |
| `updated_at` | `TIMESTAMP(3)` | 마지막 저장 시각 |

---

## 캐시 · Dirty 배치 저장 · 동기화 흐름 (`LifeSkillService`)

채굴·농사처럼 초당 여러 번 경험치가 오르는 특성상, 매 획득 시마다 SQL 쿼리나 RPC 패킷을 즉시 보내지 않고 **메인 스레드 메모리 갱신 + 주기적 Dirty Flush** 로 동작합니다.

```mermaid
sequenceDiagram
  participant P as Player / World Event
  participant S as LifeSkillService (메인 스레드)
  participant DB as MariaDB (pichuhouse_life_skill)
  participant C as Client (ClientLifeSkills)

  Note over P,C: 1. 접속 로드 (DB 미연결 시 PLAYER_LOGIN 인메모리 폴백)
  P->>S: PLAYER_DATA_LOADED
  S->>DB: Database.async { lifeSkill.load(uuid) }
  DB-->>S: thenOnServer → loaded[uuid] 적재
  S-->>C: S2C lifeskill_sync (전체 직업 스냅샷)

  Note over P,C: 2. 경험치 획득 · 돌파 (메모리 즉시 갱신 + Dirty 표시)
  P->>S: addExp(player, skill, amount, source)
  S->>S: LifeSkillModifiers(EXP_GAIN) 적용 · 상한 클램프<br/>dirtySave / dirtySync 등록 · LifeSkillEvents 발행

  Note over P,C: 3. ServerTickEvent.Post 주기 플러시 및 퇴장/종료 즉시 저장
  S-->>C: 10틱(0.5초)마다 dirtySync 모아서 S2C lifeskill_sync
  S->>DB: 100틱(5초)마다 & PLAYER_DATA_UNLOAD 시 dirtySave 트랜잭션 Upsert
```

- **DB 미연결 폴백**: 로컬 싱글 개발 환경처럼 `Database.isConnected == false` 인 경우 `PLAYER_LOGIN` 리스너에서 빈 인메모리 진행도를 즉시 생성해 DB 없이도 모든 스킬·효과·명령어를 테스트할 수 있습니다.
- **수동 재동기화 (`LifeSkillService.requestSync`)**: 경험치 변동 없이 인벤토리 내 승급 재료 보유 수만 바뀐 경우 `requestSync(player, skill)` 을 호출하면 다음 동기화 틱(최대 10틱 이내)에 최신 재료 보유량을 포함한 상태를 클라이언트로 재전송합니다.

## RPC 패킷 및 클라이언트 Model (`ClientLifeSkills`)

| 패킷 상수 (`LifeSkillPackets`) | 방향 | 페이로드 | 설명 |
|---|---|---|---|
| `REQUEST` (`"lifeskill_request"`) | `C2S` | 없음 | 현재 직업 진행도 전체 재요청(인벤토리 변경 후 재료 수량 갱신 등) |
| `BREAKTHROUGH` (`"lifeskill_breakthrough"`) | `C2S` | `skillId: String` | 지정 직업의 티어 승급 요청 |
| `SYNC` (`"lifeskill_sync"`) | `S2C` | `LifeSkillSyncList` | 변경된(또는 전체) 직업의 `LifeSkillSyncData`(경험치, 단계, 레벨, 상한, 승급 가능 여부, 필요 재료 및 현재 보유량) 전달 |
| `BREAKTHROUGH_RESULT` (`"lifeskill_breakthrough_result"`) | `S2C` | `LifeSkillBreakthroughResult` | 승급 성공 여부, 메시지, 갱신된 `LifeSkillSyncData` 전달 |

클라이언트 UI 의 `ViewModel` 은 `ClientLifeSkills.skills`(`ObservableValue<Map<String, LifeSkillSyncData>>`)와 `ClientLifeSkills.results`(`EventSource<LifeSkillBreakthroughResult>`)를 구독하고, 로그아웃 시 `ClientLifeSkills` 가 자동으로 캐시를 비웁니다.

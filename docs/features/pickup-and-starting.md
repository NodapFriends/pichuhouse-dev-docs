---
sidebar_position: 5
title: 뽑기 & 스타팅 선택 (Pickup · Starting)
description: "공통 뽑기 DB 창구 PickupService(pichuhouse_pickup · FOR UPDATE)와 스타팅 포켓몬 3칸 뽑기·재추첨·지급(StartingService)"
---

# 뽑기 & 스타팅 선택 (`pickup` · `starting`)

여러 뽑기(가챠·배너) 도메인이 공통 DB 테이블(`pichuhouse_pickup`)과 동시성 제어(`PickupService.update`)를 공유하는 **뽑기 프레임워크(`server/features/pickup/`)** 와, 이를 사용해 구현한 **스타팅 포켓몬 뽑기(`pickup/starting` · `features/starting/`)** 레퍼런스입니다.

---

## 1. 공통 뽑기 엔진 (`PickupService` · `PickupTable`)

모든 뽑기는 `PickupCategory` enum 으로 종류를 구분해 단일 테이블 **`pichuhouse_pickup`** 에 기록하며, 각 뽑기 구현체는 DB 를 직접 건드리지 않고 `PickupService` 만 호출합니다.

### DB 스키마 (`pichuhouse_pickup`)

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | `BIGINT AUTO_INCREMENT PK` | 뽑기 기록 ID |
| `uuid` | `CHAR(36) NOT NULL` | 플레이어 UUID (`INDEX idx_pickup_player (uuid, category)`) |
| `category` | `VARCHAR(32) NOT NULL` | `PickupCategory` 이름 (예: `"STARTING"`) |
| `details` | `TEXT NOT NULL` | 뽑기별 상세 JSON 문자열 (후보 목록, 남은 리롤 횟수 등 각 뽑기가 형식 정의) |
| `result` | `VARCHAR(255) NULL` | 최종 확정 결과 (`NULL` 이면 아직 미확정) |
| `created_at` / `updated_at` | `TIMESTAMP(3)` | 생성 및 마지막 변경 시각 |

### 원자적 상태 전이 (`PickupService.update`)

`PickupService.update(uuid, category) { current: PickupRecord? -> PickupChange }` 는 단일 트랜잭션 안에서 해당 플레이어·카테고리의 최신 행을 **`SELECT ... FOR UPDATE` 로 잠근 뒤** `decide` 람다가 반환한 `PickupChange` 를 반영합니다.

| `PickupChange` | 동작 조건 및 SQL |
|---|---|
| `PickupChange.None` | 변경 없음 (이미 수령함·리롤 횟수 소진 등 불가 요청) |
| `PickupChange.Create(details)` | 새 미확정 뽑기 행 `INSERT` |
| `PickupChange.UpdateDetails(details)` | `WHERE id = ? AND result IS NULL` — 아직 확정되지 않은 행의 `details` 만 갱신 |
| `PickupChange.Resolve(result)` | `WHERE id = ? AND result IS NULL` — 최종 결과를 **딱 1번만** 확정 |

:::important[스레드 규칙]
`decide` 람다는 **DB 스레드**에서 실행되므로 순수 규칙 판정과 직렬화만 수행하고, 포켓몬·아이템 지급 등 게임 월드 조작은 `thenOnServer(server)` 에서 `update.applied is PickupChange.Resolve` 를 확인한 뒤 실행합니다.
:::

---

## 2. 스타팅 포켓몬 뽑기 (`StartingBanner` · `StartingService` · `ClientStarting`)

### 공통 풀과 슬롯 규칙 (`src/common/.../features/starting/StartingCategory.kt`)

- **카테고리 (`StartingCategory`)**: `GRASS`, `FIRE`, `WATER` (세대별 Cobblemon 스타팅 species ID 목록) + `OTHER` (`pichu`, `eevee`)
- **3칸 슬롯 구성 (`StartingRules.SLOT_POOLS`)**:
  - 슬롯 0: `FIRE` + `OTHER`
  - 슬롯 1: `WATER` + `OTHER`
  - 슬롯 2: `GRASS` + `OTHER`
- **중복 방지 추첨 (`StartingBanner`)**: 모든 칸이 `OTHER` 를 공유하지만 `sample()` 은 3칸에 서로 다른 종만 뽑고, 특정 칸 재추첨(`resample(current, slot)`) 시에도 다른 칸의 종과 현재 칸의 기존 종을 모두 제외합니다. 칸당 기본 재추첨 횟수는 `REROLLS_PER_SLOT = 1` 입니다.

### RPC 흐름 및 오프라인 안전 지급 (`StartingService` · `ClientStarting`)

```mermaid
sequenceDiagram
  participant C as Client (ClientStarting)
  participant S as Server (StartingService)
  participant P as PickupService (pichuhouse_pickup)

  S-->>C: S2C starting_open_ui (선택 화면 열기 요청)
  C->>S: C2S starting_request_state
  S->>P: latest(uuid, STARTING)
  S-->>C: S2C starting_state (StartingState)

  C->>S: C2S starting_roll (최초 3칸 뽑기)
  S->>P: update → Create(StartingDetails JSON)
  S-->>C: S2C starting_state

  opt 칸별 재추첨 (rerollsLeft > 0)
    C->>S: C2S starting_reroll(slot)
    S->>P: update → UpdateDetails(새 종, rerollsLeft - 1)
    S-->>C: S2C starting_state
  end

  C->>S: C2S starting_claim(slot)
  S->>P: update → Resolve(species) (result IS NULL 1회 확정)
  S->>S: thenOnServer → Lv.5 포켓몬 생성 및 파티 지급(가득 차면 PC)
  S-->>C: S2C starting_state (claimed = species)
```

- **오프라인 안전 지급**: DB 에 `result` 가 이미 확정된 직후 클라이언트가 끊기더라도 `Cobblemon.storage.getParty(player.uuid, server.registryAccess()).add(pokemon)` 으로 오프라인 파티/PC 에 안전하게 지급해 보상 유실을 막습니다.
- **클라이언트 Model (`ClientStarting`)**: `state: ObservableValue<StartingState>`, `openRequests: EventSource<Unit>`, `results: EventSource<String>` 를 제공하며 `requestState()`, `roll()`, `reroll(slot)`, `claim(slot)` 메서드로 서버에 요청합니다.

---
sidebar_position: 3
title: PlayerData
description: "NodapPlayers / NodapPlayerData 캐시, PLAYER_DATA_LOADED / UNLOAD 이벤트, 재화·원장(CurrencyTx), NameTag, 필드·재화 확장"
---

# PlayerData (`core/player`)

플레이어별 핵심 영구 데이터는 `pichuhouse_player_data` 테이블 한 행으로 관리하며, `org.cupelt.pichuhouse.server.core.player` 패키지 아래 세 계층으로 나뉩니다.

| 계층 | 클래스 / 패키지 | 역할 | 접근 방식 |
|---|---|---|---|
| SQL | `PlayerDataTable` (`core/player/db/`) | 순수 쿼리 모듈 (캐시 없음, 오프라인 플레이어 조작 가능) | `Database.async { playerData.xxx(...) }` |
| 캐시 엔티티 | `NodapPlayerData` (`core/player/`) | 접속 중인 플레이어 1명의 메모리 캐시 + 트랜잭션 쓰기 API | `NodapPlayers[player]` 로 획득 |
| 캐시 레지스트리 | `NodapPlayers` (`core/player/`) | `ServerFeature` — `PLAYER_LOGIN` / `LOGOUT` 구독 및 캐시 수명 관리 | `NodapPlayers[player]` / `NodapPlayers[uuid]` |

## 접속 · 퇴장 이벤트 흐름 (`PLAYER_DATA_LOADED` / `UNLOAD`)

```mermaid
sequenceDiagram
  participant E as PichuhouseEvents
  participant NP as NodapPlayers
  participant D as DB 스레드
  participant M as 서버 메인 스레드
  E->>NP: PLAYER_LOGIN(player)
  NP->>D: playerData.ensure(uuid, name)<br/>playerData.load(uuid)
  D-->>M: thenOnServer(row)
  Note over M: 로드 도중 퇴장했으면 폐기
  M->>M: loaded[uuid] = NodapPlayerData(...)
  M->>E: PLAYER_DATA_LOADED.call(player)
  Note over E: CurrencySync · NameTagSync · QuestManager 등 구독자 실행
  E->>NP: PLAYER_LOGOUT(player)
  NP->>E: PLAYER_DATA_UNLOAD.call(player) (캐시 제거 직전!)
  NP->>NP: loaded.remove(uuid)
```

- **데이터 준비 후 작업**: `PichuhouseEvents.PLAYER_DATA_LOADED` 를 구독합니다 (`PLAYER_LOGIN` 시점에는 비동기 로드가 끝나지 않아 `NodapPlayers[player]` 가 `null` 입니다).
- **퇴장 정리 작업**: `PichuhouseEvents.PLAYER_DATA_UNLOAD` 를 구독하면 캐시 맵에서 제거되기 **직전**에 호출되므로 아직 `NodapPlayers[player]` 를 읽을 수 있습니다.
- 모든 쓰기는 즉시 DB 에 커밋되므로 퇴장 시 별도 저장(flush) 단계는 없습니다.

:::warning[`NodapPlayers[player]` 의 `null` 처리]
접속 직후 DB 로드 완료 전, DB 미연결 상태, 오프라인/타 서버 접속 플레이어인 경우 `null` 을 반환합니다. 명령어나 패킷 핸들러에서는 항상 `?: return` 으로 방어하세요.
:::

## 읽기 및 쓰기 API (`NodapPlayerData`)

### 읽기 (메인 스레드 즉시 조회)

캐시 필드는 `@Volatile` 불변 값으로 관리되어 서버 메인 스레드에서 블로킹 없이 바로 읽습니다.

```kotlin
val data = NodapPlayers[player] ?: return
data.uuid                                // UUID
data.name                                // 마지막 접속 마인크래프트 닉네임
data.nameTag                             // NameTag? (닉네임#태그)
data.currency                            // Currency (불변 스냅샷)
data.balance()                           // 기본 재화(POKECOIN) 잔액: Long
data.balance(CurrencyType.PRISMCOIN)     // 특정 재화 잔액: Long
data.questIds                            // 현재 참여 중인 개인·공동 퀘스트 UUID 집합
```

### 쓰기 (DB 선반영 → 캐시 갱신 → 자동 동기화)

모든 쓰기 메서드는 `CompletableFuture` 를 반환하며 내부에서 단일 트랜잭션으로 `UPDATE(행 잠금) → 변경 컬럼 SELECT → 캐시 갱신(클라이언트 동기화 예약) → COMMIT` 을 수행합니다. 실패 시 `reload()` 로 캐시를 DB 값과 다시 맞춥니다.

| 메서드 | 반환 (`CompletableFuture<...>`) | 동작 |
|---|---|---|
| `deposit(amount, tx, type = POKECOIN)` | `Long` (입금 후 잔액) | `amount` 만큼 증가 (`amount >= 0`) |
| `withdraw(amount, tx, type = POKECOIN)` | `Boolean` | 잔액이 충분할 때만 원자적 차감 (`WHERE col >= ?`). 실패해도 최신 잔액으로 캐시 재동기화 |
| `setBalance(amount, tx, type = POKECOIN)` | `Long` (설정 후 잔액) | 지정 값으로 설정 (`FOR UPDATE` 잠금 후 차액을 원장에 기록) |
| `exchangePrismToMaster(amount, tx)` | `Boolean` | `PRISMCOIN` → `MASTERCOIN` 1:1 단방향 교환 |
| `changeNameTag(target: NameTag)` | `Boolean` | 유일한 `닉네임#태그` 로 변경하고 전체 플레이어에게 브로드캐스트 (중복 시 `false`) |
| `reload()` | `Unit` | DB 행 전체를 다시 읽어 캐시와 클라이언트 동기화 상태를 갱신 |

:::important[쓰기 future 의 완료 스레드]
`NodapPlayerData` 쓰기 메서드의 `CompletableFuture` 는 **DB 스레드에서 완료**됩니다. 결과로 인벤토리 지급·메시지 전송 등 게임 객체를 다룰 때는 반드시 `.thenOnServer(player.server) { ... }` 를 체이닝하세요.
:::

## 재화 원장 (`CurrencyTx` & `CurrencyReason`)

모든 재화 변동은 **같은 트랜잭션 안에서** `pichuhouse_currency_ledger` 테이블(`core/player/economy/record/CurrencyLedgerTable.kt`)에 기록됩니다.

```kotlin
data class CurrencyTx(
    val reason: CurrencyReason,          // 원장 reason 컬럼(VARCHAR(32))에 enum 이름 저장
    val actor: UUID? = null,             // 변동을 일으킨 주체 (관리자 UUID 등, 본인/시스템이면 null)
    val id: UUID = UUID.randomUUID(),    // 동일 비즈니스 거래를 묶는 공통 tx_id
) {
    fun follow(nextReason: CurrencyReason): CurrencyTx = copy(reason = nextReason)
}
```

- **연관 거래 묶기 (`tx.follow`)**: 차감 후 일부 아이템 지급에 실패해 차액을 환불할 때 `tx.follow(...)` 를 넘기면 원장에 동일한 `tx_id` 로 묶여 추적됩니다.
- **새 사유 추가**: `core/player/economy/CurrencyTx.kt` 의 `CurrencyReason` enum 에 32자 이내 상수를 추가합니다(기존 로그 정합성을 위해 한 번 배포된 enum 이름은 변경하지 않습니다).

## 다른 테이블과 단일 트랜잭션으로 묶기

`NodapPlayerData` 의 메서드는 자체 트랜잭션을 따로 엽니다. 다른 테이블 상태 변경(예: 보상 수령 표시)과 재화 지급을 **하나의 트랜잭션으로 원자적 처리**해야 하거나 **오프라인 플레이어**의 재화를 바꿀 때는 `Database.async { transaction { ... } }` 안에서 `playerData` (`PlayerDataTable`) 를 직접 호출한 뒤, 온라인 플레이어라면 `thenOnServer` 에서 `NodapPlayers[player]?.reload()` 를 호출해 캐시와 클라이언트를 동기화합니다.

```kotlin title="다중 테이블 원자적 지급 패턴 (예시)"
val uuid = player.uuid
Database.async {
    transaction {
        if (!myRewardTable.markClaimed(rewardId, uuid)) return@transaction false
        if (!playerData.deposit(uuid, rewardAmount, CurrencyType.POKECOIN, tx)) {
            error("Player row missing: $uuid")
        }
        true
    }
}.thenOnServer(player.server) { claimed ->
    if (claimed) NodapPlayers[player]?.reload() // 캐시 갱신 → 클라이언트 잔액 자동 전송
}
```

## 클라이언트 재화 · 이름표 구독

- **재화 (`ClientCurrency` — `src/client/.../player/economy/ClientCurrency.kt`)**:
  - `ClientCurrency.received`, `ClientCurrency[CurrencyType.POKECOIN]` 으로 읽습니다.
  - MVVM `ViewModel` 에서는 `ClientCurrency.observe { ... }.bindToLifecycle()` 로 구독해 화면 종료 시 자동 해제합니다.
- **이름표 (`NameTag` / `ClientNameTags`)**: 형식 검증은 `NameTag.isValidNickname`, `NameTag.isValidTag` 를 쓰며, DB 검색은 `playerData.findByName(mcName)` 또는 `playerData.findByNameTag(nameTag)` 를 사용합니다.

## 확장 가이드

### 새 플레이어 컬럼 추가하기

플레이어당 값 1개이고 자주 읽는 필드는 `pichuhouse_player_data` 컬럼으로, 플레이어당 여러 행이거나 특정 기능 전용 데이터는 별도 테이블(`uuid` FK)로 분리합니다.

1. `PlayerDataTable.schema` 와 `migrate()`(`addColumnIfMissing`) 양쪽에 컬럼 추가
2. `PlayerDataTable.Row`, `load()` SELECT 목록, 단일 컬럼 getter/setter 쿼리 추가
3. `NodapPlayerData` 에 `@Volatile var ... private set` 프로퍼티, `write { ... }` 래퍼 기반 수정 메서드, `applyRow` 갱신 코드 추가
4. 클라이언트 표시가 필요하면 `src/common` 에 패킷 상수를 추가하고 `PLAYER_DATA_LOADED` 시 초기값 전송

### 새 재화(`CurrencyType`) 추가하기

| 순서 | 소스셋 / 파일 | 수정 내용 |
|---|---|---|
| 1 | `src/common/.../player/economy/CurrencyType.kt` | enum 상수 추가 (`key`, `displayName`) |
| 2 | `src/server/.../core/player/db/PlayerDataTable.kt` | `schema` + `migrate()` 컬럼 추가, `CurrencyType.column` 매핑, `load()` SELECT 반영 |
| 3 | `src/server/.../core/player/economy/Currency.kt` | 불변 값 클래스 필드 및 `get` / `with` 분기 추가 |
| 4 | `CurrencyPackets.UPDATE` (`common`) · `CurrencySync` (`server`) · `ClientCurrency` (`client`) | RPC 송수신 인자 목록과 `ClientCurrency` 저장 필드에 동일 순서로 추가 |
| 5 | `src/client/.../ui/CurrencyIcons.kt` | `FILES` 맵에 `assets/pichuhouse/ui/currency_hud/texture/<이름>.texture.nbt` 매핑 추가 (및 HUD 레이아웃 반영) |

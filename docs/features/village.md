---
sidebar_position: 7
title: 마을 & 청크 영토 (Village)
description: "VillageDataTable / VillageChunkTable 상호 외래 키 설계, VillageManager 인메모리 캐시와 청크 점유, 영역 진입 타이틀 알림"
---

# 마을 & 청크 영토 (`village`)

플레이어가 마을을 설립해 멤버를 모집하고, 서버(`region`)별 오버월드 청크를 점유·보호하며 영토 진입 시 마을 타이틀을 띄우는 서버 도메인입니다(`src/server/.../features/village/`).

---

## 1. DB 스키마와 상호 참조 관계

마을 소속은 플레이어당 최대 1개이므로 별도 매핑 테이블을 두지 않고 `pichuhouse_player_data.village_uuid` 컬럼 하나에 저장합니다.

```mermaid
erDiagram
  pichuhouse_player_data ||--o| pichuhouse_village_data : "owner_uuid (uk_owner)"
  pichuhouse_village_data ||--o{ pichuhouse_player_data : "village_uuid (ON DELETE SET NULL)"
  pichuhouse_village_data ||--o{ pichuhouse_village_chunk : "village_uuid (ON DELETE CASCADE)"
```

- **순환 외래 키 해결 (`VillageDataTable.migrate`)**: `PlayerDataTable` 은 `Tables.PRIORITY_BASE` 로 먼저 생성되고, 그 뒤 `VillageDataTable` 이 생성된 다음 `VillageDataTable.migrate(db)` 에서 `pichuhouse_player_data.village_uuid → pichuhouse_village_data(uuid) ON DELETE SET NULL` 외래 키를 연결합니다.
- **불변식**:
  - 한 플레이어는 하나의 마을에만 소속되며, 한 사람은 하나의 마을만 소유(`UNIQUE KEY uk_owner`)할 수 있습니다.
  - 마을 주인(`owner_uuid`)은 항상 해당 마을의 멤버여야 하므로 주인은 바로 탈퇴(`leave`)할 수 없고, 다른 멤버에게 주인을 위임(`transferOwner`)하거나 마을을 해체(`delete`)해야 합니다.
  - 마을을 해체하면 멤버들의 `village_uuid` 는 자동으로 `NULL` 이 되고, 점유 청크(`pichuhouse_village_chunk`)는 `ON DELETE CASCADE` 로 일괄 해제됩니다.
- **청크 좌표 키 (`VillageChunkTable`)**: 오버월드(`Level.OVERWORLD`)만 점유를 허용하므로 `(region, chunk_key)` (`ChunkPos.toLong()`) 복합 유니크 키로 중복 점유를 원천 차단합니다.

---

## 2. 인메모리 캐시 및 동시성 설계 (`VillageManager`)

블록 설치·파괴 보호나 청크 경계 이동처럼 매 틱 빈번하게 일어나는 판정에서 DB 를 조회하지 않도록 3종의 `ConcurrentHashMap` 캐시를 유지합니다.

| 캐시 맵 | 적재 범위 및 시점 | 용도 |
|---|---|---|
| `villages` (`UUID → Row`) | `onServerStart` 시 전체 마을 적재 (`onServerStop` 시 초기화) | 마을 이름·주인·레벨 즉시 조회 (`VillageManager[uuid]`) |
| `chunkOwners` (`Long → UUID`) | `onServerStart` 시 **현재 서버(`region`)의 점유 청크 전체** 적재 | 좌표/청크 소유 마을 즉시 조회 (`ownerAt`, `canBuild`) |
| `memberships` (`UUID → UUID`) | 접속 중인 플레이어만 `PLAYER_LOGIN` 시 로드 / `PLAYER_LOGOUT` 시 제거 | 플레이어 소속 마을 즉시 조회 (`villageOf`) |

### 블록 권한 판정 (`canBuild`) 및 청크 점유 (`claim` / `release`)

```kotlin
// 야생(미점유) 청크이거나, 해당 마을 소속 멤버이거나, OP(권한 2)이면 true (DB 쿼리 0회)
val allowed: Boolean = VillageManager.canBuild(player, level, blockPos)
```

- 마을당 현재 서버 최대 `MAX_CHUNKS`(`64`개)까지 점유할 수 있으며 마을 주인만 실행할 수 있습니다.
- **마을별 직렬 잠금 (`busy`)**: 같은 마을에서 점유 요청을 연타해 최대 청크 수 제한을 우회하지 못하도록 처리 중인 마을 UUID 를 `busy` 집합으로 잠그고 동시 요청에는 즉시 `ClaimResult.BUSY` 를 반환합니다.

---

## 3. 영토 진입 알림 (`VillageTerritoryNotifier`)

- `EntityEvent.EnteringSection` 에서 세로(Y) 섹션 이동은 무시하고 청크 `(x, z)` 가 바뀐 순간만 검사합니다.
- 야생이나 다른 마을에서 특정 마을 점유 청크로 진입했을 때만 바닐라 타이틀 패킷(금색 마을 이름 + 본인 소속이면 `"우리 마을"`, 타 마을이면 `"마을 영역"` 부제목)을 전송합니다.
- 개발 환경(`pichuhouse_debug`)에서는 `/village` (OP 2) 명령어로 마을·청크 CRUD 와 캐시 통계를 테스트할 수 있습니다.

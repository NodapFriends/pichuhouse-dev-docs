---
sidebar_position: 2
title: 포켓몬 돌파 (Ascension)
description: "포켓몬 단계별 레벨 상한 차단(CobblemonEvents), persistentData 저장, 돌파 RPC 프로토콜 및 테스트"
---

# 포켓몬 돌파 (`ascension`)

포켓몬의 성장을 단계별 레벨 상한(`LEVEL_CAPS`)으로 구분하고, 상한에 도달한 포켓몬을 돌파(Ascension)시켜 다음 성장 구간을 해금하는 기능입니다.

## 아키텍처 및 데이터 저장 방식

별도 MariaDB 테이블을 두지 않고 Cobblemon `Pokemon` 엔티티 자체의 영속 NBT(`pokemon.persistentData`)에 돌파 단계를 저장하므로, 포켓몬이 파티·PC·교환 등 어디로 이동하더라도 돌파 상태가 개체를 따라갑니다.

| 구성 요소 | 위치 | 역할 |
|---|---|---|
| `AscensionData` · `AscensionPackets` · `AscensionPayload` | `src/common/.../features/ascension/network/` | 돌파 상태·요구 재료·결과 DTO 및 RPC 패킷 상수 |
| `ClientAscension` · `AscensionCardState` | `src/client/.../features/ascension/` | `PokemonDataCache<AscensionData>` 기반 클라이언트 캐시 및 UI 표시 상태 |
| `AscensionManager` | `src/server/.../features/ascension/` | 레벨 상한 테이블(`20, 40, 60, 70, 80, 90, 95`), `persistentData` 읽기/쓰기, 돌파 실행 및 `PichuhouseEvents.ASCENSION_EVENT` 발행 |
| `AscensionHandler` (`ServerFeature`) | `src/server/.../features/ascension/` | Cobblemon 경험치·레벨업 이벤트 가로채기 및 상한 클램프 |
| `AscensionNetwork` | `src/server/.../features/ascension/network/` | 소유 포켓몬 검증(`PlayerPokemon.find`) 및 조회·돌파 RPC 처리 |

---

## 레벨 상한 차단 메커니즘 (`AscensionHandler` & `AscensionManager`)

- **단계 저장 키**: `pokemon.persistentData` 의 `"pichuhouse:ascension"` (`Int`, `0..LEVEL_CAPS.size`)
  - 저장된 키가 없는 개체는 현재 레벨보다 크거나 같은 첫 상한 인덱스로 자동 역산(`getAscensionLevel(pokemon.level)`)해 호환성을 유지합니다.
  - 모든 상한(`95`)을 돌파해 `stage == LEVEL_CAPS.size` 가 되면 `getLevelCap(pokemon)` 이 `null` 을 반환하며, 이후에는 Cobblemon 기본 최대 레벨까지만 제한됩니다.
- **이중 이벤트 가드 (`AscensionHandler.init`)**:
  1. `CobblemonEvents.EXPERIENCE_GAINED_EVENT_PRE`: 현재 상한까지 남은 경험치(`room = pokemon.getExperienceToLevel(cap)`)가 `0` 이하면 획득을 취소(`event.cancel()`)하고, 초과 획득 시 정확히 `room` 만큼만 부여하면서 플레이어 액션바에 돌파 안내 메시지를 띄웁니다.
  2. `CobblemonEvents.LEVEL_UP_EVENT`: 경험치 이벤트를 거치지 않는 레벨 상승 경로도 상한을 넘지 못하도록 `event.newLevel = maxOf(cap, event.oldLevel)` 로 한 번 더 방어합니다.

---

## RPC 통신 흐름

| 패킷 (`AscensionPackets`) | 방향 | 인자 / 페이로드 | 동작 |
|---|---|---|---|
| `REQUEST_ASCENSION_DATA` | `C2S` | `AscensionDataRequest` (최대 `64` UUID) | 파티·박스 그리드 등 여러 포켓몬의 돌파 정보를 일괄 요청 (`PlayerPokemon.find` 로 본인 소유만 응답) |
| `RESPONSE_ASCENSION_DATA` | `S2C` | `AscensionDataList` | 각 포켓몬의 `stage`, `levelCap`, `nextLevelCap`, `blocked`, `canAscend`, 요구 `items`/`currency` 반환 |
| `REQUEST_ASCENSION` | `C2S` | `pokemonId: String` | 대상 포켓몬 돌파 시도 (`isBlocked` 및 `canAscension` 서버 재검증) |
| `RESPONSE_ASCENSION` | `S2C` | `AscensionResult` | 성공 여부, 토스트 안내 문구, 갱신된 `AscensionData` 반환 |

## 디버그 & 자동화 테스트

- **디버그 명령어 (`AscensionDebugCommand`)**: 개발 환경(`pichuhouse_debug`)에서 파티 포켓몬의 돌파 단계 확인·강제 변경 및 상한 테스트를 지원합니다.
- **인게임 통합 테스트 (`AscensionGameTests`)**: `.\gradlew.bat runGameTestServer` 실행 시 실제 Cobblemon `Pokemon` 엔티티에 경험치를 부여해 상한 차단, 돌파 후 경험치 재획득이 정상 동작하는지 자동 검증합니다.

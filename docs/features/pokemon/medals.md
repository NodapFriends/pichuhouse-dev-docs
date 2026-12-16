---
sidebar_position: 4
title: 포켓몬 훈장 (PokemonMedal)
description: "포켓몬 개체별 기념 훈장·뱃지 저장(PokemonMedalTable), 지급·회수 API 및 관리자 명령어"
---

# 포켓몬 훈장 (`medal`)

특정 포켓몬 개체(`pokemon.uuid`)에 업적·대회·이벤트 기념 훈장(뱃지)을 수여하고 포켓몬 상세 화면에 전시하는 기능입니다.

## 데이터 모델 및 DB 스키마

표시 데이터 모델은 트레이너 카드와 동일한 **`TrainerCardData.Badge(name, icon, earnedAt, rare)`** 를 재사용합니다(`rare = true` 이면 UI 에서 금테 희귀 뱃지 스타일 적용).

### `pichuhouse_pokemon_medal` (`PokemonMedalTable`)

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `pokemon_uuid` | `CHAR(36) NOT NULL` | 대상 포켓몬 개체 UUID |
| `medal_id` | `VARCHAR(32) NOT NULL` | 훈장 고유 식별자 (`[a-z0-9_]{1,32}`) |
| `name` | `VARCHAR(64)` | 표시 이름 |
| `icon` | `VARCHAR(128)` | 아이콘 아이템 리소스 ID (예: `"minecraft:nether_star"`) |
| `rare` | `TINYINT(1)` | 희귀 훈장 여부 |
| `source` | `VARCHAR(64) NULL` | 지급 출처 기록 |
| `earned_at` | `TIMESTAMP(3)` | 수여 시각 (`PRIMARY KEY (pokemon_uuid, medal_id)`) |

---

## 서버 API · RPC · 명령어

```kotlin
PokemonMedalService.grant(
    pokemonId = pokemon.uuid,
    medalId = "first_champion",
    name = "초대 챔피언",
    icon = "minecraft:nether_star",
    rare = true,
    source = "event:tournament_1",
    owner = player,
)
```

- **클라이언트 연동 (`ClientMedals`)**: `PokemonDataCache<PokemonMedals>` 상속, `MedalPackets.REQUEST_POKEMON_MEDALS` 로 조회.
- **관리자 명령어 (`PokemonMedalCommand`, OP 2)**:
  - `/포켓몬훈장 지급 <플레이어> <칸 1..6> <훈장id> <아이콘아이템> <희귀 true|false> <이름...>` (`/pokemonmedal give ...`)
  - `/포켓몬훈장 회수 <플레이어> <칸 1..6> <훈장id>` (`/pokemonmedal take ...`)
  - `/포켓몬훈장 목록 <플레이어> <칸 1..6>` (`/pokemonmedal list ...`)

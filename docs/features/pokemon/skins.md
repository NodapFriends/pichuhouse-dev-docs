---
sidebar_position: 3
title: 포켓몬 스킨 (PokemonSkin)
description: "config/pichuhouse/pokemon_skins.json 카탈로그, GLOBAL / INDIVIDUAL 범위, DB 3종 테이블과 forcedAspects 동기화"
---

# 포켓몬 스킨 (`pokemonskin`)

포켓몬에 커스텀 Cobblemon `aspect` 를 부여해 3D 모델·텍스처 외형을 전환하는 스킨 시스템입니다. 플레이어 계정 단위로 같은 종 전체에 쓸 수 있는 **전체 스킨(`GLOBAL`)** 과 특정 포켓몬 개체에만 귀속되는 **전용 스킨(`INDIVIDUAL`)** 두 가지 범위를 지원합니다.

---

## 1. 스킨 카탈로그 설정 (`config/pichuhouse/pokemon_skins.json`)

서버 시작 시(`PokemonSkinService.onServerStart`) 및 `/포켓몬스킨 리로드` 실행 시 `PokemonSkinCatalog` 가 JSON 파일을 읽어 유효성을 검증합니다(파일이 없으면 빈 템플릿을 자동 생성).

```json title="config/pichuhouse/pokemon_skins.json (예시)"
{
  "skins": [
    {
      "id": "pika_summer",
      "name": "여름 피카츄",
      "species": "cobblemon:pikachu",
      "scope": "global",
      "aspects": ["summer"],
      "icon": "minecraft:sunflower"
    }
  ]
}
```

- **검증 규칙**: `id` 는 소문자·숫자·밑줄(`1..32`자)이며 중복될 수 없고, `species` 는 네임스페이스를 포함한 종 ID(`cobblemon:...`), `aspects` 는 1개 이상이어야 합니다.

---

## 2. DB 테이블 구조 (`PokemonSkinTables.kt`)

| 테이블명 (`TableDefinition`) | 기본 키 | 저장 내용 |
|---|---|---|
| `pichuhouse_pokemon_skin_player` (`PokemonSkinPlayerTable`) | `(player_uuid, skin_id)` | 플레이어가 보유한 **`GLOBAL`** 스킨 목록 (`source`, `acquired_at` 포함) |
| `pichuhouse_pokemon_skin_individual` (`PokemonSkinIndividualTable`) | `(pokemon_uuid, skin_id)` | 특정 포켓몬 개체에 지급된 **`INDIVIDUAL`** 스킨 목록 |
| `pichuhouse_pokemon_skin_selected` (`PokemonSkinSelectedTable`) | `pokemon_uuid` | 해당 포켓몬이 현재 장착 중인 `skin_id` (기본 외형이면 행 삭제) |

---

## 3. Aspect 적용 및 무효 선택 자동 복원 (`PokemonSkinRules`)

1. **Cobblemon `forcedAspects` 동기화**: 해당 종(`species`)의 모든 카탈로그 스킨 aspect 를 먼저 제거한 뒤 선택한 스킨의 `aspects` 만 `pokemon.forcedAspects` 에 반영하고 `pokemon.onChange()` 를 호출합니다(이로치·성별 등 비-스킨 aspect 보존).
2. **자가 치유 검증 (`validSelection`)**: 스킨 회수, 포켓몬 교환(이전 주인의 `GLOBAL` 스킨 상실), 진화(`species` 변경) 등으로 저장된 `selected` 스킨을 더 이상 쓸 수 없게 되면 조회 시점에 자동으로 기본 외형(`null`)으로 초기화하고 `forcedAspects` 도 원복합니다.

---

## 4. RPC 및 관리자 명령어

- **클라이언트 캐시 (`ClientPokemonSkins`)**: `PokemonDataCache<PokemonSkinSet>` 상속, `select(pokemonId, skinId)` 로 장착 요청.
- **관리자 명령어 (`PokemonSkinCommand`, OP 2)**:
  - `/포켓몬스킨 지급 <플레이어> <스킨>` (`/pokemonskin give ...`): `GLOBAL` 스킨 지급
  - `/포켓몬스킨 지급 <플레이어> <스킨> <파티칸 1..6>`: 해당 슬롯 포켓몬에 `INDIVIDUAL` 스킨 지급
  - `/포켓몬스킨 회수 <플레이어> <스킨> [파티칸 1..6]` (`/pokemonskin take ...`): 스킨 회수 및 장착 중이던 개체 기본 외형 복원
  - `/포켓몬스킨 목록 <플레이어>` (`/pokemonskin list ...`): 플레이어가 보유한 전체(`GLOBAL`) 스킨 조회
  - `/포켓몬스킨 리로드` (`/pokemonskin reload`): `pokemon_skins.json` 무중단 재로드

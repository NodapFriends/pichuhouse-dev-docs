---
sidebar_position: 3
title: 동행 포켓몬 · 구현 직업 · 명령어
description: "WorkAptitudes 종족 적성, WorkCompanions 동행 보정, PlacedBlockTracker 어뷰징 방지, 광부·농부·어부 명세 및 명령어"
---

# 동행 포켓몬 · 어뷰징 방지 · 구현 직업

## 1. 포켓몬 작업 적합도 & 동행 보정 (`WorkAptitudes` · `WorkCompanions`)

### 종족 적성 계산 (`src/common/.../WorkAptitude.kt`)

각 포켓몬의 직업별 작업 적합도(`D` ~ `S`)는 **개별 종 지정(`SPECIES_OVERRIDES`) 우선 → 없으면 포켓몬 타입 테이블(`TYPE_TABLES`, 복합 타입은 더 높은 등급 채택)** 규칙으로 결정됩니다. 순수 함수이므로 포켓몬 상세 화면(`PokemonDetailViewModel`)도 서버 요청 없이 즉시 계산해 표시합니다.

| 등급 (`WorkAptitude`) | 효과 발동 확률 보정 (`chanceBonus`) | 경험치 획득량 보정 (`expBonus`) |
|---|---|---|
| `D` | `+0%` | `+0%` |
| `C` | `+3%` (`0.03`) | `+1%` (`0.01`) |
| `B` | `+6%` (`0.06`) | `+3%` (`0.03`) |
| `A` | `+12%` (`0.12`) | `+6%` (`0.06`) |
| `S` | `+20%` (`0.20`) | `+10%` (`0.10`) |

- **이로치 보너스 (`SHINY_CHANCE_BONUS`)**: 동행 포켓몬이 이로치(`pokemon.shiny`)이면 등급과 무관하게 효과 발동 확률에 **`+5%` (`0.05`)** 가 추가됩니다.

### 동행 슬롯 판정 (`WorkCompanions`)

- 파티에 보유만 한 것이 아니라 **실제 월드에 꺼내 둔(`pokemon.entity != null`) 파티 포켓몬**만 파티 순서대로 동행합니다.
- 직업별로 현재 티어의 `LifeSkillTier.companionSlots` 수(견습·숙련 `1`마리, 전문가·장인 `2`마리, 마스터 `3`마리)만큼 앞선 동행 포켓몬들의 보정이 `LifeSkillModifiers` 에 `Operation.PERCENT`(`source = "companion:<uuid>"`)로 합산 적용됩니다.

---

## 2. 어뷰징 방지 & 드롭 조작 도우미

### 설치 블록 추적 (`PlacedBlockTracker`)

플레이어가 직접 설치한 광석이나 수박·호박 블록을 다시 캐서 무한히 경험치와 추가 드롭을 얻는 행위를 차단합니다(`server/features/lifeskill/tracking/PlacedBlockTracker.kt`).

- **저장 방식**: NeoForge 청크 데이터 어태치먼트(`NeoForgeRegistries.ATTACHMENT_TYPES`, `pichuhouse_server:placed_skill_blocks`)에 해당 청크 내 설치된 대상 블록(`Tags.Blocks.ORES`, `Blocks.MELON`, `Blocks.PUMPKIN`)의 `BlockPos.asLong()` 집합을 Codec 으로 직렬화합니다(설치된 블록이 없는 청크는 저장 생략).
- **판정**: `BlockEvent.EntityPlaceEvent` 에서 좌표를 기록(다른 블록으로 덮어쓰면 제거)하고, 채굴/수확 시 `PlacedBlockTracker.consume(level, pos)` 가 `true` 를 반환하면 기록을 지우면서 경험치와 스킬 효과를 모두 건너뜁니다(피스톤 이동은 추적하지 않음).

### 인벤토리 재료 · 블록 드롭 헬퍼 (`ItemCosts` · `SkillDrops`)

- **`ItemCosts`**: `ItemStack.isSameItemSameComponents` 기준으로 인벤토리 재료 수량 합산(`count`), 차감(`remove`), 지급 및 인벤토리 초과분 발밑 드롭(`give`)을 처리합니다.
- **`SkillDrops`**: `BlockDropsEvent` 의 드롭 목록 조회(`items`), 동일 위치 추가 드롭 복제(`duplicate`), 자동 재파종 시 드롭물에서 씨앗 1개 차감(`takeOne`)을 제공합니다.

---

## 3. 기본 구현 직업 요약 (`server/features/lifeskill/skills/`)

| 직업 (`id`) | 경험치 획득 조건 | 등록된 효과 (`LifeSkillEffect`) |
|---|---|---|
| **광부** (`miner`) | 자연 생성 돌(`Tags.Blocks.STONES`, `1`) 및 광석(`Tags.Blocks.ORES_*`, 희귀도별 `2~20`) 채굴 (드롭이 있고 플레이어 설치 블록이 아닐 때) | 추후 광맥 공명·피버 효과 확장 가능하도록 구성 |
| **농부** (`farmer`) | 최대 성장 단계(`isMaxAge`) 작물·네더 사마귀·코코아 수확(`2`), 자연 생성 수박·호박(`3`), Cobblemon 규토리(`APRICORN_HARVESTED`, `4`) | `bonus_harvest`(레벨당 `+0.4%` 수확물 복제, `Lv.40+` 2배), `replant`(`Lv.30` 해금, 드롭 씨앗 1개를 소모해 1틱 뒤 `age = 0` 자동 재파종) |
| **어부** (`fisher`) | 바닐라 낚시 아이템 획득(`ItemFishedEvent`, `8`), Cobblemon 포케로드 포켓몬 낚시(`BOBBER_SPAWN_POKEMON_POST`, `15`) | `extra_catch`(레벨당 `+0.4%` 어획물 추가 지급, `Lv.40+` 2개), `treasure`(`Lv.10` 해금, `2% + 레벨×0.2%` 로 `FISHING_TREASURE` 전리품 추가 추첨), `shiny_lure`(`Lv.20` 해금, `(레벨-19)×0.05%` 로 낚은 포켓몬 이로치 변환) |

---

## 4. 명령어 레퍼런스

### 운영 · 유저 명령어 (`LifeSkillCommand`)

| 명령어 (한국어 / 영문) | 권한 | 동작 |
|---|---|---|
| `/직업` (`/lifeskill`) | `0` (일반) | 내 모든 생활 직업 레벨·티어·경험치 및 현재 동행 포켓몬 조회 |
| `/직업 승급 <직업>` (`/lifeskill breakthrough <skill>`) | `0` (일반) | 상한 도달 및 재료 충족 시 승급 재료 소모 후 다음 티어로 돌파 |
| `/직업 경험치 <플레이어> <직업> <양>` (`/lifeskill exp ...`) | `2` (OP) | 보정·상한·이벤트를 정상 적용하여 경험치 지급 |
| `/직업 설정 <플레이어> <직업> <단계> <경험치>` (`/lifeskill set ...`) | `2` (OP) | 이벤트 발행 없이 지정 단계·경험치로 직접 설정 |

### 개발 전용 디버그 명령어 (`LifeSkillDebugCommand` — `pichuhouse_debug`)

- `/lifeskilldebug info [skill]`: 경험치, 승급 재료 보유 현황, 효과별 기본/보정 후 확률·수치, 활성 보정 목록, 동행 포켓몬 적성 상세 출력
- `/lifeskilldebug setlevel <skill> <level>` / `tocap <skill>` / `setstage <skill> <stage>` / `reset <skill|all>`
- `/lifeskilldebug exp <skill> <amount>` / `givecost <skill>` / `breakthrough <skill> [force]`
- `/lifeskilldebug modifier <add|list|clear> ...`: 본인에게만 적용되는 임시 `LifeSkillModifier` 주입·제거
- `/lifeskilldebug watch`: 블록 파괴 → 드롭 → `LifeSkillTrace` 판정 사유 → `LifeSkillEvents` 실시간 채팅 로그 토글

:::tip[현재 명령어 밖에 없지만, 나중에 해야할 것들]
일단 명령어로 구현은 완료된 상태이지만, UI에 연결해야할 소요가 있음.
:::

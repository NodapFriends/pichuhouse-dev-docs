---
sidebar_position: 2
title: 효과 · 보정 · 이벤트 엔진
description: "LifeSkillBase, LifeSkillEffect 5단계 발동 파이프라인, LifeSkillModifiers 보정 공식 및 외부 시스템 연동, 새 직업 추가 방법"
---

# 생활 직업 엔진 — 효과 · 보정 · 이벤트

생활 직업 도메인은 **직업 정의(`LifeSkillBase`)**, **효과 실행기(`LifeSkillEffect`)**, **수치 보정 레지스트리(`LifeSkillModifiers`)**, **도메인 이벤트(`LifeSkillEvents`)** 를 분리해 장비·칭호·스탯·동행 포켓몬 등 외부 기능이 직업 코드를 직접 수정하지 않고도 결합할 수 있도록 설계되어 있습니다.

---

## 1. 효과 발동 파이프라인 (`LifeSkillEffect` & `LifeSkillTrigger`)

`LifeSkillBase` 안에서 `effect<T>(...)` 로 선언한 각 효과는 `trigger(player, payload)` 호출 시 아래 5단계를 순서대로 거칩니다(모두 **서버 메인 스레드**).

```mermaid
flowchart LR
  A["1. 진행도 & 해금 확인<br/>level >= unlockLevel"] --> B["2. 수치 보정 적용<br/>LifeSkillModifiers.apply<br/>(CHANCE · POWER)"]
  B --> C["3. EFFECT_PRE 발행<br/>chance/power 수정 또는<br/>trigger.cancelled = true"]
  C --> D{"4. 확률 판정<br/>random < chance?"}
  D -- 실패 --> M["EFFECT_MISSED 발행<br/>(천장 · 누적 기믹용)"]
  D -- 성공 --> E["5. action(trigger) 실행<br/>→ EFFECT_TRIGGERED 발행"]
```

- **`LifeSkillTrigger<T>` 문맥 객체**:
  - `player: ServerPlayer`, `effect: LifeSkillEffect<T>`, `progress: LifeSkillProgress`, `payload: T`
  - `var chance: Double` (`1.0` 이상이면 100% 발동), `var power: Double` (추가 드롭 횟수, 지속 시간 등 효과별 수치)
  - `var cancelled: Boolean` (`EFFECT_PRE` 리스너에서 `true` 로 바꾸면 발동 취소)
  - `val extras: MutableMap<String, Any?>` (`EFFECT_PRE` 와 `EFFECT_TRIGGERED` 리스너 사이에 임의 데이터를 주고받는 슬롯)

---

## 2. 수치 보정 시스템 (`LifeSkillModifiers`)

장비, 플레이어 스탯, 동행 포켓몬, 버프 등이 효과 발동 확률·위력·경험치 획득량을 강화하거나 약화시킬 때 사용합니다.

### 보정 대상 (`LifeSkillStat`) 및 계산 공식

| `LifeSkillStat` | 적용 대상 | 비고 |
|---|---|---|
| `CHANCE` | `LifeSkillEffect` 의 발동 확률 | `skillId` / `effectId` 필터 가능 |
| `POWER` | `LifeSkillEffect` 의 효과 수치 | `skillId` / `effectId` 필터 가능 |
| `EXP_GAIN` | `LifeSkillService.addExp` 경험치 획득량 | 특정 효과와 무관하므로 `effectId == null` 인 보정만 적용됨 |

수집된 모든 `LifeSkillModifier` 는 합연산(`Operation.ADD`)과 비율 곱연산(`Operation.PERCENT`, 예: `0.2` = `+20%`)으로 분리해 계산하며 `0.0` 미만으로 내려가지 않습니다.

```kotlin
finalValue = ((base + sumOfAdd) * (1.0 + sumOfPercent)).coerceAtLeast(0.0)
```

### 외부 도메인에서 보정 등록하기 (`LifeSkillModifierSource`)

```kotlin title="외부 장비/버프 기능에서 생활 직업 보정 등록 (예시)"
val unregister = LifeSkillModifiers.register { player ->
    if (!hasLuckyCharm(player)) return@register emptyList()
    listOf(
        LifeSkillModifier(
            source = "charm:lucky",
            stat = LifeSkillStat.EXP_GAIN,
            operation = LifeSkillModifier.Operation.PERCENT,
            value = 0.10,
        ),
        LifeSkillModifier(
            source = "charm:lucky",
            stat = LifeSkillStat.CHANCE,
            operation = LifeSkillModifier.Operation.ADD,
            value = 0.05,
            skillId = LifeSkillIds.FISHER,
            effectId = "treasure",
        ),
    )
}
```

:::warning[성능 및 예외 격리]
`LifeSkillModifierSource.modifiers(player)` 는 블록 파괴·낚시 등 효과가 발동할 때마다 호출됩니다. DB 조회 같은 무거운 연산을 안에서 수행하지 말고 메모리 캐시만 읽도록 작성하세요. 개별 소스가 예외를 던져도 에러 로그만 남기고 나머지 보정은 정상 계산됩니다.
:::

---

## 3. 생활 직업 이벤트 (`LifeSkillEvents`)

모든 이벤트는 상태(`LifeSkillProgress`)가 이미 갱신된 직후 **서버 메인 스레드**에서 발행됩니다(`LifeSkillNotifier` 의 레벨업·상한 도달·돌파 토스트 알림이나 업적·버프 연동이 이를 구독합니다).

| 이벤트 상수 | 페이로드 타입 | 발행 시점 |
|---|---|---|
| `EXP_GAINED` | `ExpGained(player, progress, amount, source)` | 보정·상한 적용 후 실제로 `1` 이상 경험치가 쌓였을 때 |
| `LEVEL_UP` | `LevelUp(player, progress, oldLevel, newLevel)` | 레벨이 `1` 이상 올랐을 때 (한 번에 여러 레벨 상승 가능) |
| `LEVEL_CAP_REACHED` | `LevelCapReached(player, progress)` | 경험치 획득으로 현재 단계의 `levelCap` 에 막 도달했을 때 |
| `BREAKTHROUGH` | `Breakthrough(player, progress, oldStage)` | 티어 승급이 완료되어 `progress.stage` 가 오른 직후 |
| `EFFECT_PRE` | `LifeSkillTrigger<*>` | 효과 확률 판정 직전 (`chance`·`power` 조정 또는 `cancelled = true` 가능) |
| `EFFECT_MISSED` | `LifeSkillTrigger<*>` | 확률 판정에 실패했을 때 |
| `EFFECT_TRIGGERED` | `LifeSkillTrigger<*>` | 효과 `action` 이 실행된 직후 |

---

## 4. 새 생활 직업 추가 체크리스트

1. **`src/common` (`LifeSkillIds` · `WorkAptitudes`)**: 새 직업 ID·표시 이름 및 타입별 포켓몬 작업 적합도 정의
2. **`src/server` (`LifeSkillBase` 상속 객체 구현)**: `server/features/lifeskill/skills/` 에 `object MySkill : LifeSkillBase(...)` 작성, `icon`·`breakthroughCost`·`effect(...)`·`init()` 구현 및 `LifeSkillTrace.log` 연결
3. **`LifeSkillService.SKILLS` 등록**: 리스트에 추가하면 DB 로드/저장, `/직업` 명령어 자동완성, 클라이언트 동기화에 자동 반영됩니다.

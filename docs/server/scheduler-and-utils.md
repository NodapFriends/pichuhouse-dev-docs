---
sidebar_position: 6
title: 스케줄러 & 서버 유틸
description: "ServerScheduler(틱 지연), GlobalScheduler(벽시계 예약 · catchUp · ScheduleRule), WeightedRandom(가중치 추첨)"
---

# 스케줄러 & 서버 유틸 (`server/utils`)

`src/server/kotlin/org/cupelt/pichuhouse/server/utils/` 패키지는 틱 기반 지연 실행, 실제 시각(벽시계) 기준 전역 예약, 가중치 확률 추첨 유틸리티를 제공합니다.

## 두 스케줄러의 선택 기준

| 구분 | `ServerScheduler` | `GlobalScheduler` |
|---|---|---|
| 시간 기준 | 게임 서버 틱 (`ServerTickEvent.Post`, 20틱 = 1초) | 실제 벽시계 (`ZonedDateTime`, `[server] timezone`) |
| 실행 서버 | 호출한 그 서버 | **메인 서버(`mainRegion`) 한 대에서만** 실행 |
| 서버 재시작 시 | 대기 중이던 작업 소멸 | `catchUp = true` 면 DB 기록(`pichuhouse_schedule`)을 확인해 놓친 예약을 부팅 시 1회 보정 실행 |
| 주 용도 | 연출 대기(N틱 뒤 TP 등), 짧은 지연 콜백 | 자정 일일 리셋, 주간/월간 정산, 특정 날짜 이벤트 오픈 |

---

## 1. 틱 지연 스케줄러 (`ServerScheduler`)

`org.cupelt.pichuhouse.server.utils.ServerScheduler` 는 지정한 시간(초 또는 틱) 뒤에 서버 메인 스레드에서 람다를 1회 실행합니다.

### API

| 메서드 | 설명 |
|---|---|
| `ServerScheduler.after(seconds: Double, action: () -> Unit)` | `(seconds * 20).toInt()` 틱 뒤에 `action` 실행 |
| `ServerScheduler.afterTicks(ticks: Int, action: () -> Unit)` | `ticks` (최소 1틱으로 보정) 뒤에 `action` 실행 |

```kotlin
// 반드시 서버 메인 스레드에서 호출
ServerScheduler.after(2.0) {
    if (player.hasDisconnected()) return@after
    player.sendSystemMessage(Component.literal("2초가 지났습니다."))
}
```

### 주의사항

- 내부 작업 목록은 동기화 컬렉션이 아니므로 **`after` / `afterTicks` 는 반드시 서버 메인 스레드에서만 호출**합니다 (`Database.async` 콜백 안에서는 먼저 `thenOnServer` 로 돌아온 뒤 호출).
- 콜백 실행 도중에 플레이어가 이미 퇴장했을 수 있으므로 `player.hasDisconnected()` 를 확인합니다.
- 콜백 안에서 다시 `ServerScheduler.after*` 로 새 작업을 예약해도 안전하며, 서버 종료(`ServerStoppedEvent`) 시 남은 대기 작업은 모두 지워집니다.

---

## 2. 전역 벽시계 스케줄러 (`GlobalScheduler`)

`org.cupelt.pichuhouse.server.utils.scheduler.GlobalScheduler` (`ServerFeature`)는 설정된 시간대(`timezone`, 기본 `Asia/Seoul`)의 실제 시각에 맞춰 동작하는 전역 예약 시스템입니다.

### 동작 아키텍처

1. **메인 서버 단독 실행 (`mainRegion`)**:
   - 멀티서버 환경에서 일일 초기화나 전체 공지가 서버 대수만큼 중복 실행되는 것을 막기 위해 **`GlobalScheduler.isMain == true` 인 메인 서버 한 대에서만 타이머가 돕니다.**
   - `pichuhouse_server-common.toml` 의 `[server] mainRegion` 에 메인 서버의 `region` 이름을 모든 서버 설정에 동일하게 적어 둡니다(`mainRegion` 이 비어 있으면 로컬 개발용 `"local"` 서버만 메인으로 동작).
   - 다른 서버에서도 `register` / `subscribe` 호출 자체는 정상 등록되지만 타이머가 울리지 않습니다. 다른 서버 캐시도 갱신해야 하는 작업은 리스너에서 `Redis.publish` 로 전파합니다.
2. **스레드 안전성**:
   - 전용 데몬 스레드(`pichuhouse-global-scheduler`)가 1초마다 시각을 확인하고, 시각이 도래하면 DB 에 실행 시각을 먼저 기록한 뒤 **`server.execute` 를 통해 서버 메인 스레드에서 리스너들을 호출**합니다.
3. **놓친 예약 자동 보정 (`catchUp` & `pichuhouse_schedule` 테이블)**:
   - `catchUp = true`(기본값)이고 DB 가 연결돼 있으면 각 예약 `id` 의 마지막 실행 시각(`last_run`)을 DB 에 저장합니다(`GlobalScheduler.init()` 이 `ScheduleTable` 을 자동 등록).
   - 서버가 점검 등으로 꺼져 있는 동안 예약 시각을 지나쳤다면, 다시 켜질 때 **놓친 횟수와 무관하게 가장 마지막 예정 시각 기준으로 딱 1번** 보정 실행합니다(이때 `fire.late == true`).
   - 실행 직전에 `markRun` 을 먼저 기록하므로 실행 도중 서버가 강제 종료되면 재부팅 시 중복 실행되지 않는 쪽(`at-most-once`)으로 동작합니다.

### 기본 제공 스케줄 & 등록 API

| 프로퍼티 / 메서드 | 설명 |
|---|---|
| `GlobalScheduler.DAILY` | 매일 자정(`00:00`)에 울리는 기본 `ScheduledEvent` (`id = "daily"`) |
| `GlobalScheduler.WEEKLY` | 매주 일요일 자정(`00:00`)에 울리는 기본 `ScheduledEvent` (`id = "weekly"`) |
| `GlobalScheduler.register(id, rule, catchUp = true)` | 커스텀 규칙 예약 등록 후 `ScheduledEvent` 반환. `id` 는 `1..64` 자 고유 문자열(DB 키로 영구 사용되므로 변경 금지) |
| `GlobalScheduler.at(id, at: LocalDateTime, catchUp = true)` | 특정 일시에 1회만 울리는 예약 등록 (`ScheduleRule.once(at)`) |
| `GlobalScheduler.unregister(id): Boolean` | 등록 해제 (이후 더 이상 울리지 않음) |
| `GlobalScheduler[id]` / `GlobalScheduler.all` | 등록된 `ScheduledEvent?` 단건 조회 및 전체 컬렉션 |
| `GlobalScheduler.zone` / `GlobalScheduler.isMain` | 현재 적용된 `ZoneId` 및 이 서버의 메인 서버 여부 |

### 스케줄 규칙 (`ScheduleRule`)

`fun interface ScheduleRule { fun next(after: ZonedDateTime): ZonedDateTime? }` 로 정의되어 있으며 내장 팩토리와 커스텀 구현을 모두 지원합니다.

| 팩토리 | 동작 |
|---|---|
| `ScheduleRule.daily(time = LocalTime.MIDNIGHT)` | 매일 지정 시각 |
| `ScheduleRule.weekly(day: DayOfWeek, time = LocalTime.MIDNIGHT)` | 매주 지정 요일·시각 |
| `ScheduleRule.monthly(day: Int, time = LocalTime.MIDNIGHT)` | 매월 `day`(`1..31`)일 지정 시각. 해당 월에 없는 날짜(예: 2월의 31일)는 자동으로 그 달의 말일로 보정 |
| `ScheduleRule.once(at: LocalDateTime)` | 지정 일시에 1회 실행 후 종료(`null` 반환) |
| 커스텀 람다 `ScheduleRule { after -> ... }` | `after` 보다 **엄격히 미래(`isAfter(after)`)** 인 다음 `ZonedDateTime` 반환 (더 이상 없으면 `null`) |

### 구독 및 수동 트리거 (`ScheduledEvent` & `ScheduleFire`)

`ScheduledEvent` 는 내부적으로 `PichuEvent<ScheduleFire>` 를 감싸고 있어 동일한 방식으로 구독합니다.

```kotlin
// 1. 기본 자정 스케줄 구독 (ServerFeature.init() 에서 등록)
GlobalScheduler.DAILY.subscribe { fire: ScheduleFire ->
    val targetDate = fire.scheduledAt.toLocalDate()
    // fire.late == true: 서버 다운으로 예정 시각보다 1분 이상 늦게 보정 실행됨
    // fire.manual == true: call() 로 수동 강제 실행됨
}

// 2. 커스텀 주기 스케줄 등록 + 구독
val HOURLY_BONUS = GlobalScheduler.register(
    id = "hourly_bonus",
    rule = ScheduleRule { after -> after.plusHours(1).withMinute(0).withSecond(0).withNano(0) },
    catchUp = false,
)
HOURLY_BONUS += { fire -> /* ... */ }

// 3. 테스트·운영 명령어에서 즉시 수동 발동 (DB last_run 이나 다음 nextAt 은 건드리지 않음)
HOURLY_BONUS.call()
```

| `ScheduleFire` 필드 | 타입 | 의미 |
|---|---|---|
| `id` | `String` | 예약 식별자 |
| `scheduledAt` | `ZonedDateTime` | 원래 울리기로 예정됐던 기준 시각 (일일 정산 날짜는 `LocalDate.now()` 대신 `fire.scheduledAt.toLocalDate()` 를 쓰면 자정 지연 보정 시에도 날짜가 정확함) |
| `late` | `Boolean` | 예정 시각보다 1분(`Duration.ofMinutes(1)`)을 초과해 뒤늦게 울렸는지 여부 |
| `manual` | `Boolean` | `ScheduledEvent.call(...)` 로 수동 호출됐는지 여부 |

---

## 3. 가중치 랜덤 추첨 (`WeightedRandom<T>`)

`org.cupelt.pichuhouse.server.utils.WeightedRandom` 은 항목별 정수 가중치(`Long`) 누적합과 이진 탐색(`binarySearch`)으로 항목을 추첨하거나 확률 비율을 계산합니다.

```kotlin
val table = WeightedRandom(
    listOf(
        "COMMON" to 70L,
        "RARE" to 25L,
        "LEGENDARY" to 5L,
    )
)

val picked: String = table.sample()
val legendaryRatio: Float = table.getChance("LEGENDARY") // 0.05f (목록에 없으면 -1f)
val percentText: String = "${legendaryRatio.chance(1)}%" // "5.0%" (StringFormatUtils 조합)
```

| 멤버 | 시그니처 | 설명 |
|---|---|---|
| 생성자 | `WeightedRandom<T>(val items: List<Pair<T, Long>>)` | `(항목, 가중치)` 목록으로 누적 가중치 배열을 구성합니다 (각 가중치는 양수 `Long` 사용) |
| `sample()` | `fun sample(): T` | `0 until totalWeight` 범위 난수(`ThreadLocalRandom`)와 누적합 이진 탐색(`O(log N)`)으로 항목 하나를 무작위 추첨합니다 |
| `getChance(item)` | `fun getChance(item: T): Float` | 전체 가중치 합 대비 `item` 의 확률 비율(`0.0f..1.0f`)을 반환합니다. 일치하는 첫 항목 기준이며 목록에 없으면 `-1f` 를 반환합니다 |

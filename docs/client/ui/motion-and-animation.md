---
sidebar_position: 4
title: 모션 & 애니메이션
description: "선언형 모션 엔진(ui/motion — value, number, trail, Timing, Retarget, ElementPath)과 명령형 연출·프레임 예약 유틸(UIAnimations, RollingNumber, Tween, Progress, RenderFrameTasks)"
---

# 모션 & 애니메이션 (`ui/motion` · `ui/animation`)

UI 움직임을 만드는 세 가지 도구의 선택 기준입니다.

| 상황 | 권장 방식 |
|---|---|
| 열림/닫힘, 선택/비선택, 호버처럼 **고정된 상태 간 전환** | LSS 클래스 토글(`setClass`) + LSS `transition` |
| 체력바, 잔액 숫자처럼 **연속적으로 변하는 값**(변화량 비례 시간, 잔상, 스프링, 증감 색상 구분 등) | 선언형 모션 DSL (`MotionOwner.value { }` / `number { }`) |
| 클릭 피드백(`punch`), 목록 순차 등장(`popIn`), 실패 흔들림(`shake`), 떠서 사라지는 알림(`floatUp`) 등 **일회성 액션 연출** | 명령형 헬퍼 (`UIAnimations.*`) |

모든 모션과 `UIAnimations` 는 내부적으로 **`MotionMixer`** 위에서 돌아갑니다. 같은 요소·같은 속성을 새 연출이 덮어쓰거나 중간에 끊어도(`exclusive`) 잔류 슬롯 없이 현재 보이던 값에서 매끄럽게 이어집니다.

---

## 1. 선언형 모션 DSL (`ui/motion/`)

`XMLScreenUI` 와 `ResourceHudLayer` 는 기본적으로 `MotionOwner` 를 구현합니다(독립 컴포넌트에서 쓸 때는 `MotionScope { rootElement }` 로 감싸서 생성). 클래스 프로퍼티로 모션 규칙을 한 번 선언해 두고 값만 `.set(...)` 으로 넘깁니다.

### 기본 사용 예시

```kotlin title="HP 게이지(잔상 포함)와 롤링 숫자 선언 (예시)"
// 1. 실수 가변값 (Float): 깎인 양에 비례한 속도 + 늦게 따라오는 잔상 바(trail)
private val Hp = value(initial = 1f) {
    bar("hp_bar")                                   // 주 출력: ProgressBar
    trail(bar("hp_trail_bar")) {                    // 감소할 때만 뒤따라 줄어드는 잔상 출력
        delay = 0.35f
        timing = Timing.fixed(0.45f)
        ease = Ease.QUAD_IN_OUT
    }
    timing = Timing.byDelta(range = 1.0, min = 0.12f, max = 0.6f)
    ease = Ease.CUBIC_OUT
}

// 2. 정수 가변값 (Long): 증감 방향에 따라 색상이 달라지는 롤링 텍스트 + 톡 튀는 피드백
private val Balance = number(initial = 0L) {
    textRolling(
        id = ".balance_value",
        rolling = { v, increasing ->
            Component.literal(v.amount()).withColor(if (increasing) 0x55FF88 else 0xFF6666)
        },
        settled = { v -> Component.literal(v.amount()) },
    )
    timing = Timing.bySpeed(unitsPerSecond = 5000.0, min = 0.25f, max = 0.8f)
    ease = Ease.EXPO_OUT
    onChanged { el, _, _ -> UIAnimations.punch(el, scale = 1.12f, duration = 0.2f) }
}

// 실행: UI 루트 기준
fun updateHp(ratio: Float) = Hp.set(ratio)

// 실행: 반복 복제된 템플릿 슬롯(row) 각각에 독립 적용
fun updateSlotBalance(slotElement: UIElement, amount: Long, immediate: Boolean) {
    val instance = Balance.on(slotElement) ?: return
    if (immediate) instance.snap(amount) else instance.set(amount)
}
```

### `ValueBuilder` 설정 옵션 & 출력 Sink

| 멤버 | 설명 |
|---|---|
| `bar(path)` | 대상 `ProgressBar` 의 진행도로 출력(LDLib 자체 20Hz 보간을 자동으로 끄고 프레임 단위 모션 보간 적용) |
| `text(path, format, settled = format)` | 대상 `TextElement` 에 포맷된 `Component` 출력 (`settled` 는 정지 시 포맷) |
| `textRolling(path, rolling = { v, increasing -> }, settled = { v -> })` | 굴러가는 동안 증감 방향(`increasing: Boolean`)을 함께 전달하고, 멈춘 순간 정확히 `settled` 포맷으로 마감 |
| `style(path, property) { v -> propValue }` | 대상 요소의 임의 LSS `Property`(예: `PropertyRegistry.OPACITY`, `TRANSFORM_2D`)로 매핑해 출력 (`StyleSlot(ANIMATION, 1000)` 에 기록되어 LSS 값을 훼손하지 않음) |
| `call(path) { element, v -> ... }` | 셰이더 uniform 갱신 등 임의 콜백 출력 (`CallbackSink`) |
| `trail(otherSink) { delay; timing; ease }` | 값이 **감소**할 때만 `delay` 만큼 기다렸다가 따라 줄어드는 보조 출력(본 출력과 다른 요소여야 함) |
| `timing` / `ease` / `delay` | 기본 시간·곡선·지연 (`snapFirst = true` 기본값 덕분에 화면 오픈 직후 첫 값은 애니메이션 없이 즉시 표시) |
| `increase { timing; ease; delay }` / `decrease { ... }` | 값이 커질 때와 작아질 때의 곡선을 각각 다르게 지정 |
| `retarget` / `spring` | 이동 도중 목표값이 다시 바뀌었을 때의 이어가기 전략(아래 표 참고) |
| `onChanged { el, from, to -> }` / `onSettled { el, value -> }` | 목표 변경 시점 및 도달 완료 시점 콜백 |

### `Timing` · `Retarget` · `Spring` · `ElementPath`

| 구분 | 옵션 | 동작 |
|---|---|---|
| **`Timing`** | `Timing.fixed(seconds)` | 변화량과 무관하게 고정 시간 |
| | `Timing.byDelta(range, min, max)` | 변화량 `delta` 가 `range` 일 때 `max` 초, 그 이하는 비례 축소(`min..max` 클램프) |
| | `Timing.bySpeed(unitsPerSecond, min, max)` | 초당 일정 변화 속도로 이동(`min..max` 클램프) |
| | `Timing { delta -> seconds }` | 로그 스케일 등 커스텀 시간 계산 람다 |
| **`Retarget`** | `Retarget.FROM_CURRENT` | (기본값) 현재 보이던 값에서 새 목표까지 곡선을 처음부터 재생 |
| | `Retarget.MIRROR` | `0 ↔ 1` 왕복처럼 반대 끝으로 되돌아갈 때 단조 곡선의 대칭 지점부터 속도를 유지한 채 이어감 |
| | `Retarget.SPRING` | `timing`/`ease` 대신 반암시적 오일러 물리 스프링으로 위치와 속도를 연속 유지 (`Spring.GENTLE`, `Spring.SNAPPY`, `Spring.WOBBLY` 또는 `Spring(stiffness, damping)`) |
| **`ElementPath`** | `"my_id"` / `"panel/icon"` | 기준 요소 하위에서 `id` 단계별 탐색 (직속 자식에 없으면 하위 트리 전체에서 탐색) |
| | `"#0"` / `"list/#2"` | LDLib 내부 요소를 제외한 `n` 번째 자식(0-based) |
| | `".value"` / `".row > label"` | `.` 으로 시작하면 LSS 선택자(`element.select(...)`)로 첫 일치 요소 탐색 |
| | `""` (빈 문자열) | 기준 요소(`motionRoot` 또는 `ValueRef.on(scope)` 에 넘긴 `scope`) 자기 자신 |

:::tip[색상과 Transform 합성 (`MotionValues`)]
모션 엔진에서 ARGB 색상 보간(`MotionValues.COLOR`)은 중간색이 탁해지지 않도록 **Oklab 색공간**으로 보간하며, 가산(`additive`) 레이어에서 `Transform2D` 합성 시 이동·회전은 더하고 스케일은 곱합니다.
:::

---

## 2. 명령형 연출 헬퍼 (`UIAnimations` · `RollingNumber`)

### `UIAnimations` 전체 메서드 (`org.cupelt.pichuhouse.ui.animation.UIAnimations`)

| 메서드 | 시그니처 요약 | 용도 및 동작 |
|---|---|---|
| `hide` | `hide(elements: Iterable<UIElement>)` | `delay` 가 있는 `popIn` / `fadeIn` 시작 전에 요소가 미리 보이지 않도록 인라인 `opacity(0f)` 설정 |
| `popIn` | `popIn(el, from: Transform2D, duration, delay = 0f, ease = EXPO_OUT)` | 투명 + `from` 변형 상태에서 원래 자리와 원래 LSS `opacity` 로 등장 (완료 시 `hide` 가 넣은 인라인 스타일 자동 제거) |
| `fadeIn` | `fadeIn(el, duration, delay = 0f, ease = QUAD_OUT)` | Transform 변경 없이 `opacity` 만 `0` → 원래 LSS 값으로 페이드 인 (`OPACITY_CHANNEL` 독점) |
| `fadeOut` | `fadeOut(el, duration, ease = QUAD_IN)` | 현재 보이는 `opacity` 에서 `0f` 로 페이드 아웃 (`OPACITY_CHANNEL` 독점) |
| `flash` | `flash(el, hold, fade, ease = QUAD_IN)` | 즉시 `setDisplay(true)` + 불투명 표시 → `hold` 초 유지 → `fade` 초 페이드 아웃 후 `setDisplay(false)` 로 공간까지 비움 |
| `floatUp` | `floatUp(el, hold, fade, pop = 0.25f, rise = 6f, bump = false)` | 아래에서 톡 튀어나오며 등장(`bump = true` 면 제자리 스케일 팝만) → `hold` 유지 → 위로 `rise` 만큼 떠오르며 사라진 뒤 `display: none` (재화 증감량 배지 등에 최적) |
| `punch` | `punch(el, scale, duration, lift = 0f, ease = QUAD_OUT)` | 클릭·갱신 피드백용 탄성 확대(`scale`) 및 살짝 떠오름(`-lift`) 후 원복 (`TRANSFORM_CHANNEL`) |
| `shake` | `shake(el, amplitude, duration)` | 입력 오류·잔액 부족 시 좌우 `±amplitude` 감쇠 흔들림 (`TRANSFORM_CHANNEL`) |
| `staggerDelay` | `staggerDelay(index, count, totalDuration, elementDuration): Float` | `count` 개 항목이 순차 출발해 마지막 항목이 정확히 `totalDuration` 에 끝나도록 균등 지연 시간 계산 |
| `transform` | `transform(el, duration, ease, vararg frames, delay = 0f)` | `TRANSFORM_CHANNEL` 에서 키프레임(`FloatObjectPair.of(t, Transform2D)`) 배열을 따라 변형 |
| `exclusive` | `exclusive(el, channel = "default") { /* MotionAnimation 빌더 */ }` | 동일 요소·채널의 기존 연출을 끊고 끊긴 순간의 값에서 새 `MotionAnimation`(`duration`, `delay`, `ease`, `style`, `onFinished`)을 이어서 시작 |
| `cancel` | `cancel(el, channel: String? = null)` | 진행 중인 `exclusive` 연출 중단 (`channel == null` 이면 해당 요소의 모든 채널 중단) |
| `stylesheetValue` | `stylesheetValue(el, property): T` | 인라인·애니메이션 슬롯을 제외하고 순수 LSS 스타일시트·기본값으로만 계산된 속성값 조회 |

### `RollingNumber` (`TextElement.rollTo` / `UI.rollText`)

선언형 `number { }` 프로퍼티를 따로 두지 않고 코드에서 즉석으로 텍스트 숫자를 굴리고 싶을 때 사용합니다.

```kotlin
ui.rollText("coin_label", newBalance) { v -> Component.literal(v.amount()) }

textElement.rollTo(
    value = newBalance,
    format = { v -> Component.literal(v.amount()).withColor(0xFFD54A) },
    duration = 0.3f,
    ease = Eases.CUBIC_OUT,
    finalFormat = { v -> Component.literal(v.amount()) },
)
```

---

## 3. 단독 보간기와 렌더 프레임 예약 (`Tween` · `Progress` · `RenderFrameTasks`)

### `Tween` · `Progress` · `FrameClock`

| 유틸리티 | 주요 메서드 | 용도 |
|---|---|---|
| `FrameClock(maxDelta = 0.1f)` | `fun tick(): Float` | 직전 호출 이후 경과 시간(초, `dt`) 반환. 첫 호출은 `0f`, 화면이 가려졌다 돌아온 긴 공백은 `maxDelta` 로 안전하게 클램프 |
| `Tween(duration, ease, initial = 0f)` | `to(target)`, `snap(v)`, `update(dt): Boolean`, `value`, `isSettled` | 단일 `Float` 목표 보간 (이동 중 `to` 재호출 시 현재값에서 부드럽게 재출발) |
| `Progress(openDuration, openEase, closeDuration, closeEase, initial = false)` | `animateTo(open: Boolean, delay = 0f)`, `snapTo(open)`, `update(dt): Boolean`, `lerp(from, to)` | `0f`(닫힘) ↔ `1f`(열림) 양방향 상태 진행도. 열기/닫기 곡선을 따로 줄 수 있고 도중 방향 전환 시 `Retarget.MIRROR` 로 끊김 없이 반전 (`Float` 및 `Transform2D.lerp` 내장) |

### 렌더 스레드 프레임 작업 예약 (`RenderFrameTasks`)

GL 자원 초기화 대기, 닫힘 애니메이션 타이머, 매 프레임 동적 텍스처 갱신처럼 **렌더 스레드의 매 프레임 시작(`RenderFrameEvent.Pre`)** 에 실행할 작업을 예약합니다. 어느 스레드에서 호출해도 스레드 안전하게 큐에 등록됩니다.

```kotlin
val task = RenderFrameTasks.schedule("wait_ready", tryNow = false) {
    if (!isResourceReady()) return@schedule false // 다음 프레임에 재시도
    applyResource()
    true // 완료
}

val loopTask = RenderFrameTasks.everyFrame("continuous_spin") {
    updateCustomTexture()
}

loopTask.cancel()
```

- `tryNow = true` 로 주고 현재 호출 스레드가 이미 렌더 스레드라면 큐에 넣기 전에 즉시 1회 실행해 보고 `true` 가 나오면 예약 없이 바로 끝냅니다(단, 오프스크린 FBO 바인딩처럼 GUI 드로우 도중에 실행하면 안 되는 작업은 반드시 기본값 `tryNow = false` 로 예약만 걸어야 합니다).

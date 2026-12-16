---
sidebar_position: 1
title: 화면 만들기 (MVVM)
description: "ui/mvvm(ViewModel, ObservableValue, EventSource), XMLScreenUI(closeWithScreen), UILayouts, UITemplate, 단위 테스트 및 오프라인 프리뷰 패턴"
---

# 화면 만들기 — MVVM & `XMLScreenUI`

모든 인게임 화면(Screen)은 LDLib2 의 `<ui>` XML 레이아웃 + `.lss` 스타일시트로 그리며, Kotlin 코드는 **`ui/mvvm/` 기반 MVVM (Model - ViewModel - View)** 아키텍처로 작성합니다.

| 계층 | 구현 형태 | 책임 | 참조하지 않는 것 |
|---|---|---|---|
| **Model** | 인터페이스 + `object ClientXxx`(RPC 송수신) / `class OfflineXxx`(샘플) | 서버와 RPC 패킷을 주고받으며 원본 데이터를 `ObservableValue` / `EventSource` 로 보관 | `ViewModel`, `UIElement` |
| **ViewModel** | `ViewModel` 상속 (`AutoCloseable`) | Model 데이터를 가공해 화면이 바로 그릴 상태(`ObservableValue<State>`)와 단발성 알림(`EventSource<Event>`)으로 노출, 사용자 입력 메서드 제공 | `UIElement`, `Minecraft` 싱글턴(`Sources` 로 주입) |
| **View** | `XMLScreenUI` 상속 | XML 로드, `ViewModel` 생성(`closeWithScreen()`), 상태 구독 후 요소 렌더링, 클릭·키 입력을 `ViewModel` 메서드로 전달 | RPC 패킷, 비즈니스 규칙 |

:::tip[MVVM 분리의 두 가지 실질적 이점]
1. **순수 JVM 단위 테스트 (`.\gradlew.bat test`)**: `ViewModel` 이 `Minecraft` 나 `UIElement` 를 전혀 모르므로 게임을 띄우지 않고 Kotest 에서 몇 밀리초 만에 탭·필터·검색·유효성 검증 로직을 모두 검증할 수 있습니다.
2. **완전 동작하는 오프라인 프리뷰 (`src/debug`)**: `OfflineXxx` Model 만 끼워 넣으면 서버 연결 없이도 클릭·삭제·수령 등 화면 내 상호작용 전체가 실제처럼 동작합니다.
:::

---

## 코어 MVVM 유틸리티 (`ui/mvvm/`)

`src/client/kotlin/org/cupelt/pichuhouse/ui/mvvm/` 패키지의 전체 API 입니다(렌더/메인 스레드 전용).

| 타입 | 주요 멤버 | 동작 |
|---|---|---|
| `Subscription` | `fun interface Subscription : AutoCloseable { override fun close() }` | 구독 해제 핸들 |
| `ObservableValue<T>` | `val value: T`<br/>`fun observe(notifyNow: Boolean = true, observer: (T) -> Unit): Subscription` | 읽기 전용 반응형 상태. `notifyNow = true`(기본값)이면 구독 즉시 현재 `value` 로 1회 호출되어 초기 화면 렌더링 코드와 갱신 코드를 하나로 합칠 수 있습니다 |
| `MutableObservableValue<T>(initial)` | `override var value: T`<br/>`fun asObservable(): ObservableValue<T>` | `ViewModel` / `Model` 내부의 쓰기 가능 상태. 이전 값과 동등(`new == field`)하면 알림을 건너뜁니다. 외부에는 `asObservable()` 로 읽기 전용 타입만 노출합니다 |
| `EventSource<T>` | `fun emit(event: T)`<br/>`fun observe(observer: (T) -> Unit): Subscription` | 토스트 메시지, 효과음, 화면 닫기처럼 값을 남기지 않고 **발생 순간 한 번만** 처리할 단발성 이벤트 스트림 |
| `ViewModel` | `protected fun Subscription.bindToLifecycle(): Subscription`<br/>`override fun close()` / `val closed: Boolean`<br/>`protected open fun onCleared()` | `init` 에서 연결한 모든 `Model` 구독에 `.bindToLifecycle()` 을 붙여 두면, 화면이 닫혀 `close()` 가 호출될 때 모든 구독이 일괄 해제되어 메모리·콜백 누수가 발생하지 않습니다 |

---

## 1. Model (`ClientXxx` & 오프라인 대체 구현)

```kotlin title="ExampleModel.kt (예시)"
interface ExampleModel {
    val entries: ObservableValue<List<ExampleEntry>>
    val notices: EventSource<String>
    fun request()
    fun selectOnServer(id: String)
}

/** 실제 서버와 LDLib2 RPC 로 통신하는 클라이언트 Model */
object ClientExample : ExampleModel {
    private val _entries = MutableObservableValue<List<ExampleEntry>>(emptyList())
    override val entries: ObservableValue<List<ExampleEntry>> = _entries.asObservable()
    override val notices = EventSource<String>()

    override fun request() = RPCPacketDistributor.rpcToServer(ExamplePackets.REQUEST)
    override fun selectOnServer(id: String) = RPCPacketDistributor.rpcToServer(ExamplePackets.SELECT, id)

    @JvmStatic
    @RPCPacket(ExamplePackets.UPDATE)
    fun onUpdate(list: ExampleEntryList) {
        val mc = Minecraft.getInstance()
        if (mc.isSameThread) _entries.value = list.items else mc.execute { _entries.value = list.items }
    }
}

/** 단위 테스트 및 디버그 프리뷰용 인메모리 Model */
class OfflineExampleModel(initial: List<ExampleEntry>) : ExampleModel {
    private val _entries = MutableObservableValue(initial)
    override val entries: ObservableValue<List<ExampleEntry>> = _entries.asObservable()
    override val notices = EventSource<String>()

    override fun request() {}
    override fun selectOnServer(id: String) {
        notices.emit("'$id' 항목을 선택했습니다 (오프라인 프리뷰)")
    }
}
```

---

## 2. ViewModel (`ViewModel` + `Sources` 의존성 분리)

플레이어 이름, 현재 시각, 재화 잔액 등 `Model` 외부의 클라이언트 전역 상태는 기본값이 지정된 **`Sources` 클래스**로 감싸 주입받습니다.

```kotlin title="ExampleViewModel.kt (예시)"
data class ExampleState(
    val query: String,
    val visibleEntries: List<ExampleEntry>,
    val selectedId: String?,
    val playerName: String?,
)

class ExampleViewModel(
    private val model: ExampleModel,
    private val sources: Sources = Sources(),
) : ViewModel() {

    /** 실제 게임에서는 ClientPlayer / ClientCurrency 를 읽고, Kotest 에서는 가짜 람다로 교체 */
    class Sources(
        val playerName: () -> String? = { ClientPlayer.name },
        val balance: () -> Long = { ClientCurrency.pokecoin },
        val observeBalance: (() -> Unit) -> Subscription = { cb -> ClientCurrency.observe { cb() } },
    )

    private val _state = MutableObservableValue(buildState(query = "", selectedId = null))
    val state: ObservableValue<ExampleState> = _state.asObservable()
    val notices = EventSource<String>()

    init {
        model.entries.observe(notifyNow = false) { rebuild() }.bindToLifecycle()
        model.notices.observe { notices.emit(it) }.bindToLifecycle()
        sources.observeBalance { /* 잔액 변경 반영 */ }.bindToLifecycle()
    }

    fun start() = model.request()

    fun search(query: String) {
        if (query == _state.value.query) return
        _state.value = buildState(query, _state.value.selectedId)
    }

    fun choose(id: String) {
        _state.value = buildState(_state.value.query, id)
        model.selectOnServer(id)
    }

    private fun rebuild() {
        if (closed) return
        val cur = _state.value
        _state.value = buildState(cur.query, cur.selectedId)
    }

    private fun buildState(query: String, selectedId: String?): ExampleState {
        val q = query.trim().lowercase()
        val filtered = model.entries.value.filter { q.isEmpty() || q in it.title.lowercase() }
        return ExampleState(query, filtered, selectedId, sources.playerName())
    }
}
```

---

## 3. XML 레이아웃과 `UILayouts` (`assets/pichuhouse/ui/`)

리소스는 `src/client/resources/assets/pichuhouse/ui/<화면>/` 아래에 `<화면>.xml`, `<화면>.lss`, `texture/` 를 한 폴더로 모아 배치합니다.

```xml title="src/client/resources/assets/pichuhouse/ui/my_screen/my_screen.xml (예시)"
<?xml version="1.0" encoding="UTF-8"?>
<ui>
    <stylesheet location="pichuhouse:ui/my_screen/my_screen.lss"/>

    <root class="frame">
        <element class="panel">
            <element class="row">
                <label class="title fit">목록</label>
                <element class="spacer"/>
                <button id="close_btn" class="icon_btn" text="X"/>
            </element>

            <scroller-view id="entry_list">
                <!-- '_' 접두사 id = 코드에서 떼어 내 복제할 행 템플릿 -->
                <button id="_entry_row" class="entry_row row">
                    <label id="row_title" class="fit">샘플 제목</label>
                </button>
            </scroller-view>
            <label id="empty_hint" class="empty_hint">항목이 없습니다</label>
        </element>
    </root>
</ui>
```

| 규칙 | 동작 (`UILayouts` 확장 포함) |
|---|---|
| `id` vs `class` | `id` 는 코드 바인딩 대상에만 유일하게 부여하고, 시각 상태(`selected`, `active`, `disabled`, `opened`)는 모두 `class` 로 제어합니다 |
| `_` 접두사 템플릿 | `ui.template("_entry_row")` 로 트리에서 분리한 뒤 `template.spawn("row_$id") { ... }` 으로 복사본을 생성합니다 |
| `<stylesheet location="...">` | `lss/` 폴더뿐 아니라 화면 폴더의 `pichuhouse:ui/<화면>/<화면>.lss` 도 바로 로드합니다 |
| `<template path="...">` & `UILayouts.mount` | XML 의 `<template path="...xml"/>` 또는 런타임 `UILayouts.mount(targetElement, location)` 으로 외부 XML 의 `<root>`(로컬 스타일시트 포함)를 지정 요소 안에 안전하게 장착·교체합니다 |

---

## 4. View (`XMLScreenUI` & `closeWithScreen()`)

```kotlin title="ExampleUI.kt (예시)"
object ExampleUI : XMLScreenUI("ui/my_screen/my_screen.xml") {

    private var model: ExampleModel = ClientExample
    private var viewModel: ExampleViewModel? = null
    private var rowTemplate: UITemplate? = null

    override fun onCreate(ui: UI) {
        rowTemplate = ui.template("_entry_row")
        ui.onClick("close_btn") { closeAnimated() }

        // 화면이 닫히거나 다른 Screen 으로 교체될 때 자동으로 vm.close() 호출!
        val vm = ExampleViewModel(model).closeWithScreen()
        viewModel = vm

        vm.state.observe { state -> render(ui, state) }
        vm.notices.observe { msg -> /* 토스트 표시 */ }
    }

    override fun onOpened() {
        viewModel?.start()
    }

    private fun render(ui: UI, state: ExampleState) {
        val list = ui.find<ScrollerView>("entry_list") ?: return
        val template = rowTemplate ?: return
        list.clearAllScrollViewChildren()
        for (entry in state.visibleEntries) {
            list.addScrollViewChild(template.spawn("entry_${entry.id}") {
                setText("row_title", Component.literal(entry.title))
                setClass("selected", entry.id == state.selectedId)
                (this as? Button)?.setOnClick { viewModel?.choose(entry.id) }
            })
        }
        ui.find<UIElement>("empty_hint")?.setDisplay(state.visibleEntries.isEmpty())
    }

    /** 서버 S2C 패킷으로 화면 열기 */
    @JvmStatic
    @RPCPacket(ExamplePackets.OPEN_UI)
    fun onOpen() {
        model = ClientExample
        open()
    }

    /** 디버그 명령어에서 오프라인 샘플 Model 로 열기 */
    fun openWithModel(customModel: ExampleModel) {
        model = customModel
        open()
    }
}
```

### `XMLScreenUI` 전체 프로퍼티 & 메서드 레퍼런스

`XMLScreenUI(path: String, namespace: String = Pichuhouse.MOD_ID)` 는 `MotionOwner` 를 구현하므로 내부에서 선언형 모션(`value { }`, `number { }`)을 바로 선언할 수 있습니다.

| 멤버 | 시그니처 | 설명 |
|---|---|---|
| `closeWithScreen()` | `protected fun <T : AutoCloseable> T.closeWithScreen(): T` | **핵심 수명주기 헬퍼**. `onCreate` 에서 만든 `ViewModel`(또는 `ShaderBinding` 등 `AutoCloseable`)에 붙여 두면 `FitModularUIScreen.onRemoved` 시점에 자동으로 `close()` 가 호출됩니다 |
| `onCreate(ui)` | `protected abstract fun onCreate(ui: UI)` | `open()` 마다 새 XML 파싱 직후 호출. 템플릿 추출, `ViewModel` 생성 및 `.observe` 바인딩 수행 |
| `onOpened()` | `protected open fun onOpened()` | `setScreen` 으로 초기 스타일 계산이 끝나고 루트에 `opened` 클래스가 붙은 직후 호출(`viewModel?.start()` 요청 시점) |
| `open()` / `close()` | `fun open()` / `fun close()` | 어느 스레드에서 호출해도 클라이언트 메인 스레드로 전환해 실행 |
| `isOpen` / `ui` / `modularUI` | `val isOpen: Boolean`, `val ui: UI?`, `var modularUI: ModularUI?` | 현재 활성 여부 및 `UI` 인스턴스 |
| `runOnMain` / `ifOpen` | `protected fun runOnMain(block)` / `protected fun ifOpen(block: (UI) -> Unit)` | 메인 스레드 실행 보장 / 현재 화면이 열려 있을 때만 실행 |
| `UI.bind` / `UI.onClick` / `UI.template` | `bind<T>(id) { }`, `onClick(id) { }`, `template(id): UITemplate?` | 요소 바인딩, 버튼 클릭 연결, `_` 템플릿 분리(`spawn(id) { }` 복제) |
| `maxScreenRatio` / `createScreen` | `protected open val maxScreenRatio = 0.95f` | 창 크기를 넘칠 때 `FitModularUIScreen` 이 중심 기준으로 비율 유지 축소(단축키 가로채기가 필요하면 `createScreen` 에서 `FitModularUIScreen` 익명 하위 클래스 반환) |

## 5. 열림 · 닫힘 트랜지션 패턴

`XMLScreenUI` 는 `setScreen` 직후 루트 요소에 **`opened` 클래스(`XMLScreenUI.OPENED_CLASS`)** 를 자동 부착합니다. LSS 에서 `.frame` 과 `.frame.opened` 의 `transition` 을 정의하고, 닫힘 애니메이션이 필요하면 `root.removeClass(XMLScreenUI.OPENED_CLASS)` 후 `RenderFrameTasks.schedule` 로 트랜지션 시간 뒤에 `close()` 를 호출합니다.

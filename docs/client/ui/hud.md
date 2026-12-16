---
sidebar_position: 2
title: HUD 만들기
description: "ResourceHudLayer 전체 생성자·수명주기 레퍼런스, ViewModel 연동, VanillaHudSpace(reserve · reserveForActionBar) 하단 여백 조율"
---

# HUD 만들기 (`ResourceHudLayer` & `VanillaHudSpace`)

인게임 화면 위에 상시 렌더링되는 오버레이(입력을 가로채지 않는 HUD)는 `org.cupelt.pichuhouse.ui.template.ResourceHudLayer` 를 상속해 구현합니다. `ResourceHudLayer` 역시 `MotionOwner` 를 구현하므로 선언형 모션(`value { }`, `number { }`)을 그대로 사용할 수 있습니다.

## 기본 구조 (`ViewModel` 연동)

HUD 는 게임이 켜져 있는 내내 유지되므로 `ViewModel` 하나를 상시 두고, 첫 렌더 프레임(`onFrame`)에 `attach()` 로 초기 상태를 흘려보내며 서버 로그아웃 시 `reset()` 으로 이전 접속 상태를 비우는 패턴을 권장합니다.

```kotlin title="ExampleStatusHud.kt (예시)"
object ExampleStatusHud : ResourceHudLayer(
    layerId = ResourceLocation.fromNamespaceAndPath(Pichuhouse.MOD_ID, "example_status_hud"),
    resource = ResourceLocation.fromNamespaceAndPath(Pichuhouse.MOD_ID, "ui/example_hud/example_hud.xml"),
    anchor = HudAnchor.TOP_RIGHT,
    referenceHeight = 1080f,
    edgeMargin = 16f,
) {
    private val viewModel = ExampleStatusHudViewModel()
    private var valueLabel: TextElement? = null
    private var attached = false

    fun init() {
        register() // PichuhouseClient.init 에서 1회 호출
        viewModel.events.observe(::onHudEvent)
        NeoForge.EVENT_BUS.addListener<ClientPlayerNetworkEvent.LoggingOut> {
            viewModel.reset() // 재접속 시 이전 서버 값과 비교해 증감 연출이 튀지 않도록 초기화
        }
    }

    override fun onBuilt(panel: UIElement) {
        valueLabel = panel.find<TextElement>("status_value")
    }

    override fun onFrame() {
        if (attached) return
        attached = true
        viewModel.attach() // UI 가 생성되기 전에 도착해 있던 초기 상태 반영
    }

    private fun onHudEvent(event: ExampleHudEvent) {
        if (!isBuilt) return
        // valueLabel 갱신 및 모션/애니메이션 재생
    }
}
```

## 생성자 파라미터 레퍼런스

| 파라미터 | 타입 / 기본값 | 동작 |
|---|---|---|
| `layerId` | `ResourceLocation` | NeoForge GUI 레이어 고유 ID (다른 레이어와 중복 불가) |
| `resource` | `ResourceLocation` | 레이아웃 파일 경로 (`assets/pichuhouse/ui/<이름>/<이름>.xml`). HUD 루트 요소는 화면 전체가 아닌 **고정 폭·높이**로 작성합니다 |
| `anchor` | `HudAnchor = HudAnchor.TOP_RIGHT` | 9방향 정렬 기준점 (`TOP_LEFT`, `TOP_CENTER`, `TOP_RIGHT`, `CENTER_LEFT`, `CENTER`, `CENTER_RIGHT`, `BOTTOM_LEFT`, `BOTTOM_CENTER`, `BOTTOM_RIGHT`) |
| `referenceHeight` | `Float? = 1080f` | 레이아웃을 설계한 기준 해상도 높이(px). 마인크래프트 GUI 배율 설정과 무관하게 실제 창 높이 대비 `guiHeight / referenceHeight` 비율로 `anchor` 모서리 기준 스케일링됩니다. `null` 로 주면 스케일 보정 없이 에디터 1px = 바닐라 GUI 1px 로 그립니다 |
| `edgeMargin` | `Float = 0f` | 화면 가장자리 여백 (`referenceHeight` 사용 시 기준 해상도 px 단위) |
| `panelScale` | `Float = 1f` | 레이아웃 재계산 없이 `anchor` 모서리를 기준점으로 적용하는 추가 배율 |

## 수명주기 훅과 메서드

| 멤버 | 호출 시점 / 용도 |
|---|---|
| `register(above: ResourceLocation? = null)` | 클라이언트 초기화 시 등록. `above == null` 이면 최상단(`registerAboveAll`), 지정 시 해당 레이어 바로 위(`registerAbove`)에 배치합니다 |
| `val isBuilt: Boolean` | 첫 렌더가 일어나 내부 `ModularUI` 가 생성됐는지 여부 |
| `onBuilt(panel: UIElement)` | 첫 렌더 프레임에 레이아웃이 생성된 직후 **렌더 스레드에서 1회** 호출. 하위 요소 탐색(`panel.find(...)`) 및 초기 숨김 처리를 수행합니다 |
| `onFrame()` | `isVisible(mc) == true` 인 매 프레임 실제 그리기 직전에 호출. 지연 도착한 초기 상태 연결(`viewModel.attach()`)이나 프레임 단위 갱신에 사용합니다 |
| `isVisible(mc: Minecraft): Boolean` | 매 프레임 그리기 여부 결정. 기본 구현은 플레이어가 없거나, 다른 `Screen` 이 열려 있거나, `F1`(HUD 숨김) 또는 `F3`(디버그 화면) 상태면 `false` 를 반환합니다 |
| `createPanel(ui, instantiate: () -> UIElement?): UIElement` | 단일 슬롯 XML 하나를 여러 번 찍어(`instantiate()`) 컨테이너로 감싸 구성해야 할 때 오버라이드합니다 |

---

## 바닐라 하단 HUD 여백 조율 (`VanillaHudSpace`)

화면 하단 중앙(핫바·체력바·경험치바 근처)에 커스텀 HUD 를 배치할 때는 서바이벌/크리에이티브 모드 및 방어구·수중 공기 방울 유무에 따라 바닐라 HUD 높이가 동적으로 달라집니다. `org.cupelt.pichuhouse.ui.VanillaHudSpace` 유틸리티로 현재 높이를 읽고 바닐라 아이템 이름·액션바 텍스트가 겹치지 않게 밀어 올릴 수 있습니다.

### 등록 순서 요구사항

NeoForge 는 체력·방어구·허기·탈것 체력·공기 줄을 그리면서 `Gui.leftHeight` / `rightHeight` 를 누적한 뒤, 그 위 레이어에서 손에 든 아이템 이름과 액션바를 그립니다. 따라서 `VanillaHudSpace` 를 쓰는 HUD 는 반드시 **`VanillaGuiLayers.AIR_LEVEL` 위**에 등록해야 정확한 높이를 읽고 갱신할 수 있습니다.

```kotlin
register(above = VanillaGuiLayers.AIR_LEVEL)
```

### `VanillaHudSpace` API

| 상수 / 메서드 | 시그니처 | 설명 |
|---|---|---|
| `HOTBAR_HEIGHT` | `const val HOTBAR_HEIGHT = 22` | 바닐라 핫바 높이 (GUI px) |
| `occupiedTop(mc)` | `fun occupiedTop(mc: Minecraft): Int?` | 바닐라 상태바(체력·방어구·허기·공기 등)가 실제로 차지한 꼭대기 높이(화면 하단 기준 GUI px)를 반환합니다. 크리에이티브/관전처럼 상태바와 경험치바가 아예 없는 상태면 `null` 을 반환합니다(핫바만 존재) |
| `reserve(mc, top, gap)` | `fun reserve(mc: Minecraft, top: Float, gap: Int)` | 화면 하단으로부터 `top` (GUI px)까지 차지했음을 알려, **손에 든 아이템 이름과 액션바 모두** `top` 위 `gap` (GUI px) 여백 너머로 밀어 올립니다(크리에이티브에서 아이템 이름이 `14px` 내려오는 오프셋까지 자동 보정, 액션바는 아이템 이름보다 `9px` 더 위에 배치됨) |
| `reserveForActionBar(mc, top, gap)` | `fun reserveForActionBar(mc: Minecraft, top: Float, gap: Int)` | 자주 표시되는 **액션바**의 글자 하단이 정확히 `top + gap` (GUI px) 위치에 오도록 높이를 예약합니다(크리에이티브 여부와 무관하게 일정한 위치 유지) |

### `reserve` vs `reserveForActionBar` 선택 기준

바닐라 렌더링에서 손에 든 아이템 이름은 액션바보다 `9px` 아래(크리에이티브 등 비피격 모드에서는 `23px` 아래)에 그려집니다.

- **`reserve(mc, top, gap)`**: 커스텀 HUD 가 낮아서 아이템 이름과 액션바 둘 다 HUD 와 절대 겹치면 안 될 때 사용합니다.
- **`reserveForActionBar(mc, top, gap)`**: 하단 파티 HUD 처럼 어느 정도 높이가 있는 HUD 에서 `reserve` 를 쓰면 아이템 이름 공간(+크리에이티브 보정)까지 확보하느라 액션바가 화면 중앙 가까이 너무 높이 떠 버릴 때 사용합니다. 액션바를 HUD 바로 위(`gap`)에 자연스럽게 붙이는 대신, 핫바 슬롯을 바꿀 때 잠깐 뜨는 아이템 이름은 `top` 부근에 걸칠 수 있습니다.

```kotlin title="하단 상태바 높이 추적 및 액션바 여백 예약 패턴 (예시)"
val targetBottom = VanillaHudSpace.occupiedTop(mc)?.let { it + 7f }
    ?: (VanillaHudSpace.HOTBAR_HEIGHT + 4f)
bottomOffset = if (bottomOffset.isNaN()) targetBottom else UIMath.damp(bottomOffset, targetBottom, 14f, dt)
panel?.layout { it.marginBottom(bottomOffset) }

val hudTop = bottomOffset + rowHeight * panelScale
VanillaHudSpace.reserveForActionBar(mc, top = hudTop, gap = 2)
```

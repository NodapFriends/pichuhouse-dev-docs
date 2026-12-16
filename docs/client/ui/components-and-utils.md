---
sidebar_position: 5
title: UI 컴포넌트 & 유틸리티
description: "UiUtils, RootOverlays, UICursor, UISounds, UIMath, OrbitSpin, UITooltips, SVG(SvgTexture), 3D 씬(Item/PokemonShowcaseScene), 초상화, CircleMenuUI, Transition 레퍼런스"
---

# UI 컴포넌트 & 유틸리티

`src/client/kotlin/org/cupelt/pichuhouse/ui/` 패키지(및 공통 전환 레이어)가 제공하는 재사용 가능한 UI 유틸리티와 고수준 컴포넌트 전체 레퍼런스입니다.

---

## 1. 요소 탐색 · 조작 확장 (`UiUtils.kt`)

`org.cupelt.pichuhouse.ui` 패키지의 확장 함수입니다.

| 함수 / 프로퍼티 | 대상 | 설명 |
|---|---|---|
| `find<T>(id: String): T?` | `UI`, `UIElement` | 하위 트리에서 `id` 와 타입 `T` 가 일치하는 첫 요소를 반환 (없으면 `null`) |
| `require<T>(id: String): T` | `UI` | `find<T>(id)` 결과가 없으면 명확한 요소명·타입 메시지와 함께 예외 발생 |
| `setText(id: String, text: Component)` | `UI`, `UIElement` | `id` 로 `TextElement`(`Label` 포함)를 찾아 텍스트 갱신 (없으면 무시) |
| `setClass(name: String, on: Boolean)` | `UIElement` | 조건 `on` 에 따라 클래스를 부착·제거 (이미 해당 상태면 불필요한 스타일 재계산 방지) |
| `setShown(shown: Boolean)` | `UIElement` | **`isVisible` 만 토글**합니다. `setDisplay(false)` 와 달리 **레이아웃 공간(자리)을 그대로 유지**하므로 주변 요소가 밀리거나 당겨지지 않습니다 |
| `centerX` / `centerY` | `UIElement` | 레이아웃 기준 요소 중심 화면 좌표 (`contentX + contentWidth / 2`, transform 미반영) |

---

## 2. 루트 절대 위치 오버레이 (`RootOverlays`)

드롭다운 팝오버, 칸 바깥으로 삐져나가는 화려한 프레임 장식, 플로팅 편집 버튼처럼 **부모 컨테이너의 `overflow` 클리핑에 잘리지 않고 주변 Flexbox 레이아웃도 밀어내지 않아야 하는 요소**를 화면 루트(`root`) 직속 `ABSOLUTE` 자식으로 띄워 대상 요소(`target`) 위치에 자동 추적시키는 유틸리티입니다.

```kotlin
val overlays = RootOverlays(ui.rootElement)

// 1. 클릭을 통과시키는 바깥 장식 테두리 (대상보다 사방 4px 크게 덮음, zIndex = 0)
overlays.add(
    overlay = glowFrameElement,
    target = slotElement,
    anchor = RootOverlays.Anchor.Fill(outset = 4f),
    zIndex = 0,
)

// 2. 대상 바로 아래 오른쪽 정렬로 열리는 인터랙티브 팝오버 메뉴
overlays.add(
    overlay = pickerPopupElement,
    target = editButtonElement,
    anchor = RootOverlays.Anchor.BelowRight(gap = 2f),
    zIndex = RootOverlays.Z_POPOVER,
)
```

| 멤버 / `Anchor` | 설명 |
|---|---|
| `Anchor.Fill(outset = 0f)` | 대상과 중심을 맞추고 크기를 `(w + outset*2) × (h + outset*2)` 로 동기화 |
| `Anchor.TopRightCorner(inset = 0f)` | 오버레이 중심을 대상 우상단 모서리에서 `inset` 만큼 안쪽에 배치 (크기는 오버레이 LSS 유지) |
| `Anchor.BelowRight(gap = 2f)` | 대상 하단에서 `gap` 만큼 아래에 띄우고 우측 끝선을 정렬 |
| `Anchor.RightOf(gap = 6f)` | 대상 우측 바깥으로 `gap` 만큼 띄우고 상단 끝선을 정렬 |
| `Z_INTERACTIVE` (`20`) / `Z_POPOVER` (`30`) | LDLib 은 부모→자식 `z-index` 를 누적해 클릭 대상을 고르므로, 클릭을 받아야 하는 버튼·입력칸은 `Z_INTERACTIVE`, 그 위에 뜨는 팝오버는 `Z_POPOVER` 를 부여합니다 |
| 자동 동기화 & 가시성 연동 | `TICK` 및 `LAYOUT_CHANGED` 이벤트로 대상 이동·창 크기 변경을 자동 추적하며, 대상이 `display: none`(크기 0)이 되면 오버레이도 자동으로 숨깁니다(단, 대상의 `transform` 애니메이션은 따라가지 않으므로 필요 시 오버레이에도 동일 모션을 적용) |
| `remove(overlay)` / `clear()` / `sync()` | 개별 오버레이 제거, 전체 제거, 즉시 위치 재계산 |

---

## 3. 커서 · 사운드 · 수학 · 회전 · 툴팁 · 색상 · 아이콘

| 클래스 | 주요 API | 용도 및 특징 |
|---|---|---|
| **`UICursor`** | `UICursor.hide()`, `UICursor.show()`<br/>`UICursor.DeltaTracker` (`reset()`, `poll(): Pair<Float, Float>`) | 원형 메뉴나 3D 드래그처럼 커서를 창 밖으로 나가지 않게 숨기고(`GLFW_CURSOR_DISABLED`) GUI 배율이 보정된 프레임 간 마우스 이동량 `(dx, dy)` 만 얻을 때 사용. 커스텀 `Screen.init()` 에서 `hide()`, `removed()` 에서 `show()` 호출 |
| **`UISounds`** | `UISounds.play(sound, pitch = 1f, volume = 0.25f)`<br/>`UISounds.click(pitch = 1f, volume = 0.25f)` | UI 피드백 효과음 재생 (`pitch` 를 `1.2f~1.8f` 로 높이면 가벼운 호버·선택 틱 사운드 연출 가능) |
| **`UIMath`** | `angleDistance(a, b): Float` (`0..π` 최단 라디안 거리)<br/>`lerp(a, b, t): Float`<br/>`damp(current, target, speed, dt): Float` | `damp` 는 `1 - exp(-speed * dt)` 기반 지수 감쇠 추적으로 프레임레이트(FPS)가 달라도 동일한 체감 속도로 목표값을 부드럽게 따라갑니다 |
| **`OrbitSpin`** | `kickOpen()`, `kickHover()`, `update(dt): Float`, `apply(el)`, `reset()` | 평소 일정한 각속도(`idleSpeed`)로 돌다가 열릴 때(`kickOpen`)와 호버 변경 시(`kickHover`) 지수 감쇠 가속이 더해지는 궤도 링 회전 컨트롤러 |
| **`UITooltips`** | 요소에 기존 LDLib 방식 그대로 `style { it.tooltips(...) }` 적용 | `FitModularUIScreen`(`XMLScreenUI` 기본 화면) 위에서 **아이템 슬롯이 아닌 일반 텍스트 툴팁**을 자동으로 커스텀 디자인(반투명 다크 라운드 박스 + `notosanskr_bold` 첫 줄 제목 + `notosanskr_medium` 본문 + `fitScale()` 연동 축소 + 화면 경계 자동 반전)으로 렌더링합니다 |
| **`HpBarColors`** | `HpBarColors.of(ratio: Float): Int` (`HIGH`, `MID`, `LOW`) | 남은 체력 비율(`0..1`)에 따른 표준 ARGB 색상 반환 (`> 0.5f` 초록, `> 0.2f` 노랑, 이하 빨강) |
| **`CurrencyIcons`** | `CurrencyIcons.texture(type: CurrencyType): IGuiTexture` | 재화 종류별 표준 `.texture.nbt` 아이콘 `IGuiTexture` 인스턴스를 새로 생성해 반환 |

---

## 4. SVG 벡터 아이콘 (`SvgTexture` · `SvgIcons`)

`com.github.weisj:jsvg` 를 이용해 `.svg` 파일을 **실제 화면에 그려질 픽셀 크기(GUI 배율 + 부모/에디터 변환 행렬 스케일 반영)** 로 동적 래스터화해 어떤 해상도·확대 배율에서도 깨지지 않는 벡터 아이콘을 그립니다.

```kotlin
iconElement.style {
    it.background(
        SvgTexture.of("pichuhouse:textures/svg/refresh.svg")
            .setColor(0xFFFFD54A.toInt())
    )
}
```

- LDLib 텍스처 레지스트리에 `svg_texture` 로 등록돼 있어 `.texture.nbt` 에디터에서도 타입을 선택해 사용할 수 있습니다.
- `SvgIcons` 가 파일당 SVG DOM 을 1회만 파싱하고, `64px` 이하는 `1px` 정밀도로, 그 이상은 `16px` 단위로 양자화해 약 `64MB` 픽셀 예산 안에서 LRU 캐시 및 리소스팩 리로드 시 자동 해제를 관리합니다.

---

## 5. 3D 쇼케이스 씬 & 포켓몬 초상화 (`ui/scene/` · `ui/portrait/`)

XML 의 `<scene id="..."/>` 요소나 배경 셰이더에 아이템·포켓몬을 렌더링하는 컴포넌트입니다. `Scene` 요소는 화면을 새로 열 때마다 재생성되므로 **`ItemShowcaseScene` / `PokemonShowcaseScene` 도 `onCreate` 마다 새로 생성**해야 합니다.

### `ItemShowcaseScene` (회전 아이템 전시장)

```kotlin
val itemScene = ItemShowcaseScene(
    scene = ui.require<Scene>("item_scene"),
    pedestal = ItemShowcaseScene.DEFAULT_PEDESTAL, // 아래→위 순서 BlockState 리스트
    yaw = 90f, pitch = 0f, zoom = 1f,
)
itemScene.show(itemStack) // 빈 스택이면 받침대만 표시, clear() 로 제거
```

- 가상 월드(`TrackedDummyWorld`) 위에 받침대와 자연 디스폰이 없는 회전 `ItemEntity` 를 띄우고, 드래그로 돌려도 역광이 지지 않도록 매 프레임 카메라 정면 방향광(`lightFromCamera`)을 자동 유지합니다.

### `PokemonShowcaseScene` & `ShowcaseDiorama` (3D 포켓몬 전시장)

```kotlin
val monScene = PokemonShowcaseScene(
    scene = ui.require<Scene>("pokemon_scene"),
    yaw = 70f,
    pitch = 10f,
    diorama = ShowcaseDiorama.of("garden"), // 또는 ShowcaseDiorama.EMPTY
)
// 주의: scaleModifier 를 직접 조정하므로 실제 파티 원본 객체를 그대로 넘기지 말고 표시 전용 사본 Pokemon 을 넘길 것!
monScene.show(displayPokemonCopy)
```

- **원근 왜곡 억제 & 키 자동 정규화**: 좁은 시야각(`FOV 25°`) 고정 카메라를 쓰고 `PokemonModelBounds` 로 실제 렌더링된 3D 모델 꼭대기 높이를 측정해 `1.8 ~ 3.0` 블록 범위로만 클램프합니다.
- **`ShowcaseDiorama` 좌표계**: 포켓몬 발밑이 `(0, 0, 0)` 이고 `+Z` 방향(카메라 쪽)을 바라봅니다. 바닥 블록은 `y = -1`, 뒤쪽 배경 벽·장식은 `z < 0` 에 배치합니다.

### `PokemonPortraitTexture` & `PokemonPortraitTarget` (파티 포켓몬 2D 초상화)

- **`PokemonPortraitTexture(slot: Int)`**: 클라이언트 파티 `slot`(`0..5`)번 포켓몬을 Cobblemon 파티 오버레이와 동일한 애니메이션 상태로 요소 영역에 클리핑해 그리는 `IGuiTexture` 입니다.
- **`PokemonPortraitTarget(slot: Int, pixelSize: Int = 128)`**: 초상화에 둥근 마스크·외곽선 등 `pichu_shape` 셰이더 효과를 입히고 싶을 때 오프스크린 `RenderTarget` 에 그려 주는 `AutoCloseable` 헬퍼입니다. 포켓몬이나 폼·이로치(aspects)가 바뀌지 않고 정지 설정이면 재렌더링을 건너뛰어(`needsRender()`) 성능을 아낍니다.

---

## 6. 원형 퀵메뉴 베이스 (`CircleMenuUI`)

커서를 숨긴 채 마우스 방향만으로 중앙 아이콘 둘레의 슬롯을 빠르게 고르고 좌클릭으로 확정하는 방사형 메뉴 베이스 클래스입니다(`org.cupelt.pichuhouse.ui.template.CircleMenuUI`, `XMLScreenUI` 상속).

```kotlin title="CircleMenuUI 상속 구현 (예시)"
object ExampleRadialMenu : CircleMenuUI("ui/my_radial/my_radial.xml") {
    override fun onCreate(ui: UI) {
        super.onCreate(ui) // 필수: 슬롯 탐색 및 초기 등장 숨김 처리
        ui.find<UIElement>("slot_locked")?.addClass(DISABLED_CLASS)
    }

    override fun onSelect(index: Int, slot: UIElement) {
        // 확정 애니메이션이 끝나고 창이 닫힌 직후 호출됨
    }
}
```

| 레이아웃 요소 `id` / 클래스 | 필수 여부 | 역할 |
|---|---|---|
| `#center_icon` | 권장 | 중앙 기준 아이콘 (포인터 방향으로 살짝 기울며 따라옴) |
| `#menus` | **필수** | 이 요소의 **직속 자식들**이 순서대로 원형 슬롯이 됩니다. 슬롯 각도는 레이아웃 좌표에서 자동 계산되므로 XML/LSS 에서 슬롯 개수나 배치를 바꿔도 코드를 수정할 필요가 없습니다 |
| `#bg_shadow` / `#orbit_ring` | 선택 | 배경 페이드 음영 및 `OrbitSpin` 으로 회전하는 장식 궤도 링 |
| `.selected` (`SELECTED_CLASS`) | 자동 부착 | 현재 포인터가 가리키는 슬롯에 자동 부착 |
| `.disabled` (`DISABLED_CLASS`) | 수동 제어 | 부착된 슬롯은 화면에 보이지만 포인터 선택에서 자동으로 건너뜀(열려 있는 도중 동적 토글 가능) |

---

## 7. 클라이언트 화면 전환 (`Transition`)

서버 이동·차원 워프 시에는 서버의 [`TransitionTeleport`](../../server/api-and-events.md#2-서버-이동과-트랜지션-텔레포트) 가 자동으로 제어하지만, 클라이언트 단독 연출에서도 `org.cupelt.pichuhouse.features.transition.Transition` 을 직접 호출할 수 있습니다.

- `Transition.start(outSeconds = 0.5, inSeconds = 0.6, autoReleaseSeconds: Double? = null)`: 화면을 도트 물결(`pichu_dot_transition`)로 덮기 시작합니다. `autoReleaseSeconds` 를 지정하면 해당 시간 뒤 자동으로 걷히고, 생략하면 `Transition.release()` 호출(또는 월드 변경) 및 플레이어 발밑 청크 로드 완료 시점에 걷힙니다(최대 20초 안전 타임아웃 내장).
- `Transition.holdUntilRelease()`: `start(...)` 직후 호출하면 월드가 바뀌어도 자동으로 걷지 않고 명시적 `release()` 가 올 때까지 대기 화면을 유지합니다.
- `Transition.active`: 현재 트랜지션이 진행 중인지 여부(`Boolean`).

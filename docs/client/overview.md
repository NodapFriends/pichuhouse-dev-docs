---
sidebar_position: 1
title: 클라이언트 & 공통 개요
description: "공개 모드 pichuhouse(src/common + src/client) 진입점, StringFormatUtils, ClientPlayer, PokemonDataCache, Mixin 주의사항"
---

# 클라이언트 & 공통 개요 (`pichuhouse`)

공개 모드 **`pichuhouse`** (`mod_id = "pichuhouse"`, 루트 패키지 `org.cupelt.pichuhouse`) 는 두 소스셋(`src/common` + `src/client`)을 합쳐 하나의 jar 로 빌드되며 유저 클라이언트와 서버 양쪽에 설치됩니다.

## 두 진입점과 역할 분리

NeoForge 의 `@Mod(..., dist = [Dist.CLIENT])` 를 이용해 공통 초기화와 클라이언트 전용 초기화를 소스셋 수준에서 완전히 분리합니다.

| 진입점 | 소스셋 | 어노테이션 | 초기화 내용 |
|---|---|---|---|
| `Pichuhouse` | `src/common` | `@Mod("pichuhouse")` | **클라이언트·서버 양쪽 실행**: `CutsceneEntities.register(MOD_BUS)`, `PichuhousePayloads.register()` (RPC 데이터 Accessor 일괄 등록) |
| `PichuhouseClient` | `src/client` | `@Mod("pichuhouse", dist = [Dist.CLIENT])` | **클라이언트에서만 실행**: `LDLibManager.init()` (`TextFit`, `ShaderUniforms`, `UITooltips`), `SvgIcons`, `Transition`, HUD 레이어, 키 바인딩, `CutsceneClient` |

`src/client` 코드는 클라이언트 전용 진입점과 클래스패스에만 속하므로 내부에서 `FMLEnvironment.dist` 를 검사할 필요 없이 클라이언트 전용 클래스를 바로 사용할 수 있습니다. 반대로 서버도 읽어야 하는 클래스는 절대 `src/client` 에 두지 않고 `src/common` 에 둡니다.

## 코어 패키지 지도

| 위치 | 내용 | 상세 문서 |
|---|---|---|
| `src/common/.../utils/` | 숫자·확률 포맷 확장 함수 (`StringFormatUtils`) | [아래 참고](#1-공통-문자열-포맷-유틸리티-stringformatutils) |
| `src/client/.../player/` | `ClientPlayer`, `ClientCurrency`, `ClientNameTags` | [아래 참고](#2-클라이언트-플레이어-읽기-유틸리티-clientplayer) |
| `src/client/.../features/pokemon/` | 포켓몬 UUID 별 도메인 캐시 베이스 (`PokemonDataCache<T>`) | [아래 참고](#3-포켓몬별-클라이언트-캐시-베이스-pokemondatacachet) |
| `src/client/.../ui/` · `ui/mvvm/` | MVVM (`ViewModel`, `ObservableValue`, `EventSource`), `XMLScreenUI`, `FitModularUIScreen`, `ResourceHudLayer`, `UILayouts` | [화면 만들기 (MVVM)](./ui/screen.md) · [HUD 만들기](./ui/hud.md) |
| `src/client/.../ui/lss/` · `ui/shader/` | LSS 확장(`relative_path`, `text-fit`, `shader-uniforms`), UI 셰이더 비동기 바인딩, `OffscreenTexture` | [스타일 · 셰이더](./ui/styling.md) |
| `src/client/.../ui/motion/` · `ui/animation/` | 선언형 모션(`value`/`number`, `MotionMixer`) 및 연출·프레임 헬퍼(`UIAnimations`, `RenderFrameTasks`) | [모션 & 애니메이션](./ui/motion-and-animation.md) |
| `src/client/.../ui/` 유틸 · `svg/` · `scene/` · `portrait/` | `UiUtils`, `RootOverlays`, `UICursor`, `UISounds`, `UIMath`, `OrbitSpin`, `UITooltips`, `SvgTexture`, 3D 씬, 초상화, `CircleMenuUI` | [UI 컴포넌트 & 유틸리티](./ui/components-and-utils.md) |
| `src/common` & `src/client/.../cutscene/` | 서버 시작 틱 동기화 인게임 컷씬 엔진 및 코드 VFX 빌더(`PhotonDsl`) | [컷씬 시스템](./cutscene.md) |

---

## 코어 공통 · 데이터 유틸리티

### 1. 공통 문자열 포맷 유틸리티 (`StringFormatUtils`)

`src/common/kotlin/org/cupelt/pichuhouse/utils/StringFormatUtils.kt` 에 있어 **`common` · `client` · `server` 어디서나** 바로 import 해 사용할 수 있습니다.

| 확장 함수 | 시그니처 | 동작 및 예시 |
|---|---|---|
| `Number.amount()` | `fun Number.amount(): String` | 천 단위 콤마 문자열로 변환합니다. `Float`/`Double` 을 넘겨도 `IllegalFormatConversionException` 없이 가장 가까운 정수로 반올림(`Math.round`)한 뒤 포맷합니다.<br/>예: `1250000L.amount()` → `"1,250,000"`, `99.6f.amount()` → `"100"` |
| `Number.chance()` | `fun Number.chance(): String` | `0.0..1.0` 비율 값에 `100` 을 곱해 소수점 없는 백분율 숫자 문자열로 반환합니다 (`"%"` 기호는 붙지 않음).<br/>예: `0.25f.chance()` → `"25"` |
| `Number.chance(decimalPlace)` | `fun Number.chance(decimalPlace: Int): String` | `0.0..1.0` 비율 값에 `100` 을 곱해 지정한 소수 자릿수까지 포맷합니다.<br/>예: `0.0525.chance(2)` → `"5.25"`, `"${ratio.chance(1)}%"` → `"5.3%"` |

### 2. 클라이언트 플레이어 읽기 유틸리티 (`ClientPlayer`)

`org.cupelt.pichuhouse.player.ClientPlayer` 는 로컬 클라이언트 플레이어의 상태를 안전하게(월드 접속 전이면 빈 값 반환) 읽는 헬퍼입니다. 주로 `ViewModel` 의 `Sources` 기본값으로 주입해 **`ViewModel` 이 `Minecraft.getInstance()` 를 직접 참조하지 않도록 격리**할 때 사용합니다.

| 멤버 | 시그니처 | 설명 |
|---|---|---|
| `ClientPlayer.name` | `val name: String?` | 로컬 플레이어 닉네임 (접속 전이면 `null`) |
| `ClientPlayer.hotbar()` | `fun hotbar(): List<ItemStack>` | 핫바 슬롯의 비어 있지 않은 아이템 목록(왼쪽부터 순서대로) |
| `ClientPlayer.count(stack)` | `fun count(stack: ItemStack): Int` | 인벤토리 전체에서 `stack` 과 아이템 종류 및 데이터 컴포넌트까지 동일한(`isSameItemSameComponents`) 아이템의 총 개수 합산 |

### 3. 포켓몬별 클라이언트 캐시 베이스 (`PokemonDataCache<T>`)

Cobblemon 이 기본 동기화하지 않는 포켓몬 UUID 별 커스텀 서버 가변 데이터(돌파, 훈장, 스킨 등)를 클라이언트에서 요청·캐시·구독할 때 공통으로 상속하는 추상 Model 클래스입니다(`org.cupelt.pichuhouse.features.pokemon.PokemonDataCache`).

:::tip[`src/common` 순수 계산 vs `PokemonDataCache<T>` 구분]
포켓몬의 종·타입처럼 클라이언트가 이미 알고 있는 값만으로 결정되는 파생 데이터는 RPC 캐시(`PokemonDataCache`)를 만들지 않고 **`src/common` 에 순수 계산 함수/테이블**로 두어 서버와 클라이언트가 네트워크 대기 없이 즉시 같은 값을 계산합니다. `PokemonDataCache<T>` 는 서버 DB 에만 저장되는 개체별 가변 상태에만 사용합니다.
:::

```kotlin title="PokemonDataCache 상속 클라이언트 저장소 패턴 (예시)"
object ClientExamplePokemonData : PokemonDataCache<ExampleMonInfo>(ExampleMonInfo::pokemonUuid) {
    override fun sendRequest(pokemonIds: List<UUID>) {
        RPCPacketDistributor.rpcToServer(ExamplePackets.REQUEST_MON_INFO, PokemonIdsRequest(pokemonIds))
    }

    @JvmStatic
    @RPCPacket(ExamplePackets.MON_INFO_RESPONSE)
    fun onResponse(list: ExampleMonInfoList) = receiveOnMainThread(list.entries)
}
```

| 메서드 | 설명 |
|---|---|
| `cache[pokemonId]` (`get`) | 현재 캐시된 `T?` 즉시 조회 |
| `request(pokemonIds)` / `request(pokemonId)` | 중복 제거 및 `PokemonIdsRequest.MAX_IDS` 개수 제한을 거친 뒤 `sendRequest` 호출 |
| `observe(pokemonId) { value: T? -> }` | 특정 포켓몬의 데이터가 도착·갱신될 때마다 호출 (`Subscription` 반환 → `ViewModel` 의 `bindToLifecycle()` 연동) |
| `observeAll { updatedId: UUID -> }` | 어떤 포켓몬이든 데이터가 갱신되면 해당 UUID 로 알림 (목록 UI 갱신용, `Subscription` 반환) |
| `receiveOnMainThread(values)` | `@RPCPacket` 수신 스레드에서 안전하게 메인 스레드로 넘겨 캐시 저장 및 구독자 알림 수행 |

---

## 프레임워크 Mixin 주의사항

UI 프레임워크의 커스텀 LSS·템플릿 기능(`StylesheetManagerMixin`, `TextElementFitMixin`, `TextureValueMixin`, `UIElementShaderUniformsMixin`, `UITemplateElementMixin`)은 LDLib2 내부 구현에 Java Mixin 으로 연결돼 있습니다.

:::warning[LDLib2 버전 업그레이드 시 필수 점검]
특히 `TextElementFitMixin` 은 LDLib 내부 `TextElement` 의 컴파일된 람다 메서드 시그니처를 직접 타깃으로 삼습니다. 루트 `gradle.properties` 에서 `ldlib2_version` 을 올릴 때는 반드시 클라이언트 기동 확인과 [LDLib Viewer 업그레이드 호환성 검사](../tools/ldlib-viewer.md#ldlib-업그레이드-절차)를 함께 실행하세요.
:::

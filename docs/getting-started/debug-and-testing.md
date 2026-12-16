---
sidebar_position: 4
title: 디버그 & 테스트
description: "pichuhouse_debug 소스셋, 오프라인 Model UI 프리뷰, 무비용 서버 추적 훅(sink), Kotest 단위 테스트 및 GameTest"
---

# 디버그 & 테스트

## `debug` 소스셋 구조 (`pichuhouse_debug`)

`src/debug/**` 는 배포용 jar(`jar`, `serverJar`)에 들어가지 않고 개발 전용 모드 **`pichuhouse_debug`** (`debugJar` 태스크)로 별도 구성됩니다.

- **단방향 참조**: `debug` 소스셋은 `common` · `client` · `server` 세 소스셋을 모두 참조할 수 있지만, 본 소스셋들에서 `debug` 를 참조하면 컴파일 에러가 납니다.
- **세 진입점 분리**:
  - `PichuhouseDebug` (`@Mod("pichuhouse_debug")`): 디버그 모드 공통 진입점
  - `PichuhouseClientDebug` (`@Mod("pichuhouse_debug", dist = [Dist.CLIENT])`): 클라이언트 로컬 테스트·UI 프리뷰 명령어 등록
  - `PichuhouseServerDebug` (`@Mod("pichuhouse_debug")`): `ModList.get().isLoaded("pichuhouse_server")` 가 참일 때만 서버 디버그 명령어를 등록합니다. 덕분에 **`pichuhouse_server` 가 로드되지 않는 `runClient` 환경에서도 서버 클래스를 찾다 죽지 않고 안전하게 기동**됩니다.

## 디버그 명령어 & 오프라인 UI 프리뷰 작성

### 클라이언트 오프라인 UI 프리뷰 (`src/debug/.../debug/preview/`)

클라이언트 UI 가 [MVVM](../client/ui/screen.md) 으로 구성되어 있으므로, 서버 연결 없이도 **샘플 데이터를 담은 오프라인 `Model` 구현체**를 View 에 주입해 모든 탭·필터·버튼 상호작용을 로컬에서 바로 검증할 수 있습니다.

```kotlin title="src/debug/.../preview/ExamplePreview.kt (예시)"
object ExamplePreview {
    fun init() {
        FORGE_BUS.addListener<RegisterClientCommandsEvent> { event ->
            event.dispatcher.register(
                Commands.literal("pichuexample").executes {
                    // 채팅창이 닫힌 다음 틱에 열리도록 execute 로 예약
                    Minecraft.getInstance().execute {
                        ExampleUI.openWithModel(OfflineExampleModel(sampleEntries()))
                    }
                    1
                }
            )
        }
    }
}
```

작성한 프리뷰 객체는 `PichuhouseClientDebug.init` 에 한 줄 추가합니다.

### 서버 디버그 명령어 & 실시간 판정 추적 훅 (`src/debug/.../server/debug/`)

서버 상태·DB·퀘스트·마을·진행도 등을 강제 조작하는 테스트 전용 명령어는 `INodapCommand` 로 작성해 `PichuhouseServerDebug` 내부의 `ServerDebugCommands` (`RegisterCommandsEvent`, `EventPriority.LOWEST`) 에 등록하며 관리자 권한(`hasPermission(2)`)을 요구합니다. 이벤트 구독이나 임시 보정 주입이 필요한 디버그 명령어는 `ServerDebugCommands.init()` 에서 `init()` 도 함께 호출합니다.

#### `src/server` ↔ `src/debug` 무비용 추적 훅 (`sink` 패턴)

`src/server` 는 `src/debug` 를 참조할 수 없지만, 이벤트로는 드러나지 않는 서버 내부 판정 분기(조건 미충족 사유, 보정 전후 수치 등)를 인게임 채팅으로 실시간 추적하고 싶을 때는 서버 도메인 쪽에 가벼운 `inline` 훅만 열어 두고 `src/debug` 에서 연결합니다.

```kotlin title="1. src/server — 운영 환경에서는 문자열 생성 비용이 0 인 추적 훅 (예시)"
object MyDomainTrace {
    @Volatile
    var sink: ((ServerPlayer, String) -> Unit)? = null

    inline fun log(player: ServerPlayer, message: () -> String) {
        sink?.invoke(player, message())
    }
}
```

```kotlin title="2. src/debug — 디버그 모드가 로드됐을 때만 OP 채팅으로 연결 (예시)"
// ServerDebugCommands.init() 에서 호출
MyDomainTrace.sink = { player, text ->
    if (player.uuid !in muted && player.hasPermissions(2)) {
        player.sendSystemMessage(Component.literal("§7[trace] $text"))
    }
}
```

운영 서버에는 `pichuhouse_debug` 가 설치되지 않으므로 `sink` 가 항상 `null` 로 유지되어 람다 문자열 조합조차 실행되지 않습니다.

---

## 단위 테스트 (Kotest — `src/test/`)

`src/test` 는 `common` · `client` · `server` 를 모두 볼 수 있고 Minecraft·LDLib 의존성이 클래스패스에 연결돼 있어, **게임을 부팅하지 않고 순수 JVM 에서 몇 초 만에** 다음 항목들을 검증할 수 있습니다.

- **공통 / 서버**: Codec 직렬화·역직렬화 왕복, `src/common` 순수 도메인 공식(경험치 곡선·적합도·스타팅 풀 등), 서버 수치 보정·업적·뽑기 배너 상태 전이, `ScheduleRule` 시각 계산, `PichuEvent` 구독·해제, `WeightedRandom` 분포
- **클라이언트 UI (`ViewModel` · `Observable` · `Motion`)**: `Minecraft` 의존을 `Sources` 로 분리한 `ViewModel` 의 상태 전이·필터링·이벤트 발행, `ValueAnimator` / `Tween` / `Progress` 보간, `RelativePaths` 경로 해석

```powershell
.\gradlew.bat test
```

```kotlin title="src/test/kotlin/.../ExampleViewModelTest.kt (예시)"
class ExampleViewModelTest : FunSpec({
    test("항목을 선택하면 읽음 상태로 바뀌고 선택 ID 가 갱신된다") {
        val offlineModel = OfflineExampleModel(listOf(ExampleEntry(id = "a", read = false)))
        val vm = ExampleViewModel(
            model = offlineModel,
            sources = ExampleViewModel.Sources(playerName = { "Tester" }),
        )

        vm.select("a")

        vm.state.value.selectedId shouldBe "a"
        offlineModel.entries.value.first().read shouldBe true
        vm.close()
    }
})
```

---

## 서버 통합 테스트 (NeoForge GameTest)

실제 월드·엔티티·배틀·이벤트 버스가 돌아가는 인게임 서버에서 검증해야 하는 시나리오는 `src/debug/kotlin/org/cupelt/pichuhouse/server/debug/gametest/` 에 작성합니다(구조물 리소스는 `src/debug/resources/data/pichuhouse_server/structure/`).

```powershell
.\gradlew.bat runGameTestServer
```

`@GameTestHolder(PichuhouseServer.MOD_ID)` 로 등록된 모든 GameTest 가 `run-gametest/` 환경에서 자동 실행된 뒤 성공/실패 결과와 함께 종료됩니다.

---
sidebar_position: 2
title: 네트워크 (LDLib2 RPC)
description: "src/common 패킷 상수·페이로드 정의, PichuhousePayloads 등록, 서버(RPCSender)·클라이언트(Model) @RPCPacket 핸들러"
---

# 네트워크 — LDLib2 RPC

클라이언트 ↔ 서버 간 커스텀 통신은 **전부 LDLib2 RPC** 를 사용합니다. NeoForge 의 `RegisterPayloadHandlersEvent` 는 직접 쓰지 않습니다(유일한 예외는 Velocity 프록시와 대화하는 `bungeecord:main` 플러그인 채널입니다).

## 소스셋별 배치 규칙

| 구성 요소 | 위치 | 이유 |
|---|---|---|
| 패킷 이름 상수 (`*Packets`) | `src/common/.../network/` | `client` 와 `server` 양쪽에서 같은 문자열 상수를 참조 |
| 커스텀 페이로드 데이터 클래스 & `*Payload.register()` | `src/common/.../network/` | 양쪽에서 동일한 `CODEC` + `STREAM_CODEC` 직렬화 필요 |
| Accessor 일괄 초기화 (`PichuhousePayloads`) | `src/common/.../network/PichuhousePayloads.kt` | 공통 진입점 `Pichuhouse.init` 이 클라이언트·서버 양쪽에서 1회 호출 |
| 클라이언트 수신 핸들러 (`S2C`) | `src/client/.../` (주로 도메인 `ClientXxx` Model) | 수신 후 메인 스레드에서 `MutableObservableValue` / `EventSource` 갱신 |
| 서버 수신 핸들러 (`C2S`) | `src/server/.../` | `RPCSender` 로 플레이어 획득·검증 후 서버 로직 수행 |

---

## 1. 패킷 이름 상수 정의 (`src/common`)

패킷 이름은 `snake_case` 문자열 상수로 선언하고, 주석에 방향(`S2C` / `C2S`)과 인자 목록을 반드시 명시합니다.

```kotlin title="src/common/.../features/example/network/ExamplePackets.kt (예시)"
object ExamplePackets {
    /** C2S: 항목 구매 요청 — (itemId: String, quantity: Int) */
    const val BUY_ITEM = "example_buy_item"

    /** S2C: 처리 결과 응답 — (result: ExampleResult) */
    const val BUY_RESULT = "example_buy_result"
}
```

## 2. 커스텀 페이로드 등록 (`src/common` — `PichuhousePayloads`)

원시 타입(`Int`, `Long`, `Float`, `Double`, `Boolean`, `String` 등) 외의 커스텀 `data class` / `enum` 을 RPC 인자로 넘기려면 **`CODEC` 과 `STREAM_CODEC` 을 정의하고 `CustomDirectAccessor` 로 등록**해야 합니다.

```kotlin title="src/common/.../features/example/network/ExamplePayload.kt (예시)"
data class ExampleResult(
    val success: Boolean,
    val message: Component,
) {
    companion object {
        val CODEC: Codec<ExampleResult> = RecordCodecBuilder.create { inst ->
            inst.group(
                Codec.BOOL.fieldOf("success").forGetter(ExampleResult::success),
                ComponentSerialization.CODEC.fieldOf("message").forGetter(ExampleResult::message),
            ).apply(inst, ::ExampleResult)
        }

        val STREAM_CODEC: StreamCodec<RegistryFriendlyByteBuf, ExampleResult> = StreamCodec.composite(
            ByteBufCodecs.BOOL, ExampleResult::success,
            ComponentSerialization.STREAM_CODEC, ExampleResult::message,
            ::ExampleResult,
        )
    }
}

object ExamplePayload {
    fun register() {
        AccessorRegistries.registerAccessor(
            CustomDirectAccessor.builder(ExampleResult::class.java)
                .codec(ExampleResult.CODEC)
                .streamCodec(ExampleResult.STREAM_CODEC)
                .build()
        )
    }
}
```

작성한 `register()` 는 **`src/common/.../network/PichuhousePayloads.kt`** 에 추가합니다(`Pichuhouse` 공통 모드 생성자에서 자동 실행되어 클라이언트·서버 양쪽에 동일하게 등록됩니다).

```kotlin title="src/common/.../network/PichuhousePayloads.kt"
object PichuhousePayloads {
    fun register() {
        // ...
        ExamplePayload.register() // ← 추가
    }
}
```

## 3. 송신 API (`RPCPacketDistributor`)

보내는 쪽 인자의 **개수·순서·타입**이 받는 쪽 `@RPCPacket` 메서드의 파라미터(서버 핸들러의 `RPCSender` 제외)와 정확히 일치해야 합니다.

| 방향 | 호출 메서드 |
|---|---|
| 클라이언트 → 서버 (`C2S`) | `RPCPacketDistributor.rpcToServer(PACKET_NAME, arg1, arg2, ...)` |
| 서버 → 특정 플레이어 (`S2C`) | `RPCPacketDistributor.rpcToPlayer(serverPlayer, PACKET_NAME, arg1, ...)` |
| 서버 → 청크 추적 플레이어들 (`S2C`) | `RPCPacketDistributor.rpcToTracking(level, chunkPos, PACKET_NAME, arg1, ...)` |
| 서버 → 접속 중인 전원 (`S2C`) | `RPCPacketDistributor.rpcToAll(PACKET_NAME, arg1, ...)` |

## 4. 수신 핸들러 (`@RPCPacket`)

LDLib2 가 `@RPCPacket` 어노테이션을 자동 스캔해 등록하므로 별도 핸들러 등록 코드는 필요 없습니다. 반드시 Kotlin `object` 안에 **`@JvmStatic` 메서드**로 선언합니다.

### 서버 수신 핸들러 (`src/server` — `C2S` 수신)

첫 번째 파라미터로 `RPCSender` 를 선언하고 `sender.asPlayer()` 로 패킷을 보낸 `ServerPlayer` 를 얻습니다.

```kotlin title="src/server/.../features/example/network/ExampleServerNetwork.kt (예시)"
import com.lowdragmc.lowdraglib2.networking.rpc.RPCPacket
import com.lowdragmc.lowdraglib2.syncdata.rpc.RPCSender

object ExampleServerNetwork {
    @JvmStatic
    @RPCPacket(ExamplePackets.BUY_ITEM)
    fun onBuyItem(sender: RPCSender, itemId: String, quantity: Int) {
        val player = sender.asPlayer() ?: return
        if (quantity !in 1..64) return // 클라이언트 입력값 검증 필수

        player.server.execute {
            if (player.hasDisconnected()) return@execute
            // 월드·플레이어 접근 또는 Database.async { ... }.thenOnServer(player.server) { ... }
        }
    }
}
```

### 클라이언트 수신 핸들러 (`src/client` — `S2C` 수신)

클라이언트에서는 주로 MVVM 의 **Model 객체(`ClientXxx`)** 가 `@RPCPacket` 을 받아 클라이언트 메인 스레드에서 `MutableObservableValue` 나 `EventSource` 를 갱신합니다([화면 만들기 (MVVM)](../client/ui/screen.md#1-model-clientxxx--오프라인-대체-구현) 참고).

```kotlin title="src/client/.../features/example/ClientExample.kt (예시)"
object ClientExample {
    val results = EventSource<ExampleResult>()

    @JvmStatic
    @RPCPacket(ExamplePackets.BUY_RESULT)
    fun onBuyResult(result: ExampleResult) {
        val mc = Minecraft.getInstance()
        if (mc.isSameThread) results.emit(result) else mc.execute { results.emit(result) }
    }
}
```

:::danger[서버 핸들러 보안 원칙]
C2S 패킷으로 넘어오는 가격, 수량, 대상 UUID, 슬롯 번호는 언제든 변조될 수 있습니다. 가격과 보상은 서버 데이터에서 직접 조회하고, 포켓몬·아이템 소유권(`PlayerPokemon.find` 등)과 범위를 서버에서 다시 검증하며, 재화 차감은 [조건부 UPDATE](../server/database.md#동시성-패턴) 로 처리하세요.
:::

## 서버 간(Region 간) 통신

게임 서버끼리는 LDLib2 RPC 를 쓰지 않고 **Redis Pub/Sub (`RedisChannel`)** 을 사용합니다 → [Redis](../server/redis.md)

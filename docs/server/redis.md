---
sidebar_position: 5
title: Redis
description: "Redis.async, 키 규칙, Pub/Sub(RedisChannel), 주기 작업(repeat), 전체 서버 접속자(PlayerPresence) 유틸리티"
---

# Redis (`core/redis`)

Velocity 프록시 뒤에 여러 서버(`region`)가 떠 있을 때, 서버 간 실시간 상태 공유와 브로드캐스트 메시징을 `Redis` (`src/server/.../core/redis/Redis.kt`, Jedis 기반)로 처리합니다.

## MariaDB 와 역할 구분 및 폴백 원칙

| MariaDB (`Database`) | Redis (`Redis`) |
|---|---|
| 잃으면 안 되는 기준 영구 데이터 (재화, 원장, 퀘스트 본체, 업적, 뽑기, 스케줄 기록) | 유실돼도 복구 가능한 휘발성 상태 (접속 위치, 서버 이동 예약, 집계 캐시) |
| 단일 진실 원천(SSOT) | 다른 서버 캐시에 변경 사실을 알리는 실시간 Pub/Sub 알림 |

:::important[Redis 비활성화 폴백 규칙]
기본 설정은 `[redis] enabled = false` 입니다. 꺼져 있거나 연결에 실패하면 `Redis.isConnected == false` 상태가 되며 서버는 정상 부팅됩니다. Redis 를 사용하는 모든 기능은 미연결 시 **현재 서버 내부에서만 동작하도록 자연스럽게 폴백**해야 합니다.
:::

## 코어 API (`Redis`)

### 1. 비동기 명령 (`Redis.async`)

`Database.async` 와 동일한 스레드 모델을 따릅니다. 블록은 Redis 워커 스레드(`pichuhouse-redis-N`)에서 풀의 `Jedis` 연결 1개를 receiver 로 받아 실행되며, 게임 객체를 다루는 후처리는 `thenOnServer` 로 받습니다.

```kotlin
val key = Redis.key("temp_token", playerUuid)

Redis.async {
    setex(key, 60L, tokenValue) // this: Jedis
    get(key)
}.thenOnServer(server) { value ->
    // 서버 메인 스레드
}
```

- 미연결 상태(`!Redis.isConnected`)에서 `Redis.async` 를 부르면 `IllegalStateException("Redis is not connected")` 로 실패한 future 를 반환합니다.

### 2. 키 네임스페이스 (`Redis.key`)

모든 키는 문자열을 직접 이어 붙이지 않고 반드시 `Redis.key(...)` 로 생성합니다. 설정의 `keyPrefix`(기본 `"pichuhouse"`)가 자동으로 앞에 붙어 다른 환경·서비스와 같은 Redis 인스턴스를 안전하게 공유할 수 있습니다.

```kotlin
Redis.key("presence", "online", region) // → "pichuhouse:presence:online:<region>"
```

### 3. 서버 간 Pub/Sub (`RedisChannel` · `publish` · `subscribe`)

Gson 으로 직렬화되는 데이터 클래스를 페이로드로 삼아 모든 서버에 브로드캐스트합니다.

```kotlin title="RedisChannel 정의 · 구독 · 발행 (예시)"
// 1. 채널 선언 (Gson 직렬화 가능한 타입만 사용 — UUID·시각은 String·Long 권장)
data class NoticePayload(val sender: String = "", val text: String = "")
val NOTICE_CHANNEL = RedisChannel("notice", NoticePayload::class.java)

// 2. 구독 등록: ServerFeature.init() 에서 1회 호출 (Redis 연결 전 등록 가능, 재연결 시에도 유지됨)
Redis.subscribe(NOTICE_CHANNEL) { msg: RedisMessage<NoticePayload> ->
    // 자동으로 서버 메인 스레드에서 실행됨
    if (msg.fromSelf) return@subscribe // 자기 서버가 보낸 메시지 걸러내기
    server.playerList.broadcastSystemMessage(
        Component.literal("[${msg.from}] ${msg.data.sender}: ${msg.data.text}"),
        false,
    )
}

// 3. 발행: 모든 서버(발행 서버 자신 포함)로 전송. 미연결 시 조용히 무시됨
Redis.publish(NOTICE_CHANNEL, NoticePayload(player.gameProfile.name, text))
```

| 특성 | 상세 동작 |
|---|---|
| 실제 채널명 | `<keyPrefix>:ch:<name>` (구독 전용 데몬 스레드가 `<keyPrefix>:ch:*` 패턴을 단일 연결로 수신해 분배) |
| `msg.from` / `msg.fromSelf` | 발행 서버의 `VelocityServerAPI.region` 문자열 및 현재 서버와 같은지 여부(`Boolean`) — **서버마다 `[server] region` 이 고유해야 `fromSelf` 가 정확히 동작**합니다 |
| 실행 스레드와 예외 격리 | 핸들러는 `server.execute` 를 통해 **서버 메인 스레드**에서 호출되며, 핸들러 하나가 예외를 던져도 로그만 남기고 다른 핸들러는 정상 실행됩니다 |
| 자동 재연결 | 네트워크 순단으로 구독 연결이 끊기면 3초 간격으로 자동 재연결합니다(단, 끊긴 동안 발행된 Pub/Sub 메시지는 유실됩니다) |

### 4. 주기 작업 (`Redis.repeat`)

```kotlin
Redis.repeat(periodSeconds = 10L) {
    // this: Jedis (Redis 타이머 스레드, 최초 즉시 1회 실행 후 주기 반복)
    setex(Redis.key("heartbeat", region), 30L, "1")
}
```

- 예외가 발생해도 경고 로그만 남기고 다음 주기에 계속 실행되며, `Redis.close()` 시 자동 종료됩니다.

---

## 전체 서버 접속자 유틸리티 (`PlayerPresence`)

`src/server/.../core/player/presence/PlayerPresence.kt` (`ServerFeature`)는 `PLAYER_LOGIN` / `PLAYER_LOGOUT` 이벤트와 연동되어 모든 활성 서버(`region`)에 걸친 실시간 접속자 조회, 명령어 탭 자동완성, 접속/퇴장 브로드캐스트 알림을 제공합니다.

### 동작 원리

- 각 서버는 10초마다 `presence:alive:<region>` 키(TTL 30초)를 갱신합니다. 특정 서버가 비정상 종료(크래시)하더라도 30초 뒤 하트비트가 만료되면 해당 서버의 잔류 접속자 목록은 조회에서 자동 제외됩니다.
- Velocity 서버 이동 시 새 서버 접속이 이전 서버 퇴장보다 먼저 처리되어 잠시 두 서버에 동시에 등록될 수 있으며, `find(name)` 는 이를 고려해 현재 서버가 아닌 쪽을 우선 반환합니다.

### 공개 API 레퍼런스

| 멤버 | 시그니처 / 반환 | 용도 및 스레드 규칙 |
|---|---|---|
| `PlayerPresence.all()` | `CompletableFuture<List<Entry>>`<br/>`Entry(uuid: UUID, name: String, region: String)` | 하트비트가 살아 있는 모든 서버의 접속자 전체 조회 (Redis 스레드 완료 → `thenOnServer` 로 수신) |
| `PlayerPresence.find(name)` | `CompletableFuture<Entry?>` | 닉네임(대소문자 무시)으로 접속 중인 플레이어와 소속 `region` 검색 (Redis 스레드 완료 → `thenOnServer` 로 수신) |
| `PlayerPresence.onlineNames(server)` | `List<String>` | **명령어 탭 자동완성 전용 동기 API**. 로컬 접속자 + 3초 캐시된 타 서버 접속자 이름을 합쳐 즉시 반환하며, 캐시 만료 시 백그라운드에서 비동기 갱신합니다 (Redis 미연결 시 로컬 접속자만 반환) |
| `PlayerPresence.EVENTS` | `RedisChannel<Event>`<br/>`Event(kind: Kind, uuid: String, name: String, region: String)` (`Kind.JOIN` / `LEAVE`) | 전체 서버 접속·퇴장 실시간 구독 채널. 서버 이동 시에는 이전 서버 `LEAVE` 와 도착 서버 `JOIN` 이 연달아 오므로 "완전 퇴장" 판정이 필요하면 잠시 뒤 `find` 로 재확인합니다 |

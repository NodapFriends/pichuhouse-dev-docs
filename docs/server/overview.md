---
sidebar_position: 1
title: 서버 모듈 개요
description: "src/server 소스셋(pichuhouse_server), ServerFeature 생명주기, 설정 파일, 저장소·영속화 패턴 및 스레드 규칙"
---

# 서버 모듈 개요 (`src/server`)

| 항목 | 값 |
|---|---|
| 모드 ID / 산출물 | `pichuhouse_server` (`serverJar` → `PichuhouseServer-*.jar`, **비공개 · 서버 전용**) |
| 소스 위치 / 패키지 | `src/server/kotlin/org/cupelt/pichuhouse/server/` |
| 소스셋 참조 범위 | `src/common` 만 참조 가능 (`src/client` 참조 불가), `neoforge.mods.toml` 에 `pichuhouse` 필수 의존(`AFTER`) 선언 |
| 번들(`serverJarJar`) | `build.gradle` 의 `serverBundledLibraries` (HikariCP, MariaDB JDBC, Jedis, `commons-pool2` 등) |

## 코어 & 유틸리티 패키지 지도

| 패키지 | 역할 | 상세 문서 |
|---|---|---|
| `core/ServerFeature.kt` · `ServerFeatures.kt` | 도메인별 초기화·시작·종료 생명주기 단위 및 부트스트랩 순서 관리 | [아래 참고](#기능-부트스트랩-serverfeature--serverfeatures) |
| `core/db/` | HikariCP 풀, `Database.async`, `DbScope`, `Tables.register`, 마이그레이션 헬퍼 | [DB](./database.md) |
| `core/player/` | 플레이어 캐시(`NodapPlayers`), 재화·원장(`economy/`), 닉네임#태그(`nametag/`), 전체 접속자(`presence/PlayerPresence`) | [PlayerData](./player-data.md) · [Redis](./redis.md#전체-서버-접속자-유틸리티-playerpresence) |
| `core/quest/` | 개인·공동·전역 퀘스트 엔진 및 멀티서버 동기화 (`RepeatQuestCycle` 포함) | [Quest](./quest.md) |
| `core/redis/` | `Redis.async`, 키 네임스페이스, Pub/Sub 채널(`RedisChannel`), 주기 작업 | [Redis](./redis.md) |
| `core/commands/` | 명령어 인터페이스(`INodapCommand`) 및 `CommandRegister.register` | [서버 API · 이벤트 · 명령어](./api-and-events.md#4-명령어-등록-유틸리티-commandregister--inodapcommand) |
| `utils/` | 틱 스케줄러(`ServerScheduler`), 벽시계 전역 스케줄러(`GlobalScheduler`), 가중치 추첨(`WeightedRandom`) | [스케줄러 & 서버 유틸](./scheduler-and-utils.md) |
| `api/` | 글로벌 토스트(`ToastAPI`), 프록시 연동·서버 전환(`VelocityServerAPI`) | [서버 API · 이벤트 · 명령어](./api-and-events.md) |
| `events/` | 내부 이벤트 버스(`PichuEvent<T>`), 코어 이벤트(`PichuhouseEvents`), 배틀 턴 이벤트(`BattleTurnEvents`) | [서버 API · 이벤트 · 명령어](./api-and-events.md#3-이벤트-버스-events--battleturnevents) |
| `cutscene/` | 서버 측 컷씬 세션·퍼펫 관리(`CutsceneManager`) | [컷씬 시스템](../client/cutscene.md) |

---

## 기능 부트스트랩 (`ServerFeature` & `ServerFeatures`)

서버 기능의 초기화와 서버 시작·종료 처리는 도메인마다 `ServerFeature` 를 구현하고 **`ServerFeatures.ALL` 리스트 한 곳**에서 실행 순서를 관리합니다.

- `init()`: 모드 생성자에서 1회 호출 — DB 테이블 등록(`Tables.register`), 명령어 등록(`CommandRegister.register`), 서버 전용 `DeferredRegister`(`MOD_BUS`), 이벤트·스케줄러·Redis 채널 구독
- `onServerStart(server)`: `ServerAboutToStartEvent` 에서 **DB·Redis 연결 직후 `ALL` 정방향 순서대로** 호출 — 초기 캐시 적재, 외부 JSON 카탈로그 로드, 하트비트·스케줄러 시작 (싱글플레이는 월드를 열 때마다 호출, 개별 기능 예외 격리)
- `onServerStop()`: `ServerStoppedEvent` 에서 **DB·Redis 연결 종료 직전 `ALL` 역순(`asReversed`)으로** 호출 — 미저장 상태 flush 및 메모리 캐시 초기화 (나중에 켜진 상위 기능이 먼저 저장·정리한 뒤 코어 인프라가 닫힘)

```kotlin title="새 서버 도메인 작성 및 등록 패턴 (예시)"
object MyDomainService : ServerFeature {
    override fun init() {
        Tables.register(MyDomainTable)
        CommandRegister.register(MyDomainCommand)
        PichuhouseEvents.PLAYER_DATA_LOADED += ::onPlayerReady
    }

    override fun onServerStart(server: MinecraftServer) {
        // 선택: DB·Redis 연결 완료 후 초기 캐시/설정 로드
    }

    override fun onServerStop() {
        // 선택: DB·Redis 종료 전 마지막 저장 및 메모리 캐시 비우기 (싱글 월드 재진입 오염 방지)
    }

    private fun onPlayerReady(player: ServerPlayer) { /* ... */ }
}
```

- 별도 서비스 객체 없이 명령어만 있는 작은 기능은 `ServerFeature { CommandRegister.register(MyCommand) }` 형태로 바로 넣을 수 있습니다.
- **순서가 중요한 경우**: 동일한 이벤트를 구독하는 도메인 사이에서 선행 작업이 필요하면(예: `NodapPlayers` → `QuestManager` → `DailyQuestManager`) `ServerFeatures.ALL` 에서 선행 도메인 뒤에 배치합니다.

---

## 설정 파일 (`pichuhouse_server-common.toml`)

NeoForge COMMON 설정 파일 **`config/pichuhouse_server-common.toml`** 하나를 사용합니다(`core/db/DatabaseConfig.kt`). 개발 서버(`runServer`)에서는 `run/server/config/pichuhouse_server-common.toml` 에 생성됩니다.

```toml title="config/pichuhouse_server-common.toml"
[database]
host = "localhost"
port = 3306
database = "pichuhouse"
username = "pichuhouse"
password = ""
poolSize = 10          # 커넥션 풀 크기 (= DB 작업 스레드 수, 1..64)

[server]
region = ""            # velocity.toml [servers] 에 등록된 이 서버 이름. 비우면 테스트용 "local"
mainRegion = ""        # GlobalScheduler 가 실행될 메인 서버의 region (모든 서버에 동일하게 설정, 비우면 "local" 만 메인)
timezone = "Asia/Seoul" # GlobalScheduler 기준 시간대 (ZoneId)

[redis]
enabled = false        # 끄면 멀티서버 기능은 현재 서버 내부에서만 동작
host = "localhost"
port = 6379
password = ""          # 비우면 인증 없이 접속
database = 0           # 0..15
keyPrefix = "pichuhouse"
poolSize = 8           # Redis 작업 스레드 수 (Pub/Sub 구독 전용 연결 1개는 별도)
```

---

## 서버 · 플레이어 생명주기

```mermaid
flowchart TD
  I["1. 모드 init (PichuhouseServer)<br/>DatabaseConfig 등록 · FORGE_BUS 리스너 연결<br/>ServerFeatures.initAll() (테이블 · 명령어 · 이벤트 구독 일괄 등록)"]
  D["2. FMLDedicatedServerSetupEvent (전용 서버 전용)<br/>VelocityServerAPI.init() · CommonShopData.init()"]
  S["3. ServerAboutToStartEvent<br/>VelocityServerAPI.resolveRegion() → Database.connect() → Redis.connect()<br/>→ ServerFeatures.startAll(server) (목록 정방향 onServerStart)"]
  L["4. PlayerLoggedInEvent<br/>PichuhouseEvents.PLAYER_LOGIN 발행<br/>→ NodapPlayers 비동기 로드 완료 시 PichuhouseEvents.PLAYER_DATA_LOADED 발행"]
  O["5. PlayerLoggedOutEvent<br/>PichuhouseEvents.PLAYER_LOGOUT 발행<br/>→ NodapPlayers 캐시 제거 직전 PichuhouseEvents.PLAYER_DATA_UNLOAD 발행"]
  X["6. ServerStoppedEvent<br/>ServerFeatures.stopAll() (목록 역순 onServerStop — 마지막 저장 · 캐시 clear)<br/>→ Redis.close() → Database.close()"]

  I --> D --> S --> L --> O --> X
```

| 작업 종류 | 연결할 곳 |
|---|---|
| 테이블·명령어 등록, 서버 전용 `DeferredRegister`(`MOD_BUS`), Cobblemon·`BattleTurnEvents`·`GlobalScheduler`·`Redis.subscribe`·`QuestType` 등록 | `ServerFeature.init()` (`ServerFeatures.ALL` — 통합 서버에서도 동작) |
| DB/Redis 유무와 무관한 플레이어 접속·퇴장 처리 (또는 `!Database.isConnected` 시 인메모리 폴백 초기화) | `PichuhouseEvents.PLAYER_LOGIN` / `PLAYER_LOGOUT` 구독 |
| 접속 플레이어의 DB 캐시(`NodapPlayers[player]`)가 준비된 직후 처리 | `PichuhouseEvents.PLAYER_DATA_LOADED` 구독 |
| 퇴장 플레이어의 캐시가 지워지기 직전(`NodapPlayers[player]` 아직 조회 가능) 지연 저장·정리 | `PichuhouseEvents.PLAYER_DATA_UNLOAD` 구독 |

## 저장소 및 영속화 패턴 선택 기준

### 1. 데이터 성격별 저장소 선택

| 저장소 | 적합한 데이터 | 비고 |
|---|---|---|
| **MariaDB (`Database`)** | 월드·서버와 무관하게 보존해야 하는 플레이어·재화·원장·퀘스트·업적·뽑기·진행도·스케줄 기록 | 단일 진실 원천(SSOT), 멀티서버 공유 |
| **Redis (`Redis`)** | 멀티서버 실시간 상태(접속 현황, 서버 간 TP 예약) 및 캐시 무효화 Pub/Sub | 비활성화 시 단일 서버 폴백 필수 |
| **NeoForge `AttachmentType`** | 특정 월드·청크 생명주기와 함께 저장·언로드되는 서버 전용 블록/청크 메타데이터(예: 플레이어 설치 블록 추적) | `PichuhouseServer.MOD_ID` 로 `DeferredRegister` 를 만들어 `ServerFeature.init()` 에서 `MOD_BUS` 에 등록하고, 값 변경 시 `chunk.setUnsaved(true)` 호출 |

### 2. 즉시 커밋 vs Dirty 배치 저장 · DB 미연결 폴백

- **즉시 트랜잭션 커밋**: 재화 증감·원장 기록·보상 수령·뽑기 결과 확정처럼 유실이나 중복이 절대 허용되지 않는 작업은 발생 즉시 `Database.async { transaction { ... } }` 로 DB 에 먼저 반영합니다.
- **Dirty 플래그 + 주기 배치(Tick Flush)**: 채굴·수확·경험치·업적 카운트처럼 초당 여러 번 바뀌는 누적 상태는 매 이벤트마다 쿼리나 패킷을 보내지 않고, 메인 스레드에서 대기 맵/집합에 모았다가 `ServerTickEvent.Post` 주기로 비동기 저장·동기화하고 `PLAYER_DATA_UNLOAD` 와 `onServerStop()` 에서 남은 변경분을 즉시 저장합니다.
- **DB 미연결(로컬 싱글 개발) 폴백**: DB 가 꺼져 있으면 `NodapPlayers` 가 `PLAYER_DATA_LOADED` 를 발행하지 않습니다. 로컬 싱글에서도 동작을 확인해야 하는 도메인은 `PLAYER_DATA_LOADED` 외에 `PLAYER_LOGIN` 에서 `if (!Database.isConnected)` 분기로 빈 인메모리 상태를 만들어 두면 DB 없이도 테스트할 수 있습니다.

## 스레드 모델 요약

| 스레드 | 수행 작업 | 진입 / 복귀 API |
|---|---|---|
| 서버 메인 스레드 | 월드·엔티티·인벤토리·명령어·`PichuhouseEvents` 콜백 | `server.execute { }` / `thenOnServer(server) { }` |
| DB 스레드 (`pichuhouse-db-N`) | JDBC 쿼리 및 트랜잭션 (`DbScope`) | `Database.async { }` → `thenOnServer(server) { }` |
| Redis 스레드 (`pichuhouse-redis-N`) | Jedis 명령 | `Redis.async { }` → `thenOnServer(server) { }` |
| 스케줄러 스레드 | `GlobalScheduler` 1초 시각 점검, `Redis.repeat` 타이머 | 리스너 콜백은 자동으로 서버 메인 스레드에서 호출됨 |

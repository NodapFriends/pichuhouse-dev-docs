---
sidebar_position: 5
title: 트러블슈팅
description: "Gradle 빌드, 개발 런, MariaDB·Redis 연결, LDLib2 UI·셰이더·RPC 개발 중 자주 발생하는 문제와 해결 방법"
keywords: [troubleshooting, error, gradle, mariadb, redis, ldlib2, rpc, mixin]
---

# 트러블슈팅

개발 환경 구성, 런타임, DB·Redis·RPC·UI 작업 중 자주 마주치는 오류와 해결 방법입니다.

## 빌드 · 실행 환경

| 증상 / 오류 | 원인 | 해결 방법 |
|---|---|---|
| `ClassNotFoundException` (`jsvg`, `HikariCP`, `mariadb`, `jedis` 등) | 개발 런(`runClient`, `runServer`)은 `jarJar` / `serverJarJar` 번들을 풀지 않음 | 루트 `build.gradle` 의 `serverBundledLibraries` (또는 클라이언트 `additionalRuntimeClasspathConfiguration`)에 `transitive = false` 로 동일한 의존성 추가 → [빌드 & 실행](./build-and-run.md#개발-실행-및-테스트-태스크) |
| `jar` 빌드 시 `공개 jar 에 서버 코드가 들어갔습니다` 오류 | `org/cupelt/pichuhouse/server/` 경로의 파일이 `common` 또는 `client` 소스셋에 들어감 | 해당 파일을 `src/server/` 소스셋으로 이동 |
| 서버 접속 시 `owo` 핸드셰이크 채널 불일치로 연결 종료 | 개발 환경에서 `owo-lib` 핸드셰이크가 켜져 실서버와 불일치 | 실행 JVM 옵션에 `-Dowo.handshake.enabled=false` 확인 (`build.gradle` 기본 포함) |
| Modrinth 런에서 수정한 코드가 반영되지 않음 | `prepare*ModrinthRun` 은 jar 를 빌드하지만 프로필 `mods/` 로 자동 복사하지 않음 | `build/libs/` 의 최신 `Pichuhouse-*.jar` · `PichuhouseServer-*.jar` 를 프로필 `mods/` 에 복사 |
| `modrinth_instance_path 가 없습니다` 오류 | 개인 PC 전용 `local.properties` 미생성 | `local.properties.example` 을 `local.properties` 로 복사해 Modrinth 프로필 경로 입력 → [개발 환경](./setup.md#개인-pc-경로-localproperties) |
| Gradle 동기화/빌드 중 `OutOfMemoryError` | 루트 `gradle.properties` 기본 힙이 `-Xmx1G` | 추적 중인 루트 파일 대신 개인 `~/.gradle/gradle.properties` 에서 `org.gradle.jvmargs=-Xmx2G` 이상으로 상향 |
| Windows PowerShell 에서 `npm` 실행 정책 오류 (`PSSecurityException`) | PowerShell 스크립트 실행 정책이 `npm.ps1` 을 차단 | `npm` 대신 `npm.cmd` 사용 |

## 서버 (DB · Redis · 스케줄러 · RPC)

| 증상 / 오류 | 원인 | 해결 방법 |
|---|---|---|
| `IllegalStateException: Database is not connected` | MariaDB 미실행 또는 `pichuhouse_server-common.toml` 설정 오류 | 로컬 MariaDB 기동 및 `run/server/config/pichuhouse_server-common.toml` 의 `[database]` 확인 (`Database.isConnected` 로 사전 분기 가능) |
| 새 테이블이 서버 시작 시 생성되지 않음 | 테이블을 만들었지만 `Tables.register(...)` 를 호출하지 않거나 `ServerFeatures.ALL` 에 도메인을 넣지 않음 | 도메인 `ServerFeature.init()` 에서 `Tables.register(MyTable)` 호출 및 `ServerFeatures.ALL` 등록 확인 |
| 테이블 생성 시 외래 키 오류 (`errno 150`) | 기존 `pichuhouse_player_data(uuid)` 콜레이션과 신규 테이블 기본 콜레이션(`uca1400` 등) 불일치 | FK 테이블은 `DEFAULT CHARSET` 을 임의로 덮지 않거나 부모 컬럼과 동일한 문자셋·정렬로 맞춤 → [DB 스키마 관례](../server/database.md#스키마-작성-관례) |
| 접속 직후 `NodapPlayers[player]` 가 `null` | `PLAYER_LOGIN` 직후에는 비동기 DB 로드가 끝나지 않음 | `PLAYER_LOGIN` 대신 `PichuhouseEvents.PLAYER_DATA_LOADED` 를 구독 → [PlayerData](../server/player-data.md#접속--퇴장-이벤트-흐름-player_data_loaded--unload) |
| `Database.async` 결과 처리 중 월드/엔티티 동시성 크래시 | `thenApply`/`thenAccept` 는 DB 워커 스레드에서 실행됨 | 게임 객체를 만지는 후처리는 반드시 `.thenOnServer(server) { ... }` 사용 |
| `GlobalScheduler` 예약이 울리지 않음 | 현재 서버의 `[server] region` 이 `[server] mainRegion` 과 다름 | 메인 서버 1대의 `region` 을 모든 서버의 `mainRegion` 에 동일하게 설정 (로컬 테스트 시 둘 다 빈 값으로 두면 `"local"` 이 메인) |
| `RedisChannel` 메시지가 보낸 서버에서 중복 처리되거나 `fromSelf` 오판 | 여러 서버가 같은 `[server] region` 이름을 사용 중이거나 `msg.fromSelf` 를 거르지 않음 | 서버마다 고유한 `region` 설정 및 핸들러 첫 줄에 `if (msg.fromSelf) return@subscribe` 확인 |
| 서버 시작 로그에 `Unknown quest type '...' skipped` | DB 에서 퀘스트를 읽는 시점에 `QuestData` 서브클래스의 `companion object` 가 아직 초기화되지 않음 | 도메인 `ServerFeature.init()` 에서 `MyQuest.TYPE` 을 한 번 참조해 사전 등록 |
| C2S/S2C RPC 패킷이 도착하지 않거나 직렬화 오류 | 송신 인자 순서·타입이 `@RPCPacket` 시그니처와 불일치하거나, 커스텀 페이로드 Accessor 미등록 | `*Packets` 주석 시그니처 대조 및 `src/common/.../PichuhousePayloads.register()` 에 `XxxPayload.register()` 추가 확인 |

## 클라이언트 (UI · MVVM · LSS · 셰이더 · 뷰어)

| 증상 / 오류 | 원인 | 해결 방법 |
|---|---|---|
| 화면을 닫았는데도 `Model` 알림 콜백이 계속 불리거나 누수 발생 | `ViewModel` 구독에 `bindToLifecycle()` 을 빠뜨렸거나, `XMLScreenUI.onCreate` 에서 `closeWithScreen()` 을 붙이지 않음 | `ViewModel` 내부 구독은 `.bindToLifecycle()`, View 생성 시 `MyViewModel(...).closeWithScreen()` 적용 → [화면 만들기 (MVVM)](../client/ui/screen.md#4-view-xmlscreenui--closewithscreen) |
| 화면 열림 `transition` 애니메이션이 재생되지 않음 | XML 루트 요소에 처음부터 `opened` 클래스가 적혀 있어 초기 스타일 계산 시 상태 변화가 없음 | XML 에서 `opened` 를 제거하고 LSS `.frame` / `.frame.opened` 로만 정의 (`XMLScreenUI` 가 자동 부착) |
| `onCreate` 에서 `backgroundShader()` 가 `null` | 레이아웃 생성 직후에는 GL 셰이더가 아직 컴파일·준비되지 않음 | `bindBackgroundShaderAsync` / `bindBackgroundImageAsync` / `bindBackgroundTexture` 사용 → [스타일 · 셰이더](../client/ui/styling.md#1-shaderbackgroundskt--요소-배경-셰이더-분리-및-비동기-바인딩) |
| 오프스크린 텍스처(`OffscreenTexture`, `PokemonPortraitTarget`)가 상하 반전됨 | OpenGL `RenderTarget` 은 하단이 `v = 0` | `bindImage` / `bindBackgroundImageAsync` 에 `flipYUniform = "ImageFlipY", flipY = true` 지정 |
| `HUD` 접속 직후 첫 데이터가 화면에 반영되지 않음 | `ResourceHudLayer` 는 첫 렌더 프레임에 지연 빌드(`isBuilt == false`) | 첫 `onFrame()` 에서 `viewModel.attach()` 를 호출해 지연 반영 → [HUD 만들기](../client/ui/hud.md#기본-구조-viewmodel-연동) |
| LDLib2 버전 업그레이드 후 텍스트·프리뷰 오류 | `TextElementFitMixin` 의 내부 람다 시그니처 변경 또는 `VisualLayerMixin` 영향 | [LDLib 업그레이드 절차](../tools/ldlib-viewer.md#ldlib-업그레이드-절차) 순서대로 Mixin 및 `ldlibViewerCompatCheck` 점검 |

---
sidebar_position: 2
title: 빌드 & 실행
description: "3종 빌드 산출물 jar, 개발 실행 태스크, serverBundledLibraries 및 Modrinth 프로필 런"
---

# 빌드 & 실행

단일 루트 Gradle 프로젝트로 구성되어 있으며, 모든 명령은 저장소 루트에서 서브프로젝트 접두사 없이 실행합니다.

## 빌드 산출물 (3종 jar)

```powershell
.\gradlew.bat build
```

`build` (또는 `assemble`) 실행 시 `jar` 와 `serverJar` 가 함께 생성됩니다 (`debugJar` 는 필요 시 별도 실행 또는 Modrinth 런 준비 시 자동 빌드).

| 태스크 | 산출물 (`build/libs/`) | 모드 ID | 포함 소스셋 | 배포 및 설치 대상 |
|---|---|---|---|---|
| `jar` | `Pichuhouse-*.jar` | `pichuhouse` | `common` + `client` (`jsvg` 번들) | **공개 배포용** — 유저 클라이언트와 서버 **양쪽 모두** 설치 |
| `serverJar` | `PichuhouseServer-*.jar` | `pichuhouse_server` | `server` (`serverBundledLibraries` `serverJarJar` 번들) | **비공개 서버 전용** — 서버에만 설치 (**유저에게 배포 금지**) |
| `debugJar` | `Pichuhouse-*-debug.jar` | `pichuhouse_debug` | `debug` | **개발 전용** — 운영 환경 및 유저 배포 제외 |

:::danger[서버 코드 유출 방지 가드]
공개 `jar` 태스크에는 `org/cupelt/pichuhouse/server/**` 경로의 파일이 하나라도 포함되면 즉시 빌드를 실패시키는 검증이 걸려 있습니다. 비공개 서버 로직과 DB/인프라 코드는 반드시 `src/server` 소스셋에만 두세요.
:::

## 개발 실행 및 테스트 태스크

모든 개발 런은 로그 레벨 `DEBUG` 와 `owo.handshake.enabled=false`(프로덕션 서버 핸드셰이크 상태와 일치)가 기본 적용됩니다.

| 태스크 | 게임 디렉터리 | 로드되는 모드 / 용도 |
|---|---|---|
| `runClient` | `run/client/` | 공개 모드(`pichuhouse`) + 디버그(`pichuhouse_debug`) 만 로드 (`pichuhouse_server` 제외 — 실제 유저 클라이언트와 동일 조건) |
| `runServer` | `run/server/` | `pichuhouse` + `pichuhouse_server` + `pichuhouse_debug` + 서버 전용 런타임 모드(`serverRun`)로 전용 서버 실행 (`--nogui`) |
| `test` | – | `common` · `client`(`ViewModel` 등) · `server` 전체 Kotest 단위 테스트 실행 (게임 부팅 없이 Minecraft/LDLib 클래스 사용 가능) |
| `runGameTestServer` | `run-gametest/` | NeoForge GameTest 자동 실행 후 종료 |
| `runData` | `run/data/` | 데이터 생성기(`src/generated/resources/` 출력) |
| `runLdlibViewerClient` | `run-viewer/` | [LDLib Viewer](../tools/ldlib-viewer.md) 백그라운드 렌더 클라이언트 |
| `ldlibViewerCompatCheck` | – | 실행 중인 뷰어 에이전트로 LDLib 업그레이드 레이아웃 회귀 검사 |

```powershell
# 로컬 개발 서버 + 클라이언트 실행
.\gradlew.bat runServer
.\gradlew.bat runClient
```

:::note[개발 런과 `jarJar` 번들 라이브러리 관리]
개발 런은 빌드된 jar 가 아니라 클래스 디렉터리로 실행되므로 `jarJar` 가 자동으로 풀리지 않습니다.
- 클라이언트 번들(`jsvg`)과 서버 번들(`HikariCP`, `mariadb-java-client`, `waffle-jna`, `jedis`, `commons-pool2` 등)은 루트 `build.gradle` 의 **`serverBundledLibraries` 리스트**에서 `serverJarJar` 와 개발 서버 런(`additionalRuntimeClasspath`) 양쪽에 자동 등록됩니다.
- 서버 전용 외부 라이브러리를 새로 번들링할 때는 `serverBundledLibraries` 한 곳에만 추가하면 됩니다.
:::

## Modrinth 프로필 기반 실행

`local.properties` 에 `modrinth_instance_path` 및 `modrinth_server_mods_path` 를 설정한 뒤 실제 모드팩 환경으로 실행할 때 사용합니다. 모든 모드를 클래스패스가 아닌 프로필 `mods/` 폴더의 jar 로만 로드합니다.

| 태스크 | 게임 디렉터리 | 동작 |
|---|---|---|
| `runClientModrinth` | `modrinth_instance_path` | 지정한 Modrinth 클라이언트 프로필 폴더에서 직접 실행 |
| `runClientModrinth2` | `run/modrinth2/` | 멀티플레이 테스트용 두 번째 클라이언트(계정 `Dev2`). `mods/` 는 디렉터리 정션으로 연결하고 `config/` 는 실행 시 동기화 |
| `runServerModrinth` | `run/server/` | `run/server/mods` 를 `modrinth_server_mods_path` 로 디렉터리 정션 연결해 서버 실행 |

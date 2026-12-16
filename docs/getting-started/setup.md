---
sidebar_position: 1
title: 개발 환경
description: "JDK 21, IntelliJ, 저장소 클론, local.properties, 로컬 MariaDB/Redis 및 LDLib Viewer 준비"
---

# 개발 환경

## 필수 및 선택 도구

| 도구 | 요구 사항 / 용도 |
|---|---|
| JDK | **21** — Gradle toolchain 이 Java 21 을 사용합니다 (foojay resolver 자동 다운로드 지원) |
| IDE | IntelliJ IDEA (Kotlin 플러그인 포함) |
| Gradle | 저장소의 Gradle Wrapper(`gradlew.bat`) 사용 |
| MariaDB | 서버 영구 데이터(플레이어·재화·퀘스트·업적·뽑기·우편·마을 등) 개발·테스트 시 |
| Redis | 선택. 멀티서버 기능(접속 현황, 서버 간 TP, 캐시 동기화) 테스트 시 |
| Modrinth App | 선택. 실제 모드팩 프로필 환경(`runClientModrinth`, `runServerModrinth`)으로 실행할 때 |

## 저장소 클론 및 프로젝트 열기

```powershell
git clone https://github.com/NodapFriends/PichuHouse.git
cd PichuHouse
```

IntelliJ IDEA 에서 루트 폴더를 열면 단일 Gradle 프로젝트로 가져옵니다. 첫 Gradle Sync 시 Minecraft·NeoForge·의존 모드를 내려받으므로 시간이 걸릴 수 있습니다.

:::tip[Gradle 메모리 설정]
루트 `gradle.properties` 에 configuration cache, parallel, build cache 가 활성화돼 있으며 기본 힙은 `-Xmx1G` 입니다. 빌드가 느리거나 OOM 이 나면 추적 파일 대신 개인 `~/.gradle/gradle.properties` 에서 조정하세요.
:::

## 로컬 환경 설정

### 개인 PC 경로 (`local.properties`)

Modrinth 인스턴스 경로 등 개인 PC 마다 다른 값은 `gradle.properties` 에 적지 않고 **`local.properties`** (Git 추적 제외)에 둡니다. 루트의 `local.properties.example` 을 복사해 경로를 채우세요 (`-P` 인자나 `~/.gradle/gradle.properties` 로 지정해도 됩니다).

```properties title="local.properties"
# runClientModrinth / runClientModrinth2 / LDLib Viewer 가 쓰는 Modrinth 클라이언트 프로필 폴더
modrinth_instance_path=C:/Users/<you>/AppData/Roaming/ModrinthApp/profiles/<profile>

# runServerModrinth 가 run/server/mods 로 정션 연결할 Modrinth 서버 프로필의 mods 폴더
modrinth_server_mods_path=C:/Users/<you>/AppData/Roaming/ModrinthApp/profiles/<server-profile>/mods
```

이 파일이 없어도 일반 빌드와 기본 개발 런(`runClient`, `runServer`, `test`)은 정상 동작하며, Modrinth 연동 태스크 실행 시에만 안내 메시지와 함께 중단됩니다.

### 서버 설정 (`pichuhouse_server-common.toml`)

개발 서버(`runServer`)를 한 번 실행하면 **`run/server/config/pichuhouse_server-common.toml`** 파일이 생성됩니다. 로컬 MariaDB(및 필요 시 Redis) 접속 정보를 입력합니다 → [서버 설정 상세](../server/overview.md#설정-파일-pichuhouse_server-commontoml)

```powershell
# 예: Docker 로 로컬 개발용 MariaDB · Redis 실행
docker run -d --name pichu-db -e MARIADB_DATABASE=pichuhouse -e MARIADB_ROOT_PASSWORD=<로컬_비밀번호> -p 3306:3306 mariadb:11
docker run -d --name pichu-redis -p 6379:6379 redis:7
```

등록된 테이블과 스키마 마이그레이션은 서버 시작 시 자동 실행됩니다. DB 나 Redis 연결이 없어도 서버 자체는 부팅되며 해당 인프라에 의존하는 기능만 비활성화(또는 인메모리 폴백)됩니다.

## UI 미리보기 플러그인 (권장)

UI 레이아웃(`.xml`)과 스타일시트(`.lss`), `*.texture.nbt` 를 다루는 경우 [LDLib Viewer](../tools/ldlib-viewer.md) IntelliJ 플러그인을 빌드해 설치하면 재빌드 없이 실시간 렌더를 보며 작업할 수 있습니다.

```powershell
.\gradlew.bat -p tools/ldlib-viewer/ide buildPlugin
```

---
sidebar_position: 1
title: 전체 구조
description: "4 소스셋 · 3 모드 jar 격리 아키텍처, 멀티서버 인프라(Velocity · MariaDB · Redis), 역할 분담 원칙"
---

# 전체 구조

PichuHouse 는 단일 Gradle 프로젝트 안에 **4개의 격리된 소스셋(`common`, `client`, `server`, `debug`)** 을 두고, 배포 목적에 따라 **공개 모드(`pichuhouse`)** 와 **비공개 서버 모드(`pichuhouse_server`)** 를 분리해 빌드합니다.

| 모드 ID | 산출 태스크 | 포함 소스셋 | 설치 위치 및 공개 여부 |
|---|---|---|---|
| `pichuhouse` | `jar` | `src/common` + `src/client` | **공개 배포** — 유저 클라이언트 **+ 서버 양쪽 모두** 설치 |
| `pichuhouse_server` | `serverJar` | `src/server` | **비공개** — 서버에만 설치 (유저에게 배포하지 않음, `pichuhouse` 필수 의존) |
| `pichuhouse_debug` | `debugJar` | `src/debug` | **개발 전용** — 개발 환경에서만 사용 |

:::info[왜 `common` / `client` / `server` 로 나누고 두 개의 jar 로 빌드하나요?]
1. **서버 코드 비공개 보장**: DB 스키마·쿼리·보상 로직·Redis/인프라 처리(`src/server`)가 유저에게 배포되는 공개 모드 jar 에 들어가지 않도록 분리합니다 (`jar` 태스크가 `org/cupelt/pichuhouse/server/**` 혼입 시 빌드를 즉시 중단).
2. **컴파일 타임 사이드 격리**: `src/client` 와 `src/server` 는 서로의 클래스패스를 볼 수 없어, 서버 코드에서 실수로 클라이언트 전용 클래스(`Minecraft`, UI 등)를 참조해 전용 서버가 크래시하는 사고를 컴파일 단계에서 원천 차단합니다.
3. **공유 계약 단일화**: 패킷 이름(`*Packets`), 직렬화 페이로드(`PichuhousePayloads`), 공용 enum·순수 계산 공식(`WorkAptitudes`, `StartingRules` 등), 엔티티 레지스트리(`CutsceneEntities`)는 `src/common` 한 곳에만 정의해 클라이언트와 서버가 항상 동일한 계약을 공유합니다.
:::

## 멀티서버 인프라 구성도

```mermaid
flowchart TB
  subgraph Player["플레이어 PC"]
    C["pichuhouse (common + client)<br/>MVVM UI · HUD · 컷씬 · 렌더"]
  end

  subgraph Proxy["Velocity 프록시"]
    V[("bungeecord:main")]
  end

  subgraph Servers["게임 서버 (region 별)"]
    S1["pichuhouse_server (server)<br/>+ pichuhouse (common)<br/>(예: mainRegion)"]
    S2["pichuhouse_server (server)<br/>+ pichuhouse (common)<br/>(다른 region)"]
  end

  DB[("MariaDB<br/>HikariCP")]
  R[("Redis<br/>Jedis · Pub/Sub")]

  C <-- "게임 연결 / LDLib2 RPC" --> V
  V <--> S1
  V <--> S2
  S1 --> DB
  S2 --> DB
  S1 <--> R
  S2 <--> R
```

- **LDLib2 RPC**: 클라이언트 ↔ 서버 간 모든 커스텀 패킷 통신 → [네트워크 (LDLib2 RPC)](./networking.md)
- **MariaDB**: 플레이어·재화·원장·퀘스트·업적·뽑기·우편·마을·스케줄 등 잃으면 안 되는 기준 영구 데이터 → [DB](../server/database.md)
- **Redis**: 멀티서버 접속 현황(`PlayerPresence`), 캐시 무효화 알림, 서버 간 TP 예약 등 휘발성 실시간 데이터. 비활성화 시 단일 서버 모드로 폴백 → [Redis](../server/redis.md)
- **Velocity**: `bungeecord:main` 플러그인 메시지 채널로 서버 전환 및 `region` 일치 검증 → [서버 API · 이동](../server/api-and-events.md#2-서버-이동과-트랜지션-텔레포트)

## 기술 스택 역할

세부 의존성 버전은 루트 `gradle.properties` 와 `build.gradle` 에서 일원 관리합니다.

| 영역 | 기술 | 용도 |
|---|---|---|
| 플랫폼 | Minecraft 1.21.1 · NeoForge · Parchment | 모드 로더 및 파라미터 매핑 |
| 언어 | Kotlin (Kotlin for Forge) + Java (Mixin), JVM 21 | 본체 로직은 Kotlin, 바이트코드 주입만 Java Mixin |
| 게임 기반 | Cobblemon · Mega Showdown | 포켓몬 엔티티·파티·PC·배틀 시스템 연동 |
| UI / RPC | LDLib2 | XML + LSS UI 레이아웃, 스타일 엔진, `@RPCPacket` 네트워킹 |
| 연출 | Photon2 · GeckoLib | 파티클 VFX 및 본(Bone) 기반 3D 애니메이션 |
| 벡터 아이콘 | jsvg (`jar` 번들) | SVG 아이콘의 화면 픽셀 크기별 동적 래스터화 |
| 영구 저장소 | HikariCP + MariaDB JDBC (`serverJar` 번들) | 비동기 커넥션 풀 및 트랜잭션 처리 |
| 실시간 메시징 | Jedis + Apache Commons Pool 2 (`serverJar` 번들) | 멀티서버 키-값 공유 및 Pub/Sub 브로드캐스트 |
| 테스트 | Kotest (JUnit 5) · NeoForge GameTest | 순수 JVM 단위 테스트(`ViewModel`·서버 규칙) 및 인게임 통합 테스트 |

## 소스셋별 책임 분담 원칙

| `src/common` (양쪽 공유) | `src/client` (클라이언트) | `src/server` (서버) |
|---|---|---|
| `@Mod("pichuhouse")` 공통 진입점 (`Pichuhouse`) | `@Mod("pichuhouse", dist = [CLIENT])` (`PichuhouseClient`) | `@Mod("pichuhouse_server")` (`PichuhouseServer`, `ServerFeatures`) |
| 패킷 상수(`*Packets`), 페이로드(`CODEC` + `STREAM_CODEC`), `PichuhousePayloads` | 클라이언트 `Model`(`Client*`), `ViewModel`, `View`(`XMLScreenUI` · `ResourceHudLayer`) | 권한·소유권 검사, DB 영속화, 재화 증감·원장 기록, 스케줄·뽑기·업적 실행 |
| 공통 엔티티·정의 (`CutsceneEntities`, `CutsceneDefinitions`), 공용 enum·검증/계산 공식·포맷 유틸 | LSS/셰이더/모션/3D 씬/사운드/입력 및 `assets/pichuhouse/` 리소스 | 월드 엔티티 스폰, 서버 전용 `AttachmentType`, 세션 관리, 멀티서버 Redis 동기화 |

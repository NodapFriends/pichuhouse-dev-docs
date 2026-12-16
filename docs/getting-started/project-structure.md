---
sidebar_position: 3
title: 프로젝트 구조
description: "단일 프로젝트 4 소스셋(common, client, server, debug) 아키텍처와 패키지 배치 규칙"
---

# 프로젝트 구조

단일 Gradle 프로젝트 안에 **역할과 공개 범위별로 격리된 4개의 메인 소스셋(`common`, `client`, `server`, `debug`)** 과 단위 테스트 소스셋(`test`)을 둡니다.

```text
PichuHouse/
├─ build.gradle                 # 4 소스셋 · 3 jar(jar / serverJar / debugJar) · 개발/Modrinth run 구성
├─ settings.gradle              # 단일 프로젝트 (Pichuhouse)
├─ gradle.properties            # 플랫폼·라이브러리 버전 및 mod_id(pichuhouse) 관리
├─ local.properties.example     # 개인 PC 로컬 경로 템플릿 (local.properties 로 복사해 사용)
│
├─ src/
│  ├─ common/                   # [공개 · 양쪽 공통] mod: pichuhouse 공통부
│  │  ├─ kotlin/org/cupelt/pichuhouse/
│  │  │  ├─ Pichuhouse.kt       # @Mod("pichuhouse") 공통 진입점 (레지스트리 · 페이로드 등록)
│  │  │  ├─ network/            # PichuhousePayloads (양쪽 RPC 직렬화 Accessor 일괄 등록)
│  │  │  ├─ cutscene/           # 양쪽 공유 컷씬 정의, 퍼펫 엔티티(CutsceneEntities), 타임라인, 패킷
│  │  │  ├─ player/             # CurrencyType, CurrencyPackets, NameTagPackets
│  │  │  ├─ utils/              # StringFormatUtils (Number.amount / chance)
│  │  │  └─ features/<기능>/    # 양쪽이 공유하는 순수 도메인 규칙·공식·상수 및 network/(*Packets · *Payload)
│  │  └─ templates/META-INF/    # 공개 모드(pichuhouse) neoforge.mods.toml 템플릿
│  │
│  ├─ client/                   # [공개 · 클라이언트 전용] common 만 참조 가능 (server 참조 불가)
│  │  ├─ kotlin/org/cupelt/pichuhouse/
│  │  │  ├─ PichuhouseClient.kt # @Mod("pichuhouse", dist = [Dist.CLIENT]) 클라이언트 진입점
│  │  │  ├─ ui/                 # UI 프레임워크 (XMLScreenUI, mvvm/, lss/, shader/, motion/, animation/, scene/, svg/, portrait/, template/)
│  │  │  ├─ cutscene/           # 클라이언트 컷씬 재생, 본 카메라, FX, PhotonDsl
│  │  │  ├─ player/             # ClientPlayer, ClientCurrency, ClientNameTags
│  │  │  ├─ experimental/       # 실험적 렌더링 보조 기능 (HoldPresenter)
│  │  │  └─ features/<기능>/    # 기능별 Model(Client*), ViewModel, View(XMLScreenUI / ResourceHudLayer)
│  │  ├─ java/…/mixin/          # 클라이언트 및 LDLib 확장 Java Mixin
│  │  └─ resources/assets/pichuhouse/
│  │     ├─ ui/<화면>/          # <화면>.xml + <화면>.lss + texture/
│  │     ├─ lss/                # 공통 스타일시트
│  │     ├─ shaders/core/       # 커스텀 UI 코어 셰이더 (pichu_*)
│  │     ├─ font/               # 내장 폰트 (bmjua_ttf, notosanskr_*)
│  │     └─ geo/ animations/ fx/ textures/ lang/
│  │
│  ├─ server/                   # [비공개 · 서버 전용] mod: pichuhouse_server (common 만 참조 가능, client 참조 불가)
│  │  ├─ kotlin/org/cupelt/pichuhouse/server/
│  │  │  ├─ PichuhouseServer.kt # @Mod("pichuhouse_server") 서버 진입점
│  │  │  ├─ ServerFeatures.kt   # 서버 기능 생명주기 순서 목록 (init / startAll / stopAll)
│  │  │  ├─ core/               # ServerFeature, db/, redis/, commands/, player/, quest/
│  │  │  ├─ api/                # ToastAPI, velocity/VelocityServerAPI
│  │  │  ├─ utils/              # ServerScheduler, WeightedRandom, scheduler/GlobalScheduler
│  │  │  ├─ events/             # PichuEvent, PichuhouseEvents
│  │  │  ├─ cutscene/           # CutsceneManager (서버 컷씬 세션·퍼펫 관리)
│  │  │  ├─ ui/                 # CommonShopData, CommonShopTrade
│  │  │  └─ features/<기능>/    # 서버 도메인 로직, 명령어, 전용 테이블(db/), 서버 전용 AttachmentType
│  │  ├─ java/…/mixin/          # 서버 전용 Java Mixin (Cobblemon 배틀 Instruction 훅 등)
│  │  └─ templates/META-INF/    # 서버 모드(pichuhouse_server) neoforge.mods.toml 템플릿
│  │
│  ├─ debug/                    # [개발 전용 · 미배포] mod: pichuhouse_debug (common + client + server 모두 참조)
│  │  └─ kotlin/org/cupelt/pichuhouse/
│  │     ├─ debug/              # PichuhouseDebug, PichuhouseClientDebug, 오프라인 UI 프리뷰 명령어
│  │     └─ server/debug/       # PichuhouseServerDebug, 서버 디버그 명령어, gametest/
│  │
│  └─ test/                     # Kotest 단위 테스트 (common + client + server 모두 테스트 가능)
│
└─ tools/
   └─ ldlib-viewer/             # IntelliJ XML/LSS/texture.nbt 실시간 뷰어 플러그인 + 에이전트
```

## 소스셋 간 참조 규칙

```mermaid
flowchart BT
  Common["src/common<br/>(org.cupelt.pichuhouse)"]
  Client["src/client<br/>(org.cupelt.pichuhouse)"]
  Server["src/server<br/>(org.cupelt.pichuhouse.server)"]
  Debug["src/debug · src/test"]

  Client --> Common
  Server --> Common
  Debug --> Client
  Debug --> Server
  Debug --> Common
```

- **`client` ↔ `server` 는 컴파일 클래스패스가 완전히 분리**돼 있어 서로를 import 하면 컴파일 에러가 발생합니다 (`internal` 가시성은 `common` 에 대해서만 `associateWith` 로 공유).
- 양쪽에서 모두 알아야 하는 타입(RPC 패킷 상수, 네트워크 페이로드 데이터 클래스, 공용 enum, 서버·클라이언트가 같은 결과를 내야 하는 순수 계산 공식·검증 규칙, 공용 엔티티 레지스트리)은 반드시 **`src/common`** 에 둡니다.
- 반대로 서버 월드·청크에만 저장하면 되는 NeoForge `AttachmentType` 등 비공개 서버 전용 레지스트리는 `src/common` 에 노출하지 않고 **`src/server`** 안에서 `pichuhouse_server` 네임스페이스로 등록합니다.
- 리소스 네임스페이스는 공개 모드 ID 인 **`pichuhouse`** (`assets/pichuhouse/...`) 하나로 통일합니다.

## 로컬 실행 디렉터리

`run/client/`, `run/server/`, `run/data/`, `run/modrinth2/`, `run-viewer/`, `run-gametest/` 는 실행 시 자동 생성되는 게임 폴더이며 모두 `.gitignore` 대상입니다.

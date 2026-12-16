---
sidebar_position: 1
slug: /
title: 개발 가이드
description: "PichuHouse 모드 개발 아키텍처, 코어 프레임워크, 공용 유틸리티(Core Utils) 및 도메인 기능 레퍼런스"
---

# PichuHouse 개발 가이드

import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';

<div className="pichu-hero">
  <div className="pichu-hero__content">
    <div className="pichu-hero__badges">
      <span className="pichu-badge pichu-badge--yellow">⚡ NeoForge · Kotlin</span>
      <span className="pichu-badge pichu-badge--leaf">🌱 LDLib2 MVVM · Core Utils</span>
      <span className="pichu-badge pichu-badge--cheek">🏠 4 SourceSets · Multi-Server</span>
    </div>
    <div className="pichu-hero__subtitle">
      <a href="https://github.com/NodapFriends/PichuHouse" target="_blank" rel="noopener noreferrer">NodapFriends/PichuHouse</a> 모드를 개발할 때 사용하는 <strong>아키텍처, 코어 시스템, 공용 유틸리티(Core Utils) 및 도메인 기능</strong> 레퍼런스입니다.
    </div>
    <div className="pichu-hero__actions">
      <Link className="pichu-hero__btn pichu-hero__btn--primary" to="/getting-started/setup">개발 환경 시작하기 →</Link>
      <Link className="pichu-hero__btn pichu-hero__btn--secondary" to="/architecture/overview">전체 구조</Link>
      <Link className="pichu-hero__btn pichu-hero__btn--secondary" to="/server/overview">서버 코어</Link>
      <Link className="pichu-hero__btn pichu-hero__btn--secondary" to="/client/ui/screen">UI · 클라이언트</Link>
      <Link className="pichu-hero__btn pichu-hero__btn--secondary" to="/features">도메인 기능</Link>
    </div>
  </div>
  <div className="pichu-hero__mascot">
    <img src={useBaseUrl('/img/logo.svg')} alt="PichuHouse" />
  </div>
</div>

| 영역 | 구성 |
|---|---|
| 플랫폼 | Minecraft 1.21.1 · NeoForge · Cobblemon (세부 버전은 루트 `gradle.properties` 기준) |
| 언어 | Kotlin (Kotlin for Forge) + Java Mixin, JVM 21 |
| UI / 연출 | LDLib2 (XML + LSS, MVVM) · Photon2 · GeckoLib |
| 서버 인프라 | MariaDB (HikariCP) · Redis (Jedis) · Velocity |
| 소스셋 / 모드 | 단일 Gradle 프로젝트 4 소스셋(`common`, `client`, `server`, `debug`) → 공개 모드 `pichuhouse` + 비공개 서버 모드 `pichuhouse_server` + 개발용 `pichuhouse_debug` |

## 문서 찾아보기

| 하려는 일 | 문서 |
|---|---|
| 개발 환경(`local.properties`), 빌드·실행, 소스셋 구조, 디버그·테스트, 오류 해결 | [개발 환경](./getting-started/setup.md) · [빌드 & 실행](./getting-started/build-and-run.md) · [프로젝트 구조](./getting-started/project-structure.md) · [디버그 & 테스트](./getting-started/debug-and-testing.md) · [트러블슈팅](./getting-started/troubleshooting.md) |
| 4 소스셋 격리 아키텍처와 클라이언트↔서버 RPC 통신(`PichuhousePayloads`) | [전체 구조](./architecture/overview.md) · [네트워크 (LDLib2 RPC)](./architecture/networking.md) |
| 서버 부트스트랩(`ServerFeature`), 설정(`pichuhouse_server-common.toml`), 저장소 선택, 생명주기 | [서버 모듈 개요](./server/overview.md) |
| DB 테이블 등록(`Tables.register`), `DbScope` 비동기 쿼리, 마이그레이션, 트랜잭션 | [DB](./server/database.md) |
| 플레이어 캐시(`NodapPlayers`), 재화·원장(`CurrencyTx`), 닉네임#태그, 필드/재화 확장 | [PlayerData](./server/player-data.md) |
| 개인·공동·전역 퀘스트 엔진(`QuestData` · `QuestManager`) 및 반복 퀘스트(`RepeatQuestCycle`) | [Quest](./server/quest.md) |
| 멀티서버 Pub/Sub(`RedisChannel`), 전체 접속자(`PlayerPresence`) | [Redis](./server/redis.md) |
| 틱 지연(`ServerScheduler`), 벽시계 전역 예약(`GlobalScheduler`), 가중치 추첨(`WeightedRandom`) | [스케줄러 & 서버 유틸](./server/scheduler-and-utils.md) |
| 토스트(`ToastAPI`), 서버 간 TP, 이벤트(`PichuEvent`·`BattleTurnEvents`), 명령어(`CommandRegister`), `PlayerPokemon` | [서버 API · 이벤트 · 명령어](./server/api-and-events.md) |
| `ClientPlayer`, `PokemonDataCache`, `StringFormatUtils` 등 클라이언트·공통 유틸 | [클라이언트 & 공통 개요](./client/overview.md) |
| MVVM(`ViewModel`·`ObservableValue`) 기반 화면(`XMLScreenUI`)과 HUD(`ResourceHudLayer`·`VanillaHudSpace`) | [화면 만들기 (MVVM)](./client/ui/screen.md) · [HUD 만들기](./client/ui/hud.md) |
| LSS 확장, UI 셰이더 바인딩, 오프스크린 텍스처, 모션·애니메이션, UI 컴포넌트·유틸 | [스타일 · 셰이더](./client/ui/styling.md) · [모션 & 애니메이션](./client/ui/motion-and-animation.md) · [UI 컴포넌트 & 유틸리티](./client/ui/components-and-utils.md) |
| 인게임 동기화 컷씬 엔진과 코드 기반 VFX(`PhotonDsl`) | [컷씬 시스템](./client/cutscene.md) |
| 생활 직업, 포켓몬(파티·상세·돌파·스킨·훈장), 트레이너 카드, 우편함 | [생활 직업](./features/lifeskill/overview.md) · [포켓몬 도메인](./features/pokemon/party-and-detail.md) · [트레이너 카드](./features/trainer-card/overview.md) · [우편함](./features/mailbox/overview.md) |
| 뽑기·스타팅, 업적, 마을, 일반 상점, 일일 퀘스트, HUD·오버레이, 퀵메뉴·편의 기능 | [뽑기 & 스타팅](./features/pickup-and-starting.md) · [업적](./features/achievement.md) · [마을](./features/village.md) · [일반 상점](./features/common-shop.md) · [일일 퀘스트](./features/daily-quest.md) · [HUD · 오버레이](./features/hud-and-overlays.md) · [퀵메뉴 · 편의 기능](./features/menus-and-commands.md) |
| 게임을 켜지 않고 IntelliJ 에서 XML/LSS/texture.nbt 미리보기 | [LDLib Viewer](./tools/ldlib-viewer.md) |

## 핵심 개발 원칙

- **`client` 와 `server` 소스셋은 서로 참조할 수 없습니다.** 양쪽이 공유하는 패킷 상수(`*Packets`), 페이로드(`PichuhousePayloads`), 공용 enum·순수 계산 공식·검증 규칙·엔티티 레지스트리만 `src/common` 에 두며, 비공개 서버 로직(`src/server`)이 공개 배포 jar 에 섞이지 않도록 빌드가 강제합니다.
- **서버 메인 스레드에서 DB·Redis 를 직접 호출하지 않습니다.** `Database.async { }` / `Redis.async { }` 에서 실행하고, 게임 상태를 만지는 후처리는 반드시 `thenOnServer(server) { }` 로 받습니다.
- **권한·재화·보상·뽑기 판정은 항상 서버가 기준입니다.** C2S 패킷 인자는 신뢰하지 않고 서버 핸들러에서 재검증하며, 재화 차감·수령·뽑기 확정은 조건부 SQL 과 트랜잭션(`FOR UPDATE`)으로 동시성을 방어합니다.
- **클라이언트 UI 는 MVVM (`Model` - `ViewModel` - `View`) 으로 분리합니다.** `ViewModel` 은 `Minecraft` 나 `UIElement` 를 직접 참조하지 않게 작성해 게임을 켜지 않고도 `./gradlew test` 로 상태 전이를 단위 테스트할 수 있게 합니다.
- **자격 증명(DB·Redis 비밀번호 등)과 개인 PC 경로는 저장소에 커밋하지 않습니다.** 개인 경로는 `local.properties` 에만 둡니다.

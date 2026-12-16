---
sidebar_position: 3
title: 컷씬 시스템
description: "서버 시작 틱 동기화 아키텍처, CutsceneManager, CutsceneDefinition / CutsceneFactory, Blockbench 타임라인 규약, BuiltinEffects 및 PhotonDsl 코드 VFX 유틸리티"
---

# 컷씬 시스템 (`cutscene/`)

`src/common` · `src/client` 의 `cutscene/` 과 `src/server` 의 `cutscene/CutsceneManager` 는 **서버가 기준 시작 틱(`startTick`)을 지정하면 모든 관람 클라이언트가 동일한 프레임을 동기화 재생**하는 인게임 컷씬 엔진입니다.

- **모델 · 본 애니메이션**: GeckoLib (`CutscenePuppetEntity`)
- **카메라 제어**: 애니메이션 본 추적(`BoneCameraPath`) 또는 코드 키프레임(`CameraTrack`) + 트라우마 흔들림(`CameraShake`)
- **파티클 · 화면 연출**: Photon2 (`.fx` 에셋 또는 코드 빌더 `PhotonDsl`) + 최상단 `ScreenFx`(페이드·레터박스·타이틀·스킵 게이지)

---

## 동기화 흐름과 서버 API (`CutsceneManager`)

```mermaid
sequenceDiagram
  participant S as Server (CutsceneManager)
  participant C as Client (CutsceneClient)
  S->>S: puppet 필요 시 CutscenePuppetEntity 스폰 (startTick = gameTime + 3)
  S->>C: RPC cutscene_start(id, startTick, x, y, z, yaw)
  C->>C: CutsceneDefinitions[id] 조회 & 입력 잠금
  loop 매 렌더 프레임
    C->>C: t = (level.gameTime - startTick + partialTick) / 20.0
    C->>C: 카메라 포즈 · 본 로케이터 FX · ScreenFx 갱신
  end
  opt 스킵 키(기본 Space) 20틱 홀드
    C->>S: RPC cutscene_skip (해당 플레이어 세션만 종료)
  end
  S->>S: endTick 경과 또는 관람자 전원 이탈 시 퍼펫 제거
```

재생 경과 시간을 `level.gameTime` 기준으로 역산하므로 패킷 지연이 달라도 모든 클라이언트가 정확히 같은 프레임을 보며, 관람자가 모두 빠져나가거나 종료되면 서버가 퍼펫 엔티티를 자동 정리합니다.

### 서버 트리거 API (`org.cupelt.pichuhouse.server.cutscene.CutsceneManager`)

| 메서드 | 시그니처 | 설명 |
|---|---|---|
| `CutsceneManager.play` | `fun play(id: String, viewers: Collection<ServerPlayer>, level: ServerLevel, anchor: Vec3, yaw: Float): Boolean` | `anchor` 위치·`yaw` 방향을 원점(`CutsceneSpace`)으로 삼아 `viewers` 전원에게 `id` 컷씬을 동시 시작합니다. 퍼펫이 보이려면 관람자가 앵커 추적 거리 내에 있어야 합니다(미등록 `id` 면 `false`) |
| `CutsceneManager.stop` | `fun stop(player: ServerPlayer)` | 특정 플레이어의 컷씬 재생을 즉시 중단시키고 세션에서 제외합니다(차원 이동·로그아웃 시에도 자동 호출) |
| `CutsceneManager.session` | `fun session(player: ServerPlayer): Scene?` | 해당 플레이어가 현재 관람 중인 컷씬 세션 조회 (`null` 이면 미관람) |

---

## 컷씬 정의 (`CutsceneDefinitions` & `CutsceneFactory`)

컷씬 메타데이터(`CutsceneDefinition`)는 서버도 길이(`duration`)와 퍼펫 스폰 여부(`puppet`)를 알아야 하므로 **양쪽 공통 소스셋(`src/common`)의 `CutsceneDefinitions`** 에 등록합니다.

- **복합 모델 합성 (`CompositeCutsceneModels` / `CutsceneFactory`)**: 여러 `.geo.json` 모델(예: 포켓몬 본체 geo + 카메라/이펙트 로케이터 전용 리그 geo)과 각 텍스처·글로우맵을 런타임에 하나의 모델·아틀라스로 합쳐 단일 `CutscenePuppetEntity` 위에서 재생할 수 있습니다.
- **후순위 렌더링 (`PuppetLateRender`)**: 날씨·파티클 패스에 퍼펫이 가려지지 않도록 렌더 순서를 제어합니다.

---

## Blockbench 타임라인 작성 규약

모델 모션, 카메라 무빙, 이펙트 발동 타이밍을 **하나의 Blockbench `.animation.json` 타임라인**에서 함께 키프레임합니다.

| 본 이름 / 키프레임 | 엔진 해석 규칙 |
|---|---|
| `camera` 본 | 카메라 눈 위치. `rotation.z` = **카메라 롤(기울기)**, `scale.x` = **줌 배율** (`1.0` = 기본 FOV `70°`) |
| `camera_target` 본 | 카메라가 바라보는 응시점(LookAt) 위치 |
| `fx_<이름>` 본 | 월드 공간 이펙트 스폰 기준점(로케이터) |
| Animate Effects → **Instruction** 키프레임 | 타임라인 트리거 마커 (`CutsceneTimeline.parse` 가 파싱, MoLang 수식 대신 순수 숫자 키프레임 사용) |

### Instruction 트리거 문법

- 전역 이펙트: `trigger <effect_id> key=value ...`
- 특정 `fx_<locator>` 본 위치에 스폰: `trigger_<locator_본_이름> <effect_id> key=value ...`

```text
trigger cutscene:fade from=1 to=0 duration=1.2
trigger_fx_origin custom_ns/burst_spark
trigger cutscene:shake amount=0.6 duration=0.6
trigger cutscene:title text=각성 duration=2.5
```

### 내장 이펙트 (`BuiltinEffects`) 및 Photon 폴백

`CutsceneEffects` 레지스트리가 이펙트 ID 를 해석합니다.

1. **내장 이펙트**: `cutscene:fade`, `cutscene:shake`, `cutscene:lightning`, `cutscene:title`, `cutscene:sound`, `cutscene:stop`
2. **Photon 에셋 폴백 (`CutsceneFxLibrary`)**: 내장 레지스트리에 없는 ID 는 `assets/pichuhouse/fx/cutscene/<id>.fx` 파일을 먼저 찾고, 파일이 없으면 코드로 등록된 `PhotonDsl` 이펙트를 실행합니다.

---

## 코드 기반 Photon VFX 유틸리티 (`PhotonDsl.kt`)

에디터 `.fx` 파일 대신 Kotlin 코드로 정밀한 파티클 이펙트를 조합할 때 사용하는 `org.cupelt.pichuhouse.cutscene.fx` 패키지의 DSL 함수 모음입니다.

:::info[`PhotonDsl` 단위 규약 및 합성 모드]
- **시간**: 틱 (`20` = 1초), **거리 · 크기**: 블록, **`startSpeed`**: 약 초당 블록, **`emissionRate`**: 틱당 생성 개수
- `particles(...)` 빌더는 퍼펫 엔티티와의 깊이·합성 순서 꼬임을 방지하기 위해 본체와 트레일 렌더러의 `compositeMode` 를 자동으로 `FXCompositeMode.VANILLA` 로 맞춥니다.
:::

```kotlin title="PhotonDsl 로 버스트 스파크 VFX 작성 (예시)"
val sparkBurstFx: FX = fx(
    particles("sparks") {
        texture("glow", additive = true)   // assets/photon/textures/particle/glow.png + 가산 블렌딩
        burst(count = 40, atTick = 0)      // 0틱에 40개 단발 방출
        setStartLifetime(range(12, 22))    // 수명 12~22틱 랜덤
        setStartSpeed(range(4f, 9f))
        setStartSize(vec(0.25f))
        fadeOver(
            rgb = listOf(0f to 0xFFF4B8, 0.5f to 0xFFD54A, 1f to 0xFF8800),
            alpha = listOf(0f to 1f, 0.7f to 0.8f, 1f to 0f),
        )
        sizeOver(0f to 1f, 1f to 0f)       // 수명에 따라 크기 1 → 0 축소
        jitter(strength = 0.15f, frequency = 0.4f)
        trail(lifetime = 0.25f)
    }
)
```

### `PhotonDsl` 함수 레퍼런스

| 함수 | 시그니처 | 설명 |
|---|---|---|
| `fx` | `fun fx(vararg objects: IFXObject): FX` | 하나 이상의 이미터(`ParticleEmitter` 등)를 묶어 Photon `FX` 객체 생성 |
| `particles` | `fun particles(name: String, body: ParticleConfig.() -> Unit): ParticleEmitter` | `VANILLA` 합성 모드가 설정된 파티클 이미터 생성 및 `ParticleConfig` 설정 |
| `const` / `range` | `const(v: Number)` / `range(a: Number, b: Number)` | 고정 `NumberFunction` / `[a, b]` 균등 난수 `NumberFunction` |
| `vec` | `vec(v)` / `vec(NumberFunction)` / `vec(x, y, z)` | 3차원 `NumberFunction3` 생성 |
| `gradient` | `gradient(rgb: List<Pair<Float, Int>>, alpha: List<Pair<Float, Float>>): Gradient` | `(진행도 0..1, 0xRRGGBB)` 리스트와 `(진행도 0..1, 알파 0..1)` 리스트로 색상 그라데이션 생성 |
| `curve` | `curve(vararg points: Pair<Float, Float>): Curve` | `(t, value)` 좌표점들을 구간별 베지어 곡선으로 연결한 `0..1` 커브 생성 |
| `ParticleConfig.texture` | `texture(name: String, additive: Boolean = true)` | `photon:textures/particle/<name>.png` 머티리얼 지정 (`additive = true` 면 발광 가산 블렌딩 자동 설정) |
| `ParticleConfig.burst` | `burst(count: Number, atTick: Int = 0)` | 연속 방출(`emissionRate = 0`)을 끄고 지정 틱에 `count` 개 단발 방출 추가 |
| `ParticleConfig.fadeOver` | `fadeOver(rgb, alpha)` | `colorOverLifetime` 활성화 및 그라데이션 적용 |
| `ParticleConfig.sizeOver` | `sizeOver(vararg points: Pair<Float, Float>)` | `sizeOverLifetime` 활성화 및 커브 적용 |
| `ParticleConfig.jitter` | `jitter(strength: Float, frequency: Float)` | 노이즈 모듈(`noise`) 활성화로 불규칙 흔들림 부여 |
| `ParticleConfig.trail` | `trail(lifetime: Float)` | 파티클 꼬리(`trails`) 활성화 및 잔류 수명 설정 |

---

## 새 컷씬 제작 체크리스트

1. Blockbench 에서 리그(`geo/cutscene/`)와 애니메이션(`animations/cutscene/`)을 작성하고 `camera`, `camera_target`, `fx_*` 본 및 Instruction `trigger` 마커를 배치합니다.
2. 커스텀 VFX 를 `.fx` 파일(`assets/pichuhouse/fx/cutscene/`) 또는 `PhotonDsl` 코드로 작성해 `CutsceneEffects` / `CutsceneFxLibrary` 에 연결합니다.
3. `CutsceneDefinitions` 에 `CutsceneDefinition` 을 등록합니다.
4. 개발 클라이언트(`src/debug` 의 `/pcutscene play <id>`, `/pcutscene preview`, `/pcutscene fx reload`)로 카메라 동선과 이펙트를 로컬에서 다듬습니다.
5. 서버 환경에서 `CutsceneManager.play(...)` 로 다중 관람자 시작 틱 동기화와 스킵·종료 정리를 검증합니다.

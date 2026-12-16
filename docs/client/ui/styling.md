---
sidebar_position: 3
title: 스타일 · 셰이더
description: "내장 폰트 ID, LSS 커스텀 속성(relative_path, text-fit, shader-uniforms), UI 코어 셰이더와 ShaderBackgrounds / OffscreenTexture 유틸리티"
---

# 스타일 · 셰이더 (`ui/lss` · `ui/shader`)

LDLib2 기본 LSS(선택자, Taffy Flexbox 레이아웃, `transition`) 위에 프로젝트가 확장한 스타일 속성, 내장 폰트, UI 셰이더 바인딩 및 오프스크린 렌더링 유틸리티 레퍼런스입니다.

## 내장 폰트 및 공통 LSS 관례

`src/client/resources/assets/pichuhouse/font/` 에 포함된 폰트 리소스 ID 목록입니다.

| LSS `font` 리소스 ID | 용도 |
|---|---|
| `pichuhouse:bmjua_ttf` | 캐주얼 타이틀·강조 라벨 (배달의민족 주아체) |
| `pichuhouse:notosanskr_light` | 보조 설명 텍스트 (Noto Sans KR Light) |
| `pichuhouse:notosanskr_medium` | 일반 본문·툴팁 기본 (Noto Sans KR Medium) |
| `pichuhouse:notosanskr_bold` | 굵은 본문·툴팁 첫 줄 제목 (Noto Sans KR Bold) |

```css
label, text {
    text-shadow: false;
    font: pichuhouse:notosanskr_medium;
    text-color: #32323D;
    font-size: 7;
}
.row    { flex-direction: row; align-items: center; }
.fit    { adaptive-width: true; adaptive-height: true; }
.spacer { flex: 1; }
```

---

## 커스텀 LSS 확장 속성 (`ui/lss/`)

새 커스텀 `Property` 를 추가할 때는 스타일시트가 파싱되기 전에 등록되도록 `LDLibManager.init()` 에서 초기화합니다.

| 기능 | 사용 문법 | 동작 및 규칙 |
|---|---|---|
| **상대 리소스 경로** (`RelativePaths`) | `background: relative_path("texture/panel.texture.nbt");`<br/>`<template path='relative_path("sub.xml")'/>` | 현재 `.xml` 또는 `.lss` 파일이 위치한 폴더 기준으로 `file(assets/<ns>/...)` 절대 경로로 자동 치환합니다 (`../` 상위 경로 이동 지원) |
| **화면 폴더 LSS** (`LayoutStylesheets`) | `<stylesheet location="pichuhouse:ui/foo/foo.lss"/>` | 기본 `lss/` 폴더 외부에 있는 `.lss` 파일도 스타일시트로 로드할 수 있게 확장합니다 |
| **텍스트 자동 축소** (`TextFit`) | `text-fit: true;` | 텍스트가 요소의 가로 폭을 넘칠 때 `font-size` 를 넘치지 않을 때까지 자동 축소합니다(최소 크기 `2.5`) |
| **셰이더 Uniform 제어** (`ShaderUniforms`) | `shader-uniforms: FillColor #F5EEE8, CornerRadius 8 8 8 8, Opacity 1;` | 배경 셰이더(`ShaderTexture`)의 uniform 을 요소·상태별로 지정하고 `transition: shader-uniforms 0.3 QUAD_OUT;` 으로 부드럽게 보간합니다 |

### `shader-uniforms` 상세 문법과 주의사항

```css
.card {
    background: shader(pichuhouse:pichu_shape);
    shader-uniforms:
        FillColor     #F5EEE8,
        StrokeColor   #00000022,
        StrokeWidth   1.5,
        CornerRadius  8 8 8 8,
        Opacity       0.85;
    transition: shader-uniforms 0.25 QUAD_OUT;
}
.card:hovered {
    shader-uniforms:
        FillColor     #FFFDF9,
        Opacity       1;
}
```

- **값 파싱 규칙**: `Uniform이름 값...` 항목들을 쉼표(`,`)로 구분합니다. `#RGB` / `#RRGGBB` / `#AARRGGBB` 색상 리터럴은 자동으로 `0..1` 범위의 `R G B A` 실수 4개로 풀리고, 공백으로 구분된 숫자들은 벡터(`vec2`~`vec4`) 또는 스칼라(`float`/`int`, 정수 uniform 은 자동 반올림)로 전달됩니다.
- **인스턴스 공유**: 셰이더를 요소마다 복제하지 않고 그 요소를 그리는 순간에만 uniform 을 덮어썼다가 원래 값으로 복원합니다.
- **`transition` 보간**: 이전 상태와 다음 상태 **양쪽 모두에 같은 uniform 이름이 명시된 항목**만 성분별로 선형 보간됩니다(한쪽에만 적힌 항목은 즉시 전환).
- **코드 복제 셰이더와의 우선순위**: 코드에서 `ownBackgroundShader()` 로 요소 전용 복제본을 떼어 내면 그 시점의 `shader-uniforms` 값을 초기값으로 한 번 굽고(`bake`), 이후에는 코드에서 건 동적 uniform/sampler 값이 우선합니다.

---

## 내장 UI 코어 셰이더 (`assets/pichuhouse/shaders/core/`)

LSS 에서 `background: shader(pichuhouse:<이름>);` 또는 `.texture.nbt` 의 Shader 텍스처로 사용합니다.

| 셰이더 이름 | 용도 |
|---|---|
| `pichu_shape` | SDF 기반 둥근 사각형 채우기, 외곽선(Stroke), 드롭 섀도, 내부 이미지 클리핑(`ContentMode`, `ImageFlipY`)을 지원하는 범용 도형 셰이더 |
| `pichu_gradient` · `pichu_glow` · `pichu_shimmer` · `pichu_holo` | 그라데이션 및 시간(`GameTime`) 기반 발광·쉬머·홀로그램 배경 효과 |
| `pichu_gauge` · `pichu_arc` · `pichu_dashed_stroke` | 게이지 바, 원호(Arc) 진행바, 회전/애니메이션 점선 테두리 |
| `pichu_dissolve` · `pichu_dot_transition` · `pichu_spotlight` | 디졸브, 화면 전환 도트 물결, 스포트라이트 마스크 |
| `pichu_image` | 커스텀 텍스처 샘플링 |

:::note[`PinnedTexture` 자동 보호]
LDLib 기본 `TextureValue` 캐시는 10초 동안 참조되지 않은 텍스처를 닫아 버려 셰이더가 깨질 수 있습니다. 프로젝트의 `TextureValueMixin` 이 LSS 셰이더 텍스처를 자동으로 `PinnedTexture` 로 감싸 만료 해제를 방지합니다.
:::

---

## UI 셰이더 & 오프스크린 렌더링 유틸리티 (`ui/shader/`)

같은 `.texture.nbt` 리소스를 공유하는 여러 요소에 **요소마다 서로 다른 동적 텍스처(포켓몬 초상화, 아이콘 등)나 동적 uniform** 을 연결할 때 사용하는 코어 유틸리티입니다.

### 1. `ShaderBackgrounds.kt` — 요소 배경 셰이더 분리 및 비동기 바인딩

UI 를 막 생성한 직후(`onCreate`)에는 아직 스타일 계산이나 GL 셰이더 컴파일이 끝나지 않아 `backgroundShader()` 가 `null` 일 수 있습니다. **`*Async` 계열 함수를 쓰면 렌더 스레드에서 셰이더가 준비될 때까지 매 프레임 자동 재시도(`RenderFrameTasks`)한 뒤 연결**해 줍니다.

| 함수 | 시그니처 / 반환 | 설명 |
|---|---|---|
| `UIElement.backgroundShader()` | `ShaderTexture?` | 요소 배경에 걸린 `ShaderTexture` 추출(`UIResourceTexture`·`PinnedTexture` 자동 언래핑). 미준비 시 `null` |
| `shaderOf(texture)` | `fun shaderOf(texture: IGuiTexture?): ShaderTexture?` | 임의의 `IGuiTexture` 에서 내부 `ShaderTexture` 추출 |
| `UIElement.ownBackgroundShader()` | `ShaderTexture?` | 공유 배경 셰이더를 **이 요소 전용 인스턴스로 복제**해 교체하고 반환(기존 설정 + 현재 LSS `shader-uniforms` 초기값 복사). 매번 새로 복제하므로 요소당 1회만 호출 |
| `LDShaderHolder.bindImage(...)` | `fun LDShaderHolder.bindImage(name: String, flipYUniform: String? = null, flipY: Boolean = false, image: () -> Any)` | 샘플러 `name` 에 동적 텍스처(`RenderTarget`, `ResourceLocation` 등) 바인딩. GL `RenderTarget` 은 위아래가 뒤집혀 있으므로 `flipYUniform = "ImageFlipY", flipY = true` 로 보정 |
| `UIElement.bindBackgroundShaderAsync(name, configure)` | `ShaderBinding` | 준비되는 즉시 `ownBackgroundShader()` 로 분리한 뒤 `configure(LDShaderHolder)` 로 요소별 동적 uniform 설정 |
| `UIElement.bindBackgroundImageAsync(name, flipYUniform, flipY, configure, image)` | `ShaderBinding` | 배경 셰이더를 요소 전용으로 분리하고 샘플러 `name` 에 동적 이미지를 비동기 연결 |
| `ShaderTexture.bindImageAsync(...)` | `ShaderBinding` | 코드로 직접 생성한 `ShaderTexture` 에 샘플러 이미지를 비동기 연결 |
| `UIElement.bindBackgroundTexture(name, texture: OffscreenTexture, flipYUniform, configure)` | `ShaderBinding` | `OffscreenTexture` 의 첫 렌더링과 셰이더 준비가 모두 끝난 시점에 배경 샘플러로 자동 연결(`flipY = true` 자동 적용). 반환된 `ShaderBinding.close()` 호출 시 `OffscreenTexture` 도 함께 해제됨 |
| `UIElement.bindBackgroundTexture(name, resource, pixelWidth, pixelHeight, animated, flipYUniform, configure)` | `ShaderBinding?` | `.texture.nbt` 리소스를 지정 해상도로 오프스크린 렌더링해 배경 셰이더 샘플러에 연결 |

```kotlin title="요소마다 다른 오프스크린 초상화를 pichu_shape 셰이더에 바인딩 (예시)"
val portraitTarget = PokemonPortraitTarget(slot = 0, pixelSize = 128)

val binding: ShaderBinding = avatarElement.bindBackgroundImageAsync(
    name = "Image",
    flipYUniform = "ImageFlipY",
    flipY = true,
    configure = { holder ->
        holder.addDynamicUniform("ContentMode") { it.set(1) } // 이미지 채우기 모드
    },
) {
    if (portraitTarget.needsRender()) portraitTarget.render()
    portraitTarget.target
}.then {
    // 셰이더 바인딩이 완료된 첫 프레임(렌더 스레드)에 실행할 후처리
}
```

### 2. `OffscreenTexture` — `IGuiTexture` 오프스크린 FBO 렌더러

임의의 LDLib `IGuiTexture`(아이템 아이콘, 복합 `.texture.nbt` 그룹 등)를 지정 픽셀 크기의 `TextureTarget`(`RenderTarget`)에 미리 그려 셰이더 샘플러 입력으로 쓸 수 있게 해 줍니다(`AutoCloseable`).

- **생성**: `OffscreenTexture(texture, pixelWidth, pixelHeight = pixelWidth, animated = false, useDepth = false, linearFilter = true)` 또는 `OffscreenTexture.fromResource(location, pixelWidth, pixelHeight, animated)`
- **갱신 제어**: 생성 후 다음 프레임 시작(`RenderFrameEvent.Pre`)에 자동으로 1회 그립니다. `animated = true` 면 매 프레임 다시 그리고, 정적 텍스처는 설정이 바뀌었을 때만 `invalidate()` 를 호출해 다시 그립니다.
- **수명 관리**: 사용이 끝나면 반드시 `close()`(또는 이를 소유한 `ShaderBinding.close()`)를 호출해 GPU 프레임버퍼를 해제합니다.

### 3. `ShapeTextures` & `Uniform.setRgb`

- `ShapeTextures.softCircle(radius: Float, blur: Float, alpha: Float, rgb: Int = 0x000000): ShaderTexture`: `pichu_shape` 를 이용해 중심이 `alpha` 만큼 진하고 가장자리 `blur` 에 걸쳐 부드럽게 퍼지는 원형 그림자/글로우 `ShaderTexture` 를 생성합니다(요소 크기는 `(radius + blur) * 2` 로 맞춤, 사용 후 `close()`).
- `Uniform.setRgb(rgb: Int, alpha: Float = 1f)`: `0xRRGGBB` 정수 색상과 알파(`0..1`)를 `vec4` 셰이더 uniform 에 바로 써 넣는 확장 함수입니다.

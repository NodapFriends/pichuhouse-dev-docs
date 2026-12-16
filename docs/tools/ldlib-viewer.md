---
sidebar_position: 1
title: LDLib Viewer
description: "LDLib2 XML / LSS / texture.nbt 를 IntelliJ 안에서 실제 게임 렌더로 미리 보는 플러그인"
---

# LDLib Viewer (`tools/ldlib-viewer`)

LDLib2 `<ui>` XML, `.lss` 스타일시트, `*.texture.nbt` 리소스를 IntelliJ IDEA 안에서 실시간 게임 렌더로 확인하며 편집하는 도구입니다.
실제 렌더링은 백그라운드 게임 클라이언트(에이전트)가 수행하고, IDE 플러그인은 결과 PNG 스트림과 레이아웃 트리·인스펙터를 표시합니다.

```text
IDE 플러그인 (ide/)  ── JSON lines (127.0.0.1) ──  에이전트 (agent/, 게임 클라이언트 내부)
  LDLib 의존성 없음                                 LDLib API 호출은 LdlibBridge / LdlibResourceBridge 에만 격리
```

## 빌드 및 설치

```powershell
.\gradlew.bat -p tools/ldlib-viewer/ide buildPlugin
```

생성된 `tools/ldlib-viewer/ide/build/distributions/ldlib-viewer-*.zip` 파일을 IntelliJ **Settings › Plugins › ⚙ › Install Plugin from Disk…** 로 설치합니다.

## 사용법

1. 루트가 `<ui>` 인 `.xml` 또는 `.lss` 파일을 엽니다.
2. 프리뷰는 **이미 실행 중인 클라이언트 에이전트**에 연결됩니다(클라이언트는 자동으로 켜지지 않음).
   - 뷰어 전용 경량(창 숨김·음소거) 클라이언트 실행: `.\gradlew.bat runLdlibViewerClient`
   - 일반 개발 클라이언트(`runClient`)가 켜져 있으면 그쪽 에이전트에도 바로 연결됩니다.
3. 타이핑하면 파일 저장 전에도 즉시 재렌더링됩니다. `.lss` 를 열면 해당 스타일시트를 참조하는 `.xml` 을 찾아 그리며, `.png`·폰트·`.nbt` 리소스 변경 시에도 해당 리소스만 무효화해 다시 그립니다(`src/client/resources` 를 최상위 리소스팩으로 직접 서빙하므로 재빌드 불필요).
4. 프리뷰 화면에서 요소를 클릭하면 해당 XML 줄로 커서가 이동하고 인스펙터에 계산된 스타일이 표시됩니다.

### 주요 뷰어 기능

- **Root classes**: `opened` 처럼 런타임에 루트 요소에 붙는 상태 클래스를 툴바 `classes` 입력칸이나 **Settings › Tools › LDLib Viewer** 에서 지정할 수 있습니다.
- **별도 창 분리**: 툴바 *Move to Window* 로 프리뷰 패널을 별도 모니터 창으로 분리할 수 있습니다.
- **확대 · 이동**: 마우스 휠 확대/축소(`5%~3200%`), 드래그 이동, 빈 공간 더블클릭 Fit.
- **진단 패널**: 렌더 중 발생한 LDLib `WARN` 이상 로그와 현재 스키마에 없는 잘못된 LSS 속성을 함께 표시합니다.

## 애니메이션 · 셰이더 미리보기

툴바의 **Animate** 토글이 켜져 있으면 UI 전체를 재생성하지 않고 변경분만 패치해 LSS `transition` 을 인게임과 동일하게 재생합니다.

| 수정 대상 | 뷰어 처리 방식 |
|---|---|
| XML `class` 변경, 툴바 `classes` 수정, `.lss` 편집, 가상 상태 강제 토글 | 증분 패치 → `transition` 애니메이션 재생 (`patched · N frames` 표시) |
| 요소 추가·삭제, `class` 외 속성(`id`, `text`, `style` 등) 및 구조 변경 | UI 전체 재생성 |

- **▶ 열림 다시 재생**: UI 를 새로 만들고 루트 클래스를 다시 붙여 오픈 애니메이션을 처음부터 확인합니다(XML 에 처음부터 `opened` 가 적혀 있으면 인게임과 마찬가지로 초기 `transition` 이 재생되지 않습니다).
- **가상 상태 강제(`Force`)**: 인스펙터 하단 체크박스로 `:hovered`, `:focused`, `:disabled` 상태를 강제로 켜서 스타일을 점검합니다(LDLib 은 `:focus` 가 아닌 `:focused` 를 사용합니다).
- **시간 기반 셰이더**: `GameTime` 을 읽는 셰이더(`pichu_shimmer`, `pichu_glow`, `pichu_holo`, `pichu_dashed_stroke` 등)는 프리뷰가 열려 있는 동안 에이전트가 초당 20틱 속도로 시간을 흘려보내 실시간으로 움직입니다.

## LSS · XML · `texture.nbt` 편집 지원

- **LSS 전용 언어 지원**: `.lss` 파일뿐 아니라 XML 의 `<style>` 블록과 `style="..."` 속성 내부에도 구문 강조, `#AARRGGBB` 색상 피커(알파가 앞자리), 선택자·속성·텍스처 함수 자동완성이 주입됩니다.
- **정적 경고(Lint)**: LDLib 이 런타임에 조용히 무시하는 오타 속성·잘못된 enum/ease·색상 자릿수 오류·셰이더 텍스처 직접 `transition`(매 프레임 재컴파일 유발) 등을 에디터에서 즉시 경고합니다.
- **XML 태그·속성 자동완성**: 연결된 에이전트가 실행 중인 LDLib 레지스트리와 바이트코드에서 추출한 스키마(`.idea/ldlib-viewer/schema-*.json` 캐시)를 기반으로 태그별 유효 속성을 자동완성합니다.
- **`*.texture.nbt` 폼 에디터**: `.texture.nbt` 파일을 열면 LDLib 에디터의 `buildConfigurator` 기반 속성 폼과 실시간 렌더 미리보기가 함께 열리며 `Ctrl+Z` 실행 취소를 지원합니다.

## LDLib 업그레이드 절차

1. 루트 `gradle.properties` 의 `ldlib2_version` 을 변경합니다.
2. 모드 측 프레임워크 Mixin 호환성을 점검합니다 — 특히 [`TextElementFitMixin`](../client/overview.md#프레임워크-mixin-주의사항) 은 LDLib 내부 람다 시그니처에 의존하므로 먼저 확인합니다.
3. `.\gradlew.bat compileLdlibViewerAgentJava` 를 실행해 컴파일 오류가 나면 LDLib 격리 계층인 **`LdlibBridge.java` 와 `LdlibResourceBridge.java` 만** 수정합니다.
4. 뷰어 클라이언트를 띄운 상태에서 회귀 호환성 검사를 실행합니다.

   ```powershell
   .\gradlew.bat runLdlibViewerClient     # 터미널 1
   .\gradlew.bat ldlibViewerCompatCheck   # 터미널 2
   ```

   `fixtures/*.xml` 렌더 트리와 진단을 `fixtures/baseline/*.txt` 와 대조합니다. 의도된 변경이면 `-PldlibViewerUpdateBaseline=true` 로 기준선을 갱신합니다.
5. IDE 플러그인은 LDLib 버전과 분리돼 있어 다시 빌드할 필요가 없습니다(주의: 에이전트의 `VisualLayerMixin` 은 반투명 그룹 오프스크린 합성 시 `DiffuseSampler` 누락을 보정하므로 업그레이드 후 반투명 요소가 회색 단색으로 보이면 해당 Mixin 동작 여부를 확인하세요).

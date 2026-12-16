---
sidebar_position: 1
title: 파티 HUD & 포켓몬 상세
description: "PartyHud(Alt 부채꼴 펼침 · 휠 전환 · VanillaHudSpace 연동), PartyViewModel, PokemonDetailViewModel 통합 아키텍처"
---

# 파티 HUD & 포켓몬 상세 (`hud/party` · `pokemon/`)

Cobblemon 클라이언트 파티 스토리지(`CobblemonClient.storage.party`)와 서버 확장 데이터(돌파·스킨·훈장), 공통 작업 적합도(`WorkAptitudes`)를 결합해 인게임 파티 HUD 와 포켓몬 상세 화면 상태를 구성합니다.

---

## 1. 파티 ViewModel (`PartyViewModel`)

`src/client/kotlin/org/cupelt/pichuhouse/features/pokemon/party/PartyViewModel.kt` 는 최대 6칸의 파티 슬롯 상태(`ObservableValue<List<PartySlotState?>>`)를 관리하며, 사용처에 따라 **두 가지 선택 슬롯 모드**를 지원합니다.

| 모드 | 생성자 설정 | 동작 및 사용처 |
|---|---|---|
| **로컬 선택 모드** | `modelSelection = null` (기본값) | `ViewModel` 내부에서 독립적으로 선택 칸(`select(slot)`)을 유지합니다 (파티 관리 화면 등) |
| **Cobblemon 연동 모드** | `modelSelection = { CobblemonClient.storage.selectedSlot }` | 인게임 실제 선택 포켓몬 슬롯을 그대로 따르며, `shiftSelection(forward)` 호출 시 `CobblemonClient.storage.shiftSelected` 를 호출합니다 (`PartyHud`) |

- `ClientAscension.observeAll` 을 구독해 파티 내 포켓몬의 돌파 상한(`levelCap`) 정보가 서버에서 도착하면 해당 슬롯의 `Lv. 현재/상한` 및 경험치 바 상태를 자동으로 다시 계산합니다.

---

## 2. 인게임 파티 HUD (`PartyHud`)

`src/client/kotlin/org/cupelt/pichuhouse/features/hud/party/PartyHud.kt` 는 `ResourceHudLayer` (`anchor = HudAnchor.BOTTOM_CENTER`, `referenceHeight = null`, `panelScale = 0.6f`) 기반 하단 중앙 파티 오버레이입니다.

### 주요 동작과 연출 구조

- **표시 조건 (`isVisible`)**: 배틀 중이 아니고(`CobblemonClient.battle == null`), `PartyOverlay.canRender()` 가 참(F1·F3·파티 숨김 상태가 아니며 채팅 등 허용된 화면만 열림)이고, 파티에 포켓몬이 1마리 이상 있을 때만 렌더링합니다.
- **바닐라 상태바 추적 & 액션바 여백 (`VanillaHudSpace`)**:
  - `VanillaGuiLayers.AIR_LEVEL` 바로 위에 등록합니다.
  - 매 프레임 `VanillaHudSpace.occupiedTop(mc)` 로 체력·허기·수중 공기 방울 높이를 읽어 `UIMath.damp`(속도 `14f`)로 하단 마진을 부드럽게 이동시킵니다.
  - 접힌 슬롯 줄 높이만큼 **`VanillaHudSpace.reserveForActionBar`** 를 호출해 바닐라 액션바 메시지가 슬롯 줄 바로 위에 겹치지 않고 위치하도록 밀어 올립니다.
- **`Left Alt` 상세 부채꼴 펼침 & 마우스 휠 전환**:
  - `DETAIL_KEY`(기본 `Left Alt`, `key.pichuhouse_client.party_detail`)를 누르고 있는 동안 슬롯들이 부채꼴로 펼쳐지며 배경 음영(`#shadow`), `OrbitSpin` 회전 궤도 링(`#orbit`), 선택 포켓몬 상세 카드(`#details`, `PartyDetails`)가 함께 페이드 인됩니다.
  - `Left Alt` 를 누른 채 마우스 휠을 굴리면 핫바 이동 이벤트를 가로채(`event.isCanceled = true`) 파티 선택 슬롯을 좌우로 전환합니다.

---

## 3. 포켓몬 상세 ViewModel (`PokemonDetailViewModel`)

`src/client/kotlin/org/cupelt/pichuhouse/features/pokemon/detail/PokemonDetailViewModel.kt` 는 단일 포켓몬(`pokemonId: UUID`)에 대한 모든 클라이언트·서버 정보를 `PokemonDetailState` 하나로 조합합니다.

```mermaid
flowchart LR
  Cob["Cobblemon Party<br/>(종 · 능력치 · 기술 · 특성 · 기믹)"] --> VM["PokemonDetailViewModel"]
  Apt["WorkAptitudes (src/common)<br/>(종·타입 기반 즉시 계산)"] --> VM
  Asc["ClientAscension<br/>(PokemonDataCache)"] --> VM
  Med["ClientMedals<br/>(PokemonDataCache)"] --> VM
  Skin["ClientPokemonSkins<br/>(PokemonDataCache)"] --> VM
  VM --> St["ObservableValue&lt;PokemonDetailState?&gt;<br/>+ EventSource&lt;PokemonDetailEvent&gt;"]
```

### 데이터 소스 결합 방식

- **즉시 계산 항목**: 이름·종족명, 타입, 레벨/경험치(`ExpState`), 육각형/행 능력치(`StatRow` — 실수치·개체값 `IV`·노력치 `EV`·성격 증감), 기술 4칸(`MoveState`), 테라스탈/다이맥스(`GimmickState`), **생활 직업별 작업 적합도(`aptitudes: List<WorkAptitudeState>`)** 는 네트워크 대기 없이 즉시 생성됩니다.
- **비동기 서버 캐시 항목**: `start()` 시 `ClientAscension`, `ClientMedals`, `ClientPokemonSkins` 세 `PokemonDataCache` 에 `request(pokemonId)` 를 보내고 각 캐시를 `bindToLifecycle()` 로 구독합니다. 응답이 도착할 때마다 `state` 가 갱신되며, 선택된 스킨의 `aspects` 는 3D 프리뷰 상태(`PreviewState.aspects`)에 자동 합산됩니다.
- **포켓몬 이탈 감지**: 파티에서 해당 포켓몬이 사라지면(방생·PC 이동 등) `PokemonDetailEvent.PokemonGone` 단발 이벤트를 발행해 View 가 안전하게 화면을 닫도록 알립니다.

---
sidebar_position: 2
title: 클라이언트 MVVM & 스킨 마운트
description: "TrainerCardV2ViewModel(saved vs draft), CardSkinMount 양층(뒤/앞 RootOverlays) 장착 구조, 3D 디오라마 및 프리뷰"
---

# 트레이너 카드 클라이언트 — MVVM & 스킨 마운트

클라이언트 트레이너 카드(`features/trainercard/v2/`)는 실시간 꾸미기 미리보기(`draft`), 3칸 독립 3D 포켓몬+디오라마 전시장, 그리고 카드 경계 밖으로 돌출되는 양층(Back/Front) XML 스킨 장착 구조를 갖추고 있습니다.

---

## 1. 상태 관리 (`TrainerCardV2ViewModel` & `ClientTrainerCard`)

```mermaid
flowchart LR
  M["ClientTrainerCard (Model)<br/>SKINS + STYLE + PROFILE"] --> VM["TrainerCardV2ViewModel"]
  VM --> S["TrainerCardV2State<br/>saved: CardDraft<br/>draft: CardDraft? (편집 중)<br/>shown = draft ?: saved"]
  S --> V["TrainerCardV2View<br/>(CardSkinMount + 3x PokemonShowcaseScene)"]
```

- **저장본(`saved`)과 편집 초안(`draft`) 분리**:
  - 보기 모드에서는 `draft == null` 이며 `state.shown` 은 서버에 저장된 `saved` 를 가리킵니다.
  - 내 카드(`card.isSelf == true`)에서 **[카드 꾸미기]** 를 누르면 `draft = saved` 사본이 생성되어 편집 모드로 전환됩니다.
  - 편집 도중 세트(`pickSet`), 부위별/슬롯별 스킨(`pick(part, key, slot)`), 칭호(`pickTitle`), 대표 뱃지, 닉네임·한마디를 바꾸면 `draft` 만 즉시 갱신되어 실시간 미리 보기가 반영됩니다(그 사이 서버 패킷이 도착해도 `draft` 는 덮어쓰지 않고 `saved` 만 갱신).
  - 변경 사항이 있는 채로 취소하려 하면 `TrainerCardV2Event.ConfirmLeave` 이벤트를 발행하고, 저장 확정 시 `ClientTrainerCard.saveV2(...)` 패킷 하나로 전체 변경분을 전송합니다.

---

## 2. 양층 스킨 장착 아키텍처 (`CardSkinMount`)

카드 배너나 슬롯 테두리 중 **슬롯·카드 패널 바깥으로 삐져나와야 하지만 부모 컨테이너의 `overflow` 클리핑에 잘리면 안 되는 스킨**을 지원하기 위해 스킨 하나를 뒤 층과 앞 층 두 XML 리소스로 나누어 장착합니다.

| 층 | 리소스 경로 규칙 (`assets/pichuhouse/ui/trainer_card_v2/skins/`) | 장착 방식 |
|---|---|---|
| **뒤 층 (필수)** | `<part>/<skin>.xml` (없으면 `default.xml` 폴백) | 대상 슬롯 요소 내부에 `UILayouts.mount(slot, backLocation)` 으로 직접 장착 (슬롯의 기존 `id`·클래스 유지) |
| **앞 층 (선택)** | `<part>/<skin>.front.xml` | `RootOverlays` 를 통해 화면 루트 직속 `Anchor.Fill()` 오버레이(`zIndex = 2`)로 슬롯과 동일한 위치·크기에 띄움 |

:::important[앞 층 오버레이의 히트테스트 비활성화 (`disableHitTest`)]
LDLib2 는 부모→자식 `z-index` 합계로 마우스 클릭·스크롤 대상을 결정합니다. 앞 층 장식(`zIndex = 2`)이 마우스 입력을 가로채지 않도록 `CardSkinMount` 는 앞 층 트리의 모든 요소에 `setAllowHitTest(false)` 를 재귀 적용합니다.
:::

### 축소 스테이지 미리보기 (`stagePreview`)

꾸미기 선택창 썸네일에서는 모서리 두께·장식 비율이 깨지지 않도록 **실제 원본 픽셀 크기(`width × height`)의 `ABSOLUTE` 판을 만든 뒤 `Transform2D.scale` 로 썸네일 박스에 맞춰 축소**해 렌더링합니다.

---

## 3. 새 카드 스킨 에셋 추가하기

1. `src/client/resources/assets/pichuhouse/ui/trainer_card_v2/skins/<부위>/<스킨이름>.xml` (및 필요 시 `.lss`, 돌출 장식용 `.front.xml`)을 추가합니다.
2. `CardStyles` 카탈로그에 스킨 메타데이터를 등록합니다(3D 디오라마인 경우 `ShowcaseDiorama` 에 블록 배치 등록).
3. `/pichucard` 디버그 프리뷰 명령어로 오프라인 미리보기를 확인하고, 서버에서는 `/카드스킨 지급 <플레이어> <부위> <스킨이름>` 으로 지급해 저장 연동을 검증합니다.

---
sidebar_position: 11
title: 퀵메뉴 · 워프 · 편의 기능
description: "방사형 QuickMenu / WarpMenu, 멀티서버 플레이어 이동(/티피), 파티 즉시 회복(/pokeheal · /힐)"
---

# 퀵메뉴 · 워프 · 편의 기능

단일 화면이나 명령어로 동작하는 경량 클라이언트·서버 기능 모음입니다.

---

## 1. 방사형 퀵메뉴 & 워프 메뉴 (`quickmenu` · `warp`)

코어 [`CircleMenuUI`](../client/ui/components-and-utils.md#6-원형-퀵메뉴-베이스-circlemenuui) 템플릿을 상속해 마우스 방향과 클릭만으로 빠르게 하위 기능을 여는 원형 메뉴입니다.

- **단축키 (`QuickMenuKeys`)**: 인게임(열려 있는 `Screen` 이 없을 때) 기본 **`Shift + F`** (`key.pichuhouse_client.quick_menu`, 조작 설정에서 변경 가능)를 누르면 `QuickMenuUI.open()` 을 호출합니다.
- **`QuickMenuUI` & `QuickMenuViewModel`**: 레이아웃 `assets/pichuhouse/ui/quick_menu/quick_menu.xml` 의 확정 슬롯 `id` 를 `QuickMenuDestination` 으로 매핑해 화면을 전환합니다(예: `#warp` → `WarpMenuUI.open()`).
- **`WarpMenuUI` & `WarpMenuViewModel`**: 레이아웃 `assets/pichuhouse/ui/warp_menu/warp_menu.xml` 에서 선택한 워프 슬롯을 `WarpMenuViewModel.select(slotId)` 로 전달합니다.

---

## 2. 멀티서버 플레이어 이동 명령어 (`/티피` — `teleport`)

`src/server/.../features/teleport/command/TeleportCommand.kt` (`CrossServerTeleport` 에서 등록):

- **명령어**: `/티피 <플레이어>` (권한 `2` OP 전용)
- **전체 서버 자동완성**: `PlayerPresence.onlineNames(server)` 로 Velocity 네트워크 전체 활성 `region` 의 접속자 이름을 탭 자동완성으로 제안하고, `CrossServerTeleport.toPlayer` 로 단일 트랜지션 서버 간 이동을 수행합니다 → [서버 이동 상세](../server/api-and-events.md#2-서버-이동과-트랜지션-텔레포트)

---

## 3. 파티 포켓몬 즉시 회복 (`/pokeheal`, `/힐` — `pokeheal`)

`src/server/.../features/pokeheal/PokehealCommand.kt` (`ServerFeatures.ALL` 에서 `ServerFeature { CommandRegister.register(PokehealCommand) }` 로 등록):

- **명령어**: `/pokeheal` 또는 `/힐` (플레이어 전용)
- **동작**: `Cobblemon.storage.getParty(player)` 의 모든 파티 포켓몬에 `pokemon.heal()` 을 호출해 체력·PP·상태이상을 즉시 전량 회복합니다.

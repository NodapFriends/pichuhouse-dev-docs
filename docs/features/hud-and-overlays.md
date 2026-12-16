---
sidebar_position: 10
title: 재화 HUD · 토스트 · 데미지 팝업
description: "CurrencyHud 증감 연출, GlobalToasts 우선순위 큐 오버레이, 월드 3D 빌보드 DamageCounter / DamagePopups"
---

# 재화 HUD · 글로벌 토스트 · 데미지 팝업

인게임 플레이 도중 화면을 가리지 않고 실시간 수치와 알림을 전달하는 3종의 오버레이·월드 렌더링 기능입니다.

---

## 1. 재화 HUD (`features/hud/currency/`)

우상단에 플레이어의 보유 재화(`CurrencyType`)를 상시 표시하고 변동 시 롤링 숫자와 증감량 플로팅 배지를 재생하는 `ResourceHudLayer` 입니다.

- **`CurrencyHudViewModel`**: 접속 후 첫 잔액 패킷은 `CurrencyHudEvent.Initial(balances)` 로, 이후 변동은 실제 변화가 있는 재화만 `CurrencyHudEvent.Changed(type, value, delta)` 로 발행합니다. 로그아웃 시 `reset()` 을 호출해 재접속 시 가짜 증감 연출을 막습니다.
- **`CurrencyHud`**: `MotionOwner.number { textRolling(...) }` 로 잔액 숫자를 굴리고 `UIAnimations.floatUp` 으로 증감 배지를 띄웁니다.

---

## 2. 글로벌 토스트 클라이언트 (`features/toast/`)

서버의 [`ToastAPI`](../server/api-and-events.md#1-글로벌-토스트-알림-toastapi) 가 보낸 패킷을 받아 화면 상단 중앙에 렌더링하는 클라이언트 레이어입니다(디버그 프리뷰: `/pichutoast`).

- **`ClientToasts` (Model)**: 활성 토스트 목록을 관리하며, 이미 떠 있는 `UUID` 와 같은 `id` 로 새 패킷이 오면 새로 쌓지 않고 제자리에서 내용과 만료 시각만 갱신합니다.
- **`GlobalToastViewModel`**: `priority` 내림차순 → 생성 순서 내림차순으로 정렬해 화면에는 최대 **`MAX_VISIBLE = 3`개**만 노출하며, 순위에 밀린 대기열(`waiting`) 토스트도 백그라운드에서 타이머가 함께 흐릅니다.

---

## 3. 월드 3D 데미지 팝업 (`features/damagecounter/`)

엔티티가 실제로 입은 최종 피해량을 월드 공간의 피격 엔티티 머리 위에 빌보드 숫자로 띄우는 기능입니다(디버그 프리뷰: `/pichudamage`).

- **서버 (`DamageCounter` — `ServerFeature`)**: `CriticalHitEvent` 가 발생한 엔티티·틱을 기록해 두었다가 같은 틱의 `LivingDamageEvent.Post` 에서 최종 피해량(`event.newDamage > 0f`)과 `DamageKind` (`CRITICAL`, `FIRE`, `EXPLOSION`, `PROJECTILE`, `MAGIC`, `NORMAL`)를 청크 추적 플레이어에게 `rpcToTracking` 으로 전송합니다.
- **클라이언트 (`DamagePopups`)**: `MERGE_TICKS = 4` 이내 같은 대상·종류 연타 피해는 직전 팝업에 합산(동시 최대 `64`개, 가시거리 `48`블록)하며, **로컬 플레이어 본인이 가한 피해(`attackerId == mc.player?.id`)만 벽 너머로도 흐리게 투과**해 표시합니다.

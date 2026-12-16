---
sidebar_position: 8
title: 일반 상점 (Common Shop)
description: "CommonShopData, CommonShopTrade 원자적 구매·부분 환불·판매 복구 및 원장/거래 로그 연동, CommonShopViewModel"
---

# 일반 상점 (`shop/common` · `server/ui/CommonShop*`)

포케코인(`CurrencyType.POKECOIN`)으로 아이템을 구매·판매하는 범용 상점 기능입니다.

## 구성 요소

| 소스셋 | 클래스 / 파일 | 역할 |
|---|---|---|
| `src/common` | `CommonShopEntry`, `ShopCategory`, `CommonShopPackets`, `CommonShopPayload` | 상품 DTO(`id`, `categories`, `buyPrice`, `sellPrice`, `ItemStack`), 카테고리 필터 enum, RPC 패킷 정의 |
| `src/client` | `ClientCommonShop`, `CommonShopViewModel`, `CommonShopUI` | 상품 목록·잔액·인벤토리 보유량을 결합하는 MVVM 화면 (`ui/common_shop/common_shop.xml`) |
| `src/server` | `CommonShopData`, `CommonShopTrade` (`server/ui/`) | `config/pichuhouse_server/shop.json` 초기화·상품 조회, 구매/판매 트랜잭션 및 `ShopTradeLogTable` 기록 |

---

## 서버 거래 안전장치 (`CommonShopTrade`)

클라이언트는 `CommonShopPackets.TRADE` (`entryId: String, buy: Boolean, count: Int`)만 보내며, 가격과 수량 상한(`1..64`)은 모두 서버 `CommonShopData` 기준으로 처리합니다.

1. **연타 방지 잠금 (`trading`)**: 플레이어당 진행 중인 거래가 끝날 때까지(`finish`) 추가 거래 패킷을 무시합니다.
2. **구매 (`buy`) — 공간 선계산 + 미지급분 연관 환불**:
   - 구매 불가 상품(`buyPrice <= 0`)을 거른 뒤, 플레이어 주 인벤토리(36칸)에 실제로 들어갈 수 있는 최대 개수(`spaceFor`)만큼만 수량을 줄여 `NodapPlayerData.withdraw(..., CurrencyReason.SHOP_BUY)` 로 선차감합니다.
   - DB 차감 중 인벤토리 상태가 변해 일부 아이템을 넣지 못한 경우(`leftover > 0`), 못 넣은 수량만큼 **`tx.follow(CurrencyReason.SHOP_REFUND)` 로 즉시 자동 환불**한 뒤에야 거래 잠금을 해제합니다(차감과 환불이 원장에 동일한 `tx_id` 로 묶여 추적됨).
3. **판매 (`sell`) — 아이템 선회수 + 입금 실패 시 복구**:
   - 판매 불가 상품(`sellPrice <= 0`)을 거르고 실제 인벤토리 보유 수량(`ItemStack.isSameItemSameComponents`)만큼 먼저 회수(`take`)한 뒤 `NodapPlayerData.deposit(..., CurrencyReason.SHOP_SELL)` 을 실행합니다.
   - DB 입금 중 오류가 발생하면 회수했던 아이템을 인벤토리에 그대로 되돌려 줍니다.
4. **원장 & 상점 거래 로그 이중 기록**:
   - 금액 변동은 `pichuhouse_currency_ledger` 에, 품목·단가·요청 수량(`count`)·실제 처리 수량(`delivered`) 상세 내역은 `pichuhouse_shop_trade_log`(`ShopTradeLogTable`)에 **같은 `tx.id`** 로 기록됩니다.

---

## 클라이언트 MVVM (`CommonShopViewModel`)

- `ClientCommonShop.entries`, `ClientCurrency`, `ClientPlayer::count` 세 소스를 `Sources` 로 주입받습니다.
- 상품 호버 시 우측 상세 패널(`ShopDetailState`)에 현재 보유 개수(`owned`), 전량 판매 수익(`sellAllValue`), 현재 잔액으로 구매 가능한 최대 개수(`canBuy`)를 계산하며, 단건(`1`) 및 묶음(`STACK_SIZE = 64`) 매매를 지원합니다.

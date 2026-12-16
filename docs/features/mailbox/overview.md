---
sidebar_position: 1
title: 데이터 모델 · DB · 서버
description: "MailTable / MailBoxTable 분리 설계, MailTarget 조건식과 지연 배달, 보상 수령 트랜잭션, sendSystemReward 연동 API"
---

# 우편함 개요 — 데이터 모델 · DB · 서버

우편 시스템(`mailbox` / `mail`)은 시스템 보상, 이벤트 전체 배포, 관리자 공지·아이템 발송을 담당합니다. 우편 **원본 1건(`pichuhouse_mail`)** 과 수신자별 **상태 행(`pichuhouse_mail_box`)** 을 분리해 수천 명에게 같은 보상 우편을 보내도 본문과 첨부 아이템 JSON 은 1번만 저장됩니다.

---

## 1. 수신 대상 조건식과 배달 방식 (`MailTarget` · `Audience`)

관리자 발송 화면과 서버 `MailService` 가 동일한 `MailTarget.parse(expr)` 파서를 공유합니다.

| 조건식 (`MailTarget`) | `MailTable.Audience` | 수신 대상 확정 시점 및 동작 |
|---|---|---|
| `all` | `ALL` | **우편함을 열거나 접속할 때 지연 배달** (`deliverBroadcasts`). 발송 이후 새로 접속한 신규 유저도 공개 기간(`starts_at ~ expires_at`) 안에 접속하면 동일하게 받습니다 |
| `online` | `LISTED` | 발송 순간 현재 서버에 접속 중인 플레이어들에게 즉시 `MailBoxTable` 행 생성 |
| `registered` | `LISTED` | 발송 순간까지 `pichuhouse_player_data` 에 등록된 모든 플레이어에게 일괄 배달 |
| `player:이름1,이름2` | `LISTED` | 마인크래프트 닉네임 또는 `닉네임#태그` 로 지정한 플레이어(최대 `100`명). **한 명이라도 DB 에 없으면 전체 발송을 취소**하고 누락 명단 반환 |

---

## 2. DB 스키마 및 소프트 삭제 설계

- **`pichuhouse_mail` (`MailTable` — 불변 우편 원본)**: `id`, `kind`(`SYSTEM`/`EVENT`/`FRIEND`), `icon`, `sender`, `title`, `body`, `coins`/`mastercoin`/`prismcoin`, `items`(`ItemStack.CODEC.listOf()` JSON), `audience`, `target`, `starts_at`(예약 발송 지원), `expires_at`(`NULL` = 무기한), `created_by`
- **`pichuhouse_mail_box` (`MailBoxTable` — 플레이어별 상태)**: 복합 기본 키 `(mail_id, uuid)` + `read_at`, `kept`, `claimed_at`, `deleted_at`, `delivered_at`
  - **소프트 삭제 (`deleted_at`)**: 삭제 시 행을 `DELETE` 하지 않고 `deleted_at` 시각만 채워 `audience = ALL` 브로드캐스트 우편이 다시 배달되는 것을 방지합니다.
  - **노출 기간**: 만료된 우편도 `7일`(`EXPIRED_VISIBLE`) 동안 목록에 남으며, 보관(`kept = 1`)한 우편은 만료 후에도 계속 유지됩니다.

---

## 3. 보상 수령 동시성 제어 (`MailService.claim`)

1. 플레이어 UUID 를 메모리 `claiming` 집합에 넣어 연타 요청을 차단합니다.
2. 단일 DB 트랜잭션 안에서 대상 행을 **`SELECT ... FOR UPDATE` 로 잠그고**(`lock` / `lockClaimable`), `claimed_at IS NULL` 조건부 `UPDATE`(`markClaimed`)를 수행한 뒤 **같은 트랜잭션 안에서 `playerData.deposit(..., CurrencyReason.MAIL_REWARD)` 로 재화와 원장을 커밋**합니다.
3. 커밋 완료 후 메인 스레드에서 `NodapPlayers[player]?.reload()` 로 잔액을 동기화하고, 첨부 아이템을 인벤토리에 지급합니다(공간 부족분은 발밑 드롭).

:::warning[삭제 보호 규칙]
보관 중(`kept == true`)이거나 아직 수령 가능한 보상이 남아 있는(`claimable(now) == true`) 우편은 서버 트랜잭션(`onDelete`)에서도 삭제를 차단합니다.
:::

---

## 4. 다른 서버 도메인에서 시스템 보상 우편 보내기

```kotlin title="타 도메인 트랜잭션 안에서 시스템 보상 우편 발송 (예시)"
Database.async {
    transaction {
        MailService.sendSystemReward(
            db = this,
            title = "이벤트 정산 보상",
            body = "참여 보상이 도착했습니다.",
            currency = mapOf(CurrencyType.POKECOIN to 1000L),
            recipients = winnerUuids,
            now = Instant.now(),
            expiresAt = Instant.now().plus(Duration.ofDays(30)),
        )
    }
}.thenOnServer(server) {
    MailService.notifyRecipients(server, winnerUuids.toSet(), "이벤트 정산 보상")
}
```

## 명령어 (`MailCommand`)

- `/우편` (`/mail`, 권한 `0`): 내 우편함 UI(`MailboxUI`) 열기
- `/우편 보내기` (`/mail send`, 권한 `2`): 관리자 우편 발송기 UI(`MailSenderUI`) 열기 (핫바 첨부 체크 시 서버가 관리자 핫바 아이템을 직접 복사)

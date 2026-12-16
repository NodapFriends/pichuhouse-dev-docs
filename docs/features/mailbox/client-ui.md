---
sidebar_position: 2
title: 클라이언트 MVVM (우편함 · 발송기)
description: "ClientMailbox · ViewerCount 알림 제어, MailboxViewModel 세션·목록 유지 UX, MailSenderViewModel 초안 검증"
---

# 우편함 클라이언트 — 우편함 & 관리자 발송기 MVVM

클라이언트 우편 도메인(`src/client/.../features/mailbox/`)은 일반 유저용 **우편함(`MailboxUI` · `MailboxViewModel`)** 과 관리자용 **우편 발송기(`MailSenderUI` · `MailSenderViewModel`)** 두 화면으로 구성됩니다.

---

## 1. 클라이언트 Model 과 알림 억제 (`ClientMailbox` · `MailboxNotifier`)

- **`ClientMailbox`**: `MailboxModel` 인터페이스의 실제 RPC 구현체입니다(디버그 프리뷰 `/pichumail` 은 인메모리 `OfflineMailbox` 주입).
- **열려 있을 때 중복 채팅 알림 방지 (`ViewerCount`)**: `MailboxPackets.NOTIFY` 도착 시 우편함이 닫혀 있으면 `MailboxNotifier` 가 인게임 알림을 띄우고, 이미 열려 있는 동안(`mailboxViewers` > 0)에는 외부 알림을 억제하고 `MailboxViewModel` 이 화면 내부 토스트(`MailboxEvent.NewMail`)와 목록 갱신으로 처리합니다.

---

## 2. 우편함 화면 (`MailboxViewModel` · `MailboxUI`)

- **세션 유지 (`MailboxSession`)**: 좌측 탭(`ALL`/`SYSTEM`/`EVENT`/`FRIEND`/`KEPT`), 상단 필터(`ALL`/`UNREAD`/`GIFT`), 검색어, 선택 우편 ID 를 유지해 창을 닫았다 다시 열어도 보던 위치가 보존됩니다.
- **클릭 시 목록 이탈 방지**: `"안 읽음(UNREAD)"` 필터에서 우편을 눌러 읽음 처리해도 즉시 목록에서 사라지지 않고, 필터·탭·검색어를 다시 고르거나 서버 새 목록이 도착할 때만 재필터링합니다.
- **기한 D-day 및 긴급 표시 (`MailRow`)**: 수령 가능한 보상의 남은 기한을 계산해 `ddayShown` / `urgent` 플래그를 노출합니다.
- **낙관적 보관 토글 (`KEEP`)**: 보관 별표 토글은 UI 에 즉시 반영하고, 서버 DB 반영이 실패한 경우에만 목록을 재동기화합니다.

---

## 3. 관리자 우편 발송기 (`MailSenderViewModel` · `MailSenderUI`)

- **입력 폼 보존 (`MailSenderForm`)**: 창을 닫아도 작성 내용이 유지되며, 발송 성공 시 `clearAfterSend()` 가 제목·본문·첨부물만 비우고 보낸 사람·대상 조건식·기간은 유지해 연속 발송을 돕습니다.
- **서버 동일 규칙 실시간 검증 (`DraftProblem`)**: `MailTarget.parse`, 시작 시각 포맷(`BadStart`), 최대 일수(`MailDraft.MAX_DAYS`), 최대 본문 길이(`MailDraft.MAX_BODY`), 핫바 첨부 시 빈 핫바(`NoHotbarItems`), `MailDraft.validate()` 를 실시간 검증합니다.

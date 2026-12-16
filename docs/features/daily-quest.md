---
sidebar_position: 9
title: 일일 퀘스트 (Daily Quest)
description: "DailyQuestManager, BundleQuest 완료 보상 묶음, 자정 리셋 시 미수령 보상 우편 자동 발송 트랜잭션"
---

# 일일 퀘스트 (`repeatquests/DailyQuestManager`)

코어 [`Quest` 엔진](../server/quest.md)과 [`RepeatQuestCycle`](../server/quest.md#반복-퀘스트-유틸리티-repeatquestcycle), [`GlobalScheduler.DAILY`](../server/scheduler-and-utils.md#2-전역-벽시계-스케줄러-globalscheduler), [`MailService`](./mailbox/overview.md#4-다른-서버-도메인에서-시스템-보상-우편-보내기) 를 조합해 매일 자정 개인 일일 퀘스트와 완료 보상을 운영하는 도메인입니다.

---

## 구성 및 동작 흐름

1. **일일 퀘스트 + 완료 묶음(`BundleQuest`) 동시 부여**:
   - 매일 자정(`GlobalScheduler.DAILY`) 또는 당일 첫 접속(`PLAYER_DATA_LOADED`) 시 플레이어마다 후보 풀(`DailyQuestManager.pool`)에서 무작위로 `QUESTS_PER_DAY`(`3`개)의 개인 퀘스트를 뽑아 생성합니다.
   - 뽑힌 3개 퀘스트의 UUID 목록을 하위 조건으로 삼는 **일일 완료 퀘스트(`BundleQuest`, `tag = "daily"`)** 1개를 함께 생성해 총 `4`개를 부여합니다.
2. **기한 내 직접 수령 (`QUEST_CLAIM`)**:
   - 당일 자정 전에 일일 퀘스트 3개를 모두 달성하면 `BundleQuest` 가 자동 완료되며, 플레이어가 수령(`claim`)할 때 `PichuhouseEvents.QUEST_CLAIM` 리스너가 `BUNDLE_REWARD` 포케코인을 `CurrencyReason.QUEST_REWARD` 사유로 즉시 입금합니다.
3. **자정 리셋 시 미수령 완료 보상 우편 발송 (`mailUnclaimed`)**:
   - 조건을 모두 달성해 `BundleQuest` 가 완료됐지만 자정이 지날 때까지 수령 버튼을 누르지 못한 보상은 `RepeatQuestCycle.afterReset` 훅에서 우편으로 자동 전환합니다.
   - 단일 DB 트랜잭션 안에서 `questMember.claimExpired(TAG, BundleQuest.TYPE.id, now)` 로 오프라인 유저를 포함한 전체 미수령 완료 건을 수령 처리함과 동시에 `MailService.sendSystemReward(...)` 로 보상 우편(수령 기한 `30일`)을 생성합니다(며칠 치가 밀렸으면 플레이어별 건수를 합산해 한 통으로 발송).

## 운영 · 테스트 팁

- `ServerFeatures.ALL` 에서 반드시 **`QuestManager` 뒤**에 위치해야 합니다.
- 자정을 기다리지 않고 일일 리셋과 미수령 우편 발송을 즉시 검증하려면 `GlobalScheduler.DAILY.call()` 을 호출합니다.

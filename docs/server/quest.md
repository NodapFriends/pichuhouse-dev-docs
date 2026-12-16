---
sidebar_position: 4
title: Quest
description: "QuestData / QuestType / QuestManager 엔진, 진행·완료·수령 이벤트, tag 와 RepeatQuestCycle 반복 퀘스트 유틸리티"
---

# Quest (`core/quest`)

`src/server/kotlin/org/cupelt/pichuhouse/server/core/quest/` 는 개인·공동·전역 퀘스트의 영속화, 동시 기여 합산, 완료 판정, 멀티서버 캐시 동기화를 담당하는 **퀘스트 엔진**입니다. 개별 퀘스트 타입은 "어떤 조건에서 진행도를 올릴지"만 구현합니다.

| 클래스 / 파일 | 역할 |
|---|---|
| `QuestData` · `QuestType` · `QuestScope` | 퀘스트 베이스 클래스, 타입 레지스트리(Codec 직렬화), 참여 범위(`PERSONAL` / `GROUP` / `GLOBAL`) |
| `QuestManager` (`ServerFeature`) | 테이블 등록, `PLAYER_DATA_LOADED`/`UNLOAD` 연동 캐시 관리, 생성·할당·해제·삭제·조회 API |
| `QuestSync` (`ServerFeature`) | Redis `quest` 채널 기반 멀티서버 캐시 동기화 |
| `QuestTable` · `QuestMemberTable` | `pichuhouse_quest` (본체) 및 `pichuhouse_quest_member` (참여자·기여도·수령 시각) |
| `CatchQuest` · `BundleQuest` | 기본 내장 퀘스트 타입 (포켓몬 포획, 하위 퀘스트 묶음 완료) |
| `RepeatQuestCycle` (`features/repeatquests/`) | `GlobalScheduler` + `QuestData.tag` 기반 일일·주간 반복 개인 퀘스트 자동 관리 유틸리티 |

## 데이터 모델 규칙

| 속성 / 개념 | 동작 규칙 |
|---|---|
| 범위 (`scope: QuestScope`) | 클래스가 아니라 **인스턴스 값**입니다. 동일한 `QuestData` 서브클래스로 개인(`PERSONAL`, 1명)·공동(`GROUP`, N명)·전역(`GLOBAL`, 전원) 퀘스트를 모두 생성할 수 있습니다 |
| 공유 진행도 (`progress`) | `0..goal`. 여러 서버에서 동시에 기여해도 DB 에서 `LEAST(progress + ?, goal)` 로 합산됩니다 |
| 개인 기여도 (`contributionOf(uuid)`) | 참여자별 누적 기여량 |
| 완료 (`completedAt` / `completed`) | `progress >= goal` 도달 시 `completed_at IS NULL` 조건부 UPDATE 로 **전체 서버 중 딱 한 서버에서만** 최초 1회 확정됩니다 |
| 보상 수령 (`claimedAt(uuid)` / `isClaimed(uuid)`) | 완료 후 참여자마다 각자 1회 `claim(player)` 가능 (`claimed_at IS NULL` 조건부 UPDATE) |
| 기한 (`outdatedAt` / `isOutdated()`) | 지정 시각 이후에는 기여·완료·수령이 모두 차단됩니다 (`null` 이면 무기한) |
| 분류 태그 (`tag: String?`) | `1..32` 자 분류 키(예: `"daily"`, `"weekly"`). 같은 태그의 퀘스트를 일괄 조회하거나 만료시킬 때 사용합니다 |

## 새 퀘스트 타입 작성하기

`QuestData(scope, goal)` 를 상속하고 `QuestType.register(id, codec)` 로 등록합니다.

```kotlin title="커스텀 퀘스트 타입 작성 패턴 (예시)"
class CustomActionQuest(
    scope: QuestScope,
    goal: Long,
    val targetId: String? = null, // 조건 설정값(불변). 진행 카운터는 여기에 두지 않음!
) : QuestData(scope, goal) {

    override val type get() = TYPE

    override val defaultKey: String
        get() = if (targetId == null) super.defaultKey else "${super.defaultKey}.specific"

    override fun translationArgs(): Array<Any> =
        if (targetId == null) arrayOf(goal) else arrayOf(goal, targetId)

    private var unsubscribe: (() -> Unit)? = null

    override fun onLoad() {
        unsubscribe = SomeServerEvent.subscribe { e ->
            if (targetId != null && e.targetId != targetId) return@subscribe
            if (isMember(e.player.uuid)) contribute(e.player, 1)
        }
    }

    override fun onUnload() {
        unsubscribe?.invoke()
        unsubscribe = null
    }

    companion object {
        val TYPE: QuestType<CustomActionQuest> = QuestType.register(
            "custom_action",
            RecordCodecBuilder.create { inst ->
                inst.group(
                    QuestScope.CODEC.fieldOf("scope").forGetter(CustomActionQuest::scope),
                    Codec.LONG.fieldOf("goal").forGetter(CustomActionQuest::goal),
                    Codec.STRING.optionalFieldOf("target_id")
                        .forGetter { Optional.ofNullable(it.targetId) },
                ).apply(inst) { scope, goal, target ->
                    CustomActionQuest(scope, goal, target.orElse(null))
                }
            }
        )
    }
}
```

### 작성 시 핵심 체크포인트

1. **`ServerFeature.init()` 에서 `TYPE` 사전 초기화 필수**: Kotlin `companion object` 는 클래스가 처음 참조될 때 초기화됩니다. 서버 시작(`QuestManager.load`)이나 플레이어 접속 시 DB 에서 퀘스트를 역직렬화하기 전에 등록돼 있어야 하므로 `QuestManager.init()` 또는 해당 도메인의 `ServerFeature.init()` 에서 `CustomActionQuest.TYPE` 을 한 번 참조해 두세요.
2. **Codec 직렬화 범위**: `codec` 에는 생성자에 들어가는 **`scope`, `goal` 및 고유 조건 필드**만 넣습니다(`id`, `progress`, `outdatedAt`, `completedAt`, `tag`, 번역 키는 별도 DB 컬럼에 저장됩니다). 추후 필드를 늘릴 수 있도록 선택 조건은 `optionalFieldOf` 를 권장합니다.
3. **수명주기 훅**:
   - `onLoad()` / `onUnload()`: 캐시 적재 시 구독 연결 및 해제
   - `onComplete()`: 완료를 확정한 서버에서 `QUEST_COMPLETE` 이벤트 직전에 1회 호출
   - `onQuestCompleted(otherId: UUID)`: 다른 퀘스트가 완료됐을 때(타 서버 확정 포함) 호출 — `BundleQuest` 처럼 하위 퀘스트 완료 수를 세는 타입에서 사용
4. **외부 상태 기반 진행도 갱신 (`raiseProgress`)**: 누적 `+N` 기여가 아니라 "완료된 하위 퀘스트 개수"처럼 DB 상태로 진행도가 결정되는 타입은 `protected fun raiseProgress(compute: DbScope.() -> Long)` 을 호출합니다.
5. **번역 키**: `title()` / `description()` 은 `Component.translatable` 을 생성하며, 기본 키 접두사(`defaultKey`)는 기존 데이터 호환을 위해 `quest.pichuhouse_client.<type_id>` 형식입니다. 번역 문자열 파일 위치는 `src/client/resources/assets/pichuhouse/lang/ko_kr.json` (및 `en_us.json`)입니다.

## `QuestManager` API (생성 · 부여 · 조회 · 삭제)

**모든 공개 메서드는 서버 메인 스레드에서 호출하며, 반환되는 `CompletableFuture` 역시 서버 메인 스레드에서 완료됩니다.**

| 메서드 | 설명 |
|---|---|
| `QuestManager.create(quest, members = emptyList())` | 퀘스트 생성 및 DB 저장 (`PERSONAL` 은 `members` 정확히 1명, `GROUP` 은 0명 이상, `GLOBAL` 은 비움). 생성 전에 지정한 `outdatedAt`·`tag`·`titleKey`·`descriptionKey` 가 함께 저장됨 |
| `quest.save()` | 생성 이후 조건 필드나 `outdatedAt`·`tag`·번역 키를 변경했을 때 DB 반영 및 타 서버 재로드 알림 |
| `QuestManager.assign(quest, uuid)` | `GROUP` 퀘스트에 참여자 추가 |
| `QuestManager.unassign(quest, uuid)` | `GROUP` 퀘스트에서 참여자 제외 (해당 플레이어의 기여·수령 기록도 삭제) |
| `QuestManager.delete(quest)` | 퀘스트 및 참여 기록 삭제 (`ON DELETE CASCADE`) + 모든 서버 캐시에서 제거 |
| `QuestManager[id]` | 현재 서버 캐시에 올라온 `QuestData?` 조회 |
| `QuestManager.quests(player, includeNoDeadline = true)` | 플레이어가 참여 중(전역 포함)이고 기한이 남은 활성 퀘스트 목록(캐시) |
| `QuestManager.questsOf<T>(player)` | `quests(player)` 중 특정 퀘스트 타입 `T` 만 필터링 |
| `QuestManager.find(player, at = Instant.now())` | DB 에서 특정 시점 기준 퀘스트 이력 비동기 조회 (캐시 밖 퀘스트는 읽기 전용 사본으로 반환되어 `contribute`·`claim` 불가) |

## 완료 및 보상 지급 (`PichuhouseEvents`)

| 이벤트 | 발행 시점 및 횟수 | 용도 |
|---|---|---|
| `PichuhouseEvents.QUEST_COMPLETE` (`QuestCompleteEvent(quest)`) | 목표 도달을 확정한 서버의 메인 스레드에서 **퀘스트당 1회** | 전체 공지, 연쇄 퀘스트 해금 등 |
| `PichuhouseEvents.QUEST_CLAIM` (`QuestClaimEvent(player, quest)`) | `quest.claim(player)` 가 성공한 서버의 메인 스레드에서 **플레이어당 1회** | 재화·아이템 등 개인 보상 지급 |

## 반복 퀘스트 유틸리티 (`RepeatQuestCycle`)

일일·주간 퀘스트처럼 주기적으로 이전 퀘스트를 만료시키고 개인 퀘스트를 새로 부여할 때는 `RepeatQuestCycle` (`src/server/.../features/repeatquests/RepeatQuestCycle.kt`) 유틸리티를 사용합니다.

```kotlin title="일일 반복 퀘스트 구성 (예시)"
object MyDailyQuestService : ServerFeature {
    private val cycle = RepeatQuestCycle(
        tag = "my_daily",                    // quest.tag 에 기록될 식별자 (1..32자)
        schedule = GlobalScheduler.DAILY,    // 울릴 스케줄 (매일 자정 등)
        maxPerCycle = 3,                     // 주기당 플레이어에게 부여할 최대 개수
    ) { uuid ->
        // 호출될 때마다 반드시 새 PERSONAL QuestData 인스턴스들을 생성해 반환
        listOf(
            CatchQuest(QuestScope.PERSONAL, goal = 5),
            CatchQuest(QuestScope.PERSONAL, goal = 3, species = "cobblemon:pikachu"),
        )
    }

    override fun init() = cycle.init()
}
```

- **`ServerFeatures.ALL` 순서**: `RepeatQuestCycle` 은 `PLAYER_DATA_LOADED` 시 활성 태그 퀘스트 존재 여부를 확인하므로 `ServerFeatures.ALL` 에서 `QuestManager` 뒤에 배치합니다.
- **내장 안전장치**: 생성 시 `outdatedAt` 을 다음 예약 시각으로 자동 지정하고, 정각 리셋 시 미완료 이전 주기 퀘스트를 DB 에서 일괄 만료시킨 뒤 Redis `repeat_quest` 채널로 모든 서버에 전파하며, `afterReset` 훅(미수령 보상 우편 발송 등)과 오프라인 접속 시 자동 보충을 지원합니다.

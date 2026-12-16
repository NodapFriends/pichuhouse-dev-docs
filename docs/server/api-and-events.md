---
sidebar_position: 7
title: 서버 API · 이벤트 · 명령어
description: "ToastAPI, VelocityServerAPI / TransitionTeleport / CrossServerTeleport, PichuEvent / PichuhouseEvents / BattleTurnEvents, CommandRegister, PlayerPokemon"
---

# 서버 API · 이벤트 · 명령어

여러 서버 도메인이 공통으로 호출하는 알림(`ToastAPI`), 서버·차원 이동(`VelocityServerAPI` · `TransitionTeleport` · `CrossServerTeleport`), 이벤트 버스(`PichuEvent` · `BattleTurnEvents`), 명령어 등록(`CommandRegister`), 포켓몬 조회(`PlayerPokemon`) 유틸리티 레퍼런스입니다.

---

## 1. 글로벌 토스트 알림 (`ToastAPI`)

`org.cupelt.pichuhouse.server.api.ToastAPI` 는 플레이어 화면 상단 중앙에 아이콘 + 한 줄 텍스트 + 하단 진행 타이머로 구성된 비간섭형 알림(클릭 불가)을 띄웁니다.

| 메서드 | 시그니처 / 반환 | 동작 |
|---|---|---|
| `ToastAPI.show` (단일) | `fun show(player: ServerPlayer, text: Component, icon: ItemStack = ItemStack.EMPTY, priority: ToastPriority = ToastPriority.NORMAL, duration: Duration = DEFAULT_DURATION, id: UUID = UUID.randomUUID()): UUID` | 토스트를 전송하고 식별자 `UUID` 를 반환합니다 |
| `ToastAPI.show` (다중) | `fun show(players: Iterable<ServerPlayer>, text: Component, ...): UUID` | 여러 플레이어에게 **동일한 `id`** 로 토스트를 띄웁니다(이후 해당 `id` 로 일괄 제거·갱신 가능) |
| `ToastAPI.remove` | `fun remove(player: ServerPlayer, id: UUID)` | 만료 시간 전에 특정 토스트를 즉시 닫습니다(이미 닫혔으면 무시) |
| `ToastAPI.clear` | `fun clear(player: ServerPlayer)` | 해당 플레이어의 모든 글로벌 토스트를 지웁니다 |
| `ToastAPI.playerHead` | `fun playerHead(profile: GameProfile): ItemStack` | `icon` 인자에 바로 넘길 수 있는 플레이어 머리 `ItemStack` 생성 헬퍼 |

- **`ToastPriority` (`LOW` < `NORMAL` < `HIGH` < `URGENT`)**: 우선순위가 높을수록 위쪽에 배치되며 `HIGH` 이상은 강조색(`.accent`) 타이머로 그려집니다.
- **제자리 갱신 & 무한 유지**: 동일 `id` 로 `show` 를 다시 호출하면 새로 쌓지 않고 기존 자리의 텍스트·타이머만 갱신합니다. `duration = Duration.INFINITE` 로 보내면 타이머를 숨기고 `remove` 할 때까지 유지됩니다.

```kotlin
import kotlin.time.Duration.Companion.seconds

val toastId = ToastAPI.show(
    player = targetPlayer,
    text = Component.literal("${sender.name.string} 님의 요청이 도착했습니다."),
    icon = ToastAPI.playerHead(sender.gameProfile),
    priority = ToastPriority.HIGH,
    duration = 30.seconds,
)
ToastAPI.remove(targetPlayer, toastId)
```

---

## 2. 서버 이동과 트랜지션 텔레포트

화면 도트 트랜지션(`Transition`) 연출과 멀티서버(Velocity + Redis) 이동을 끊김 없이 연결하는 세 계층입니다. 모두 **서버 메인 스레드**에서 호출합니다.

| 목적 | 사용할 API |
|---|---|
| 같은 서버이든 다른 서버(`region`)이든 상관없이 **특정 좌표**로 트랜지션과 함께 이동 | `VelocityServerAPI.teleport(player, region, dimension, pos)` (또는 `CrossServerTeleport.toPosition(...)`) |
| 같은 서버이든 다른 서버이든 **특정 닉네임의 플레이어 위치**로 트랜지션과 함께 이동 | `CrossServerTeleport.toPlayer(player, targetName)` |
| **현재 서버 내부**(다른 차원 포함)의 `ServerLevel` 좌표로 트랜지션과 함께 이동 | `TransitionTeleport.teleport(player, level, pos, yaw, pitch)` |
| 비동기 사전 작업(`ready` future) 완료 후 **다른 서버로 접속만 전환** (트랜지션 포함) | `TransitionTeleport.transfer(player, serverName, ready, holdUntilRelease, onFail)` |
| 트랜지션 연출 없이 즉시 프록시 서버 전환만 수행 | `VelocityServerAPI.transferTo(player, serverName)` |

- **`VelocityServerAPI`**: `region` 은 서버별 DB 격리 키로 사용합니다(미설정 시 `"local"`). 전용 서버이면서 `region` 이 설정된 경우(`behindVelocity == true`) 플레이어 최초 접속 시 `bungeecord:main` 의 `GetServer` 로 실제 Velocity 서버명과 일치하는지 자동 검증합니다.
- **`TransitionTeleport.transfer`**: 화면 덮기(10틱)와 `ready: CompletableFuture<*>` 를 `CompletableFuture.allOf` 로 동시 대기하며, `ready` 실패 시 이동을 취소하고 화면을 즉시 걷은 뒤 `onFail` 을 호출합니다(100틱 타임아웃 안전장치 내장).
- **`CrossServerTeleport`**: 출발 서버가 Redis `tp:<uuid>`(TTL 30초)에 예약을 기록하고 `HOLD_UNTIL_RELEASE` 상태로 넘기면, 도착 서버가 `PLAYER_LOGIN` 시 `GETDEL` 로 꺼내 TP 시킨 뒤 `RELEASE` 를 보내 단 한 번의 트랜지션으로 이어집니다.

---

## 3. 이벤트 버스 (`events/` & `BattleTurnEvents`)

### `PichuEvent<T>` (`src/server/.../events/PichuEvent.kt`)

```kotlin
val MY_EVENT = PichuEvent<MyEventPayload>()

val unsubscribe: () -> Unit = MY_EVENT.subscribe { e -> /* ... */ }
MY_EVENT += { e -> /* 상시 구독 */ }
MY_EVENT -= listenerRef
MY_EVENT.once { e -> /* 1회 실행 후 자동 해제 */ }

MY_EVENT.call(MyEventPayload(...)) // 원칙: 서버 메인 스레드에서 호출
```

- 리스너 내부 예외는 `PichuEvent` 가 잡아 에러 로그만 남기므로 다른 리스너 실행을 막지 않습니다.

### 코어 이벤트 목록 (`PichuhouseEvents`)

| 상수 | 페이로드 타입 | 발행 시점 (모두 서버 메인 스레드) |
|---|---|---|
| `PLAYER_LOGIN` | `ServerPlayer` | 플레이어가 서버에 접속한 직후 (DB·Redis 연결 여부와 무관하게 항상 호출) |
| `PLAYER_LOGOUT` | `ServerPlayer` | 플레이어가 서버에서 퇴장했을 때 |
| `PLAYER_DATA_LOADED` | `ServerPlayer` | 접속 후 비동기 DB 로드 및 `NodapPlayers[player]` 캐시 적재 완료 직후 |
| `PLAYER_DATA_UNLOAD` | `ServerPlayer` | 퇴장 시 `NodapPlayers[player]` 캐시에서 제거되기 **직전** (아직 캐시 조회 가능) |
| `QUEST_COMPLETE` | `QuestCompleteEvent(quest)` | 퀘스트 목표 도달을 확정한 서버에서 퀘스트당 1회 |
| `QUEST_CLAIM` | `QuestClaimEvent(player, quest)` | `quest.claim(player)` 가 성공했을 때 플레이어당 1회 |
| `ASCENSION_EVENT` | `AscensionEvent(pokemon, ascensionLevel)` | 포켓몬 돌파가 실행될 때 |

### 배틀 턴 · 행동 이벤트 (`BattleTurnEvents`)

Cobblemon 기본 이벤트(`CobblemonEvents.BATTLE_*`)가 제공하지 않는 세밀한 턴·기술·피해·상태 변화를 Showdown Instruction 디스패치 시점(연출 순서)에 맞춰 발행하는 서버 전용 이벤트 모음입니다(`org.cupelt.pichuhouse.server.features.battle.BattleTurnEvents`).

| 이벤트 상수 | 페이로드 데이터 클래스 | 설명 |
|---|---|---|
| `TURN_START` | `TurnStart(battle: PokemonBattle, turn: Int)` | 새 턴 시작 (기술 선택 직전) |
| `TURN_END` | `TurnEnd(battle: PokemonBattle, turn: Int)` | 턴 종료 (`\|upkeep\|` 정산 직후) |
| `MOVE_USED` | `MoveUsed(battle, user: BattlePokemon, move: MoveTemplate, targets: List<BattlePokemon>)` | 기술 사용 (범위기는 피격 대상 전체, 자가/필드기는 빈 리스트 가능) |
| `CANT_MOVE` | `CantMove(battle, pokemon: BattlePokemon, reason: String)` | 행동 불능 (`reason`: `"par"`, `"slp"`, `"flinch"`, `"recharge"` 등 Showdown 원문) |
| `MISS` | `Miss(battle, user: BattlePokemon?, target: BattlePokemon?)` | 기술 빗나감 |
| `DAMAGE` | `HpChange(battle, pokemon, amount: Int, hp: Int, maxHp: Int, source: String?)` | 피해 발생 (`amount` 양수. 기술 직격이면 `source == null`, 도트·아이템·반동이면 `"psn"`, `"item: Life Orb"`, `"Recoil"` 등) |
| `HEAL` | `HpChange(battle, pokemon, amount: Int, hp: Int, maxHp: Int, source: String?)` | 체력 회복 (`amount` 양수) |
| `CRIT` | `Hit(battle, target: BattlePokemon)` | 급소 명중 |
| `SUPER_EFFECTIVE` | `Hit(battle, target: BattlePokemon)` | 효과가 굉장함 |
| `RESISTED` | `Hit(battle, target: BattlePokemon)` | 효과가 별로임 |
| `IMMUNE` | `Hit(battle, target: BattlePokemon)` | 효과 없음 |
| `SWITCH` | `Switch(battle, actor: BattleActor, pokemon: BattlePokemon, forced: Boolean)` | 교체 등장 (직접·기절 후 교체는 `forced = false`, 강제 교체기는 `forced = true`) |
| `FAINT` | `Faint(battle, pokemon: BattlePokemon)` | 기절 |
| `STATUS` | `Status(battle, pokemon: BattlePokemon, status: String)` | 상태이상 부여 (`"brn"`, `"par"`, `"slp"`, `"frz"`, `"psn"`, `"tox"`) |
| `CURE_STATUS` | `Status(battle, pokemon: BattlePokemon, status: String)` | 상태이상 회복 |
| `STAT_CHANGE` | `StatChange(battle, pokemon: BattlePokemon, stat: String, stages: Int)` | 랭크 변화 (`stat`: `"atk"`, `"def"`, `"spa"`, `"spd"`, `"spe"`, `"accuracy"`, `"evasion"`, 상승 양수 / 하락 음수) |

---

## 4. 명령어 등록 유틸리티 (`CommandRegister` · `INodapCommand`)

`org.cupelt.pichuhouse.server.core.commands.INodapCommand` 를 구현한 뒤, 도메인 `ServerFeature.init()` 에서 **`CommandRegister.register(MyCommand)`** 로 등록합니다(중앙 `CommandRegister.kt` 파일을 직접 수정하지 않습니다).

```kotlin title="명령어 구현 및 등록 패턴 (예시)"
object ExampleCommand : INodapCommand {
    override fun register(dispatcher: CommandDispatcher<CommandSourceStack>) {
        // 영문 명령어와 한국어 별칭을 함께 등록하는 것이 관례
        for (literal in listOf("example", "예시")) {
            // 다른 모드가 먼저 등록한 동명 루트 명령어 노드를 제거하고 덮어쓰기
            remove(dispatcher.root, literal)

            dispatcher.register(
                Commands.literal(literal)
                    .requires { it.hasPermission(0) } // 일반 유저 0, 관리자 2
                    .then(
                        Commands.argument("target", StringArgumentType.word())
                            .suggests { ctx, builder ->
                                SharedSuggestionProvider.suggest(
                                    PlayerPresence.onlineNames(ctx.source.server),
                                    builder,
                                )
                            }
                            .executes { ctx -> 1 }
                    )
            )
        }
    }
}

// ServerFeature.init() 에서 등록 (서버 시작 및 /reload 마다 자동 반영)
CommandRegister.register(ExampleCommand)
```

---

## 5. 포켓몬 조회 · 명령어 인자 유틸리티 (`PlayerPokemon` · `PokemonCommandArgs`)

포켓몬별 커스텀 서버 데이터를 다루는 도메인과 관리자 명령어가 공통으로 사용하는 유틸리티입니다(서버 메인 스레드 전용).

### `PlayerPokemon` (`org.cupelt.pichuhouse.server.features.pokemon.PlayerPokemon`)

요청한 `ServerPlayer` 의 파티와 PC 안에서만 포켓몬을 찾으므로, 클라이언트가 타인의 포켓몬 UUID 를 위조해 보내더라도 본인 소유가 아니면 조회되지 않습니다.

| 메서드 | 시그니처 | 설명 |
|---|---|---|
| `PlayerPokemon.find` | `fun find(player: ServerPlayer, id: UUID): Pokemon?` | 플레이어의 파티에서 먼저 찾고, 없으면 PC 에서 탐색 |
| `PlayerPokemon.findAll` | `fun findAll(player: ServerPlayer, request: PokemonIdsRequest): List<Pokemon>` | 요청 UUID 목록(중복 제거, 최대 `PokemonIdsRequest.MAX_IDS` 개 제한) 중 해당 플레이어 소유 포켓몬만 반환 |
| `PlayerPokemon.all` | `fun all(player: ServerPlayer): List<Pokemon>` | 플레이어의 파티 + PC 보유 포켓몬 전체 목록 |
| `PlayerPokemon.inPartySlot` | `fun inPartySlot(player: ServerPlayer, slot: Int): Pokemon?` | `1..6` 번(1-based) 파티 슬롯의 포켓몬 조회 |
| `PlayerPokemon.speciesId` | `fun speciesId(pokemon: Pokemon): String` | 포켓몬 종 식별자 문자열(예: `"cobblemon:pikachu"`) |

### `PokemonCommandArgs` (`org.cupelt.pichuhouse.server.features.pokemon.command.PokemonCommandArgs`)

관리자 명령어에서 `<플레이어> <파티 슬롯 1..6>` 인자를 일관되게 파싱하고 피드백 메시지를 보내는 Brigadier 헬퍼입니다.

- `PokemonCommandArgs.player()` / `PokemonCommandArgs.slot()`: `"target"` (`EntityArgument.player()`) 및 `"slot"` (`1..6` 정수) 인자 빌더
- `PokemonCommandArgs.pokemon(ctx): Pair<ServerPlayer, Pokemon>?`: 대상 플레이어와 해당 슬롯의 포켓몬을 함께 꺼내며, 슬롯이 비어 있으면 자동으로 실패 메시지를 보내고 `null` 반환
- `PokemonCommandArgs.label(player, pokemon): String`, `ok(ctx, message, broadcast = true)`, `fail(ctx, message): Int`

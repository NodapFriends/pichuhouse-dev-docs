---
sidebar_position: 2
title: DB
description: "Database.async, thenOnServer, DbScope 전체 API, Tables.register 우선순위, 스키마·마이그레이션, 동시성 패턴"
---

# DB (`core/db`)

영구 데이터는 모두 MariaDB(MySQL 호환)에 저장합니다. `src/server/kotlin/org/cupelt/pichuhouse/server/core/db/` 패키지가 비동기 커넥션 풀, 스코프 격리 쿼리, 도메인별 테이블 등록(`Tables.register`), 스키마 마이그레이션 헬퍼를 제공합니다.

| 파일 | 역할 |
|---|---|
| `Database.kt` | HikariCP 커넥션 풀 + 전용 스레드 풀(`pichuhouse-db-N`), `Database.async`, `CompletableFuture.thenOnServer` |
| `DbScope.kt` | SQL 실행 및 마이그레이션 메서드가 모인 receiver 스코프 (`internal` 생성자) |
| `Table.kt` | `TableDefinition`(테이블명·스키마·마이그레이션), `Table`(쿼리 모듈 베이스), `Tables.register`(생성 순서·우선순위 관리) |
| `JdbcExtensions.kt` | `PreparedStatement.bind`, `ResultSet.getUUID`, `ResultSet.getInstant` |
| `DatabaseConfig.kt` | `config/pichuhouse_server-common.toml` 설정 스펙 |

## 핵심 규칙: 메인 스레드에서 DB 를 직접 호출하지 않는다

모든 SQL 실행 함수는 `DbScope` 안에만 정의돼 있고 `DbScope` 생성자는 `internal` 입니다. 따라서 **`Database.async { }` 블록 밖에서는 쿼리 함수를 호출하는 코드 자체가 컴파일되지 않습니다.**

```kotlin
val uuid = player.uuid // 게임 객체에서 필요한 값은 메인 스레드에서 미리 추출

Database.async {
    playerData.getBalance(uuid, CurrencyType.POKECOIN)
}.thenOnServer(
    server = player.server,
    onError = { player.sendSystemMessage(Component.literal("조회 중 오류가 발생했습니다.")) },
) { balance ->
    // 서버 메인 스레드: 플레이어·월드 조작 안전
    if (!player.hasDisconnected()) {
        player.sendSystemMessage(Component.literal("잔액: ${balance.amount()}"))
    }
}
```

### `Database` & `thenOnServer` API

| API | 시그니처 / 설명 |
|---|---|
| `Database.isConnected` | `Boolean` — 커넥션 풀이 정상 기동 중인지 확인 |
| `Database.async { ... }` | `fun <T> async(block: DbScope.() -> T): CompletableFuture<T>`<br/>DB 스레드에서 풀의 커넥션 **1개**를 빌려 블록 끝까지 사용한 뒤 자동 반납합니다. 미연결 상태면 `IllegalStateException("Database is not connected")` 로 실패한 future 를 반환합니다 |
| `future.thenOnServer(...)` | `fun <T> CompletableFuture<T>.thenOnServer(server: MinecraftServer, onError: ((Throwable) -> Unit)? = null, action: (T) -> Unit)`<br/>성공·실패 콜백 모두 `server.execute` 를 통해 **서버 메인 스레드**에서 실행합니다. `onError` 생략 시 에러 로그(`Database task failed`)만 남깁니다 |

:::warning[`thenApply` / `thenAccept` 주의]
`Database.async` 가 반환하는 `CompletableFuture` 에 표준 `thenApply`·`thenAccept` 를 체이닝하면 **DB 스레드**에서 실행됩니다. 게임 상태를 변경하는 마지막 단계는 반드시 `thenOnServer` 를 사용하세요 (`Redis.async` 등 다른 future 에도 공용 사용 가능).
:::

## `DbScope` 전체 API

### 쿼리 및 트랜잭션

| 메서드 | 반환 타입 | 동작 |
|---|---|---|
| `query(sql, vararg params, mapper: (ResultSet) -> T)` | `List<T>` | 여러 행 조회. `mapper` 는 각 행마다 호출됩니다(**내부에서 `rs.next()` 를 직접 호출하지 말 것**) |
| `queryOne(sql, vararg params, mapper: (ResultSet) -> T)` | `T?` | 첫 번째 행만 매핑해 반환하고 없으면 `null` |
| `update(sql, vararg params)` | `Int` | `INSERT` / `UPDATE` / `DELETE` / DDL 실행 후 영향받은 행 수 반환 |
| `insert(sql, vararg params)` | `Long?` | `AUTO_INCREMENT` 테이블 `INSERT` 후 생성된 키 반환 |
| `transaction { ... }` | `T` | 블록 전체를 하나의 트랜잭션(`autoCommit = false`)으로 묶고 정상 종료 시 `commit()`, 예외 발생 시 `rollback()` 후 예외 재전파 (중첩 호출 시 바깥 트랜잭션에 합류) |

### 멱등 마이그레이션 헬퍼 (`information_schema` 기반)

`information_schema` 를 먼저 조회한 뒤 없을 때만 `ALTER TABLE` 을 실행합니다. 새로 추가됐으면 `true`, 이미 있었으면 `false` 를 반환합니다.

| 메서드 | 설명 |
|---|---|
| `columnExists(table, column): Boolean` | 컬럼 존재 여부 확인 |
| `indexExists(table, indexName): Boolean` | 인덱스/유니크 키 존재 여부 확인 |
| `foreignKeyExists(table, constraintName): Boolean` | 외래 키 제약조건 존재 여부 확인 |
| `addColumnIfMissing(table, column, definition): Boolean` | 예: `db.addColumnIfMissing(name, "tag", "VARCHAR(32) NULL AFTER scope")` |
| `addUniqueKeyIfMissing(table, keyName, vararg columns): Boolean` | 복합 유니크 키 추가 |
| `addIndexIfMissing(table, indexName, vararg columns): Boolean` | 일반 인덱스 추가 |
| `addForeignKeyIfMissing(table, constraintName, column, references, onDelete = null): Boolean` | `references` 는 `"other_table(col)"`, `onDelete` 는 `"CASCADE"` / `"SET NULL"` 등 |

## 파라미터 바인딩과 `ResultSet` 확장 (`JdbcExtensions.kt`)

SQL 파라미터는 항상 `?` 플레이스홀더로 넘깁니다. `PreparedStatement.bind` 가 아래 규칙으로 자동 변환합니다.

| Kotlin 타입 | JDBC 바인딩 | 권장 컬럼 타입 | 읽기 헬퍼 |
|---|---|---|---|
| `UUID` | `setString(uuid.toString())` | `CHAR(36)` | `rs.getUUID("col")` (`UUID?`) |
| `Instant` | `setTimestamp(Timestamp.from(v))` | `TIMESTAMP(3)` | `rs.getInstant("col")` (`Instant?`) |
| `Enum<*>` | `setString(v.name)` | `VARCHAR(n)` | `rs.getString("col")?.let(MyEnum::valueOf)` |
| `Int` / `Long` / `Double` / `Float` / `Boolean` / `String` / `ByteArray` | 각 전용 setter | 대응 SQL 타입 | 표준 `rs.getInt(...)` 등 |
| `null` | `setNull(Types.NULL)` | `NULL` 허용 컬럼 | `getUUID`·`getInstant` 는 SQL `NULL` 이면 `null` 반환 |

:::danger[SQL 인젝션 방지]
문자열 템플릿(`$`)으로 SQL 에 직접 넣어도 되는 것은 **코드에 고정된 상수**(테이블명 `$name`, enum 에 매핑된 고정 컬럼명, `?` 개수를 맞춘 플레이스홀더 문자열)뿐입니다. 플레이어 입력이나 외부 데이터는 예외 없이 `?` 바인딩으로 전달합니다.
:::

동적 `IN (...)` 절은 빈 컬렉션 방어 후 `?` 개수를 맞춰 바인딩합니다.

```kotlin
fun findAll(ids: Collection<UUID>): List<Row> {
    if (ids.isEmpty()) return emptyList()
    val marks = ids.joinToString(", ") { "?" }
    return db.query("SELECT * FROM $name WHERE id IN ($marks)", *ids.toTypedArray(), mapper = ::toRow)
}
```

## 새 테이블 작성 및 `Tables.register` 등록

### 1. 테이블 클래스 정의

테이블 하나당 파일 하나로 작성하며 `Table(db)` 상속 + `companion object : TableDefinition(...)` + `DbScope` 확장 프로퍼티 패턴을 따릅니다.

```kotlin title="features/<기능>/db/ExampleStreakTable.kt (예시)"
class ExampleStreakTable(db: DbScope) : Table(db) {
    companion object : TableDefinition("pichuhouse_example_streak") {
        override val schema = """
            CREATE TABLE IF NOT EXISTS $name (
                uuid       CHAR(36)     NOT NULL,
                day        DATE         NOT NULL,
                streak     INT          NOT NULL DEFAULT 1,
                claimed_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
                PRIMARY KEY (uuid, day),
                CONSTRAINT fk_example_streak_player FOREIGN KEY (uuid)
                    REFERENCES ${PlayerDataTable.name}(uuid) ON DELETE CASCADE
            ) ENGINE=InnoDB
        """.trimIndent()

        override fun migrate(db: DbScope) {
            // 운영 중 컬럼·인덱스가 추가될 때 schema 와 함께 여기에도 추가 (멱등 보장)
            // db.addColumnIfMissing(name, "bonus", "BOOLEAN NOT NULL DEFAULT FALSE")
        }
    }

    fun record(uuid: UUID, day: LocalDate, streak: Int): Boolean =
        db.update("INSERT IGNORE INTO $name (uuid, day, streak) VALUES (?, ?, ?)", uuid, day, streak) == 1
}

val DbScope.exampleStreak: ExampleStreakTable get() = ExampleStreakTable(this)
```

### 2. 도메인 `ServerFeature.init()` 에서 `Tables.register` 호출

중앙 `Table.kt` 를 직접 수정하지 않고, 해당 테이블을 소유한 도메인(`ServerFeature`)의 `init()` 에서 `Tables.register(...)` 를 호출합니다.

```kotlin title="features/<기능>/ExampleStreakService.kt (예시)"
object ExampleStreakService : ServerFeature {
    override fun init() {
        // 같은 도메인 안에서 부모 → 자식 순서대로 나열
        Tables.register(ExampleParentTable, ExampleStreakTable)
    }
}
```

- **생성 순서와 우선순위(`priority`)**: 서버 시작 시 `Database.connect()` 가 `priority` 오름차순(같으면 등록된 순서)으로 정렬된 `Tables.all` 에 대해 `schema` → `migrate(db)` 를 실행합니다.
  - `Tables.PRIORITY_BASE` (`-100`): 다른 도메인들이 외래 키로 참조하는 최상위 기반 테이블(예: `PlayerDataTable`)
  - `Tables.PRIORITY_DEFAULT` (`0`, 기본값): 일반 도메인 테이블
- **순환 외래 키**: 서로를 참조하는 두 테이블은 `CREATE TABLE` 에서는 FK 를 생략하고, 뒤에 실행되는 테이블의 `migrate(db)` 에서 `db.addForeignKeyIfMissing(...)` 으로 연결합니다.
- 컬럼 추가 시 **신규 DB 용 `schema`** 와 **기존 운영 DB 용 `migrate()`** 두 곳을 항상 함께 수정합니다.

## 동시성 패턴

멀티서버(region) 환경과 멀티 DB 워커 스레드에서 같은 행을 동시에 수정하는 상황을 기본으로 가정합니다.

1. **원자적 조건부 `UPDATE` (Read-Modify-Write 금지)**
   ```kotlin
   val paid = db.update(
       "UPDATE $name SET $col = $col - ? WHERE uuid = ? AND $col >= ?",
       amount, uuid, amount,
   ) == 1
   ```
2. **`transaction { }` + `SELECT ... FOR UPDATE`**: 변동 전 값을 읽어 차액을 원장에 기록하거나 뽑기/수령 상태를 바꿀 때는 반드시 `transaction { }` 안에서 `FOR UPDATE` 로 행 잠금을 잡습니다.
3. **Upsert & 중복 무시**: `ON DUPLICATE KEY UPDATE col = col + ?` / `GREATEST(col, ?)`, 최초 1회 기록은 `INSERT IGNORE` + `== 1` 판정.
4. **유니크 제약조건 충돌 처리**: 사전 `SELECT` 대신 `UNIQUE KEY` 를 걸고 `SQLIntegrityConstraintViolationException` 을 잡아 `false` 로 변환합니다.
5. **다중 테이블 트랜잭션 공유**: 같은 `DbScope` 안에서 여러 테이블 확장 프로퍼티를 호출하면 동일한 JDBC `Connection` 과 트랜잭션을 공유하므로 원자적으로 함께 커밋·롤백됩니다.

## 스키마 작성 관례

| 항목 | 관례 |
|---|---|
| 테이블명 | `pichuhouse_<도메인>[_<세부>]` (`snake_case`) |
| 엔진 / 문자셋 | `ENGINE=InnoDB` (단, `pichuhouse_player_data(uuid)` 를 FK 로 참조하는 테이블은 콜레이션 불일치 `errno 150` 방지를 위해 DB 기본 문자셋을 따름) |
| 플레이어 참조 | `uuid CHAR(36)` + `REFERENCES pichuhouse_player_data(uuid) ON DELETE CASCADE` |
| 시각 컬럼 | 밀리초 정밀도 `TIMESTAMP(3)`, 생성 시각 기본값 `DEFAULT CURRENT_TIMESTAMP(3)` |
| 서버별 격리 데이터 | `region VARCHAR(...)` 컬럼으로 구분 (`VelocityServerAPI.region`) |
| 구조화 데이터 | `MEDIUMTEXT` / `TEXT` + Mojang `Codec` (`JsonOps.INSTANCE`) JSON 직렬화 |
| 대소문자 무시 유일성 | `COLLATE utf8mb4_unicode_ci` + `UNIQUE KEY` |

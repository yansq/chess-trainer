use rusqlite::{Connection, Result};

pub const CURRENT_SCHEMA_VERSION: i64 = 10;

pub fn migrate(db: &Connection) -> Result<()> {
    db.execute_batch("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;")?;
    let version: i64 = db.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if version < 1 {
        db.execute_batch(include_str!("migrations/0001_initial.sql"))?;
    }
    if version < 2 {
        db.execute_batch(include_str!("migrations/0002_review_counts.sql"))?;
    }
    if version < 3 {
        let tx = db.unchecked_transaction()?;
        tx.execute_batch(include_str!("migrations/0003_game_kind.sql"))?;
        {
            let mut stmt = tx.prepare("SELECT id,pgn,white_player,black_player FROM games")?;
            let games = stmt.query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                ))
            })?;
            for game in games {
                let (id, pgn, white, black) = game?;
                if super::game_kind::is_bot_game(&pgn, &white, &black) {
                    tx.execute("UPDATE games SET is_bot=1 WHERE id=?1", [id])?;
                }
            }
        }
        tx.pragma_update(None, "user_version", 3)?;
        tx.commit()?;
    }
    if version < 4 {
        let tx = db.unchecked_transaction()?;
        tx.execute_batch(include_str!("migrations/0004_puzzle_category.sql"))?;
        tx.pragma_update(None, "user_version", 4)?;
        tx.commit()?;
    }
    if version < 5 {
        let tx = db.unchecked_transaction()?;
        tx.execute_batch(include_str!("migrations/0005_review_variations.sql"))?;
        tx.pragma_update(None, "user_version", 5)?;
        tx.commit()?;
    }
    if version < 6 {
        let tx = db.unchecked_transaction()?;
        tx.execute_batch(include_str!("migrations/0006_game_ownership.sql"))?;
        tx.pragma_update(None, "user_version", 6)?;
        tx.commit()?;
    }
    if version < 7 {
        let tx = db.unchecked_transaction()?;
        super::openings::reclassify_existing(&tx)?;
        tx.pragma_update(None, "user_version", 7)?;
        tx.commit()?;
    }
    if version < 8 {
        let tx = db.unchecked_transaction()?;
        tx.execute_batch("CREATE TABLE IF NOT EXISTS repertoires (id TEXT PRIMARY KEY,name TEXT NOT NULL,payload TEXT NOT NULL,revision INTEGER NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);")?;
        tx.pragma_update(None, "user_version", 8)?;
        tx.commit()?;
    }
    if version < 9 {
        let tx = db.unchecked_transaction()?;
        let has_stability: i64 = tx.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('review_schedules') WHERE name='stability'",
            [],
            |r| r.get(0),
        )?;
        if has_stability == 0 {
            tx.execute_batch(
                "ALTER TABLE review_schedules ADD COLUMN stability REAL NOT NULL DEFAULT 0.0;
                 ALTER TABLE review_schedules ADD COLUMN difficulty REAL NOT NULL DEFAULT 0.0;",
            )?;
        }
        tx.execute_batch(
            "UPDATE review_schedules SET
               stability = CASE WHEN repetitions > 0 THEN MAX(0.1, interval_days) ELSE 0.0 END,
               difficulty = CASE WHEN repetitions > 0 THEN MAX(1.0, MIN(10.0, 10.0 - (ease_factor - 1.3) / 1.2 * 9.0)) ELSE 0.0 END
             WHERE stability = 0.0 AND repetitions > 0;",
        )?;
        tx.pragma_update(None, "user_version", 9)?;
        tx.commit()?;
    }
    if version < 10 {
        let tx = db.unchecked_transaction()?;
        let has_position_key: i64 = tx.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('moves') WHERE name='position_key'",
            [],
            |r| r.get(0),
        )?;
        if has_position_key == 0 {
            tx.execute_batch(
                "ALTER TABLE moves ADD COLUMN position_key TEXT NOT NULL DEFAULT '';",
            )?;
        }
        {
            let mut select =
                tx.prepare("SELECT id,fen_before FROM moves WHERE position_key=''")?;
            let rows = select.query_map([], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
            })?;
            let mut update = tx.prepare("UPDATE moves SET position_key=?1 WHERE id=?2")?;
            for row in rows {
                let (id, fen_before) = row?;
                update.execute(rusqlite::params![crate::db::position_key(&fen_before), id])?;
            }
        }
        tx.execute_batch(
            "CREATE INDEX IF NOT EXISTS idx_moves_position_key ON moves(position_key, game_id);",
        )?;
        tx.pragma_update(None, "user_version", CURRENT_SCHEMA_VERSION)?;
        tx.commit()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn upgrades_v2_and_classifies_existing_games_without_changing_review_data() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("migrations/0001_initial.sql"))
            .unwrap();
        db.execute_batch(include_str!("migrations/0002_review_counts.sql"))
            .unwrap();
        for (id, pgn, black) in [
            ("human", "[Event \"Casual game\"]", "RobotFan"),
            ("bot", "[BlackTitle \"BOT\"]", "Engine"),
            ("ai", "[Event \"Casual game\"]", "Stockfish level 4"),
        ] {
            db.execute("INSERT INTO games(id,source,white_player,black_player,result,pgn,review_status) VALUES (?1,'local','Trainer',?2,'white',?3,1)", rusqlite::params![id, black, pgn]).unwrap();
        }
        db.execute(
            "INSERT INTO annotations(id,game_id,content) VALUES ('note','bot','keep this note')",
            [],
        )
        .unwrap();
        migrate(&db).unwrap();
        migrate(&db).unwrap();
        for (id, expected) in [("human", false), ("bot", true), ("ai", true)] {
            let (is_bot, reviewed): (bool, bool) = db
                .query_row(
                    "SELECT is_bot,review_status FROM games WHERE id=?1",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .unwrap();
            assert_eq!(is_bot, expected);
            assert!(reviewed);
        }
        let note: String = db
            .query_row("SELECT content FROM annotations WHERE id='note'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(note, "keep this note");
    }

    #[test]
    fn upgrades_v3_puzzle_to_opening_and_preserves_training_data() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("migrations/0001_initial.sql"))
            .unwrap();
        db.execute_batch(include_str!("migrations/0002_review_counts.sql"))
            .unwrap();
        db.execute_batch(include_str!("migrations/0003_game_kind.sql"))
            .unwrap();
        db.pragma_update(None, "user_version", 3).unwrap();
        db.execute_batch(r#"INSERT INTO puzzles(id,source_type,fen,side_to_move,title,expected_moves,solution_line) VALUES ('existing','manual','fen','white','原有题目','["e2e4"]','["e2e4","e7e5"]');
            INSERT INTO review_schedules(puzzle_id,due_at,repetitions,total_attempts,correct_count) VALUES ('existing','2026-10-20',3,5,4);
            INSERT INTO review_logs(puzzle_id,reviewed_at,played_move,is_correct,rating,time_spent_ms) VALUES ('existing','2026-10-16','e2e4',1,'Good',1234);"#).unwrap();
        migrate(&db).unwrap();
        migrate(&db).unwrap();
        let (category, title, moves, line): (String, String, String, String) = db.query_row("SELECT category,title,expected_moves,solution_line FROM puzzles WHERE id='existing'", [], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?))).unwrap();
        assert_eq!(category, "opening");
        assert_eq!(title, "原有题目");
        assert_eq!(moves, r#"["e2e4"]"#);
        assert_eq!(line, r#"["e2e4","e7e5"]"#);
        let counts: (i64, i64, i64) = db.query_row("SELECT repetitions,total_attempts,correct_count FROM review_schedules WHERE puzzle_id='existing'", [], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?))).unwrap();
        assert_eq!(counts, (3, 5, 4));
        let logs: i64 = db.query_row("SELECT COUNT(*) FROM review_logs WHERE puzzle_id='existing' AND played_move='e2e4' AND time_spent_ms=1234", [], |r| r.get(0)).unwrap();
        assert_eq!(logs, 1);
        assert!(db
            .execute("UPDATE puzzles SET category='invalid'", [])
            .is_err());
    }

    #[test]
    fn upgrades_v4_preserving_mainline_and_notes() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("migrations/0001_initial.sql"))
            .unwrap();
        db.execute_batch(include_str!("migrations/0002_review_counts.sql"))
            .unwrap();
        db.execute_batch(include_str!("migrations/0003_game_kind.sql"))
            .unwrap();
        db.execute_batch(include_str!("migrations/0004_puzzle_category.sql"))
            .unwrap();
        db.pragma_update(None, "user_version", 4).unwrap();
        db.execute_batch("INSERT INTO games(id,source,white_player,black_player,result,pgn) VALUES ('g','local','A','B','draw','1. e4');
            INSERT INTO moves(id,game_id,ply,san,uci,fen_before,fen_after) VALUES ('g:1','g',1,'e4','e2e4','before','after');
            INSERT INTO annotations(id,game_id,move_id,content) VALUES ('summary','g',NULL,'summary'),('note','g','g:1','mainline');").unwrap();
        migrate(&db).unwrap();
        migrate(&db).unwrap();
        assert_eq!(
            super::super::repository::get_game(&db, "g")
                .unwrap()
                .moves
                .len(),
            1
        );
        assert_eq!(
            super::super::repository::annotations(&db, "g")
                .unwrap()
                .len(),
            2
        );
        assert!(super::super::repository::review_variations(&db, "g")
            .unwrap()
            .is_empty());
        assert_eq!(
            db.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            CURRENT_SCHEMA_VERSION
        );
    }
    #[test]
    fn upgrades_v5_preserves_existing_game_ownership_and_notes() {
        let db = Connection::open_in_memory().unwrap();
        migrate(&db).unwrap();
        // Recreate the pre-ownership schema using the actual preceding migrations.
        db.execute_batch("ALTER TABLE games DROP COLUMN is_own_game; PRAGMA user_version=5;
            INSERT INTO games(id,source,white_player,black_player,user_color,result,pgn) VALUES ('g','local','Trainer','Opponent','white','white','1. e4');
            INSERT INTO annotations(id,game_id,content) VALUES ('summary','g','keep summary');").unwrap();
        migrate(&db).unwrap();
        migrate(&db).unwrap();
        let game = super::super::repository::get_game(&db, "g").unwrap();
        assert!(game.is_own_game);
        assert_eq!(
            super::super::repository::annotations(&db, "g").unwrap()[0].1,
            "keep summary"
        );
        assert_eq!(
            super::super::repository::opening_stats(
                &db,
                None,
                None,
                None,
                None,
                super::super::repository::OpponentType::All,
                None
            )
            .unwrap()[0]["total"],
            1
        );
    }
    #[test]
    fn upgrades_v8_to_v9_migrates_fsrs_fields() {
        let db = Connection::open_in_memory().unwrap();
        migrate(&db).unwrap();
        db.execute_batch(
            "INSERT INTO puzzles(id,source_type,fen,side_to_move,title,expected_moves,solution_line) VALUES ('p-fsrs','manual','fen','white','测试FSRS','[\"e2e4\"]','[\"e2e4\"]');
             INSERT INTO review_schedules(puzzle_id,due_at,repetitions,interval_days,ease_factor) VALUES ('p-fsrs','2026-10-20',2,6.0,2.5);
             UPDATE review_schedules SET stability=0.0, difficulty=0.0 WHERE puzzle_id='p-fsrs';
             PRAGMA user_version=8;",
        )
        .unwrap();
        migrate(&db).unwrap();
        let (stability, difficulty): (f64, f64) = db
            .query_row(
                "SELECT stability, difficulty FROM review_schedules WHERE puzzle_id='p-fsrs'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert!((stability - 6.0).abs() < 1e-4);
        assert!((difficulty - 1.0).abs() < 1e-4);
    }

    #[test]
    fn upgrades_v9_to_v10_backfills_position_key_idempotently() {
        let db = Connection::open_in_memory().unwrap();
        migrate(&db).unwrap();
        db.execute_batch(
            "DROP INDEX IF EXISTS idx_moves_position_key;
             ALTER TABLE moves DROP COLUMN position_key;
             PRAGMA user_version=9;
             INSERT INTO games(id,source,white_player,black_player,user_color,result,pgn)
             VALUES ('g1','local','A','B','white','white','1. e4 e5');
             INSERT INTO moves(id,game_id,ply,san,uci,fen_before,fen_after)
             VALUES ('g1:1','g1',1,'e4','e2e4','rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR   w KQkq - 0 1','rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'),
                    ('g1:2','g1',2,'e5','e7e5','rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 12 24','rnbqkbnr/pppppppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');",
        )
        .unwrap();
        migrate(&db).unwrap();
        migrate(&db).unwrap();
        let version: i64 = db
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .unwrap();
        assert_eq!(version, CURRENT_SCHEMA_VERSION);
        let key1: String = db
            .query_row("SELECT position_key FROM moves WHERE id='g1:1'", [], |r| {
                r.get(0)
            })
            .unwrap();
        let key2: String = db
            .query_row("SELECT position_key FROM moves WHERE id='g1:2'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(
            key1,
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -"
        );
        assert_eq!(
            key2,
            "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3"
        );
        let idx_count: i64 = db
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name='idx_moves_position_key'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(idx_count, 1);
    }

    #[test]
    fn upgrades_existing_v1_and_can_repeat() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("migrations/0001_initial.sql"))
            .unwrap();
        migrate(&db).unwrap();
        migrate(&db).unwrap();
        let version: i64 = db
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .unwrap();
        assert_eq!(version, CURRENT_SCHEMA_VERSION);
        let count: i64 = db
            .query_row("SELECT COUNT(*) FROM pragma_table_info('review_schedules') WHERE name IN ('total_attempts','correct_count','stability','difficulty')", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 4);
    }
}

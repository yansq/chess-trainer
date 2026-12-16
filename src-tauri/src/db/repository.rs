use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Move {
    pub id: String,
    pub game_id: String,
    pub ply: i64,
    pub san: String,
    pub uci: String,
    pub fen_before: String,
    pub fen_after: String,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub id: String,
    pub source: String,
    pub external_game_id: Option<String>,
    pub white_player: String,
    pub black_player: String,
    pub user_color: Option<String>,
    pub result: String,
    pub played_at: Option<String>,
    pub time_control: Option<String>,
    pub speed: Option<String>,
    pub rated: Option<bool>,
    pub eco: Option<String>,
    pub opening_name: Option<String>,
    pub pgn: String,
    pub review_status: bool,
    #[serde(skip_deserializing)]
    pub is_bot: bool,
    #[serde(default = "default_own_game")]
    pub is_own_game: bool,
    pub moves: Vec<Move>,
}
fn default_own_game() -> bool {
    true
}
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OpponentType {
    #[default]
    Human,
    Bot,
    All,
}
impl OpponentType {
    fn is_bot(&self) -> Option<bool> {
        match self {
            Self::Human => Some(false),
            Self::Bot => Some(true),
            Self::All => None,
        }
    }
}
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameFilter {
    #[serde(default)]
    pub opponent_type: OpponentType,
    pub source: Option<String>,
    pub color: Option<String>,
    pub result: Option<String>,
    pub speed: Option<String>,
    pub reviewed: Option<bool>,
    pub opening: Option<String>,
    pub limit: i64,
    pub offset: i64,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GamePage {
    pub items: Vec<Game>,
    pub total: i64,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Puzzle {
    pub id: String,
    #[serde(default = "default_puzzle_category")]
    pub category: String,
    pub source_type: String,
    pub source_game_id: Option<String>,
    pub source_move_id: Option<String>,
    pub fen: String,
    pub side_to_move: String,
    pub title: String,
    pub description: String,
    pub original_move: Option<String>,
    pub expected_moves: Vec<String>,
    pub solution_line: Vec<String>,
    pub error_category: Option<String>,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PuzzleListItem {
    #[serde(flatten)]
    pub puzzle: Puzzle,
    pub due_at: Option<String>,
}

fn default_puzzle_category() -> String {
    "opening".into()
}

fn puzzle_category_label(category: &str) -> Result<&str, String> {
    match category {
        "opening" => Ok("开局"),
        "tactics" => Ok("战术"),
        "endgame" => Ok("残局"),
        "other" => Ok("其他"),
        _ => Err("无效的题目分类".into()),
    }
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub puzzle_id: String,
    pub due_at: String,
    pub interval_days: f64,
    pub ease_factor: f64,
    pub repetitions: i64,
    pub lapses: i64,
    pub last_reviewed_at: Option<String>,
    pub total_attempts: i64,
    pub correct_count: i64,
    #[serde(default)]
    pub stability: f64,
    #[serde(default)]
    pub difficulty: f64,
}
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewInput {
    pub schedule: Schedule,
    pub played_move: Option<String>,
    pub is_correct: bool,
    pub rating: String,
    pub time_spent_ms: i64,
}
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn game_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Game> {
    Ok(Game {
        id: row.get(0)?,
        source: row.get(1)?,
        external_game_id: row.get(2)?,
        white_player: row.get(3)?,
        black_player: row.get(4)?,
        user_color: row.get(5)?,
        result: row.get(6)?,
        played_at: row.get(7)?,
        time_control: row.get(8)?,
        speed: row.get(9)?,
        rated: row.get(10)?,
        eco: row.get(11)?,
        opening_name: row.get(12)?,
        pgn: row.get(13)?,
        review_status: row.get(14)?,
        is_bot: row.get(15)?,
        is_own_game: row.get(16)?,
        moves: vec![],
    })
}
const GAME_SELECT:&str="SELECT id,source,external_game_id,white_player,black_player,user_color,result,played_at,time_control,speed,rated,eco,opening_name,pgn,review_status,is_bot,is_own_game FROM games";
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPending {
    pub since: Option<i64>,
    pub until: i64,
    pub upper_bound: i64,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncCheckpoint {
    pub completed_through: Option<i64>,
    pub pending: Option<SyncPending>,
    pub read: usize,
    pub added: usize,
    #[serde(default)]
    pub unfinished_ids: Vec<String>,
}
pub fn import_games(db: &mut Connection, games: Vec<Game>) -> Result<usize, String> {
    let tx = db.transaction().map_err(err)?;
    let count = write_games(&tx, games, true)?;
    tx.commit().map_err(err)?;
    Ok(count)
}
pub fn import_sync_batch(
    db: &mut Connection,
    username: &str,
    games: Vec<Game>,
    mut checkpoint: SyncCheckpoint,
) -> Result<SyncCheckpoint, String> {
    let tx = db.transaction().map_err(err)?;
    let count = write_games(&tx, games, false)?;
    checkpoint.added += count;
    let value = serde_json::to_string(&checkpoint).map_err(err)?;
    set_setting(
        &tx,
        &format!("lichess_sync_v2:{}", username.trim().to_ascii_lowercase()),
        &value,
    )?;
    tx.commit().map_err(err)?;
    Ok(checkpoint)
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChessComCheckpoint {
    pub completed_months: Vec<String>,
    pub pending: Option<Vec<String>>,
    pub read: usize,
    pub added: usize,
}
pub fn import_chesscom_batch(
    db: &mut Connection,
    username: &str,
    games: Vec<Game>,
    mut checkpoint: ChessComCheckpoint,
) -> Result<ChessComCheckpoint, String> {
    if !crate::chesscom::valid_username(username)
        || checkpoint
            .completed_months
            .iter()
            .chain(checkpoint.pending.iter().flatten())
            .any(|m| !crate::chesscom::valid_month(m))
        || games.iter().any(|g| {
            g.source != "chesscom"
                || g.external_game_id
                    .as_ref()
                    .is_none_or(|id| g.id != format!("chesscom:{id}"))
                || !(g.white_player.eq_ignore_ascii_case(username)
                    || g.black_player.eq_ignore_ascii_case(username))
        })
    {
        return Err("Chess.com 同步数据或账号无效，已保留同步进度".into());
    }
    let tx = db.transaction().map_err(err)?;
    checkpoint.added += write_games(&tx, games, false)?;
    set_setting(
        &tx,
        &format!("chesscom_sync_v1:{}", username.to_ascii_lowercase()),
        &serde_json::to_string(&checkpoint).map_err(err)?,
    )?;
    tx.commit().map_err(err)?;
    Ok(checkpoint)
}

fn write_games(tx: &Connection, games: Vec<Game>, update_ownership: bool) -> Result<usize, String> {
    let mut count = 0;
    for mut g in games {
        let opening = super::openings::classify(
            g.moves
                .iter()
                .rev()
                .map(|m| m.fen_after.as_str())
                .chain(g.moves.first().map(|m| m.fen_before.as_str())),
        );
        g.eco = opening.map(|entry| entry.0.clone());
        g.opening_name = opening.map(|entry| entry.1.clone());
        let mut existing: Option<String> = if let Some(ref external) = g.external_game_id {
            tx.query_row(
                "SELECT id FROM games WHERE source=?1 AND external_game_id=?2",
                params![g.source, external],
                |r| r.get(0),
            )
            .optional()
            .map_err(err)?
        } else {
            tx.query_row("SELECT id FROM games WHERE id=?1", [&g.id], |r| r.get(0))
                .optional()
                .map_err(err)?
        };
        // Adopt identifiable older PGN imports without changing their IDs or notes.
        if existing.is_none() && g.source == "chesscom" {
            if let Some(external) = &g.external_game_id {
                let needle = external.rsplit(':').next().unwrap_or(external);
                let mut stmt = tx
                    .prepare("SELECT id,pgn FROM games WHERE source='local' AND pgn LIKE ?1")
                    .map_err(err)?;
                let candidates = stmt
                    .query_map([format!("%{needle}%")], |row| {
                        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                    })
                    .map_err(err)?;
                for item in candidates {
                    let (id, pgn) = item.map_err(err)?;
                    if crate::chesscom::pgn_game_id(&pgn).as_ref() == Some(external) {
                        existing = Some(id);
                        break;
                    }
                }
            }
        }
        let id = existing.unwrap_or_else(|| g.id.clone());
        let fresh: bool = tx
            .query_row("SELECT 1 FROM games WHERE id=?1", [&id], |r| {
                r.get::<_, i64>(0)
            })
            .optional()
            .map_err(err)?
            .is_none();
        let is_bot = super::game_kind::is_bot_game(&g.pgn, &g.white_player, &g.black_player);
        tx.execute("INSERT INTO games(id,source,external_game_id,white_player,black_player,user_color,result,played_at,time_control,speed,rated,eco,opening_name,pgn,is_bot,is_own_game,last_synced_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET source=excluded.source,external_game_id=COALESCE(excluded.external_game_id,games.external_game_id),white_player=excluded.white_player,black_player=excluded.black_player,user_color=COALESCE(excluded.user_color,games.user_color),result=excluded.result,played_at=excluded.played_at,time_control=excluded.time_control,speed=excluded.speed,rated=excluded.rated,eco=excluded.eco,opening_name=excluded.opening_name,pgn=excluded.pgn,is_bot=excluded.is_bot,is_own_game=CASE WHEN ?17 THEN excluded.is_own_game ELSE games.is_own_game END,last_synced_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP",params![id,g.source,g.external_game_id,g.white_player,g.black_player,g.user_color,g.result,g.played_at,g.time_control,g.speed,g.rated,g.eco,g.opening_name,g.pgn,is_bot,if update_ownership { g.is_own_game } else { true },update_ownership]).map_err(err)?;
        if fresh {
            for m in g.moves {
                let position_key = crate::db::position_key(&m.fen_before);
                tx.execute(
                    "INSERT INTO moves(id,game_id,ply,san,uci,fen_before,fen_after,position_key) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
                    params![
                        format!("{}:{}", id, m.ply),
                        id,
                        m.ply,
                        m.san,
                        m.uci,
                        m.fen_before,
                        m.fen_after,
                        position_key
                    ],
                )
                .map_err(err)?;
            }
            count += 1;
        }
    }
    Ok(count)
}
const GAME_FILTER_WHERE: &str = " WHERE (?1 IS NULL OR user_color=?1) AND (?2 IS NULL OR (CASE WHEN result=user_color THEN 'win' WHEN result='draw' THEN 'draw' WHEN result IN ('white','black') THEN 'loss' ELSE 'unknown' END)=?2) AND (?3 IS NULL OR speed=?3) AND (?4 IS NULL OR review_status=?4) AND (?5 IS NULL OR eco LIKE '%'||?5||'%' OR opening_name LIKE '%'||?5||'%') AND (?6 IS NULL OR is_bot=?6) AND (?7 IS NULL OR source=?7)";

pub fn list_games(db: &Connection, f: GameFilter) -> Result<GamePage, String> {
    let total = db
        .query_row(
            &format!("SELECT COUNT(*) FROM games{GAME_FILTER_WHERE}"),
            params![
                f.color,
                f.result,
                f.speed,
                f.reviewed,
                f.opening,
                f.opponent_type.is_bot(),
                f.source
            ],
            |r| r.get(0),
        )
        .map_err(err)?;
    let mut stmt = db
        .prepare(&format!(
            "{GAME_SELECT}{GAME_FILTER_WHERE} ORDER BY played_at DESC,id DESC LIMIT ?8 OFFSET ?9"
        ))
        .map_err(err)?;
    let items = stmt
        .query_map(
            params![
                f.color,
                f.result,
                f.speed,
                f.reviewed,
                f.opening,
                f.opponent_type.is_bot(),
                f.source,
                f.limit.clamp(1, 100),
                f.offset.max(0)
            ],
            game_from_row,
        )
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    Ok(GamePage { items, total })
}

pub fn game_offset(db: &Connection, f: GameFilter, game_id: &str) -> Result<Option<i64>, String> {
    db.query_row(
        &format!(
            "SELECT pos FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY played_at DESC, id DESC) - 1 AS pos FROM games{GAME_FILTER_WHERE}) WHERE id=?8"
        ),
        params![
            f.color,
            f.result,
            f.speed,
            f.reviewed,
            f.opening,
            f.opponent_type.is_bot(),
            f.source,
            game_id
        ],
        |r| r.get(0),
    )
    .optional()
    .map_err(err)
}
pub fn get_game(db: &Connection, id: &str) -> Result<Game, String> {
    let mut game = db
        .query_row(&format!("{GAME_SELECT} WHERE id=?1"), [id], game_from_row)
        .map_err(err)?;
    let mut stmt=db.prepare("SELECT id,game_id,ply,san,uci,fen_before,fen_after FROM moves WHERE game_id=?1 ORDER BY ply").map_err(err)?;
    game.moves = stmt
        .query_map([id], |r| {
            Ok(Move {
                id: r.get(0)?,
                game_id: r.get(1)?,
                ply: r.get(2)?,
                san: r.get(3)?,
                uci: r.get(4)?,
                fen_before: r.get(5)?,
                fen_after: r.get(6)?,
            })
        })
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    Ok(game)
}
#[derive(Debug, Serialize, Deserialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ReviewVariation {
    pub id: String,
    pub parent_id: Option<String>,
    pub ply: i64,
    pub san: String,
    pub uci: String,
    pub fen_before: String,
    pub fen_after: String,
}
fn variation_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<ReviewVariation> {
    Ok(ReviewVariation {
        id: r.get(0)?,
        parent_id: r.get(1)?,
        ply: r.get(2)?,
        san: r.get(3)?,
        uci: r.get(4)?,
        fen_before: r.get(5)?,
        fen_after: r.get(6)?,
    })
}
pub fn review_variations(db: &Connection, game_id: &str) -> Result<Vec<ReviewVariation>, String> {
    let mut s = db.prepare("SELECT id,parent_id,ply,san,uci,fen_before,fen_after FROM review_variations WHERE game_id=?1 ORDER BY ply,rowid").map_err(err)?;
    let rows = s.query_map([game_id], variation_from_row).map_err(err)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}
pub fn save_review_variations(
    db: &Connection,
    game_id: &str,
    mut variations: Vec<ReviewVariation>,
) -> Result<(), String> {
    let tx = db.unchecked_transaction().map_err(err)?;
    // Parents precede their children, including nested variations in the same batch.
    variations.sort_by_key(|v| v.ply);
    for v in variations {
        if !v.id.starts_with("variation:") || v.id == v.parent_id.as_deref().unwrap_or("") {
            return Err("分支招法标识无效".into());
        }
        let parent: Option<(i64, String)> = if let Some(parent_id) = &v.parent_id {
            tx.query_row("SELECT ply,fen_after FROM moves WHERE game_id=?1 AND id=?2 UNION ALL SELECT ply,fen_after FROM review_variations WHERE game_id=?1 AND id=?2", params![game_id,parent_id], |r| Ok((r.get(0)?,r.get(1)?))).optional().map_err(err)?
        } else {
            let fen: Option<String> = tx
                .query_row(
                    "SELECT COALESCE((SELECT fen_before FROM moves WHERE game_id=?1 ORDER BY ply LIMIT 1),'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') FROM games WHERE id=?1",
                    [game_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(err)?;
            fen.map(|fen| (0, fen))
        };
        let Some((ply, fen)) = parent else {
            return Err("分支的上一步招法不存在或不属于当前对局".into());
        };
        if v.ply != ply + 1 || v.fen_before != fen {
            return Err("分支招法与上一步局面不一致".into());
        }
        let existing: Option<(String, ReviewVariation)> = tx.query_row("SELECT game_id,id,parent_id,ply,san,uci,fen_before,fen_after FROM review_variations WHERE id=?1", [&v.id], |r| Ok((r.get(0)?, ReviewVariation { id:r.get(1)?,parent_id:r.get(2)?,ply:r.get(3)?,san:r.get(4)?,uci:r.get(5)?,fen_before:r.get(6)?,fen_after:r.get(7)? }))).optional().map_err(err)?;
        if let Some((owner, existing)) = existing {
            if owner != game_id || existing != v {
                return Err("分支招法标识冲突".into());
            }
            continue;
        }
        tx.execute("INSERT INTO review_variations(id,game_id,parent_id,ply,san,uci,fen_before,fen_after) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)", params![v.id,game_id,v.parent_id,v.ply,v.san,v.uci,v.fen_before,v.fen_after]).map_err(err)?;
    }
    tx.commit().map_err(err)
}
pub fn delete_review_variation(
    db: &Connection,
    game_id: &str,
    move_id: &str,
) -> Result<(), String> {
    // Notes are stored on the variation row, so this one atomic statement removes both.
    let deleted = db
        .execute(
            "WITH RECURSIVE subtree(id) AS (
        SELECT id FROM review_variations WHERE game_id=?1 AND id=?2
        UNION
        SELECT v.id FROM review_variations v JOIN subtree s ON v.parent_id=s.id WHERE v.game_id=?1
    ) DELETE FROM review_variations WHERE game_id=?1 AND id IN (SELECT id FROM subtree)",
            params![game_id, move_id],
        )
        .map_err(err)?;
    if deleted == 0 {
        return Err("分支招法不存在或不属于当前对局".into());
    }
    Ok(())
}
pub fn save_annotation(
    db: &Connection,
    game_id: &str,
    move_id: Option<&str>,
    content: &str,
) -> Result<(), String> {
    if let Some(move_id) = move_id {
        if move_id.starts_with("variation:") {
            let count = db
                .execute(
                    "UPDATE review_variations SET content=?3 WHERE game_id=?1 AND id=?2",
                    params![game_id, move_id, content],
                )
                .map_err(err)?;
            return if count == 1 {
                Ok(())
            } else {
                Err("分支招法尚未保存，笔记保存失败".into())
            };
        }
        let belongs: bool = db
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM moves WHERE id=?1 AND game_id=?2)",
                params![move_id, game_id],
                |r| r.get(0),
            )
            .map_err(err)?;
        if !belongs {
            return Err("招法不属于当前对局".into());
        }
    }
    let id = format!("{game_id}:{}", move_id.unwrap_or("summary"));
    db.execute("INSERT INTO annotations(id,game_id,move_id,content) VALUES (?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET content=excluded.content,updated_at=CURRENT_TIMESTAMP",params![id,game_id,move_id,content]).map_err(err)?;
    Ok(())
}
pub fn annotations(
    db: &Connection,
    game_id: &str,
) -> Result<Vec<(Option<String>, String)>, String> {
    let mut s = db
        .prepare("SELECT move_id,content FROM annotations WHERE game_id=?1 UNION ALL SELECT id,content FROM review_variations WHERE game_id=?1 AND content<>''")
        .map_err(err)?;
    {
        let result = s
            .query_map([game_id], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(err)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(err);
        result
    }
}
pub fn set_reviewed(db: &Connection, id: &str, reviewed: bool) -> Result<(), String> {
    db.execute("UPDATE games SET review_status=?2,reviewed_at=CASE WHEN ?2 THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id=?1",params![id,reviewed]).map_err(err)?;
    Ok(())
}
pub fn next_puzzle_title(
    db: &Connection,
    game_id: Option<&str>,
    category: &str,
) -> Result<String, String> {
    let category_label = puzzle_category_label(category)?;
    let opening: Option<String> = match game_id.filter(|_| category == "opening") {
        Some(id) => db
            .query_row("SELECT opening_name FROM games WHERE id=?1", [id], |r| {
                r.get(0)
            })
            .map_err(err)?,
        None => None,
    };
    let family = opening
        .as_deref()
        .unwrap_or("")
        .split(':')
        .next()
        .unwrap_or("")
        .trim();
    let name = if category != "opening" {
        category_label
    } else if family.is_empty() {
        "未知开局"
    } else {
        family
    };
    let prefix = format!("{name} · ");
    let mut statement = db
        .prepare("SELECT title FROM puzzles WHERE substr(title,1,length(?1))=?1 AND category=?2")
        .map_err(err)?;
    let titles = statement
        .query_map(params![prefix, category], |r| r.get::<_, String>(0))
        .map_err(err)?;
    let mut highest = 0_u64;
    for title in titles {
        let title = title.map_err(err)?;
        if let Some(number) = title
            .strip_prefix(&prefix)
            .and_then(|n| n.parse::<u64>().ok())
        {
            highest = highest.max(number);
        }
    }
    let next = highest.checked_add(1).ok_or("题目序号已超出范围")?;
    Ok(format!("{prefix}{next}"))
}

pub fn save_puzzle(db: &Connection, mut p: Puzzle) -> Result<String, String> {
    puzzle_category_label(&p.category)?;
    // All UI creation paths share this function under the database mutex.
    // Existing IDs are edits (the UPSERT does not change their initial FEN).
    // Allow legacy duplicates to be edited without deleting user training data.
    let exists = db
        .query_row("SELECT 1 FROM puzzles WHERE id=?1", [&p.id], |_| Ok(()))
        .optional()
        .map_err(err)?
        .is_some();
    if !exists {
        let key = crate::db::position_key(&p.fen);
        let mut statement = db
            .prepare("SELECT fen,title FROM puzzles ORDER BY created_at,id")
            .map_err(err)?;
        let existing = statement
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(err)?;
        for item in existing {
            let (fen, title) = item.map_err(err)?;
            if crate::db::position_key(&fen) == key {
                return Err(format!(
                    "该局面已存在题目「{}」，不能重复创建。请在题库中编辑已有题目。",
                    title
                ));
            }
        }
    }
    // The command holds the database mutex while allocating and saving a name.
    // Blank titles request automatic naming; repeated saves retain their name.
    if p.title.trim().is_empty() {
        p.title = match db
            .query_row(
                "SELECT title FROM puzzles WHERE id=?1 AND category=?2",
                params![p.id, p.category],
                |r| r.get::<_, String>(0),
            )
            .optional()
            .map_err(err)?
        {
            Some(title) if !title.trim().is_empty() => title,
            _ => next_puzzle_title(db, p.source_game_id.as_deref(), &p.category)?,
        };
    }
    let moves = serde_json::to_string(&p.expected_moves).map_err(err)?;
    let line = serde_json::to_string(&p.solution_line).map_err(err)?;
    db.execute("INSERT INTO puzzles(id,source_type,source_game_id,source_move_id,fen,side_to_move,title,description,original_move,expected_moves,solution_line,error_category,category) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13) ON CONFLICT(id) DO UPDATE SET category=excluded.category,title=excluded.title,description=excluded.description,expected_moves=excluded.expected_moves,solution_line=excluded.solution_line,updated_at=CURRENT_TIMESTAMP",params![p.id,p.source_type,p.source_game_id,p.source_move_id,p.fen,p.side_to_move,p.title,p.description,p.original_move,moves,line,p.error_category,p.category]).map_err(err)?;
    db.execute("INSERT OR IGNORE INTO review_schedules(puzzle_id,due_at) VALUES (?1,strftime('%Y-%m-%dT%H:%M:%fZ','now'))",[&p.id]).map_err(err)?;
    Ok(p.title)
}
fn puzzle_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<Puzzle> {
    let expected: String = r.get(9)?;
    let solution: String = r.get(10)?;
    Ok(Puzzle {
        id: r.get(0)?,
        category: r.get(12)?,
        source_type: r.get(1)?,
        source_game_id: r.get(2)?,
        source_move_id: r.get(3)?,
        fen: r.get(4)?,
        side_to_move: r.get(5)?,
        title: r.get(6)?,
        description: r.get(7)?,
        original_move: r.get(8)?,
        expected_moves: serde_json::from_str(&expected).unwrap_or_default(),
        solution_line: serde_json::from_str(&solution).unwrap_or_default(),
        error_category: r.get(11)?,
    })
}
const PUZZLE_SELECT:&str="SELECT id,source_type,source_game_id,source_move_id,fen,side_to_move,title,description,original_move,expected_moves,solution_line,error_category,category,(SELECT due_at FROM review_schedules WHERE puzzle_id=puzzles.id) AS due_at FROM puzzles";
pub fn get_puzzle(db: &Connection, id: &str) -> Result<Puzzle, String> {
    db.query_row(
        &format!("{PUZZLE_SELECT} WHERE id=?1"),
        [id],
        puzzle_from_row,
    )
    .optional()
    .map_err(err)?
    .ok_or_else(|| "题目不存在或已被删除".into())
}
pub fn delete_puzzle(db: &Connection, id: &str) -> Result<(), String> {
    // Foreign keys cascade to this puzzle's schedule and review logs only.
    let count = db
        .execute("DELETE FROM puzzles WHERE id=?1", [id])
        .map_err(err)?;
    if count == 0 {
        return Err("题目不存在或已被删除".into());
    }
    Ok(())
}
#[cfg(test)]
pub fn puzzles(db: &Connection, due: bool, category: Option<&str>) -> Result<Vec<Puzzle>, String> {
    query_puzzles(db, due, category, puzzle_from_row)
}

pub fn puzzle_list(
    db: &Connection,
    due: bool,
    category: Option<&str>,
) -> Result<Vec<PuzzleListItem>, String> {
    query_puzzles(db, due, category, |row| {
        Ok(PuzzleListItem {
            puzzle: puzzle_from_row(row)?,
            due_at: row.get(13)?,
        })
    })
}

#[derive(Debug, Serialize)]
pub struct PuzzlePage {
    pub items: Vec<PuzzleListItem>,
    pub total: i64,
}
pub fn puzzle_page(
    db: &Connection,
    category: Option<&str>,
    limit: i64,
    offset: i64,
) -> Result<PuzzlePage, String> {
    if let Some(category) = category {
        puzzle_category_label(category)?;
    }
    let total = db
        .query_row(
            "SELECT COUNT(*) FROM puzzles WHERE (?1 IS NULL OR category=?1)",
            [category],
            |r| r.get(0),
        )
        .map_err(err)?;
    let mut statement = db.prepare(&format!("{PUZZLE_SELECT} WHERE (?1 IS NULL OR category=?1) ORDER BY created_at DESC,id DESC LIMIT ?2 OFFSET ?3")).map_err(err)?;
    let items = statement
        .query_map(
            params![category, limit.clamp(1, 100), offset.max(0)],
            |row| {
                Ok(PuzzleListItem {
                    puzzle: puzzle_from_row(row)?,
                    due_at: row.get(13)?,
                })
            },
        )
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    Ok(PuzzlePage { items, total })
}

fn query_puzzles<T>(
    db: &Connection,
    due: bool,
    category: Option<&str>,
    map: impl FnMut(&rusqlite::Row<'_>) -> rusqlite::Result<T>,
) -> Result<Vec<T>, String> {
    if let Some(category) = category {
        puzzle_category_label(category)?;
    }
    let sql = if due {
        format!("{PUZZLE_SELECT} WHERE (?1 IS NULL OR category=?1) AND id IN (SELECT puzzle_id FROM review_schedules WHERE due_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now')) ORDER BY created_at LIMIT 50")
    } else {
        format!(
            "{PUZZLE_SELECT} WHERE (?1 IS NULL OR category=?1) ORDER BY created_at DESC LIMIT 200"
        )
    };
    let mut s = db.prepare(&sql).map_err(err)?;
    {
        let result = s
            .query_map([category], map)
            .map_err(err)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(err);
        result
    }
}
// Each exclusive cutoff is midnight after the target local calendar day.
// Include today and overdue puzzles in every cumulative count.
// Query all schedules, independent of the training queue's pagination limit.
pub fn due_forecast(db: &Connection, boundaries: &[String]) -> Result<Vec<i64>, String> {
    if boundaries.len() != 3 {
        return Err("到期预告需要三个截止时间".into());
    }
    let mut dates = Vec::new();
    for boundary in boundaries {
        let value: Option<f64> = db
            .query_row("SELECT julianday(?1)", [boundary], |r| r.get(0))
            .map_err(err)?;
        dates.push(value.ok_or("无效的到期预告日期")?);
    }
    if dates.windows(2).any(|w| w[0] >= w[1]) {
        return Err("到期预告日期必须递增".into());
    }
    db.query_row(
        "SELECT COUNT(CASE WHEN julianday(s.due_at)<?1 THEN 1 END),
                COUNT(CASE WHEN julianday(s.due_at)<?2 THEN 1 END),
                COUNT(CASE WHEN julianday(s.due_at)<?3 THEN 1 END)
         FROM review_schedules s JOIN puzzles p ON p.id=s.puzzle_id
         WHERE julianday(s.due_at)<?3",
        params![dates[0], dates[1], dates[2]],
        |r| Ok(vec![r.get(0)?, r.get(1)?, r.get(2)?]),
    )
    .map_err(err)
}
pub fn schedule(db: &Connection, id: &str) -> Result<Schedule, String> {
    db.query_row("SELECT puzzle_id,due_at,interval_days,ease_factor,repetitions,lapses,last_reviewed_at,total_attempts,correct_count,stability,difficulty FROM review_schedules WHERE puzzle_id=?1",[id],|r|Ok(Schedule{puzzle_id:r.get(0)?,due_at:r.get(1)?,interval_days:r.get(2)?,ease_factor:r.get(3)?,repetitions:r.get(4)?,lapses:r.get(5)?,last_reviewed_at:r.get(6)?,total_attempts:r.get(7)?,correct_count:r.get(8)?,stability:r.get(9)?,difficulty:r.get(10)?})).map_err(err)
}
pub fn record_review(db: &mut Connection, input: ReviewInput) -> Result<(), String> {
    let tx = db.transaction().map_err(err)?;
    tx.execute("UPDATE review_schedules SET due_at=?2,interval_days=?3,ease_factor=?4,repetitions=?5,lapses=?6,last_reviewed_at=?7,total_attempts=total_attempts+1,correct_count=correct_count+?8,stability=?9,difficulty=?10 WHERE puzzle_id=?1",params![input.schedule.puzzle_id,input.schedule.due_at,input.schedule.interval_days,input.schedule.ease_factor,input.schedule.repetitions,input.schedule.lapses,input.schedule.last_reviewed_at,input.is_correct,input.schedule.stability,input.schedule.difficulty]).map_err(err)?;
    tx.execute("INSERT INTO review_logs(puzzle_id,reviewed_at,played_move,is_correct,rating,time_spent_ms) VALUES (?1,CURRENT_TIMESTAMP,?2,?3,?4,?5)",params![input.schedule.puzzle_id,input.played_move,input.is_correct,input.rating,input.time_spent_ms]).map_err(err)?;
    tx.commit().map_err(err)
}
pub fn get_setting(db: &Connection, key: &str) -> Result<Option<String>, String> {
    db.query_row("SELECT value FROM app_settings WHERE key=?1", [key], |r| {
        r.get(0)
    })
    .optional()
    .map_err(err)
}
pub fn set_setting(db: &Connection, key: &str, value: &str) -> Result<(), String> {
    db.execute("INSERT INTO app_settings(key,value) VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",params![key,value]).map_err(err)?;
    Ok(())
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PositionExplorerMove {
    pub uci: String,
    pub san: String,
    pub total: i64,
    pub wins: i64,
    pub draws: i64,
    pub losses: i64,
    pub score_rate: f64,
    pub last_played_at: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PositionExplorerGame {
    pub game_id: String,
    pub move_id: String,
    pub ply: i64,
    pub played_move_san: String,
    pub white_player: String,
    pub black_player: String,
    pub user_color: Option<String>,
    pub result: String,
    pub played_at: Option<String>,
    pub speed: Option<String>,
    pub source: String,
    pub opening_name: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PositionExplorerResult {
    pub total: i64,
    pub wins: i64,
    pub draws: i64,
    pub losses: i64,
    pub moves: Vec<PositionExplorerMove>,
    pub games: Vec<PositionExplorerGame>,
}

const POSITION_EXPLORER_CTE: &str = "WITH first_reach AS (
    SELECT
        m.id AS move_id,
        m.game_id,
        m.ply,
        m.san,
        m.uci,
        g.white_player,
        g.black_player,
        g.user_color,
        g.result,
        g.played_at,
        g.speed,
        g.source,
        g.opening_name,
        ROW_NUMBER() OVER (PARTITION BY m.game_id ORDER BY m.ply ASC) AS rn
    FROM moves m
    JOIN games g ON g.id = m.game_id
    WHERE m.position_key = ?1
      AND g.is_own_game = 1
      AND g.user_color IS NOT NULL
      AND g.result IN ('white', 'black', 'draw')
      AND (?2 IS NULL OR g.user_color = ?2)
      AND (?3 IS NULL OR g.is_bot = ?3)
      AND (?4 IS NULL OR g.speed = ?4)
      AND (?5 IS NULL OR g.source = ?5)
) ";

pub fn position_explorer(
    db: &Connection,
    fen: &str,
    color: Option<&str>,
    opponent_type: OpponentType,
    speed: Option<&str>,
    source: Option<&str>,
    limit_games: Option<i64>,
) -> Result<PositionExplorerResult, String> {
    if let Some(c) = color {
        if !matches!(c, "white" | "black") {
            return Err("无效的执棋颜色".into());
        }
    }
    let key = crate::db::position_key(fen);
    if key.is_empty() {
        return Ok(PositionExplorerResult {
            total: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            moves: Vec::new(),
            games: Vec::new(),
        });
    }

    let is_bot = opponent_type.is_bot();
    let mut move_stmt = db
        .prepare(&format!(
            "{POSITION_EXPLORER_CTE}
             SELECT
                 uci,
                 MIN(san) AS san,
                 COUNT(*) AS total,
                 SUM(CASE WHEN result = user_color THEN 1 ELSE 0 END) AS wins,
                 SUM(CASE WHEN result = 'draw' THEN 1 ELSE 0 END) AS draws,
                 SUM(CASE WHEN result IN ('white', 'black') AND result <> user_color THEN 1 ELSE 0 END) AS losses,
                 MAX(played_at) AS last_played_at
             FROM first_reach
             WHERE rn = 1
             GROUP BY uci"
        ))
        .map_err(err)?;

    let mut moves = move_stmt
        .query_map(params![key, color, is_bot, speed, source], |r| {
            let total: i64 = r.get(2)?;
            let wins: i64 = r.get(3)?;
            let draws: i64 = r.get(4)?;
            let losses: i64 = r.get(5)?;
            let score_rate = if total > 0 {
                (wins as f64 + draws as f64 * 0.5) / total as f64
            } else {
                0.0
            };
            Ok(PositionExplorerMove {
                uci: r.get(0)?,
                san: r.get(1)?,
                total,
                wins,
                draws,
                losses,
                score_rate,
                last_played_at: r.get(6)?,
            })
        })
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;

    moves.sort_by(|a, b| {
        b.total
            .cmp(&a.total)
            .then_with(|| b.score_rate.total_cmp(&a.score_rate))
            .then_with(|| b.last_played_at.cmp(&a.last_played_at))
            .then_with(|| a.uci.cmp(&b.uci))
    });

    let (mut total, mut wins, mut draws, mut losses) = (0_i64, 0_i64, 0_i64, 0_i64);
    for m in &moves {
        total += m.total;
        wins += m.wins;
        draws += m.draws;
        losses += m.losses;
    }

    let limit = limit_games.unwrap_or(10).clamp(0, 100);
    let games = if limit == 0 || total == 0 {
        Vec::new()
    } else {
        let mut game_stmt = db
            .prepare(&format!(
                "{POSITION_EXPLORER_CTE}
                 SELECT
                     game_id,
                     move_id,
                     ply,
                     san,
                     white_player,
                     black_player,
                     user_color,
                     result,
                     played_at,
                     speed,
                     source,
                     opening_name
                 FROM first_reach
                 WHERE rn = 1
                 ORDER BY played_at DESC, game_id DESC
                 LIMIT ?6"
            ))
            .map_err(err)?;
        let rows = game_stmt
            .query_map(params![key, color, is_bot, speed, source, limit], |r| {
                Ok(PositionExplorerGame {
                    game_id: r.get(0)?,
                    move_id: r.get(1)?,
                    ply: r.get(2)?,
                    played_move_san: r.get(3)?,
                    white_player: r.get(4)?,
                    black_player: r.get(5)?,
                    user_color: r.get(6)?,
                    result: r.get(7)?,
                    played_at: r.get(8)?,
                    speed: r.get(9)?,
                    source: r.get(10)?,
                    opening_name: r.get(11)?,
                })
            })
            .map_err(err)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(err)?;
        rows
    };

    Ok(PositionExplorerResult {
        total,
        wins,
        draws,
        losses,
        moves,
        games,
    })
}

pub fn opening_stats(
    db: &Connection,
    color: Option<&str>,
    speed: Option<&str>,
    from: Option<&str>,
    to: Option<&str>,
    opponent_type: OpponentType,
    source: Option<&str>,
) -> Result<Vec<Value>, String> {
    let mut s=db.prepare("SELECT COALESCE(eco,'—'),COALESCE(opening_name,'未知开局'),COUNT(*),SUM(CASE WHEN result=user_color THEN 1 ELSE 0 END),SUM(CASE WHEN result='draw' THEN 1 ELSE 0 END),SUM(CASE WHEN result IN ('white','black') AND result<>user_color THEN 1 ELSE 0 END) FROM games WHERE is_own_game=1 AND user_color IS NOT NULL AND result IN ('white','black','draw') AND (?1 IS NULL OR user_color=?1) AND (?2 IS NULL OR speed=?2) AND (?3 IS NULL OR played_at>=?3) AND (?4 IS NULL OR played_at<?4) AND (?5 IS NULL OR is_bot=?5) AND (?6 IS NULL OR source=?6) GROUP BY COALESCE(eco,'—'),COALESCE(opening_name,'未知开局') ORDER BY COUNT(*) DESC").map_err(err)?;
    let result=s.query_map(params![color,speed,from,to,opponent_type.is_bot(),source],|r|{let count:i64=r.get(2)?;let wins:i64=r.get(3)?;let draws:i64=r.get(4)?;Ok(serde_json::json!({"eco":r.get::<_,String>(0)?,"opening":r.get::<_,String>(1)?,"total":count,"wins":wins,"draws":draws,"losses":r.get::<_,i64>(5)?,"winRate":wins as f64/count as f64,"scoreRate":(wins as f64+draws as f64*0.5)/count as f64}))}).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err);
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    fn filter(opponent_type: OpponentType) -> GameFilter {
        GameFilter {
            source: None,
            opponent_type,
            color: None,
            result: None,
            speed: None,
            reviewed: None,
            opening: None,
            limit: 25,
            offset: 0,
        }
    }

    #[test]
    fn opponent_filter_applies_before_pagination_and_statistics() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let mut human_loss = sample_game();
        human_loss.id = "human-loss".into();
        human_loss.external_game_id = Some("human-loss".into());
        human_loss.result = "black".into();
        let mut bot = sample_game();
        bot.id = "bot".into();
        bot.external_game_id = Some("bot".into());
        bot.pgn = "[BlackTitle \"BOT\"]\n\n1. e4 e5 1-0".into();
        let mut ai = sample_game();
        ai.id = "ai".into();
        ai.external_game_id = Some("ai".into());
        ai.white_player = "Stockfish level 3".into();
        ai.black_player = "Trainer".into();
        ai.user_color = Some("black".into());
        ai.result = "draw".into();
        import_games(&mut db, vec![sample_game(), human_loss, bot, ai]).unwrap();

        // Older callers that omit the new field also default to human games.
        let default_filter: GameFilter =
            serde_json::from_value(serde_json::json!({"limit":25,"offset":0})).unwrap();
        let humans = list_games(&db, default_filter).unwrap();
        assert_eq!(humans.total, 2);
        assert!(humans.items.iter().all(|g| !g.is_bot));
        let mut bots_filter = filter(OpponentType::Bot);
        bots_filter.limit = 1;
        bots_filter.offset = 1;
        let bots = list_games(&db, bots_filter).unwrap();
        assert_eq!(bots.total, 2);
        assert_eq!(bots.items.len(), 1);
        assert!(bots.items[0].is_bot);
        assert_eq!(list_games(&db, filter(OpponentType::All)).unwrap().total, 4);
        let mut wins_filter = filter(OpponentType::Bot);
        wins_filter.color = Some("white".into());
        wins_filter.result = Some("win".into());
        wins_filter.speed = Some("rapid".into());
        wins_filter.opening = Some("B00".into());
        wins_filter.reviewed = Some(false);
        assert_eq!(list_games(&db, wins_filter).unwrap().total, 1);

        let humans = opening_stats(&db, None, None, None, None, OpponentType::Human, None).unwrap();
        assert_eq!(humans[0]["total"], 2);
        assert_eq!(humans[0]["wins"], 1);
        assert_eq!(humans[0]["losses"], 1);
        assert_eq!(humans[0]["winRate"], 0.5);
        let bots = opening_stats(&db, None, None, None, None, OpponentType::Bot, None).unwrap();
        assert_eq!(bots[0]["total"], 2);
        assert_eq!(bots[0]["draws"], 1);
        assert_eq!(bots[0]["scoreRate"], 0.75);
        let all = opening_stats(&db, None, None, None, None, OpponentType::All, None).unwrap();
        assert_eq!(all[0]["total"], 4);
        assert_eq!(all[0]["scoreRate"], 0.625);
        let white_bots = opening_stats(
            &db,
            Some("white"),
            Some("rapid"),
            Some("2026-10-01"),
            Some("2026-10-02"),
            OpponentType::Bot,
            None,
        )
        .unwrap();
        assert_eq!(white_bots[0]["total"], 1);
        assert!(opening_stats(
            &db,
            None,
            None,
            Some("2026-10-02"),
            None,
            OpponentType::Bot,
            None
        )
        .unwrap()
        .is_empty());
        assert!(get_game(&db, "bot").unwrap().is_bot);
    }

    #[test]
    fn non_own_games_are_excluded_from_all_statistics_but_remain_reviewable() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let mut own = sample_game();
        own.id = "own".into();
        own.external_game_id = None;
        let mut loss = sample_game();
        loss.id = "loss".into();
        loss.external_game_id = None;
        loss.result = "black".into();
        let mut other = sample_game();
        other.id = "other".into();
        other.external_game_id = None;
        other.is_own_game = false;
        let mut bot = sample_game();
        bot.id = "other-bot".into();
        bot.external_game_id = None;
        bot.is_own_game = false;
        bot.black_player = "Stockfish level 4".into();
        assert_eq!(
            import_games(&mut db, vec![own, loss, other, bot]).unwrap(),
            4
        );
        let all = opening_stats(&db, None, None, None, None, OpponentType::All, None).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0]["total"], 2);
        assert_eq!(all[0]["wins"], 1);
        assert_eq!(all[0]["losses"], 1);
        assert_eq!(all[0]["winRate"], 0.5);
        assert_eq!(all[0]["scoreRate"], 0.5);
        let filtered = opening_stats(
            &db,
            Some("white"),
            Some("rapid"),
            Some("2026-10-01"),
            Some("2026-10-02"),
            OpponentType::Human,
            None,
        )
        .unwrap();
        assert_eq!(filtered, all);
        assert!(
            opening_stats(&db, None, None, None, None, OpponentType::Bot, None)
                .unwrap()
                .is_empty()
        );
        assert_eq!(list_games(&db, filter(OpponentType::All)).unwrap().total, 4);
        let other = get_game(&db, "other").unwrap();
        assert!(!other.is_own_game);
        assert_eq!(other.moves.len(), 1);
        assert_eq!(other.user_color.as_deref(), Some("white"));
        save_annotation(&db, "other", Some("other:1"), "study note").unwrap();
        assert_eq!(annotations(&db, "other").unwrap()[0].1, "study note");
    }
    #[test]
    fn manual_reimport_changes_ownership_without_deleting_notes_and_sync_preserves_it() {
        let path = std::env::temp_dir().join(format!(
            "chess-ownership-{}-{}.db",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        {
            let mut db = Connection::open(&path).unwrap();
            crate::db::migrations::migrate(&db).unwrap();
            import_games(&mut db, vec![sample_game()]).unwrap();
            save_annotation(
                &db,
                "lichess:abcdefgh",
                Some("lichess:abcdefgh:1"),
                "keep note",
            )
            .unwrap();
            let mut other = sample_game();
            other.is_own_game = false;
            assert_eq!(import_games(&mut db, vec![other]).unwrap(), 0);
            assert!(!get_game(&db, "lichess:abcdefgh").unwrap().is_own_game);
            assert!(
                opening_stats(&db, None, None, None, None, OpponentType::All, None)
                    .unwrap()
                    .is_empty()
            );
            let checkpoint = SyncCheckpoint {
                completed_through: Some(1),
                pending: None,
                read: 1,
                added: 0,
                unfinished_ids: vec![],
            };
            import_sync_batch(&mut db, "Trainer", vec![sample_game()], checkpoint).unwrap();
            assert!(!get_game(&db, "lichess:abcdefgh").unwrap().is_own_game);
        }
        {
            let mut db = Connection::open(&path).unwrap();
            crate::db::migrations::migrate(&db).unwrap();
            assert!(!get_game(&db, "lichess:abcdefgh").unwrap().is_own_game);
            assert_eq!(
                annotations(&db, "lichess:abcdefgh").unwrap()[0].1,
                "keep note"
            );
            assert_eq!(import_games(&mut db, vec![sample_game()]).unwrap(), 0);
            assert!(get_game(&db, "lichess:abcdefgh").unwrap().is_own_game);
            assert_eq!(
                opening_stats(&db, None, None, None, None, OpponentType::All, None).unwrap()[0]
                    ["total"],
                1
            );
            // Older import payloads and synchronized new games default to own games.
            let mut payload = serde_json::to_value(sample_game()).unwrap();
            payload.as_object_mut().unwrap().remove("isOwnGame");
            assert!(serde_json::from_value::<Game>(payload).unwrap().is_own_game);
        }
        let _ = std::fs::remove_file(path);
    }
    fn chesscom_game() -> Game {
        let mut game = sample_game();
        game.id = "chesscom:live:123".into();
        game.source = "chesscom".into();
        game.external_game_id = Some("live:123".into());
        game.pgn = "[Link \"https://www.chess.com/game/live/123\"]\n\n1. e4 1-0".into();
        game
    }
    fn chesscom_checkpoint() -> ChessComCheckpoint {
        ChessComCheckpoint {
            completed_months: vec!["2026/10".into()],
            pending: None,
            read: 1,
            added: 0,
        }
    }
    #[test]
    fn platform_filters_apply_to_count_pagination_and_own_game_statistics() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        import_games(&mut db, vec![sample_game(), chesscom_game()]).unwrap();
        let mut other = chesscom_game();
        other.id = "chesscom:live:456".into();
        other.external_game_id = Some("live:456".into());
        other.is_own_game = false;
        import_games(&mut db, vec![other]).unwrap();
        let mut query = filter(OpponentType::All);
        query.source = Some("chesscom".into());
        query.limit = 1;
        query.offset = 1;
        let page = list_games(&db, query).unwrap();
        assert_eq!(page.total, 2);
        assert_eq!(page.items.len(), 1);
        assert_eq!(page.items[0].source, "chesscom");
        let stats = opening_stats(
            &db,
            None,
            None,
            None,
            None,
            OpponentType::All,
            Some("chesscom"),
        )
        .unwrap();
        assert_eq!(stats[0]["total"], 1);
        assert_eq!(
            opening_stats(&db, None, None, None, None, OpponentType::All, None).unwrap()[0]
                ["total"],
            2
        );
    }
    #[test]
    fn chesscom_adopts_legacy_import_without_losing_notes_branches_or_review_state() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let mut legacy = chesscom_game();
        legacy.id = "local:legacy".into();
        legacy.source = "local".into();
        legacy.external_game_id = None;
        legacy.is_own_game = false;
        legacy.pgn = legacy.pgn.replace("/game/live/", "/live/game/");
        import_games(&mut db, vec![legacy]).unwrap();
        save_annotation(
            &db,
            "local:legacy",
            Some("local:legacy:1"),
            "keep move note",
        )
        .unwrap();
        set_reviewed(&db, "local:legacy", true).unwrap();
        db.execute("INSERT INTO review_variations(id,game_id,ply,san,uci,fen_before,fen_after,content) VALUES ('branch','local:legacy',1,'d4','d2d4','start','branch-fen','keep branch note')",[]).unwrap();
        let saved = import_chesscom_batch(
            &mut db,
            "Trainer",
            vec![chesscom_game()],
            chesscom_checkpoint(),
        )
        .unwrap();
        assert_eq!(saved.added, 0);
        let game = get_game(&db, "local:legacy").unwrap();
        assert_eq!(game.source, "chesscom");
        assert!(game.review_status);
        assert!(!game.is_own_game);
        assert_eq!(game.moves[0].id, "local:legacy:1");
        assert!(annotations(&db, "local:legacy")
            .unwrap()
            .iter()
            .any(|(_, note)| note == "keep move note"));
        assert_eq!(review_variations(&db, "local:legacy").unwrap().len(), 1);
        assert_eq!(
            db.query_row(
                "SELECT content FROM review_variations WHERE id='branch'",
                [],
                |r| r.get::<_, String>(0)
            )
            .unwrap(),
            "keep branch note"
        );
        import_chesscom_batch(
            &mut db,
            "Trainer",
            vec![chesscom_game()],
            chesscom_checkpoint(),
        )
        .unwrap();
        assert_eq!(list_games(&db, filter(OpponentType::All)).unwrap().total, 1);
    }
    #[test]
    fn chesscom_batch_and_checkpoint_roll_back_together_on_write_failure() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let mut broken = chesscom_game();
        broken.id = "chesscom:live:999".into();
        broken.external_game_id = Some("live:999".into());
        broken.moves[0].ply = 0;
        assert!(import_chesscom_batch(
            &mut db,
            "Trainer",
            vec![chesscom_game(), broken],
            chesscom_checkpoint()
        )
        .is_err());
        assert_eq!(list_games(&db, filter(OpponentType::All)).unwrap().total, 0);
        assert_eq!(get_setting(&db, "chesscom_sync_v1:trainer").unwrap(), None);
        assert!(import_chesscom_batch(
            &mut db,
            "SomeoneElse",
            vec![chesscom_game()],
            chesscom_checkpoint()
        )
        .is_err());
        let saved = import_chesscom_batch(
            &mut db,
            "Trainer",
            vec![chesscom_game()],
            chesscom_checkpoint(),
        )
        .unwrap();
        assert_eq!(saved.added, 1);
        assert_eq!(
            serde_json::from_str::<ChessComCheckpoint>(
                &get_setting(&db, "chesscom_sync_v1:trainer")
                    .unwrap()
                    .unwrap()
            )
            .unwrap()
            .added,
            1
        );
    }

    pub(super) fn sample_game() -> Game {
        Game {
            id: "lichess:abcdefgh".into(),
            source: "lichess".into(),
            external_game_id: Some("abcdefgh".into()),
            white_player: "Trainer".into(),
            black_player: "Opponent".into(),
            user_color: Some("white".into()),
            result: "white".into(),
            played_at: Some("2026-10-01T10:00:00Z".into()),
            time_control: None,
            speed: Some("rapid".into()),
            rated: None,
            eco: Some("C20".into()),
            opening_name: Some("King's Pawn Game".into()),
            pgn: "1. e4 e5 1-0".into(),
            review_status: false,
            is_bot: false,
            is_own_game: true,
            moves: vec![Move {
                id: "lichess:abcdefgh:1".into(),
                game_id: "lichess:abcdefgh".into(),
                ply: 1,
                san: "e4".into(),
                uci: "e2e4".into(),
                fen_before: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1".into(),
                fen_after: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1".into(),
            }],
        }
    }
    #[test]
    fn sync_checkpoint_and_games_commit_atomically_and_preserve_notes() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let checkpoint = || SyncCheckpoint {
            completed_through: None,
            pending: Some(SyncPending {
                since: None,
                until: 1700000000000,
                upper_bound: 1800000000000,
            }),
            read: 1,
            added: 0,
            unfinished_ids: vec![],
        };
        let saved =
            import_sync_batch(&mut db, "Trainer", vec![sample_game()], checkpoint()).unwrap();
        assert_eq!(saved.added, 1);
        save_annotation(&db, "lichess:abcdefgh", None, "keep note").unwrap();
        let repeated =
            import_sync_batch(&mut db, "trainer", vec![sample_game()], checkpoint()).unwrap();
        assert_eq!(repeated.added, 0);
        assert_eq!(
            annotations(&db, "lichess:abcdefgh").unwrap()[0].1,
            "keep note"
        );
        let before = get_setting(&db, "lichess_sync_v2:trainer").unwrap();
        let mut invalid = sample_game();
        invalid.id = "invalid".into();
        invalid.external_game_id = Some("invalid".into());
        invalid.moves[0].ply = 0;
        let result = import_sync_batch(
            &mut db,
            "Trainer",
            vec![invalid],
            SyncCheckpoint {
                completed_through: Some(1800000000000),
                pending: None,
                read: 2,
                added: 0,
                unfinished_ids: vec![],
            },
        );
        assert!(result.is_err());
        assert_eq!(get_setting(&db, "lichess_sync_v2:trainer").unwrap(), before);
        assert!(get_game(&db, "invalid").is_err());
        assert!(get_setting(&db, "lichess_sync_v2:opponent")
            .unwrap()
            .is_none());
    }
    #[test]
    fn sync_preserves_annotations_and_deduplicates() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        assert_eq!(import_games(&mut db, vec![sample_game()]).unwrap(), 1);
        save_annotation(
            &db,
            "lichess:abcdefgh",
            Some("lichess:abcdefgh:1"),
            "critical note",
        )
        .unwrap();
        assert_eq!(import_games(&mut db, vec![sample_game()]).unwrap(), 0);
        assert_eq!(
            annotations(&db, "lichess:abcdefgh").unwrap()[0].1,
            "critical note"
        );
        let page = list_games(
            &db,
            GameFilter {
                source: None,
                opponent_type: OpponentType::Human,
                color: Some("white".into()),
                result: None,
                speed: None,
                reviewed: None,
                opening: None,
                limit: 25,
                offset: 0,
            },
        )
        .unwrap();
        assert_eq!(page.total, 1);
        assert_eq!(get_game(&db, "lichess:abcdefgh").unwrap().moves.len(), 1)
    }
    #[test]
    fn due_forecast_counts_cumulative_deadlines_including_overdue_without_queue_limits() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let boundaries: Vec<String> = [
            "2026-10-21T16:00:00.000Z",
            "2026-10-22T16:00:00.000Z",
            "2026-10-23T16:00:00.000Z",
        ]
        .into_iter()
        .map(str::to_owned)
        .collect();
        assert_eq!(due_forecast(&db, &boundaries).unwrap(), vec![0, 0, 0]);
        let times = [
            "2026-10-19T00:00:00Z",
            "2026-10-20T15:59:59.999Z",
            "2026-10-20T16:00:00.000Z",
            "2026-10-21T15:59:59.999Z",
            "2026-10-22T00:00:00+08:00",
            "2026-10-22T16:00:00Z",
            "2026-10-23T16:00:00Z",
            "invalid",
        ];
        for (index, time) in times.iter().enumerate() {
            let id = format!("forecast-{index}");
            save_puzzle(&db, named_puzzle(&id, None, "forecast")).unwrap();
            db.execute(
                "UPDATE review_schedules SET due_at=?2 WHERE puzzle_id=?1",
                params![id, time],
            )
            .unwrap();
        }
        for index in 0..70 {
            let id = format!("extra-{index}");
            save_puzzle(&db, named_puzzle(&id, None, "forecast")).unwrap();
            db.execute(
                "UPDATE review_schedules SET due_at=?2 WHERE puzzle_id=?1",
                params![id, "2026-10-21T03:00:00Z"],
            )
            .unwrap();
        }
        assert_eq!(due_forecast(&db, &boundaries).unwrap(), vec![74, 75, 76]);
        let mut updated = schedule(&db, "forecast-2").unwrap();
        updated.due_at = boundaries[0].clone();
        record_review(
            &mut db,
            ReviewInput {
                schedule: updated,
                played_move: None,
                is_correct: true,
                rating: "Good".into(),
                time_spent_ms: 100,
            },
        )
        .unwrap();
        assert_eq!(due_forecast(&db, &boundaries).unwrap(), vec![73, 75, 76]);
        delete_puzzle(&db, "forecast-5").unwrap();
        assert_eq!(due_forecast(&db, &boundaries).unwrap(), vec![73, 75, 75]);
        assert!(due_forecast(&db, &boundaries[..2]).is_err());
        let mut invalid = boundaries.clone();
        invalid[1] = "not-a-date".into();
        assert!(due_forecast(&db, &invalid).is_err());
        let mut reversed = boundaries.clone();
        reversed.swap(1, 2);
        assert!(due_forecast(&db, &reversed).is_err());
    }

    #[test]
    fn duplicate_puzzle_positions_are_rejected_across_sources_categories_and_counters() {
        for source in ["manual", "auto"] {
            let db = Connection::open_in_memory().unwrap();
            crate::db::migrations::migrate(&db).unwrap();
            let fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
            let mut original = named_puzzle("original", None, "已有题目");
            original.fen = fen.into();
            original.source_type = source.into();
            save_puzzle(&db, original).unwrap();
            db.execute("UPDATE review_schedules SET repetitions=5,interval_days=30 WHERE puzzle_id='original'", []).unwrap();
            for (i, source) in ["manual", "auto"].iter().enumerate() {
                let mut duplicate = named_puzzle(&format!("duplicate-{i}"), None, "new");
                duplicate.fen =
                    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR   w KQkq - 23 40".into();
                duplicate.source_type = (*source).into();
                duplicate.category = "tactics".into();
                let error = save_puzzle(&db, duplicate).unwrap_err();
                assert!(error.contains("已有题目") && error.contains("不能重复创建"));
            }
            assert_eq!(puzzles(&db, false, None).unwrap().len(), 1);
            assert_eq!(schedule(&db, "original").unwrap().repetitions, 5);
            let mut edit = named_puzzle("original", None, "更新标题");
            edit.fen = fen.into();
            edit.description = "更新说明".into();
            save_puzzle(&db, edit).unwrap();
            assert_eq!(
                puzzles(&db, false, None).unwrap()[0].description,
                "更新说明"
            );
            assert_eq!(schedule(&db, "original").unwrap().repetitions, 5);
            assert_eq!(
                db.query_row("SELECT COUNT(*) FROM review_schedules", [], |r| r
                    .get::<_, i64>(0))
                    .unwrap(),
                1
            );
        }
    }
    #[test]
    fn puzzle_position_identity_retains_board_turn_castling_and_en_passant() {
        let db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let fens = [
            "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3",
            "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3",
            "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3",
            "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQk - 0 3",
            "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3",
        ];
        for (index, fen) in fens.iter().enumerate() {
            let mut p = named_puzzle(&format!("different-{index}"), None, "distinct");
            p.fen = (*fen).into();
            save_puzzle(&db, p).unwrap();
        }
        assert_eq!(puzzles(&db, false, None).unwrap().len(), 5);
    }
    #[test]
    fn legacy_duplicates_remain_editable_but_cannot_gain_another_copy() {
        let db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let mut first = named_puzzle("first", None, "first");
        first.fen = "same-position".into();
        save_puzzle(&db, first).unwrap();
        db.execute("INSERT INTO puzzles(id,source_type,fen,side_to_move,title,expected_moves) VALUES ('legacy','manual','same-position','white','legacy','[]')",[]).unwrap();
        let mut edit = named_puzzle("legacy", None, "Updated legacy");
        edit.fen = "same-position".into();
        save_puzzle(&db, edit).unwrap();
        let mut third = named_puzzle("third", None, "third");
        third.fen = "same-position".into();
        assert!(save_puzzle(&db, third).is_err());
        assert_eq!(puzzles(&db, false, None).unwrap().len(), 2);
    }
    #[test]
    fn concurrent_puzzle_creations_under_the_command_mutex_only_save_one() {
        use std::sync::{Arc, Barrier, Mutex};
        let db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let db = Arc::new(Mutex::new(db));
        let barrier = Arc::new(Barrier::new(2));
        let handles: Vec<_> = (0..2)
            .map(|index| {
                let db = db.clone();
                let barrier = barrier.clone();
                std::thread::spawn(move || {
                    let mut p = named_puzzle(&format!("parallel-{index}"), None, "parallel");
                    p.fen = "shared-position".into();
                    barrier.wait();
                    save_puzzle(&db.lock().unwrap(), p).is_ok()
                })
            })
            .collect();
        assert_eq!(
            handles
                .into_iter()
                .filter_map(|h| h.join().unwrap().then_some(()))
                .count(),
            1
        );
        assert_eq!(puzzles(&db.lock().unwrap(), false, None).unwrap().len(), 1);
    }

    #[test]
    fn puzzle_pagination_counts_all_rows_filters_before_paging_and_has_stable_order() {
        let db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        for index in 0..215 {
            let mut p = named_puzzle(&format!("page-{index:03}"), None, "pagination");
            if index % 2 == 1 {
                p.category = "tactics".into();
            }
            save_puzzle(&db, p).unwrap();
        }
        let first = puzzle_page(&db, None, 10, 0).unwrap();
        assert_eq!(first.total, 215);
        assert_eq!(first.items.len(), 10);
        let again = puzzle_page(&db, None, 10, 0).unwrap();
        assert_eq!(
            first.items.iter().map(|p| &p.puzzle.id).collect::<Vec<_>>(),
            again.items.iter().map(|p| &p.puzzle.id).collect::<Vec<_>>()
        );
        let mut ids = std::collections::HashSet::new();
        for offset in (0..215).step_by(10) {
            for p in puzzle_page(&db, None, 10, offset).unwrap().items {
                assert!(ids.insert(p.puzzle.id));
            }
        }
        assert_eq!(ids.len(), 215);
        assert_eq!(puzzle_page(&db, None, 10, 210).unwrap().items.len(), 5);
        assert!(puzzle_page(&db, None, 10, 220).unwrap().items.is_empty());
        let filtered = puzzle_page(&db, Some("tactics"), 10, 100).unwrap();
        assert_eq!(filtered.total, 107);
        assert_eq!(filtered.items.len(), 7);
        assert!(filtered
            .items
            .iter()
            .all(|p| p.puzzle.category == "tactics"));
        assert!(puzzle_page(&db, Some("invalid"), 10, 0).is_err());
        assert_eq!(puzzle_page(&db, None, 1000, -10).unwrap().items.len(), 100);
    }

    fn named_puzzle(id: &str, game_id: Option<&str>, title: &str) -> Puzzle {
        Puzzle {
            id: id.into(),
            category: "opening".into(),
            source_type: "manual".into(),
            source_game_id: game_id.map(str::to_string),
            source_move_id: None,
            fen: format!("fixture:{id}"),
            side_to_move: "white".into(),
            title: title.into(),
            description: "".into(),
            original_move: None,
            expected_moves: vec!["e2e4".into()],
            solution_line: vec!["e2e4".into(), "e7e5".into(), "g1f3".into()],
            error_category: None,
        }
    }

    #[test]
    fn delete_puzzle_cascades_its_training_data_and_preserves_other_data() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        import_games(&mut db, vec![sample_game()]).unwrap();
        save_puzzle(
            &db,
            named_puzzle("delete-me", Some("lichess:abcdefgh"), "删除题"),
        )
        .unwrap();
        save_puzzle(
            &db,
            named_puzzle("keep", Some("lichess:abcdefgh"), "保留题"),
        )
        .unwrap();
        for id in ["delete-me", "keep"] {
            db.execute("INSERT INTO review_logs(puzzle_id,reviewed_at,played_move,is_correct,rating,time_spent_ms) VALUES (?1,CURRENT_TIMESTAMP,'e2e4',1,'Good',100)", [id]).unwrap();
        }
        assert_eq!(get_puzzle(&db, "delete-me").unwrap().title, "删除题");
        delete_puzzle(&db, "delete-me").unwrap();
        assert!(get_puzzle(&db, "delete-me").is_err());
        assert!(delete_puzzle(&db, "delete-me").is_err());
        assert!(schedule(&db, "delete-me").is_err());
        let count: i64 = db
            .query_row(
                "SELECT COUNT(*) FROM review_logs WHERE puzzle_id='delete-me'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, 0);
        assert_eq!(get_puzzle(&db, "keep").unwrap().title, "保留题");
        assert!(schedule(&db, "keep").is_ok());
        let count: i64 = db
            .query_row(
                "SELECT COUNT(*) FROM review_logs WHERE puzzle_id='keep'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, 1);
        assert!(get_game(&db, "lichess:abcdefgh").is_ok());
    }

    #[test]
    fn puzzle_titles_share_opening_family_numbers_and_preserve_custom_names() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let mut game = sample_game();
        game.opening_name = Some("Sicilian Defense: Najdorf Variation".into());
        let fixtures: Value =
            serde_json::from_str(include_str!("../../../tests/fixtures/openings.json")).unwrap();
        game.moves = fixtures[2]["moves"]
            .as_array()
            .unwrap()
            .iter()
            .map(|m| Move {
                id: format!("{}:{}", game.id, m["ply"]),
                game_id: game.id.clone(),
                ply: m["ply"].as_i64().unwrap(),
                san: m["san"].as_str().unwrap().into(),
                uci: m["uci"].as_str().unwrap().into(),
                fen_before: m["fenBefore"].as_str().unwrap().into(),
                fen_after: m["fenAfter"].as_str().unwrap().into(),
            })
            .collect();
        import_games(&mut db, vec![game]).unwrap();
        let id = Some("lichess:abcdefgh");
        assert_eq!(
            next_puzzle_title(&db, id, "opening").unwrap(),
            "Sicilian Defense · 1"
        );
        assert_eq!(
            save_puzzle(&db, named_puzzle("p1", id, "")).unwrap(),
            "Sicilian Defense · 1"
        );
        db.execute(
            "UPDATE games SET opening_name='Sicilian Defense: Dragon Variation'",
            [],
        )
        .unwrap();
        assert_eq!(
            save_puzzle(&db, named_puzzle("p2", id, "")).unwrap(),
            "Sicilian Defense · 2"
        );
        assert_eq!(
            save_puzzle(&db, named_puzzle("p1", id, "")).unwrap(),
            "Sicilian Defense · 1"
        );
        assert_eq!(
            next_puzzle_title(&db, id, "opening").unwrap(),
            "Sicilian Defense · 3"
        );
        assert_eq!(
            save_puzzle(&db, named_puzzle("custom", id, "我的训练题")).unwrap(),
            "我的训练题"
        );
        assert_eq!(
            next_puzzle_title(&db, id, "opening").unwrap(),
            "Sicilian Defense · 3"
        );
        db.execute(
            "UPDATE games SET opening_name='French Defense: Advance Variation'",
            [],
        )
        .unwrap();
        assert_eq!(
            save_puzzle(&db, named_puzzle("french", id, "")).unwrap(),
            "French Defense · 1"
        );
        let saved = puzzles(&db, false, None).unwrap();
        assert_eq!(
            saved.iter().find(|p| p.id == "p1").unwrap().solution_line,
            vec!["e2e4", "e7e5", "g1f3"]
        );
    }

    #[test]
    fn puzzle_title_numbers_use_full_history_and_unknown_opening_fallback() {
        let db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        save_puzzle(&db, named_puzzle("high", None, "未知开局 · 250")).unwrap();
        save_puzzle(&db, named_puzzle("noise", None, "未知开局 · 999 注释")).unwrap();
        for index in 0..205 {
            save_puzzle(
                &db,
                named_puzzle(&format!("other-{index}"), None, "其他名称"),
            )
            .unwrap();
        }
        assert_eq!(
            next_puzzle_title(&db, None, "opening").unwrap(),
            "未知开局 · 251"
        );
        assert_eq!(
            save_puzzle(&db, named_puzzle("next", None, "  ")).unwrap(),
            "未知开局 · 251"
        );
        assert_eq!(
            save_puzzle(&db, named_puzzle("after", None, "")).unwrap(),
            "未知开局 · 252"
        );
    }

    #[test]
    fn puzzle_categories_name_independently_and_filter_before_limit() {
        let db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        for (category, label) in [
            ("opening", "未知开局"),
            ("tactics", "战术"),
            ("endgame", "残局"),
            ("other", "其他"),
        ] {
            let mut p = named_puzzle(category, None, "");
            p.category = category.into();
            assert_eq!(save_puzzle(&db, p).unwrap(), format!("{label} · 1"));
            assert_eq!(
                next_puzzle_title(&db, None, category).unwrap(),
                format!("{label} · 2")
            );
            assert_eq!(
                puzzles(&db, false, Some(category)).unwrap()[0].category,
                category
            );
        }
        for index in 0..205 {
            save_puzzle(
                &db,
                named_puzzle(&format!("opening-{index}"), None, "旧开局题"),
            )
            .unwrap();
        }
        for category in ["tactics", "endgame", "other"] {
            assert_eq!(puzzles(&db, false, Some(category)).unwrap().len(), 1);
        }
        db.execute(
            "UPDATE review_schedules SET due_at='2099-01-01' WHERE puzzle_id='endgame'",
            [],
        )
        .unwrap();
        assert!(puzzles(&db, true, Some("endgame")).unwrap().is_empty());
        assert_eq!(puzzles(&db, true, Some("tactics")).unwrap().len(), 1);
        let mut changed = named_puzzle("opening", None, "");
        changed.category = "tactics".into();
        assert_eq!(save_puzzle(&db, changed).unwrap(), "战术 · 2");
        assert_eq!(puzzles(&db, false, Some("tactics")).unwrap().len(), 2);
        let mut invalid = named_puzzle("invalid", None, "");
        invalid.category = "invalid".into();
        assert!(save_puzzle(&db, invalid).is_err());
        assert!(next_puzzle_title(&db, None, "invalid").is_err());
        assert!(puzzles(&db, false, Some("invalid")).is_err());
        let mut legacy = serde_json::to_value(named_puzzle("legacy", None, "Legacy")).unwrap();
        legacy.as_object_mut().unwrap().remove("category");
        assert_eq!(
            serde_json::from_value::<Puzzle>(legacy).unwrap().category,
            "opening"
        );
    }

    #[test]
    fn puzzle_list_includes_current_due_time_without_changing_puzzle_payloads() {
        let db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        save_puzzle(&db, named_puzzle("due-test", None, "Test")).unwrap();
        let initial = puzzle_list(&db, false, None).unwrap();
        assert_eq!(
            initial[0].due_at.as_deref(),
            Some(schedule(&db, "due-test").unwrap().due_at.as_str())
        );
        db.execute(
            "UPDATE review_schedules SET due_at='2099-01-02T03:04:00Z' WHERE puzzle_id='due-test'",
            [],
        )
        .unwrap();
        let items = puzzle_list(&db, false, Some("opening")).unwrap();
        let json = serde_json::to_value(&items[0]).unwrap();
        assert_eq!(json["id"], "due-test");
        assert_eq!(json["dueAt"], "2099-01-02T03:04:00Z");
        assert!(puzzle_list(&db, true, None).unwrap().is_empty());
        assert!(puzzle_list(&db, false, Some("tactics")).unwrap().is_empty());
        db.execute(
            "DELETE FROM review_schedules WHERE puzzle_id='due-test'",
            [],
        )
        .unwrap();
        assert!(puzzle_list(&db, false, None).unwrap()[0].due_at.is_none());
    }

    #[test]
    fn due_queue_and_opening_stats() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        import_games(&mut db, vec![sample_game()]).unwrap();
        let stat = opening_stats(&db, None, None, None, None, OpponentType::Human, None).unwrap();
        assert_eq!(stat[0]["wins"], 1);
        assert_eq!(stat[0]["scoreRate"], 1.0);
        let p = Puzzle {
            id: "p".into(),
            category: "opening".into(),
            source_type: "manual".into(),
            source_game_id: Some("lichess:abcdefgh".into()),
            source_move_id: None,
            fen: "start".into(),
            side_to_move: "white".into(),
            title: "test".into(),
            description: "".into(),
            original_move: None,
            expected_moves: vec!["e2e4".into()],
            solution_line: vec![],
            error_category: None,
        };
        save_puzzle(&db, p).unwrap();
        assert_eq!(puzzles(&db, true, None).unwrap().len(), 1);
        let mut s = schedule(&db, "p").unwrap();
        s.due_at = "2099-01-01T00:00:00.000Z".into();
        record_review(
            &mut db,
            ReviewInput {
                schedule: s,
                played_move: Some("e2e4".into()),
                is_correct: true,
                rating: "Good".into(),
                time_spent_ms: 1000,
            },
        )
        .unwrap();
        assert!(puzzles(&db, true, None).unwrap().is_empty());
        let updated = schedule(&db, "p").unwrap();
        assert_eq!(updated.total_attempts, 1);
        assert_eq!(updated.correct_count, 1);
    }
}
pub fn engine_cache_get(
    db: &Connection,
    fen: &str,
    path: &str,
    version: &str,
    depth: u32,
    multipv: u32,
) -> Result<Option<crate::engine::Analysis>, String> {
    let config = format!("multipv={multipv};format=2");
    let json: Option<String> = db
        .query_row(
            "SELECT principal_variation FROM engine_analyses WHERE fen=?1 AND engine_name=?2 AND engine_version=?3 AND analysis_config=?4 AND depth>=?5 ORDER BY depth DESC LIMIT 1",
            params![fen, path, version, config, depth],
            |r| r.get(0),
        )
        .optional()
        .map_err(err)?;
    json.map(|value| {
        let variations = serde_json::from_str(&value).map_err(err)?;
        crate::engine::Analysis::from_variations(fen, variations)
            .ok_or_else(|| "缓存缺少引擎评价".into())
    })
    .transpose()
}
pub fn engine_cache_save(
    db: &Connection,
    path: &str,
    version: &str,
    multipv: u32,
    a: &crate::engine::Analysis,
) -> Result<(), String> {
    let variations = serde_json::to_string(&a.variations).map_err(err)?;
    let config = format!("multipv={multipv};format=2");
    db.execute("INSERT OR REPLACE INTO engine_analyses(fen,engine_name,engine_version,analysis_config,depth,score_type,score_value,principal_variation) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",params![a.fen,path,version,config,a.variations[0].depth,a.variations[0].score_type,a.variations[0].score_value,variations]).map_err(err)?;
    Ok(())
}
#[cfg(test)]
mod persistence_test {
    use super::*;
    #[test]
    fn engine_cache_preserves_three_variations_and_ignores_single_pv() {
        let db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let fen = "start";
        db.execute("INSERT INTO engine_analyses(fen,engine_name,engine_version,analysis_config,depth,score_type,score_value,principal_variation) VALUES ('start','engine','v1','multipv=1',12,'cp',42,'[\"e2e4\"]')", []).unwrap();
        assert!(engine_cache_get(&db, fen, "engine", "v1", 12, 3)
            .unwrap()
            .is_none());
        let variations = [
            "info depth 12 multipv 1 score cp 42 pv e2e4 e7e5",
            "info depth 12 multipv 2 score cp 30 pv d2d4 d7d5",
            "info depth 12 multipv 3 score cp 20 pv g1f3 g8f6",
        ]
        .iter()
        .map(|line| crate::engine::parse_info(line, "8/8/8/8/8/8/8/8 w - - 0 1").unwrap())
        .collect();
        let analysis = crate::engine::Analysis::from_variations(fen, variations).unwrap();
        engine_cache_save(&db, "engine", "v1", 3, &analysis).unwrap();
        let cached = engine_cache_get(&db, fen, "engine", "v1", 12, 3)
            .unwrap()
            .unwrap();
        assert_eq!(
            serde_json::to_value(&cached).unwrap(),
            serde_json::to_value(&analysis).unwrap()
        );
        assert!(engine_cache_get(&db, fen, "engine", "v1", 12, 1)
            .unwrap()
            .is_none());
        let single =
            crate::engine::Analysis::from_variations(fen, vec![analysis.variations[0].clone()])
                .unwrap();
        engine_cache_save(&db, "engine", "v1", 1, &single).unwrap();
        assert_eq!(
            engine_cache_get(&db, fen, "engine", "v1", 12, 1)
                .unwrap()
                .unwrap()
                .variations
                .len(),
            1
        );
        assert_eq!(
            engine_cache_get(&db, fen, "engine", "v1", 12, 3)
                .unwrap()
                .unwrap()
                .variations
                .len(),
            3
        );
    }
    #[test]
    fn engine_cache_reuses_deeper_results_but_isolates_engine_and_multipv() {
        let db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let fen = "position";
        let analysis = |depth| {
            crate::engine::Analysis::from_variations(
                fen,
                vec![crate::engine::Variation {
                    rank: 1,
                    depth,
                    score_type: "cp".into(),
                    score_value: 42,
                    pv: vec!["e2e4".into()],
                }],
            )
            .unwrap()
        };
        engine_cache_save(&db, "engine", "v1", 1, &analysis(16)).unwrap();
        assert!(engine_cache_get(&db, fen, "engine", "v1", 22, 1)
            .unwrap()
            .is_none());
        assert_eq!(
            engine_cache_get(&db, fen, "engine", "v1", 4, 1)
                .unwrap()
                .unwrap()
                .variations[0]
                .depth,
            16
        );
        engine_cache_save(&db, "engine", "v1", 1, &analysis(24)).unwrap();
        assert_eq!(
            engine_cache_get(&db, fen, "engine", "v1", 22, 1)
                .unwrap()
                .unwrap()
                .variations[0]
                .depth,
            24
        );
        assert!(engine_cache_get(&db, fen, "engine", "v2", 22, 1)
            .unwrap()
            .is_none());
        assert!(engine_cache_get(&db, fen, "other", "v1", 22, 1)
            .unwrap()
            .is_none());
        assert!(engine_cache_get(&db, fen, "engine", "v1", 22, 3)
            .unwrap()
            .is_none());
    }
    #[test]
    fn note_survives_reopen() {
        let path =
            std::env::temp_dir().join(format!("chess-trainer-test-{}.db", std::process::id()));
        {
            let db = Connection::open(&path).unwrap();
            crate::db::migrations::migrate(&db).unwrap();
            db.execute("INSERT INTO games(id,source,white_player,black_player,result,pgn) VALUES ('g','local','A','B','draw','1. e4')",[]).unwrap();
            save_annotation(&db, "g", None, "persistent summary").unwrap();
        }
        {
            let db = Connection::open(&path).unwrap();
            crate::db::migrations::migrate(&db).unwrap();
            assert_eq!(annotations(&db, "g").unwrap()[0].1, "persistent summary");
        }
        let _ = std::fs::remove_file(path.with_extension("db-wal"));
        let _ = std::fs::remove_file(path.with_extension("db-shm"));
        let _ = std::fs::remove_file(path);
    }
}

#[cfg(test)]
mod variation_tests {
    use super::*;
    fn setup(db: &Connection) {
        crate::db::migrations::migrate(db).unwrap();
        db.execute_batch("INSERT INTO games(id,source,white_player,black_player,result,pgn) VALUES ('g','local','A','B','draw','1. e4'),('other','local','C','D','draw','1. e4');
            INSERT INTO moves(id,game_id,ply,san,uci,fen_before,fen_after) VALUES ('g:1','g',1,'e4','e2e4','start','after-e4');").unwrap();
    }
    fn branch(id: &str, parent: Option<&str>, ply: i64, before: &str) -> ReviewVariation {
        ReviewVariation {
            id: format!("variation:{id}"),
            parent_id: parent.map(str::to_string),
            ply,
            san: id.into(),
            uci: id.into(),
            fen_before: before.into(),
            fen_after: format!("after-{id}"),
        }
    }
    #[test]
    fn branches_and_notes_survive_reopen_without_overwriting_mainline_or_summary() {
        let path = std::env::temp_dir().join(format!(
            "chess-variations-{}-{}.db",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let root = branch("d4", None, 1, "start");
        let reply = branch("d5", Some(&root.id), 2, &root.fen_after);
        let nested = branch("Nf6", Some(&root.id), 2, &root.fen_after);
        let main_fork = branch("c5", Some("g:1"), 2, "after-e4");
        let expected = vec![
            root.clone(),
            reply.clone(),
            nested.clone(),
            main_fork.clone(),
        ];
        {
            let mut db = Connection::open(&path).unwrap();
            setup(&db);
            save_annotation(&db, "g", None, "summary").unwrap();
            save_annotation(&db, "g", Some("g:1"), "main note").unwrap();
            // Out-of-order input is sorted transactionally by ply.
            save_review_variations(
                &db,
                "g",
                vec![
                    reply.clone(),
                    root.clone(),
                    nested.clone(),
                    main_fork.clone(),
                ],
            )
            .unwrap();
            save_annotation(&db, "g", Some(&root.id), "**中心计划**\n第二行").unwrap();
            save_annotation(&db, "g", Some(&nested.id), "nested note").unwrap();
            save_review_variations(&db, "g", expected.clone()).unwrap();
            // Re-importing the game preserves stable mainline parents and branch notes.
            let game = get_game(&db, "g").unwrap();
            import_games(&mut db, vec![game]).unwrap();
        }
        {
            let db = Connection::open(&path).unwrap();
            crate::db::migrations::migrate(&db).unwrap();
            assert_eq!(review_variations(&db, "g").unwrap(), expected);
            let notes = annotations(&db, "g").unwrap();
            assert!(notes.contains(&(None, "summary".into())));
            assert!(notes.contains(&(Some("g:1".into()), "main note".into())));
            assert!(notes.contains(&(Some(root.id.clone()), "**中心计划**\n第二行".into())));
            assert!(notes.contains(&(Some(nested.id.clone()), "nested note".into())));
            save_annotation(&db, "g", Some(&root.id), "").unwrap();
            assert!(!annotations(&db, "g")
                .unwrap()
                .iter()
                .any(|n| n.0.as_deref() == Some(&root.id)));
            assert_eq!(get_game(&db, "g").unwrap().moves.len(), 1);
            assert!(review_variations(&db, "other").unwrap().is_empty());
            db.execute("DELETE FROM games WHERE id='g'", []).unwrap();
            assert!(review_variations(&db, "g").unwrap().is_empty());
            assert!(annotations(&db, "g").unwrap().is_empty());
        }
        let _ = std::fs::remove_file(path);
    }
    #[test]
    fn supports_branches_when_game_has_no_mainline_moves() {
        let db = Connection::open_in_memory().unwrap();
        setup(&db);
        let root = branch(
            "d4",
            None,
            1,
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        );
        save_review_variations(&db, "other", vec![root.clone()]).unwrap();
        save_annotation(&db, "other", Some(&root.id), "first branch").unwrap();
        assert_eq!(review_variations(&db, "other").unwrap(), vec![root.clone()]);
        assert_eq!(
            annotations(&db, "other").unwrap(),
            vec![(Some(root.id), "first branch".into())]
        );
    }
    #[test]
    fn deleting_variation_cascades_nested_moves_and_notes_but_preserves_other_data() {
        let path = std::env::temp_dir().join(format!(
            "chess-delete-{}-{}.db",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let root = branch("d4", None, 1, "start");
        let child = branch("d5", Some(&root.id), 2, &root.fen_after);
        let nested = branch("c4", Some(&child.id), 3, &child.fen_after);
        let sibling = branch("Nf6", Some(&root.id), 2, &root.fen_after);
        {
            let db = Connection::open(&path).unwrap();
            setup(&db);
            save_review_variations(
                &db,
                "g",
                vec![root.clone(), child.clone(), nested.clone(), sibling.clone()],
            )
            .unwrap();
            for v in [&root, &child, &nested, &sibling] {
                save_annotation(&db, "g", Some(&v.id), &v.san).unwrap();
            }
            save_annotation(&db, "g", None, "summary").unwrap();
            save_annotation(&db, "g", Some("g:1"), "main").unwrap();
            assert!(delete_review_variation(&db, "g", "g:1").is_err());
            assert!(delete_review_variation(&db, "other", &root.id).is_err());
            assert_eq!(review_variations(&db, "g").unwrap().len(), 4);
            delete_review_variation(&db, "g", &child.id).unwrap();
            assert_eq!(
                review_variations(&db, "g").unwrap(),
                vec![root.clone(), sibling.clone()]
            );
            let notes = annotations(&db, "g").unwrap();
            assert!(!notes.iter().any(
                |(id, _)| id.as_deref() == Some(&child.id) || id.as_deref() == Some(&nested.id)
            ));
            assert!(notes.contains(&(Some(sibling.id.clone()), sibling.san.clone())));
            assert_eq!(get_game(&db, "g").unwrap().moves.len(), 1);
        }
        {
            let db = Connection::open(&path).unwrap();
            crate::db::migrations::migrate(&db).unwrap();
            assert_eq!(
                review_variations(&db, "g").unwrap(),
                vec![root.clone(), sibling]
            );
            delete_review_variation(&db, "g", &root.id).unwrap();
            assert!(review_variations(&db, "g").unwrap().is_empty());
            let notes = annotations(&db, "g").unwrap();
            assert_eq!(notes.len(), 2);
            assert!(notes.contains(&(None, "summary".into())));
            assert!(notes.contains(&(Some("g:1".into()), "main".into())));
            assert!(get_game(&db, "other").is_ok());
        }
        let _ = std::fs::remove_file(path);
    }
    #[test]
    fn rejects_cross_game_parents_notes_and_inconsistent_batches_atomically() {
        let db = Connection::open_in_memory().unwrap();
        setup(&db);
        let root = branch("d4", None, 1, "start");
        let bad = branch("bad", Some("missing"), 2, &root.fen_after);
        assert!(save_review_variations(&db, "g", vec![root.clone(), bad]).is_err());
        assert!(review_variations(&db, "g").unwrap().is_empty());
        assert!(save_review_variations(
            &db,
            "other",
            vec![branch("c5", Some("g:1"), 2, "after-e4")]
        )
        .is_err());
        save_review_variations(&db, "g", vec![root.clone()]).unwrap();
        save_annotation(&db, "g", Some(&root.id), "keep").unwrap();
        assert!(save_annotation(&db, "other", Some(&root.id), "wrong").is_err());
        assert!(save_annotation(&db, "other", Some("g:1"), "wrong").is_err());
        assert!(save_annotation(&db, "g", Some("variation:missing"), "wrong").is_err());
        let mut conflict = root.clone();
        conflict.san = "changed".into();
        assert!(save_review_variations(&db, "g", vec![conflict]).is_err());
        assert_eq!(
            annotations(&db, "g").unwrap(),
            vec![(Some(root.id.clone()), "keep".into())]
        );
        let mut wrong_ply = branch("d5", Some(&root.id), 3, &root.fen_after);
        assert!(save_review_variations(&db, "g", vec![wrong_ply.clone()]).is_err());
        wrong_ply.ply = 2;
        wrong_ply.fen_before = "wrong".into();
        assert!(save_review_variations(&db, "g", vec![wrong_ply]).is_err());
        assert_eq!(review_variations(&db, "g").unwrap(), vec![root]);
    }
    #[test]
    fn game_offset_matches_list_games_order_and_filters() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();
        let make = |id: &str, played_at: &str, color: &str| Game {
            id: id.into(),
            source: "local".into(),
            external_game_id: Some(id.into()),
            played_at: Some(played_at.into()),
            white_player: "w".into(),
            black_player: "b".into(),
            user_color: Some(color.into()),
            result: "white".into(),
            time_control: None,
            speed: Some("blitz".into()),
            rated: Some(true),
            eco: Some("C50".into()),
            opening_name: Some("Italian Game".into()),
            pgn: "1. e4 e5 *".into(),
            is_bot: false,
            is_own_game: true,
            review_status: false,
            moves: vec![],
        };
        import_games(
            &mut db,
            vec![
                make("g1", "2026-01-01T10:00:00Z", "white"),
                make("g2", "2026-01-02T10:00:00Z", "black"),
                make("g3", "2026-01-02T10:00:00Z", "white"),
                make("g4", "2026-01-03T10:00:00Z", "white"),
            ],
        )
        .unwrap();
        let make_filter = |color: Option<&str>| GameFilter {
            opponent_type: OpponentType::Human,
            source: None,
            color: color.map(Into::into),
            result: None,
            speed: None,
            reviewed: None,
            opening: None,
            limit: 10,
            offset: 0,
        };
        let listed = list_games(&db, make_filter(None)).unwrap();
        for (idx, g) in listed.items.iter().enumerate() {
            assert_eq!(
                game_offset(&db, make_filter(None), &g.id).unwrap(),
                Some(idx as i64)
            );
        }
        assert_eq!(game_offset(&db, make_filter(Some("white")), "g4").unwrap(), Some(0));
        assert_eq!(game_offset(&db, make_filter(Some("white")), "g3").unwrap(), Some(1));
        assert_eq!(game_offset(&db, make_filter(Some("white")), "g1").unwrap(), Some(2));
        assert_eq!(game_offset(&db, make_filter(Some("white")), "g2").unwrap(), None);
    }

    fn make_move(id: &str, game_id: &str, ply: i64, san: &str, uci: &str, fen_before: &str, fen_after: &str) -> Move {
        Move {
            id: id.into(),
            game_id: game_id.into(),
            ply,
            san: san.into(),
            uci: uci.into(),
            fen_before: fen_before.into(),
            fen_after: fen_after.into(),
        }
    }

    #[test]
    fn write_games_populates_position_key_and_explorer_filters_and_aggregates() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();

        let qgd_before = "rnbqkb1r/pppp1ppp/4pn2/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3";
        let qgd_before_alt_clock = "rnbqkb1r/pppp1ppp/4pn2/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq - 4 7";

        let mut g1 = super::tests::sample_game();
        g1.id = "g1".into();
        g1.external_game_id = Some("g1".into());
        g1.source = "lichess".into();
        g1.speed = Some("rapid".into());
        g1.user_color = Some("white".into());
        g1.result = "white".into();
        g1.played_at = Some("2026-10-01T10:00:00Z".into());
        g1.moves = vec![
            make_move("g1:1", "g1", 1, "d4", "d2d4", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "f1"),
            make_move("g1:2", "g1", 2, "Nf6", "g8f6", "f1", "f2"),
            make_move("g1:3", "g1", 3, "c4", "c2c4", "f2", "f3"),
            make_move("g1:4", "g1", 4, "e6", "e7e6", "f3", qgd_before),
            make_move("g1:5", "g1", 5, "Nc3", "b1c3", qgd_before, "after-nc3"),
        ];

        let mut g2 = super::tests::sample_game();
        g2.id = "g2".into();
        g2.external_game_id = Some("g2".into());
        g2.source = "chesscom".into();
        g2.speed = Some("blitz".into());
        g2.user_color = Some("white".into());
        g2.result = "draw".into();
        g2.played_at = Some("2026-10-03T10:00:00Z".into());
        g2.moves = vec![
            make_move("g2:1", "g2", 1, "c4", "c2c4", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "a1"),
            make_move("g2:2", "g2", 2, "Nf6", "g8f6", "a1", "a2"),
            make_move("g2:3", "g2", 3, "d4", "d2d4", "a2", "a3"),
            make_move("g2:4", "g2", 4, "e6", "e7e6", "a3", qgd_before_alt_clock),
            make_move("g2:5", "g2", 5, "Nf3", "g1f3", qgd_before_alt_clock, "after-nf3"),
        ];

        let mut g3 = super::tests::sample_game();
        g3.id = "g3".into();
        g3.external_game_id = Some("g3".into());
        g3.source = "lichess".into();
        g3.speed = Some("rapid".into());
        g3.user_color = Some("white".into());
        g3.result = "black".into();
        g3.played_at = Some("2026-10-02T10:00:00Z".into());
        g3.moves = vec![
            make_move("g3:1", "g3", 1, "Nc3", "b1c3", qgd_before, "after-nc3"),
        ];

        let mut bot_black = super::tests::sample_game();
        bot_black.id = "bot1".into();
        bot_black.external_game_id = Some("bot1".into());
        bot_black.source = "lichess".into();
        bot_black.speed = Some("rapid".into());
        bot_black.white_player = "Stockfish level 5".into();
        bot_black.black_player = "Trainer".into();
        bot_black.user_color = Some("black".into());
        bot_black.result = "black".into();
        bot_black.played_at = Some("2026-10-04T10:00:00Z".into());
        bot_black.moves = vec![
            make_move("bot1:1", "bot1", 1, "g3", "g2g3", qgd_before, "after-g3"),
        ];

        let mut non_own = super::tests::sample_game();
        non_own.id = "non-own".into();
        non_own.external_game_id = None;
        non_own.is_own_game = false;
        non_own.moves = vec![make_move("non-own:1", "non-own", 1, "a3", "a2a3", qgd_before, "after-a3")];

        let mut unknown = super::tests::sample_game();
        unknown.id = "unknown".into();
        unknown.external_game_id = None;
        unknown.result = "unknown".into();
        unknown.moves = vec![make_move("unknown:1", "unknown", 1, "h3", "h2h3", qgd_before, "after-h3")];

        import_games(&mut db, vec![g1, g2, g3, bot_black, non_own, unknown]).unwrap();

        let stored_key: String = db
            .query_row("SELECT position_key FROM moves WHERE id='g2:5'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(stored_key, crate::db::position_key(qgd_before));

        assert!(position_explorer(&db, qgd_before, Some("red"), OpponentType::All, None, None, None).is_err());

        let empty = position_explorer(&db, "   ", None, OpponentType::All, None, None, None).unwrap();
        assert_eq!(empty.total, 0);
        assert!(empty.moves.is_empty());
        assert!(empty.games.is_empty());

        let white_human = position_explorer(
            &db,
            qgd_before_alt_clock,
            Some("white"),
            OpponentType::Human,
            None,
            None,
            None,
        )
        .unwrap();
        assert_eq!(white_human.total, 3);
        assert_eq!(white_human.wins, 1);
        assert_eq!(white_human.draws, 1);
        assert_eq!(white_human.losses, 1);
        assert_eq!(white_human.moves.len(), 2);
        assert_eq!(white_human.moves[0].uci, "b1c3");
        assert_eq!(white_human.moves[0].san, "Nc3");
        assert_eq!(white_human.moves[0].total, 2);
        assert_eq!(white_human.moves[0].wins, 1);
        assert_eq!(white_human.moves[0].losses, 1);
        assert!((white_human.moves[0].score_rate - 0.5).abs() < 1e-9);
        assert_eq!(white_human.moves[0].last_played_at.as_deref(), Some("2026-10-02T10:00:00Z"));
        assert_eq!(white_human.moves[1].uci, "g1f3");
        assert!((white_human.moves[1].score_rate - 0.5).abs() < 1e-9);
        assert_eq!(white_human.games.len(), 3);
        assert_eq!(white_human.games[0].game_id, "g2");
        assert_eq!(white_human.games[0].move_id, "g2:5");
        assert_eq!(white_human.games[0].ply, 5);
        assert_eq!(white_human.games[0].played_move_san, "Nf3");
        assert_eq!(white_human.games[1].game_id, "g3");
        assert_eq!(white_human.games[1].ply, 1);

        let blitz = position_explorer(&db, qgd_before, None, OpponentType::Human, Some("blitz"), Some("chesscom"), None).unwrap();
        assert_eq!(blitz.total, 1);
        assert_eq!(blitz.draws, 1);
        assert_eq!(blitz.games[0].game_id, "g2");

        let bot = position_explorer(&db, qgd_before, Some("black"), OpponentType::Bot, None, None, None).unwrap();
        assert_eq!(bot.total, 1);
        assert_eq!(bot.wins, 1);
        assert_eq!(bot.moves[0].uci, "g2g3");

        let limited = position_explorer(&db, qgd_before, None, OpponentType::All, None, None, Some(2)).unwrap();
        assert_eq!(limited.total, 4);
        assert_eq!(limited.games.len(), 2);
        assert_eq!(limited.games[0].game_id, "bot1");
        assert_eq!(limited.games[1].game_id, "g2");

        let zero_limit = position_explorer(&db, qgd_before, None, OpponentType::All, None, None, Some(0)).unwrap();
        assert_eq!(zero_limit.total, 4);
        assert!(zero_limit.games.is_empty());
    }

    #[test]
    fn position_explorer_counts_repetition_within_one_game_once_at_earliest_ply() {
        let mut db = Connection::open_in_memory().unwrap();
        crate::db::migrations::migrate(&db).unwrap();

        let target_fen_1 = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";
        let target_fen_2 = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 6 5";

        let mut g = super::tests::sample_game();
        g.id = "rep-game".into();
        g.external_game_id = None;
        g.user_color = Some("white".into());
        g.result = "draw".into();
        g.moves = vec![
            make_move("rep-game:5", "rep-game", 5, "Bc4", "f1c4", target_fen_1, "after-bc4"),
            make_move("rep-game:6", "rep-game", 6, "Nf6", "g8f6", "after-bc4", "after-nf6"),
            make_move("rep-game:7", "rep-game", 7, "Bf1", "c4f1", "after-nf6", "after-bf1"),
            make_move("rep-game:8", "rep-game", 8, "Ng8", "f6g8", "after-bf1", target_fen_2),
            make_move("rep-game:9", "rep-game", 9, "Bb5", "f1b5", target_fen_2, "after-bb5"),
        ];
        import_games(&mut db, vec![g]).unwrap();

        let res = position_explorer(&db, target_fen_1, None, OpponentType::All, None, None, None).unwrap();
        assert_eq!(res.total, 1);
        assert_eq!(res.draws, 1);
        assert_eq!(res.moves.len(), 1);
        assert_eq!(res.moves[0].uci, "f1c4");
        assert_eq!(res.moves[0].san, "Bc4");
        assert_eq!(res.moves[0].total, 1);
        assert_eq!(res.games.len(), 1);
        assert_eq!(res.games[0].move_id, "rep-game:5");
        assert_eq!(res.games[0].ply, 5);
        assert_eq!(res.games[0].played_move_san, "Bc4");
    }
}

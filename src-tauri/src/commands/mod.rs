use crate::db::repository::{
    self, Game, GameFilter, GamePage, OpponentType, Puzzle, PuzzleListItem, ReviewInput,
    ReviewVariation, Schedule, SyncCheckpoint,
};
use rusqlite::Connection;
use std::sync::{Arc, Mutex};
use tauri::{Manager, State};

pub struct Database(pub Arc<Mutex<Connection>>);
impl Database {
    pub fn new(conn: Connection) -> Self {
        Self(Arc::new(Mutex::new(conn)))
    }
}
fn db<'a>(state: &'a State<'_, Database>) -> Result<std::sync::MutexGuard<'a, Connection>, String> {
    state.0.lock().map_err(|_| "数据库锁已损坏".into())
}
#[tauri::command]
pub fn import_games(state: State<Database>, games: Vec<Game>) -> Result<usize, String> {
    repository::import_games(&mut *db(&state)?, games)
}
#[tauri::command]
pub fn list_games(state: State<Database>, filter: GameFilter) -> Result<GamePage, String> {
    repository::list_games(&*db(&state)?, filter)
}
#[tauri::command]
pub fn game_offset(
    state: State<Database>,
    filter: GameFilter,
    game_id: String,
) -> Result<Option<i64>, String> {
    repository::game_offset(&*db(&state)?, filter, &game_id)
}
#[tauri::command]
pub fn get_game(state: State<Database>, id: String) -> Result<Game, String> {
    repository::get_game(&*db(&state)?, &id)
}
#[tauri::command]
pub fn get_review_variations(
    state: State<Database>,
    game_id: String,
) -> Result<Vec<ReviewVariation>, String> {
    repository::review_variations(&*db(&state)?, &game_id)
}
#[tauri::command]
pub fn save_review_variations(
    state: State<Database>,
    game_id: String,
    variations: Vec<ReviewVariation>,
) -> Result<(), String> {
    repository::save_review_variations(&*db(&state)?, &game_id, variations)
}
#[tauri::command]
pub fn delete_review_variation(
    state: State<Database>,
    game_id: String,
    move_id: String,
) -> Result<(), String> {
    repository::delete_review_variation(&*db(&state)?, &game_id, &move_id)
}
#[tauri::command]
pub fn save_annotation(
    state: State<Database>,
    game_id: String,
    move_id: Option<String>,
    content: String,
) -> Result<(), String> {
    repository::save_annotation(&*db(&state)?, &game_id, move_id.as_deref(), &content)
}
#[tauri::command]
pub fn get_annotations(
    state: State<Database>,
    game_id: String,
) -> Result<Vec<(Option<String>, String)>, String> {
    repository::annotations(&*db(&state)?, &game_id)
}
#[tauri::command]
pub fn set_reviewed(state: State<Database>, id: String, reviewed: bool) -> Result<(), String> {
    repository::set_reviewed(&*db(&state)?, &id, reviewed)
}
#[tauri::command]
pub fn next_puzzle_title(
    state: State<Database>,
    game_id: String,
    category: String,
) -> Result<String, String> {
    repository::next_puzzle_title(&*db(&state)?, Some(&game_id), &category)
}
#[tauri::command]
pub fn save_puzzle(state: State<Database>, puzzle: Puzzle) -> Result<String, String> {
    repository::save_puzzle(&*db(&state)?, puzzle)
}
#[tauri::command]
pub fn get_puzzle(state: State<Database>, id: String) -> Result<Puzzle, String> {
    repository::get_puzzle(&*db(&state)?, &id)
}
#[tauri::command]
pub fn delete_puzzle(state: State<Database>, id: String) -> Result<(), String> {
    repository::delete_puzzle(&*db(&state)?, &id)
}
#[tauri::command]
pub fn list_puzzles(
    state: State<Database>,
    due: bool,
    category: Option<String>,
) -> Result<Vec<PuzzleListItem>, String> {
    repository::puzzle_list(&*db(&state)?, due, category.as_deref())
}
#[tauri::command]
pub fn puzzle_page(
    state: State<Database>,
    category: Option<String>,
    limit: i64,
    offset: i64,
) -> Result<repository::PuzzlePage, String> {
    repository::puzzle_page(&*db(&state)?, category.as_deref(), limit, offset)
}
#[tauri::command]
pub fn get_due_forecast(
    state: State<Database>,
    boundaries: Vec<String>,
) -> Result<Vec<i64>, String> {
    repository::due_forecast(&*db(&state)?, &boundaries)
}
#[tauri::command]
pub fn get_schedule(state: State<Database>, id: String) -> Result<Schedule, String> {
    repository::schedule(&*db(&state)?, &id)
}
#[tauri::command]
pub fn record_review(state: State<Database>, input: ReviewInput) -> Result<(), String> {
    repository::record_review(&mut *db(&state)?, input)
}
#[tauri::command]
pub fn get_setting(state: State<Database>, key: String) -> Result<Option<String>, String> {
    repository::get_setting(&*db(&state)?, &key)
}
#[tauri::command]
pub fn set_setting(state: State<Database>, key: String, value: String) -> Result<(), String> {
    if key.to_lowercase().contains("token") {
        return Err("Token 不可写入 SQLite".into());
    }
    repository::set_setting(&*db(&state)?, &key, &value)
}
#[tauri::command]
pub fn opening_stats(
    state: State<Database>,
    color: Option<String>,
    speed: Option<String>,
    from: Option<String>,
    to: Option<String>,
    opponent_type: Option<OpponentType>,
    source: Option<String>,
) -> Result<Vec<serde_json::Value>, String> {
    repository::opening_stats(
        &*db(&state)?,
        color.as_deref(),
        speed.as_deref(),
        from.as_deref(),
        to.as_deref(),
        opponent_type.unwrap_or_default(),
        source.as_deref(),
    )
}
#[tauri::command]
pub fn position_explorer(
    state: State<Database>,
    fen: String,
    color: Option<String>,
    opponent_type: Option<OpponentType>,
    speed: Option<String>,
    source: Option<String>,
    limit_games: Option<i64>,
) -> Result<repository::PositionExplorerResult, String> {
    repository::position_explorer(
        &*db(&state)?,
        &fen,
        color.as_deref(),
        opponent_type.unwrap_or_default(),
        speed.as_deref(),
        source.as_deref(),
        limit_games,
    )
}
#[tauri::command]
pub async fn lichess_test(username: String) -> Result<(), String> {
    {
        let token = crate::lichess::credentials::load(&username);
        crate::lichess::test_connection(&username, token.as_deref()).await
    }
}
#[tauri::command]
pub async fn lichess_export_batch(
    username: String,
    since: Option<i64>,
    until: i64,
) -> Result<Vec<crate::lichess::ExportGame>, String> {
    let token = crate::lichess::credentials::load(&username);
    crate::lichess::export_batch(&username, since, until, token.as_deref()).await
}
#[tauri::command]
pub fn import_sync_batch(
    state: State<Database>,
    username: String,
    games: Vec<Game>,
    checkpoint: SyncCheckpoint,
) -> Result<SyncCheckpoint, String> {
    if !crate::lichess::valid_username(&username) {
        return Err("Lichess 用户名格式无效".into());
    }
    repository::import_sync_batch(&mut *db(&state)?, &username, games, checkpoint)
}

#[tauri::command]
pub async fn lichess_refresh_games(
    ids: Vec<String>,
) -> Result<Vec<crate::lichess::ExportGame>, String> {
    crate::lichess::refresh_games(ids).await
}

#[tauri::command]
pub async fn engine_analyze(
    state: State<'_, Database>,
    manager: State<'_, crate::engine::EngineManager>,
    path: String,
    fen: String,
    depth: u32,
    request_id: Option<String>,
    multipv: Option<u32>,
    on_update: tauri::ipc::Channel<crate::engine::Analysis>,
) -> Result<crate::engine::Analysis, String> {
    crate::engine::validate(&path)?;
    let depth = depth.clamp(4, 30);
    let multipv = multipv.unwrap_or(1);
    if !(1..=crate::engine::MAX_MULTIPV).contains(&multipv) {
        return Err("MultiPV必须介于1和3之间".into());
    }
    let version = std::fs::metadata(&path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs().to_string())
        .unwrap_or_default();
    if let Some(cached) =
        repository::engine_cache_get(&*db(&state)?, &fen, &path, &version, depth, multipv)?
    {
        return Ok(cached);
    }
    // Reuse a shallow checkpoint immediately while continuing toward the requested depth.
    let checkpoint =
        repository::engine_cache_get(&*db(&state)?, &fen, &path, &version, 4, multipv)?;
    let mut reported_depth = checkpoint
        .as_ref()
        .map(|a| a.variations[0].depth)
        .unwrap_or(0);
    if let Some(checkpoint) = checkpoint {
        let _ = on_update.send(checkpoint);
    }
    let options = {
        let database = db(&state)?;
        let threads = repository::get_setting(&database, "engine_threads")?;
        let hash_mb = repository::get_setting(&database, "engine_hash_mb")?;
        crate::engine::EngineOptions::from_settings(threads.as_deref(), hash_mb.as_deref())?
    };
    let result = crate::engine::analyze_with_options(
        &manager,
        &path,
        &fen,
        depth,
        multipv,
        options,
        request_id.as_deref(),
        |analysis| {
            let actual_depth = analysis.variations[0].depth;
            if actual_depth > reported_depth {
                reported_depth = actual_depth;
                // Every checkpoint is stored at its actual depth, never as a completed target.
                if let Ok(db) = db(&state) {
                    let _ = repository::engine_cache_save(&db, &path, &version, multipv, &analysis);
                }
                let _ = on_update.send(analysis);
            }
        },
    )
    .await?;
    repository::engine_cache_save(&*db(&state)?, &path, &version, multipv, &result)?;
    Ok(result)
}
#[tauri::command]
pub fn engine_stop(manager: State<'_, crate::engine::EngineManager>, request_id: Option<String>) {
    manager.stop(request_id.as_deref())
}

#[tauri::command]
pub fn save_lichess_token(username: String, token: String) -> Result<(), String> {
    crate::lichess::credentials::save(&username, &token)
}

#[tauri::command]
pub fn engine_validate(path: String) -> Result<(), String> {
    crate::engine::validate(&path)
}

#[tauri::command]
pub async fn chesscom_test(username: String) -> Result<(), String> {
    crate::chesscom::test_connection(&username).await
}
#[tauri::command]
pub async fn chesscom_archives(username: String) -> Result<Vec<String>, String> {
    crate::chesscom::archives(&username).await
}
#[tauri::command]
pub async fn chesscom_month(
    username: String,
    month: String,
) -> Result<Vec<crate::chesscom::Game>, String> {
    crate::chesscom::month(&username, &month).await
}
#[tauri::command]
pub fn import_chesscom_batch(
    state: State<Database>,
    username: String,
    games: Vec<Game>,
    checkpoint: repository::ChessComCheckpoint,
) -> Result<repository::ChessComCheckpoint, String> {
    repository::import_chesscom_batch(&mut *db(&state)?, &username, games, checkpoint)
}

#[tauri::command]
pub fn repertoire_list(
    state: State<Database>,
) -> Result<Vec<crate::db::repertoire::Summary>, String> {
    crate::db::repertoire::list(&*db(&state)?)
}
#[tauri::command]
pub fn repertoire_get(
    state: State<Database>,
    id: String,
) -> Result<crate::db::repertoire::Repertoire, String> {
    crate::db::repertoire::get(&*db(&state)?, &id)
}
#[tauri::command]
pub fn repertoire_save(
    state: State<Database>,
    book: crate::db::repertoire::Repertoire,
) -> Result<crate::db::repertoire::Repertoire, String> {
    crate::db::repertoire::save(&*db(&state)?, book)
}
#[tauri::command]
pub fn repertoire_delete(state: State<Database>, id: String, revision: i64) -> Result<(), String> {
    crate::db::repertoire::delete(&*db(&state)?, &id, revision)
}

#[tauri::command]
pub async fn repertoire_add_move(
    state: State<'_, Database>,
    id: String,
    revision: i64,
    node: crate::db::repertoire::Node,
    notes: std::collections::HashMap<String, String>,
) -> Result<i64, String> {
    crate::db::repertoire::add_move(&*db(&state)?, &id, revision, node, notes)
}

pub struct BackupExportDir(pub std::path::PathBuf);

#[tauri::command]
pub async fn export_backup(
    app: tauri::AppHandle,
    state: State<'_, Database>,
    preferences: crate::db::backup::ClientPreferences,
) -> Result<crate::db::backup::BackupExport, String> {
    let target_dir = match app.try_state::<BackupExportDir>() {
        Some(override_dir) => override_dir.0.clone(),
        None => app
            .path()
            .download_dir()
            .or_else(|_| app.path().app_data_dir())
            .map_err(|e| format!("无法获取导出目录：{e}"))?,
    };
    let version = app.package_info().version.to_string();
    let conn = Arc::clone(&state.0);
    tokio::task::spawn_blocking(move || {
        let db = conn.lock().map_err(|_| "数据库锁已损坏".to_string())?;
        crate::db::backup::export_to_dir(&db, &version, preferences, &target_dir)
    })
    .await
    .map_err(|e| format!("备份导出任务异常：{e}"))?
}

#[tauri::command]
pub async fn inspect_backup(
    state: State<'_, Database>,
    raw_json: String,
) -> Result<crate::db::backup::BackupInspection, String> {
    let conn = Arc::clone(&state.0);
    tokio::task::spawn_blocking(move || {
        let db = conn.lock().map_err(|_| "数据库锁已损坏".to_string())?;
        crate::db::backup::inspect(&db, &raw_json)
    })
    .await
    .map_err(|e| format!("备份检查任务异常：{e}"))?
}

#[tauri::command]
pub async fn import_backup(
    state: State<'_, Database>,
    manager: State<'_, crate::engine::EngineManager>,
    raw_json: String,
) -> Result<crate::db::backup::BackupRestoreResult, String> {
    manager.stop(None);
    let conn = Arc::clone(&state.0);
    tokio::task::spawn_blocking(move || {
        let mut db = conn.lock().map_err(|_| "数据库锁已损坏".to_string())?;
        crate::db::backup::import(&mut db, &raw_json)
    })
    .await
    .map_err(|e| format!("备份恢复任务异常：{e}"))?
}

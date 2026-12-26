mod coremod;
use encoding_rs::{GBK, UTF_16BE, UTF_16LE, WINDOWS_1252};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ModRecord {
    pub id: String,
    pub name: String,
    pub descriptor_path: String,
    pub content_path: String,
    pub dependencies: Vec<String>,
    pub user_dir: Option<String>,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PlaysetEntry {
    pub mod_id: String,
    pub enabled: bool,
    pub order: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Playset {
    #[serde(default)]
    pub core: coremod::Profile,
    pub id: String,
    pub name: String,
    pub description: String,
    pub entries: Vec<PlaysetEntry>,
    pub user_dir: Option<String>,
    #[serde(default)]
    pub game_root: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherState {
    pub version: u32,
    #[serde(default = "default_locale")]
    pub locale: String,
    pub game_root: String,
    pub active_playset_id: String,
    pub mods: Vec<ModRecord>,
    pub playsets: Vec<Playset>,
}

impl Default for LauncherState {
    fn default() -> Self {
        Self {
            version: 3,
            locale: default_locale(),
            game_root: String::new(),
            active_playset_id: "default".to_string(),
            mods: Vec::new(),
            playsets: vec![Playset {
                core: Default::default(),
                id: "default".to_string(),
                name: "Default Playset".to_string(),
                description: "Create a playset, then add the mods you want from the library."
                    .to_string(),
                entries: Vec::new(),
                user_dir: None,
                game_root: None,
            }],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchRequest {
    #[serde(default)]
    pub core: coremod::Profile,
    pub game_root: String,
    pub mod_paths: Vec<String>,
    #[serde(default = "default_locale")]
    pub locale: String,
}

fn default_locale() -> String {
    "en".to_string()
}

fn is_zh(locale: &str) -> bool {
    locale.eq_ignore_ascii_case("zh-CN") || locale.eq_ignore_ascii_case("zh")
}

fn state_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("无法确定应用数据目录: {error}"))?;
    fs::create_dir_all(&directory).map_err(|error| format!("无法创建应用数据目录: {error}"))?;
    Ok(directory.join("launcher-state.json"))
}

fn save_json_atomic<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let temp_path = path.with_extension("json.tmp");
    let json =
        serde_json::to_string_pretty(value).map_err(|error| format!("序列化状态失败: {error}"))?;
    fs::write(&temp_path, json).map_err(|error| format!("写入临时状态文件失败: {error}"))?;
    if path.exists() {
        let backup_path = path.with_extension("json.bak");
        let _ = fs::copy(path, backup_path);
        fs::remove_file(path).map_err(|error| format!("替换旧状态文件失败: {error}"))?;
    }
    fs::rename(&temp_path, path).map_err(|error| format!("替换状态文件失败: {error}"))
}

#[tauri::command]
fn load_launcher_state(app: AppHandle) -> Result<LauncherState, String> {
    let path = state_path(&app)?;
    if !path.exists() {
        return Ok(LauncherState::default());
    }
    let json = fs::read_to_string(path).map_err(|error| format!("读取启动器状态失败: {error}"))?;
    let state: LauncherState =
        serde_json::from_str(&json).map_err(|error| format!("启动器状态文件格式错误: {error}"))?;
    Ok(migrate_launcher_state(state))
}

fn migrate_launcher_state(mut state: LauncherState) -> LauncherState {
    if state.version < 2 {
        for playset in &mut state.playsets {
            if playset.game_root.is_none() {
                playset.game_root = Some(state.game_root.clone());
            }
        }
        state.version = 2;
    }
    if state.version < 3 {
        state.locale = default_locale();
        state.version = 3;
    }

    state
}

#[tauri::command]
fn save_launcher_state(app: AppHandle, state: LauncherState) -> Result<(), String> {
    let path = state_path(&app)?;
    save_json_atomic(&path, &state)
}

#[tauri::command]
fn detect_game_root() -> Option<String> {
    let mut candidates = Vec::new();

    // If the launcher is placed next to v2game.exe, that directory wins over
    // any other installation found on the machine.
    if let Ok(launcher_path) = std::env::current_exe() {
        if let Some(launcher_root) = launcher_path.parent() {
            candidates.push(launcher_root.to_path_buf());
        }
    }

    if let Ok(program_files_x86) = std::env::var("ProgramFiles(x86)") {
        candidates.push(PathBuf::from(program_files_x86).join("Steam/steamapps/common/Victoria 2"));
    }
    if let Ok(program_files) = std::env::var("ProgramW6432") {
        candidates.push(PathBuf::from(program_files).join("Steam/steamapps/common/Victoria 2"));
    }
    candidates.extend([
        PathBuf::from(r"C:\GOG Games\Victoria II"),
        PathBuf::from(r"D:\GOG Games\Victoria II"),
    ]);

    // Cover portable installs such as D:\Vic3.04CN without hardcoding a user path.
    for drive in b'A'..=b'Z' {
        let drive_root = PathBuf::from(format!("{}:\\", drive as char));
        if !drive_root.is_dir() {
            continue;
        }
        candidates.push(drive_root.clone());
        if let Ok(entries) = fs::read_dir(&drive_root) {
            candidates.extend(
                entries
                    .flatten()
                    .map(|entry| entry.path())
                    .filter(|path| path.is_dir()),
            );
        }
    }

    candidates
        .into_iter()
        .find(|path| path.join("v2game.exe").is_file())
        .map(|path| path.to_string_lossy().into_owned())
}

fn field_value(content: &str, field: &str) -> Option<String> {
    content.lines().find_map(|line| {
        let mut quoted = false;
        let mut uncommented = String::with_capacity(line.len());
        for character in line.chars() {
            if character == '"' {
                quoted = !quoted;
            }
            if character == '#' && !quoted {
                break;
            }
            uncommented.push(character);
        }
        let line = uncommented.trim();
        let rest = line.strip_prefix(field)?.trim_start();
        let rest = rest.strip_prefix('=')?.trim();
        if let Some(value) = rest.strip_prefix('"') {
            let end = value.find('"')?;
            return Some(value[..end].to_string());
        }
        Some(rest.split_whitespace().next()?.to_string())
    })
}

fn dependency_values(content: &str) -> Vec<String> {
    let Some(start) = content.find("dependencies") else {
        return Vec::new();
    };
    let block = &content[start..];
    let Some(open) = block.find('{') else {
        return Vec::new();
    };
    let block = &block[open + 1..block.find('}').unwrap_or(block.len())];
    let mut values = Vec::new();
    let mut current = String::new();
    let mut quoted = false;
    for character in block.chars() {
        match character {
            '"' => quoted = !quoted,
            ',' | ' ' | '\t' | '\r' | '\n' if !quoted => {
                if !current.is_empty() {
                    values.push(current.trim_matches('"').to_string());
                    current.clear();
                }
            }
            _ => current.push(character),
        }
    }
    if !current.is_empty() {
        values.push(current.trim_matches('"').to_string());
    }
    values
        .into_iter()
        .filter(|value| !value.is_empty())
        .collect()
}

fn decode_mod_descriptor(bytes: &[u8]) -> String {
    if bytes.starts_with(&[0xFF, 0xFE]) {
        return UTF_16LE
            .decode_without_bom_handling(&bytes[2..])
            .0
            .into_owned();
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        return UTF_16BE
            .decode_without_bom_handling(&bytes[2..])
            .0
            .into_owned();
    }
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return String::from_utf8_lossy(&bytes[3..]).into_owned();
    }
    if let Ok(content) = std::str::from_utf8(bytes) {
        return content.to_string();
    }

    // Older Chinese installations commonly save .mod files as CP936/GBK.
    let (content, had_errors) = GBK.decode_without_bom_handling(bytes);
    if !had_errors {
        return content.into_owned();
    }

    // Keep descriptors with a different legacy code page readable as well.
    WINDOWS_1252
        .decode_without_bom_handling(bytes)
        .0
        .into_owned()
}

fn parse_mod_descriptor(descriptor: &Path, mod_root: &Path) -> Result<ModRecord, String> {
    let bytes = fs::read(descriptor)
        .map_err(|error| format!("读取模组描述文件失败 {}: {error}", descriptor.display()))?;
    let content = decode_mod_descriptor(&bytes);
    let name = field_value(&content, "name")
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| {
            descriptor
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned()
        });
    let declared_path = field_value(&content, "path");
    let declared_archive = field_value(&content, "archive");
    let content_path = declared_path
        .or(declared_archive)
        .map(|path| {
            let path = PathBuf::from(path);
            if path.is_absolute() {
                path
            } else {
                mod_root.parent().unwrap_or(mod_root).join(path)
            }
        })
        .unwrap_or_else(|| mod_root.join(descriptor.file_stem().unwrap_or_default()));
    let descriptor_string = descriptor.to_string_lossy().replace('\\', "/");
    Ok(ModRecord {
        id: format!("mod:{descriptor_string}"),
        name,
        descriptor_path: descriptor_string,
        content_path: content_path.to_string_lossy().replace('\\', "/"),
        dependencies: dependency_values(&content),
        user_dir: field_value(&content, "user_dir").filter(|value| !value.is_empty()),
        version: field_value(&content, "version").filter(|value| !value.is_empty()),
    })
}

fn mod_argument_path(root: &Path, descriptor: &Path) -> String {
    let root_string = root.to_string_lossy().replace('\\', "/");
    let descriptor_string = descriptor.to_string_lossy().replace('\\', "/");
    let root_string = root_string.trim_end_matches('/');
    let prefix = format!("{root_string}/");

    if descriptor_string
        .get(..prefix.len())
        .is_some_and(|value| value.eq_ignore_ascii_case(&prefix))
    {
        descriptor_string[prefix.len()..].to_string()
    } else {
        descriptor
            .strip_prefix(root)
            .map(|relative| relative.to_string_lossy().replace('\\', "/"))
            .unwrap_or(descriptor_string)
    }
}

fn quote_command_argument(value: &str) -> String {
    if value
        .chars()
        .any(|character| character.is_whitespace() || character == '"')
    {
        format!("\"{}\"", value.replace('"', "\\\""))
    } else {
        value.to_string()
    }
}

fn scan_mods_from_root(root: &Path, locale: &str) -> Result<Vec<ModRecord>, String> {
    let mod_root = root.join("mod");
    if !root.join("v2game.exe").is_file() {
        let executable = root.join("v2game.exe");
        return Err(if is_zh(locale) {
            format!("找不到游戏程序: {}", executable.display())
        } else {
            format!("Game executable not found: {}", executable.display())
        });
    }
    if !mod_root.is_dir() {
        return Err(if is_zh(locale) {
            format!("找不到模组目录: {}", mod_root.display())
        } else {
            format!("Mod directory not found: {}", mod_root.display())
        });
    }
    let mut mods = Vec::new();
    let entries = fs::read_dir(&mod_root).map_err(|error| {
        if is_zh(locale) {
            format!("读取模组目录失败: {error}")
        } else {
            format!("Could not read the mod directory: {error}")
        }
    })?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path
            .extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case("mod"))
        {
            match parse_mod_descriptor(&path, &mod_root) {
                Ok(record) => mods.push(record),
                Err(error) => eprintln!("{error}"),
            }
        }
    }
    mods.sort_by(|left, right| left.name.to_lowercase().cmp(&right.name.to_lowercase()));
    Ok(mods)
}

#[tauri::command]
fn scan_mods(game_root: String, locale: Option<String>) -> Result<Vec<ModRecord>, String> {
    let locale = locale.unwrap_or_else(default_locale);
    let root = PathBuf::from(game_root.trim());
    scan_mods_from_root(&root, &locale)
}

fn dependency_key(value: &str) -> String {
    value.trim().trim_matches('"').to_lowercase()
}

fn path_key(value: &str) -> String {
    value.replace('\\', "/").to_lowercase()
}

fn visit_mod_for_launch(
    descriptor: &str,
    by_path: &HashMap<String, &ModRecord>,
    by_name: &HashMap<String, Option<&ModRecord>>,
    visiting: &mut HashSet<String>,
    visited: &mut HashSet<String>,
    ordered: &mut Vec<String>,
) {
    let descriptor_key = path_key(descriptor);
    if visited.contains(&descriptor_key) || !visiting.insert(descriptor_key.clone()) {
        return;
    }

    if let Some(mod_record) = by_path.get(&descriptor_key) {
        for dependency in &mod_record.dependencies {
            if let Some(Some(dependency_mod)) = by_name.get(&dependency_key(dependency)) {
                visit_mod_for_launch(
                    &dependency_mod.descriptor_path,
                    by_path,
                    by_name,
                    visiting,
                    visited,
                    ordered,
                );
            }
        }
        ordered.push(mod_record.descriptor_path.clone());
    } else {
        ordered.push(descriptor.to_string());
    }

    visiting.remove(&descriptor_key);
    visited.insert(descriptor_key);
}

fn resolve_mod_paths_from_records(mods: &[ModRecord], requested: &[String]) -> Vec<String> {
    let mut by_path = HashMap::new();
    let mut by_name: HashMap<String, Option<&ModRecord>> = HashMap::new();
    for mod_record in mods {
        by_path.insert(path_key(&mod_record.descriptor_path), mod_record);
        let name_key = dependency_key(&mod_record.name);
        if name_key.is_empty() {
            continue;
        }
        if let Some(existing) = by_name.get_mut(&name_key) {
            *existing = None;
        } else {
            by_name.insert(name_key, Some(mod_record));
        }
    }

    let mut visiting = HashSet::new();
    let mut visited = HashSet::new();
    let mut ordered = Vec::new();
    for descriptor in requested {
        visit_mod_for_launch(
            descriptor,
            &by_path,
            &by_name,
            &mut visiting,
            &mut visited,
            &mut ordered,
        );
    }
    ordered
}

fn resolve_mod_paths(root: &Path, requested: &[String]) -> Vec<String> {
    match scan_mods_from_root(root, "en") {
        Ok(mods) => resolve_mod_paths_from_records(&mods, requested),
        Err(_) => requested.to_vec(),
    }
}

// Victoria II parses the raw command line and expects the -mod value to stay
// unquoted, even when the descriptor path contains spaces.
#[cfg(windows)]
fn append_game_argument(command: &mut Command, argument: &str) {
    command.raw_arg(argument);
}

#[cfg(not(windows))]
fn append_game_argument(command: &mut Command, argument: &str) {
    command.arg(argument);
}

#[tauri::command]
fn launch_game(app: AppHandle, request: LaunchRequest) -> Result<u32, String> {
    let root = PathBuf::from(request.game_root.trim());
    let executable = root.join("v2game.exe");
    if !executable.is_file() {
        return Err(if is_zh(&request.locale) {
            format!("找不到游戏程序: {}", executable.display())
        } else {
            format!("Game executable not found: {}", executable.display())
        });
    }

    let mut command = Command::new(&executable);
    command
        .current_dir(&root)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let resolved_mod_paths = resolve_mod_paths(&root, &request.mod_paths);
    let mod_arguments: Vec<String> = resolved_mod_paths
        .into_iter()
        .map(|descriptor| format!("-mod={}", mod_argument_path(&root, Path::new(&descriptor))))
        .collect();
    for argument in &mod_arguments {
        append_game_argument(&mut command, argument);
    }

    let launch_log = state_path(&app)?.with_file_name("last-launch.txt");
    let command_line = std::iter::once(quote_command_argument(
        &executable.to_string_lossy().replace('\\', "/"),
    ))
    .chain(mod_arguments.iter().cloned())
    .collect::<Vec<_>>()
    .join(" ");
    let _ = fs::write(launch_log, command_line);
    let session = coremod::Launch::prepare(&root, &request.core)?;
    let child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            return Err(if is_zh(&request.locale) {
                format!("启动 Victoria II 失败: {error}")
            } else {
                format!("Could not launch Victoria II: {error}")
            });
        }
    };
    let id = child.id();
    session.track(child);
    Ok(id)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            load_launcher_state,
            save_launcher_state,
            detect_game_root,
            scan_mods,
            launch_game,
            coremod::core_info,
            coremod::save_core,
            coremod::update::check_core,
            coremod::update::probe_core,
            coremod::update::uninstall_core,
            coremod::update::install_core
        ])
        .run(tauri::generate_context!())
        .expect("error while running Vic2 Launcher");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_mod(id: &str, name: &str, descriptor_path: &str, dependencies: &[&str]) -> ModRecord {
        ModRecord {
            id: id.to_string(),
            name: name.to_string(),
            descriptor_path: descriptor_path.to_string(),
            content_path: String::new(),
            dependencies: dependencies.iter().map(|value| value.to_string()).collect(),
            user_dir: None,
            version: None,
        }
    }

    #[test]
    fn field_value_ignores_comments_after_quoted_values() {
        let content = r#"name = "A House Divergent" # display name
path = "mod/a house divergent" # content folder
user_dir = "DVG" # profile folder
"#;

        assert_eq!(
            field_value(content, "name").as_deref(),
            Some("A House Divergent")
        );
        assert_eq!(
            field_value(content, "path").as_deref(),
            Some("mod/a house divergent")
        );
        assert_eq!(field_value(content, "user_dir").as_deref(), Some("DVG"));
    }

    #[test]
    fn decodes_gbk_mod_names() {
        let bytes = b"name = \"\xB0\xA2\xBB\xF9\xCC\xB9\xC4\xE1\xD1\xC7\xB5\xC4\xBC\xCC\xB3\xD0\xD5\xDF\"\r\n";
        let content = decode_mod_descriptor(bytes);

        assert_eq!(
            field_value(&content, "name").as_deref(),
            Some("\u{963F}\u{57FA}\u{5766}\u{5C3C}\u{4E9A}\u{7684}\u{7EE7}\u{627F}\u{8005}")
        );
    }

    #[test]
    fn decodes_windows_1252_mod_names() {
        let bytes = b"name = \"Caf\xE9\"\r\n";
        let content = decode_mod_descriptor(bytes);

        assert_eq!(
            field_value(&content, "name").as_deref(),
            Some("Caf\u{00E9}")
        );
    }

    #[test]
    fn mod_argument_path_is_relative_to_game_root() {
        let root = Path::new(r"D:\Vic3.04CN");
        let descriptor = Path::new(r"D:/Vic3.04CN/mod/My Test.mod");
        assert_eq!(mod_argument_path(root, descriptor), "mod/My Test.mod");
    }

    #[test]
    fn resolver_places_transitive_dependencies_before_requested_mods() {
        let base = test_mod("base", "Base Mod", "D:/Vic2/mod/base.mod", &[]);
        let addon = test_mod("addon", "Addon Mod", "D:/Vic2/mod/addon.mod", &["Base Mod"]);
        let total = test_mod(
            "total",
            "Total Conversion",
            "D:/Vic2/mod/total.mod",
            &["Addon Mod"],
        );
        let requested = vec![total.descriptor_path.clone()];

        assert_eq!(
            resolve_mod_paths_from_records(&[base, addon, total], &requested),
            vec![
                "D:/Vic2/mod/base.mod",
                "D:/Vic2/mod/addon.mod",
                "D:/Vic2/mod/total.mod"
            ]
        );
    }

    #[test]
    fn resolver_keeps_shared_dependencies_once_and_preserves_root_order() {
        let base = test_mod("base", "Base Mod", "D:/Vic2/mod/base.mod", &[]);
        let left = test_mod("left", "Left Mod", "D:/Vic2/mod/left.mod", &["Base Mod"]);
        let right = test_mod("right", "Right Mod", "D:/Vic2/mod/right.mod", &["Base Mod"]);
        let requested = vec![right.descriptor_path.clone(), left.descriptor_path.clone()];

        assert_eq!(
            resolve_mod_paths_from_records(&[base, left, right], &requested),
            vec![
                "D:/Vic2/mod/base.mod",
                "D:/Vic2/mod/right.mod",
                "D:/Vic2/mod/left.mod"
            ]
        );
    }

    #[test]
    fn resolver_handles_cycles_without_duplicate_paths() {
        let left = test_mod("left", "Left Mod", "D:/Vic2/mod/left.mod", &["Right Mod"]);
        let right = test_mod("right", "Right Mod", "D:/Vic2/mod/right.mod", &["Left Mod"]);
        let requested = vec![left.descriptor_path.clone()];
        let resolved = resolve_mod_paths_from_records(&[left, right], &requested);

        assert_eq!(resolved.len(), 2);
        assert!(resolved.contains(&"D:/Vic2/mod/left.mod".to_string()));
        assert!(resolved.contains(&"D:/Vic2/mod/right.mod".to_string()));
    }

    #[test]
    fn version_one_state_inherits_global_game_root_for_each_playset() {
        let state = LauncherState {
            version: 1,
            locale: default_locale(),
            game_root: r"D:\Vic3.04CN".to_string(),
            active_playset_id: "default".to_string(),
            mods: Vec::new(),
            playsets: vec![Playset {
                core: Default::default(),
                id: "default".to_string(),
                name: "默认播放集".to_string(),
                description: String::new(),
                entries: Vec::new(),
                user_dir: None,
                game_root: None,
            }],
        };

        let migrated = migrate_launcher_state(state);
        assert_eq!(migrated.version, 3);
        assert_eq!(migrated.locale, "en");
        assert_eq!(
            migrated.playsets[0].game_root.as_deref(),
            Some(r"D:\Vic3.04CN")
        );
    }
}

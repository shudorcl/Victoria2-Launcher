mod ini;
pub mod update;
use ini::*;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::Write,
    os::windows::{fs::MetadataExt, process::CommandExt},
    path::{Path, PathBuf},
    process::Command,
    sync::{Mutex, MutexGuard},
};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const LOADER: &str = "dinput8.dll";
const OFF: &str = "dinput8.dll.vic2-disabled";
const DLL: &str = "z_CreatineCore/creatinecore.dll";
const INI: &str = "z_CreatineCore/creatinecore_settings.ini";
const LEGACY: &str = "z_CreatineCore/creatinecore_dll_settings.ini";
const STAMP: &str = ".vic2-cc-version";
const JOURNAL: &str = "z_CreatineCore/.vic2-session.json";
static LOCK: Mutex<()> = Mutex::new(());

fn lock() -> Result<MutexGuard<'static, ()>> {
    Ok(LOCK
        .try_lock()
        .map_err(|_| "CreatineCore busy / 请稍后重试")?)
}
fn system(name: &str) -> Result<Command> {
    let mut cmd = Command::new(
        PathBuf::from(std::env::var_os("SystemRoot").ok_or("Missing SystemRoot")?)
            .join("System32")
            .join(name),
    );
    cmd.creation_flags(0x08000000);
    Ok(cmd)
}
fn idle() -> Result<()> {
    let proc = system("tasklist.exe")?
        .args(["/FI", "IMAGENAME eq v2game.exe", "/NH", "/FO", "CSV"])
        .output()?;
    if !proc.status.success()
        || String::from_utf8_lossy(&proc.stdout)
            .to_ascii_lowercase()
            .contains("v2game.exe")
    {
        return Err("Close Victoria II first / 请先退出游戏".into());
    }
    Ok(())
}
fn game_dir(game: &str) -> Result<PathBuf> {
    let root = PathBuf::from(game.trim());
    if !root.is_absolute() || !root.join("v2game.exe").is_file() {
        return Err("Select the game folder / 请先选择游戏目录".into());
    }
    Ok(root)
}
fn checked(root: &Path, path: &Path) -> Result<()> {
    for p in path.ancestors().take_while(|p| *p != root) {
        match p.symlink_metadata() {
            Ok(m) if m.file_attributes() & 0x400 != 0 => {
                return Err(format!("Reparse point: {}", p.display()).into())
            }
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.into()),
            _ => {}
        }
    }
    Ok(())
}
fn atomic(path: &Path, data: &[u8]) -> Result<()> {
    let mut tmp = tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
    tmp.write_all(data)?;
    tmp.as_file().sync_all()?;
    tmp.persist(path)?;
    Ok(())
}
fn installed(root: &Path) -> Result<Option<String>> {
    if !root.join(DLL).is_file() {
        return Ok(None);
    }
    let dll = fs::read(root.join(DLL))?;
    let marker = b"armed dll=";
    if let Some(pos) = dll.windows(marker.len()).position(|w| w == marker) {
        let v: String = dll[pos + marker.len()..]
            .iter()
            .take(16)
            .take_while(|b| b.is_ascii_digit() || **b == b'.')
            .map(|&b| b as char)
            .collect();
        if !v.is_empty() {
            return Ok(Some(format!("v{v}")));
        }
    }
    Ok(fs::read_to_string(root.join(STAMP))
        .ok()
        .and_then(|s| s.lines().next().map(str::to_string)))
}
fn ensure_loader(root: &Path) -> Result<()> {
    if root.join(LOADER).exists() && root.join(OFF).exists() {
        return Err("Conflicting dinput8.dll files".into());
    }
    let marker: Vec<u8> = r"z_CreatineCore\creatinecore.dll"
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect();
    for n in [LOADER, OFF] {
        let file = root.join(n);
        checked(root, &file)?;
        if file.exists() && !fs::read(file)?.windows(marker.len()).any(|w| w == marker) {
            return Err("Unknown dinput8.dll / 未识别的加载器，已阻止替换".into());
        }
    }
    Ok(())
}
#[derive(Default, Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct Profile {
    pub disabled: bool,
    pub overrides: Values,
    pub independent: bool,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    state: &'static str,
    version: Option<String>,
    values: Values,
    revision: Vec<u8>,
    local_mods: Vec<String>,
    managed: bool,
    has_backup: bool,
}
fn info(game: &str, mods: Vec<String>) -> Result<Info> {
    let root = game_dir(game)?;
    let _guard = lock()?;
    if root.join(JOURNAL).exists() {
        idle()?;
        recover(&root)?
    }
    let path = config(&root);
    let present = root.join(DLL).is_file();
    let state = if present && path.is_file() && root.join(LOADER).is_file() {
        "on"
    } else if present && path.is_file() && root.join(OFF).is_file() {
        "off"
    } else if present || root.join(STAMP).exists() || root.join(OFF).exists() {
        "broken"
    } else {
        "missing"
    };
    let raw = if path.is_file() {
        fs::read(path)?
    } else {
        vec![]
    };
    // A malformed INI must not lock the user out of uninstall.
    let parsed = parse(&raw);
    let state = if state == "on" && (parsed.is_err() || raw.contains(&0)) {
        "broken"
    } else {
        state
    };
    let local_mods = mods
        .into_iter()
        .filter(|m| {
            [INI, LEGACY].iter().any(|n| {
                Path::new(m)
                    .join(Path::new(n).file_name().unwrap())
                    .is_file()
            })
        })
        .collect();
    Ok(Info {
        state,
        version: installed(&root)?,
        values: parsed.map(|v| v.0).unwrap_or_default(),
        revision: raw,
        local_mods,
        has_backup: root.join(STAMP).is_file(),
        managed: ensure_loader(&root).is_ok(),
    })
}
#[tauri::command]
pub fn core_info(game_root: String, mods: Vec<String>) -> std::result::Result<Info, String> {
    info(&game_root, mods).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_core(
    game_root: String,
    revision: Vec<u8>,
    changes: Values,
) -> std::result::Result<(), String> {
    save(&game_root, &revision, changes).map_err(|e| e.to_string())
}
fn save(game: &str, revision: &[u8], changes: Values) -> Result<()> {
    let root = game_dir(game)?;
    let _guard = lock()?;
    idle()?;
    recover(&root)?;
    let path = config(&root);
    checked(&root, &path)?;
    let raw = fs::read(&path)?;
    if raw != revision {
        return Err("INI changed on disk / 文件已更改，请重新打开面板".into());
    }
    let new = patch(&raw, &changes)?;
    atomic(&path.with_extension("ini.vic2-bak"), &raw)?;
    atomic(&path, &new)
}

#[derive(Serialize, Deserialize)]
struct Session {
    original: Option<Vec<u8>>,
    applied: Vec<u8>,
    disabled: bool,
    legacy: bool,
}
fn recover(root: &Path) -> Result<()> {
    let file = root.join(JOURNAL);
    if !file.exists() {
        return Ok(());
    }
    checked(root, &file)?;
    let session: Session = serde_json::from_slice(&fs::read(&file)?)?;
    if session.disabled && root.join(OFF).exists() {
        ensure_loader(root)?;
        fs::rename(root.join(OFF), root.join(LOADER))?;
    }
    if let Some(original) = session.original {
        let path = root.join(if session.legacy { LEGACY } else { INI });
        checked(root, &path)?;
        if fs::read(&path)? == session.applied {
            atomic(&path, &original)?
        } else if fs::read(&path)? != original {
            atomic(&path.with_extension("ini.pre-session"), &original)?;
        }
    }
    fs::remove_file(file)?;
    Ok(())
}

pub struct Launch {
    root: PathBuf,
    _guard: MutexGuard<'static, ()>,
    temporary: bool,
}
impl Launch {
    pub fn prepare(root: &Path, profile: &Profile) -> std::result::Result<Self, String> {
        Self::begin(root, profile).map_err(|e| e.to_string())
    }
    fn begin(root: &Path, profile: &Profile) -> Result<Self> {
        let mut handle = Self {
            root: root.into(),
            _guard: lock()?,
            temporary: false,
        };
        if root.join(JOURNAL).exists() {
            idle()?;
            recover(root)?
        }
        if !root.join(DLL).is_file() {
            return Ok(handle);
        }
        if !profile.disabled && !profile.independent {
            return Ok(handle);
        }
        idle()?;
        let path = config(root);
        checked(root, &path)?;
        let raw = fs::read(&path)?;
        let mut session = Session {
            original: None,
            applied: Vec::new(),
            disabled: profile.disabled,
            legacy: path == root.join(LEGACY),
        };
        let mut next = vec![];
        if profile.disabled {
            ensure_loader(root)?;
            if !root.join(LOADER).exists() {
                return Ok(handle);
            }
        } else {
            if !root.join(LOADER).is_file() {
                return Err("Missing dinput8.dll".into());
            }
            let mut changes = profile.overrides.clone();
            changes.insert("LOCAL_MOD_CONFIG".into(), "0".into());
            next = patch(&raw, &changes)?;
            session.original = Some(raw);
            session.applied = next.clone();
        }
        atomic(&root.join(JOURNAL), &serde_json::to_vec(&session)?)?;
        handle.temporary = true;
        if profile.disabled {
            fs::rename(root.join(LOADER), root.join(OFF))?
        } else {
            atomic(&path, &next)?
        }
        Ok(handle)
    }
    pub fn track(mut self, mut child: std::process::Child) {
        if self.temporary {
            let root = self.root.clone();
            std::thread::spawn(move || {
                if child.wait().is_ok() {
                    if let Ok(_guard) = LOCK.lock() {
                        if idle().is_ok() {
                            let _ = recover(&root);
                        }
                    }
                }
            });
            self.temporary = false;
        }
    }
}
impl Drop for Launch {
    fn drop(&mut self) {
        if self.temporary {
            let _ = recover(&self.root);
        }
    }
}

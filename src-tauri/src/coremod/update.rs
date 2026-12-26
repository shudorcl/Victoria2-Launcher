use super::*;
use std::time::{SystemTime, UNIX_EPOCH};

const REPO: &str = "artyom-kuznetsov/V2DLL_Victoria-2-Extension";
const FILES: &str = include_str!("files.txt");
#[derive(Clone, Serialize)]
pub struct Release {
    tag: String,
    file: String,
}
fn stable() -> Release {
    Release {
        tag: "v6.45".into(),
        file: "CreatineCore_Modding_Toolkit_v6_45.rar".into(),
    }
}
fn version(tag: &str) -> Option<Vec<u32>> {
    tag.strip_prefix('v')?
        .split('.')
        .map(|v| v.parse().ok())
        .collect()
}
fn fetch(url: &str, out: &Path, metadata: bool) -> Result<()> {
    let mut cmd = system("curl.exe")?;
    cmd.args([
        "-q",
        "-fsSL",
        "--proto",
        "=https",
        "--connect-timeout",
        "6",
        "--max-time",
        if metadata { "12" } else { "150" },
        "--max-filesize",
        if metadata { "2097152" } else { "67108864" },
        "-o",
    ])
    .arg(out)
    .arg(url);
    let response = cmd.output()?;
    if !response.status.success() {
        return Err(
            std::io::Error::other(String::from_utf8_lossy(&response.stderr).to_string()).into(),
        );
    }
    Ok(())
}
fn latest(route: &str) -> Result<Release> {
    let base = prefix(route)?;
    let tmp = tempfile::tempdir()?;
    let path = tmp.path().join("release.json");
    fetch(
        &format!("{base}https://api.github.com/repos/{REPO}/releases/latest"),
        &path,
        true,
    )?;
    let data: serde_json::Value = serde_json::from_slice(&fs::read(path)?)?;
    let tag = data["tag_name"].as_str().ok_or("Missing tag")?;
    if version(tag) < version("v6.45") {
        return Err("Unsupported release".into());
    }
    for asset in data["assets"].as_array().ok_or("Missing assets")? {
        let file = asset["name"].as_str().unwrap_or_default();
        if file.starts_with("CreatineCore")
            && file.ends_with(".rar")
            && file
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
        {
            return Ok(Release {
                tag: tag.into(),
                file: file.into(),
            });
        }
    }
    Err("No compatible release".into())
}
static CHECKED: Mutex<Option<Release>> = Mutex::new(None);
#[tauri::command]
pub async fn check_core(routes: Vec<String>) -> std::result::Result<Release, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut failures = Vec::new();
        let release = routes
            .iter()
            .take(6)
            .find_map(|route| match latest(route) {
                Ok(r) => Some(r),
                Err(e) => {
                    failures.push(format!("{route} {e}"));
                    None
                }
            })
            .ok_or_else(|| failures.join(" / "))?;
        *CHECKED.lock().unwrap() = Some(release.clone());
        Ok(release)
    })
    .await
    .map_err(|e| e.to_string())?
}
fn prefix(input: &str) -> Result<String> {
    if input.is_empty() {
        return Ok(String::new());
    }
    let url = tauri::Url::parse(input)?;
    if url.scheme() != "https"
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || input.contains(['{', '}', '[', ']'])
    {
        return Err("Use an HTTPS prefix without credentials or query parameters".into());
    }
    Ok(format!("{}/", url.as_str().trim_end_matches('/')))
}
fn asset(pkg: &Release, route: &str) -> Result<String> {
    Ok(format!(
        "{}https://github.com/{REPO}/releases/download/{}/{}",
        prefix(route)?,
        pkg.tag,
        pkg.file
    ))
}
fn probe(route: &str, tag: &str) -> Result<(f64, f64)> {
    let tmp = tempfile::tempdir()?;
    let file = tmp.path().join("sample");
    let url = asset(&package(tag)?, route)?;
    let output = system("curl.exe")?
        .args([
            "-q",
            "-gfsSL",
            "--proto",
            "=https",
            "--range",
            "0-65535",
            "--max-filesize",
            "2097152",
            "--max-time",
            "10",
            "--connect-timeout",
            "5",
            "-w",
            "%{time_starttransfer} %{speed_download}",
            "-o",
        ])
        .arg(&file)
        .arg(url)
        .output()?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).into_owned().into());
    }
    let bytes = fs::read(file)?;
    if bytes.len() < 65536 || !bytes.starts_with(b"Rar!\x1a\x07") {
        return Err("Invalid RAR sample".into());
    }
    let result = String::from_utf8(output.stdout)?;
    let (ttfb, speed) = result.split_once(' ').ok_or("Missing timings")?;
    Ok((
        ttfb.parse::<f64>()? * 1000.0,
        speed.parse::<f64>()? / 1024.0,
    ))
}
#[tauri::command]
pub async fn probe_core(route: String, tag: String) -> std::result::Result<(f64, f64), String> {
    tauri::async_runtime::spawn_blocking(move || probe(&route, &tag).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}
fn download(pkg: &Release, routes: &[String], target: &Path) -> Result<String> {
    if routes.is_empty() || routes.len() > 6 {
        return Err("Select a download route".into());
    }
    let mut errors = vec![];
    for prefix in routes {
        let url = asset(pkg, prefix)?;
        let source = if prefix.is_empty() {
            "GitHub"
        } else {
            prefix.as_str()
        };
        match fetch(&url, target, false).and_then(|_| unpack(target, target.parent().unwrap())) {
            Ok(()) => return Ok(source.to_string()),
            Err(e) => errors.push(format!("{source} {e}")),
        }
    }
    Err(errors.join(" / ").into())
}
fn unpack(archive: &Path, stage: &Path) -> Result<()> {
    use std::io::Read;
    // Never extract archive-supplied paths or links into the game directory.
    let list = system("tar.exe")?.arg("-tf").arg(archive).output()?;
    let names = String::from_utf8(list.stdout)?;
    if !list.status.success()
        || FILES
            .lines()
            .any(|name| names.lines().filter(|n| *n == name).count() != 1)
    {
        return Err("Unsupported RAR layout / 发行包缺少文件或包含重复文件".into());
    }
    let mut remaining = 96 * 1024 * 1024u64;
    for name in FILES.lines() {
        let dest = stage.join(name);
        fs::create_dir_all(dest.parent().unwrap())?;
        let mut child = system("tar.exe")?
            .arg("-xOf")
            .arg(archive)
            .arg("--")
            .arg(name)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::null())
            .spawn()?;
        let mut bytes = vec![];
        let result = child
            .stdout
            .take()
            .unwrap()
            .take(remaining + 1)
            .read_to_end(&mut bytes);
        let status = child.wait()?;
        result?;
        if !status.success()
            || bytes.len() as u64 > remaining
            || (name.ends_with(".dll") && !bytes.starts_with(b"MZ"))
        {
            return Err(format!("Unsupported file / 无法解压 {name}").into());
        }
        remaining -= bytes.len() as u64;
        fs::write(dest, bytes)?;
    }
    ensure_loader(stage)?;
    if !parse(&fs::read(stage.join(INI))?)?
        .0
        .contains_key("LOCAL_MOD_CONFIG")
    {
        return Err("Invalid INI".into());
    }
    Ok(())
}
fn baseline(root: &Path) -> Result<Option<PathBuf>> {
    let stamp = root.join(STAMP);
    if !stamp.exists() {
        return Ok(None);
    }
    checked(root, &stamp)?;
    let meta = fs::read_to_string(stamp)?;
    let dir = meta.lines().nth(1).ok_or("Missing installation record")?;
    let num = dir
        .strip_prefix(".vic2-cc-backup-")
        .ok_or("Invalid backup")?;
    if num.is_empty() || !num.bytes().all(|b| b.is_ascii_digit()) {
        return Err("Invalid backup".into());
    }
    let backup = root.join(dir);
    checked(root, &backup)?;
    if !backup.join("manifest.txt").is_file() {
        return Err("Original backup missing / 找不到原始备份".into());
    }
    Ok(Some(backup))
}
fn snapshot(root: &Path, names: &[&str]) -> Result<PathBuf> {
    let backup = root.join(format!(
        ".vic2-cc-backup-{}",
        SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis()
    ));
    fs::create_dir(&backup)?;
    let mut present = Vec::new();
    for name in names {
        let path = root.join(name);
        checked(root, &path)?;
        if path.try_exists()? {
            let saved = backup.join(name);
            fs::create_dir_all(saved.parent().unwrap())?;
            fs::copy(path, saved)?;
            present.push(*name);
        }
    }
    fs::write(backup.join("manifest.txt"), present.join("\n"))?;
    Ok(backup)
}
fn deploy(root: &Path, stage: &Path, pkg: &Release) -> Result<String> {
    let _guard = lock()?;
    idle()?;
    recover(root)?;
    ensure_loader(root)?;
    if root.join(OFF).exists() {
        return Err("Enable the loader first".into());
    }
    let original = baseline(root)?;
    let names: Vec<_> = FILES.lines().chain([STAMP]).collect();
    let backup = snapshot(root, &names)?;
    let first = original.as_ref().unwrap_or(&backup);
    let mut files = Vec::new();
    for name in names {
        let path = root.join(name);
        if path.exists() && (name.ends_with(".ini") || name.ends_with(".conf")) {
            if name != INI {
                continue;
            }
            fs::write(
                stage.join(INI),
                merge(&fs::read(path)?, &fs::read(stage.join(INI))?)?,
            )?;
        }
        files.push(name);
    }
    fs::write(
        stage.join(STAMP),
        format!(
            "{}\n{}",
            pkg.tag,
            first.file_name().unwrap().to_string_lossy()
        ),
    )?;
    apply_files(root, Some(stage), &files, &backup)
}
#[tauri::command]
pub async fn uninstall_core(game_root: String) -> std::result::Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || uninstall(&game_root).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}
fn uninstall(game: &str) -> Result<String> {
    let root = game_dir(game)?;
    let _guard = lock()?;
    idle()?;
    recover(&root)?;
    ensure_loader(&root)?;
    let original = baseline(&root)?;
    let files: Vec<_> = if let Some(dir) = &original {
        let record = dir.join("manifest.txt");
        checked(&root, &record)?;
        let present = fs::read_to_string(record)?;
        for name in FILES.lines().chain([STAMP]) {
            let path = dir.join(name);
            checked(&root, &path)?;
            if path.is_file() != present.lines().any(|n| n == name) {
                return Err(format!("Incomplete backup / 备份异常 {name}").into());
            }
        }
        FILES.lines().chain([STAMP]).collect()
    } else {
        if !root.join(DLL).exists() {
            return Err("No CreatineCore installation".into());
        }
        vec![LOADER, DLL]
    };
    let backup = snapshot(&root, &files)?;
    apply_files(&root, original.as_deref(), &files, &backup)
}
fn apply_files(
    root: &Path,
    source: Option<&Path>,
    files: &[&str],
    backup: &Path,
) -> Result<String> {
    for (idx, name) in files.iter().enumerate() {
        let path = root.join(name);
        let write = (|| -> Result<()> {
            fs::create_dir_all(path.parent().unwrap())?;
            if let Some(src) = source.map(|dir| dir.join(name)).filter(|p| p.is_file()) {
                atomic(&path, &fs::read(src)?)
            } else {
                if path.try_exists()? {
                    fs::remove_file(path)?
                }
                Ok(())
            }
        })();
        if let Err(e) = write {
            let mut failed = vec![];
            for prev in files[..idx].iter().rev() {
                let saved = backup.join(prev);
                let dest = root.join(prev);
                let restored = if saved.exists() {
                    fs::copy(saved, dest).map(|_| ())
                } else {
                    if dest.exists() {
                        fs::remove_file(dest)
                    } else {
                        Ok(())
                    }
                };
                if restored.is_err() {
                    failed.push(*prev)
                }
            }
            return Err(format!(
                "{e} · Backup {} · Restore failures {failed:?}",
                backup.display()
            )
            .into());
        }
    }
    Ok(backup.display().to_string())
}
#[tauri::command]
pub async fn install_core(
    game_root: String,
    routes: Vec<String>,
    tag: String,
    local: Option<String>,
) -> std::result::Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        install(&game_root, &routes, &tag, local).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
fn install(game: &str, routes: &[String], tag: &str, local: Option<String>) -> Result<String> {
    let root = game_dir(game)?;
    let pkg = package(tag)?;
    if installed(&root)?.is_some_and(|v| version(&v) > version(tag)) {
        return Err("Downgrade blocked / 已阻止降级".into());
    }
    let tmp = tempfile::tempdir()?;
    let archive = tmp.path().join("core.rar");
    let source = if let Some(path) = local {
        if fs::metadata(&path)?.len() > 67108864 {
            return Err("Archive too large".into());
        }
        fs::copy(path, &archive)?;
        unpack(&archive, tmp.path())?;
        "RAR".to_string()
    } else {
        download(&pkg, routes, &archive)?
    };
    let backup = deploy(&root, tmp.path(), &pkg)?;
    Ok(format!("{tag} · {source} · Backup / 备份 {backup}"))
}
fn package(tag: &str) -> Result<Release> {
    if tag == "v6.45" {
        Ok(stable())
    } else {
        Ok(CHECKED
            .lock()
            .unwrap()
            .clone()
            .filter(|r| r.tag == tag)
            .ok_or("Check for updates again")?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validate_prefix_and_asset() {
        let url = asset(&stable(), "").unwrap();
        assert!(url.starts_with("https://github.com/"));
        assert_eq!(
            asset(&stable(), "https://example.com/gh///").unwrap(),
            format!("https://example.com/gh/{url}")
        );
        for bad in [
            "http://x",
            "file:///C:/test",
            "https://user:pass@host",
            "https://host/?x",
            "https://host/#x",
            "--help",
        ] {
            assert!(prefix(bad).is_err());
        }
        assert!(package("v99").is_err());
    }
    #[test]
    fn rejects_corrupt_archives_and_unknown_loader() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join(LOADER);
        fs::write(&path, b"other").unwrap();
        assert!(ensure_loader(tmp.path()).is_err());
        assert!(unpack(&path, tmp.path()).is_err());
        assert_eq!(fs::read(path).unwrap(), b"other");
    }
    #[test]
    fn preserves_ini_bytes() {
        let raw = b"\xef\xbb\xbf; \xff\r\n  FOO = 1  ; keep\r\nEXTRA=abc\nBAR=\r\n";
        let patched = patch(
            raw,
            &Values::from([("FOO".into(), "0".into()), ("BAR".into(), "text".into())]),
        )
        .unwrap();
        assert_eq!(
            patched,
            b"\xef\xbb\xbf; \xff\r\n  FOO = 0  ; keep\r\nEXTRA=abc\nBAR=text\r\n"
        );
        assert!(patch(raw, &Values::from([("EXTRA".into(), "foo\nFOO=0".into())])).is_err());
        let merged = merge(raw, b"FOO=0\nNEW=1").unwrap();
        assert!(merged.starts_with(raw));
        assert_eq!(parse(&merged).unwrap().0["NEW"], "1");
    }
    #[test]
    fn validates_config_rules() {
        for raw in [
            "TRADE_PRICE_DELTA_PERCENTUAL=1\nTRADE_PRICE_DELTA_EXPONENTIAL=1",
            "COMBAT_ENABLE_ROLL_CHANGES=1\nCOMBAT_ROLL_MIN=9\nCOMBAT_ROLL_MAX=2",
            "DUP=1\nDUP=0",
        ] {
            assert!(patch(raw.as_bytes(), &Values::new()).is_err())
        }
    }
    #[test]
    #[ignore = "requires official v6.45 RAR in CC_TEST_RAR"]
    fn real_package_round_trip() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let game = root.to_str().unwrap();
        fs::write(root.join("v2game.exe"), []).unwrap();
        fs::create_dir(root.join("interface")).unwrap();
        fs::write(root.join("interface/topbar.gui"), "original").unwrap();
        let local = Some(std::env::var("CC_TEST_RAR").unwrap());
        let receipt = install(game, &[], "v6.45", local.clone()).unwrap();
        let backup = receipt.split("备份 ").last().unwrap();
        assert_eq!(
            fs::read_to_string(Path::new(backup).join("interface/topbar.gui")).unwrap(),
            "original"
        );
        let status = info(game, vec![]).unwrap();
        assert_eq!(status.state, "on");
        assert!(status.managed);
        assert_eq!(status.values.len(), 100);
        assert_eq!(status.version.as_deref(), Some("v6.45"));
        let changes = Values::from([("ALWAYS_ADD_WARGOALS".into(), "1".into())]);
        save(game, &status.revision, changes.clone()).unwrap();
        assert!(save(game, &status.revision, changes).is_err());
        let saved = fs::read(root.join(INI)).unwrap();
        install(game, &[], "v6.45", local).unwrap();
        assert_eq!(fs::read(root.join(INI)).unwrap(), saved);
        let profile = Profile {
            independent: true,
            overrides: Values::from([("ALWAYS_ADD_WARGOALS".into(), "0".into())]),
            ..Default::default()
        };
        {
            let _handle = Launch::prepare(root, &profile).unwrap();
            let applied = parse(&fs::read(root.join(INI)).unwrap()).unwrap().0;
            assert_eq!(applied["LOCAL_MOD_CONFIG"], "0");
            assert_eq!(applied["ALWAYS_ADD_WARGOALS"], "0");
        }
        assert_eq!(fs::read(root.join(INI)).unwrap(), saved);
        {
            let _handle = Launch::prepare(
                root,
                &Profile {
                    disabled: true,
                    ..Default::default()
                },
            )
            .unwrap();
            assert!(root.join(OFF).exists());
            assert!(!root.join(LOADER).exists());
        }
        assert!(root.join(LOADER).exists());
        assert!(!root.join(JOURNAL).exists());
        fs::write(root.join("z_CreatineCore/extra.txt"), "custom").unwrap();
        let removed = uninstall(game).unwrap();
        assert_eq!(fs::read(Path::new(&removed).join(INI)).unwrap(), saved);
        assert_eq!(
            fs::read_to_string(root.join("interface/topbar.gui")).unwrap(),
            "original"
        );
        assert!(root.join("z_CreatineCore/extra.txt").exists());
        assert!(!root.join(DLL).exists());
        assert!(!root.join(LOADER).exists());
        assert!(!root.join(STAMP).exists());
        // Existing manual install without a restorable baseline.
        for name in [DLL, LOADER, INI] {
            fs::copy(Path::new(&removed).join(name), root.join(name)).unwrap();
        }
        uninstall(game).unwrap();
        assert!(!root.join(LOADER).exists());
        assert!(!root.join(DLL).exists());
        assert_eq!(fs::read(root.join(INI)).unwrap(), saved);
        assert_eq!(info(game, vec![]).unwrap().state, "missing");
    }
    #[test]
    #[ignore = "live network smoke test"]
    fn live_routes() {
        let release = latest("").unwrap();
        println!("Latest: {}", release.tag);
        let routes = [
            "",
            "https://gh.dpik.top",
            "https://gh-proxy.com",
            "https://hk.gh-proxy.com",
            "https://edgeone.gh-proxy.com",
        ];
        let jobs = routes.map(|route| {
            std::thread::spawn(move || {
                let sample = probe(route, "v6.45");
                println!("{route}: {sample:?}");
                sample.is_ok()
            })
        });
        assert!(jobs.map(|j| j.join().unwrap()).iter().any(|ok| *ok));
    }
}

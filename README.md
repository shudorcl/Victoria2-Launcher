# Victoria 2 Mod Organizer

English user documentation for the local Victoria II mod launcher. [中文说明](README.zh-CN.md)

Victoria 2 Mod Organizer scans `.mod` descriptor files, organizes mods into playsets, and launches the game with only the mods enabled in the current playset.

## Supported Windows versions

- Windows 10 version 1803 (build 17134) or later
- Windows 11
- The published portable build is currently **Windows x64**.
- The Microsoft Edge WebView2 Evergreen Runtime must be installed. It is included with most current Windows installations; install the official runtime separately if the launcher reports that WebView2 is missing.

Windows 7 and Windows 8 are not supported by the current Tauri runtime.

## Download and run

1. Download `vic2-launcher-portable-windows-x64.zip` from the GitHub Releases page.
2. Extract the entire archive to a folder of your choice.
3. Keep `vic2-launcher.exe` and `WebView2Loader.dll` together.
4. Run `vic2-launcher.exe`.

This is a portable archive, not an installer. It does not create an installation entry or require an uninstall step. The launcher still stores its configuration in the normal Windows application data directory.

## Quick start

1. Choose the Victoria II game directory. It must contain `v2game.exe` and a `mod` folder.
2. Let the launcher scan the `.mod` files.
3. Create a playset or use the default playset.
4. Add mods from the library, reorder them by dragging, and enable or disable them as needed.
5. Press **Launch game** to start Victoria II with the current playset.

Each playset can use a different game directory. A new playset inherits the directory of the currently selected playset.

## Features

- Create, switch, and delete playsets.
- Assign an independent Victoria II directory to each playset.
- Scan local `.mod` descriptors for names, versions, dependencies, and paths.
- Add unselected mods from the current directory's library.
- Drag mods to change load order.
- Temporarily disable individual mods without removing them.
- Launch `v2game.exe` with the enabled mods from the current playset.
- Switch the interface between English and Simplified Chinese.
- Keep playsets, directories, language, and enabled states locally on the machine.

## CreatineCore

After selecting a game folder, open **CreatineCore → Install & update**. Existing installations load by default. You can skip the first launch installation prompt.

- The panel requests release samples through GitHub and four community proxies. Automatic mode tries available routes in speed order. Manual mode uses only the selected route. A custom HTTPS prefix must accept a full GitHub URL appended to it. Save and retest before selecting it.
- Download v6.45, check for updates, or import an official RAR. The installer uses Windows `curl.exe` and a RAR-capable `tar.exe` and expects the v6.45 file layout. Archive authenticity is not verified. A proxy can substitute executable DLLs. Use trusted routes, packages and mods only.
- Folder defaults edit the shared INI. Playset overrides temporarily disable `LOCAL_MOD_CONFIG` and restore the INI after exit. If the launcher closes early, reopening the folder triggers recovery. Disabling the loader leaves UI files and textures in place.
- Close the game and select **Install & update → Uninstall CreatineCore** to restore the files from before the first deployment. Current files are backed up separately. Keep the `.vic2-cc-backup-*` folders in the game directory. Without an installation record, uninstall moves only the recognized loader and core DLL aside.

## Expected game directory

```text
Victoria 2/
├─ v2game.exe
└─ mod/
   ├─ example.mod
   └─ ...
```

The launcher reads the `path` or `archive` field in each descriptor when locating mod content. The selected descriptors are passed to the game as `-mod` arguments.

## Local data

The launcher stores its state in `launcher-state.json` inside Tauri's application data directory. This includes the language, playsets, each playset's game directory, and mod enabled states. The most recent launch command is written to `last-launch.txt` in the same directory for troubleshooting.

## Current limitations

- Windows desktop only.
- The game executable must be named `v2game.exe`.
- Mods must be available in a local `mod` folder; Steam Workshop downloading and online synchronization are not included.
- The sort-rules button is reserved for a future feature. Current ordering is done by dragging.

## Release automation

GitHub Actions builds the Windows x64 portable archive on pushes to `main` or `master`, and attaches the same archive to releases created from `v*` tags. The workflow builds the executable directly and does not produce MSI or NSIS installers.

## License

The project license has not been decided yet.

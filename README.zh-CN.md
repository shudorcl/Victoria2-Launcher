# Victoria 2 Mod Organizer

中文用户说明。 [English documentation](README.md)

一个面向 Victoria 2 的本地模组启动器。相对于游戏自带的启动器，它可以扫描游戏目录中的 `.mod` 描述文件，按播放集管理模组，并只使用当前启用的模组启动游戏。

## 支持的 Windows 版本

- Windows 10 1803（内部版本 17134）或更高版本
- Windows 11
- 当前发布的 portable 包为 **Windows x64** 版本。
- 需要安装 Microsoft Edge WebView2 Evergreen Runtime。大多数较新的 Windows 系统已经包含它；如果启动器提示缺少 WebView2，请单独安装官方运行时。

当前 Tauri 运行时不支持 Windows 7 和 Windows 8。

## 下载和运行

1. 从 GitHub Releases 下载 `vic2-launcher-portable-windows-x64.zip`。
2. 将整个压缩包解压到任意目录。
3. 确保 `vic2-launcher.exe` 和 `WebView2Loader.dll` 位于同一目录。
4. 运行 `vic2-launcher.exe`。

这是 portable 压缩包，不是安装程序。它不会创建系统安装项，也不需要卸载步骤；启动器仍会将配置保存到 Windows 的应用数据目录。

## 快速开始

1. 选择 Victoria 2 游戏目录。目录中必须包含 `v2game.exe` 和 `mod` 文件夹。
2. 等待启动器扫描 `.mod` 文件。
3. 创建播放集，或直接使用默认播放集。
4. 从模组库添加模组，拖拽调整顺序，并按需要启用或禁用模组。
5. 点击“启动游戏”，使用当前播放集启动 Victoria II。

不同播放集可以使用不同的游戏目录。新播放集默认继承当前选中播放集的目录。

## 功能

- 创建、切换和删除播放集。
- 为每个播放集指定独立的 Victoria II 游戏目录。
- 扫描本地 `.mod` 描述文件，读取名称、版本、依赖和路径。
- 从当前目录的模组库添加尚未加入播放集的模组。
- 拖拽调整模组加载顺序。
- 暂时禁用单个模组，而不将其移出播放集。
- 使用当前播放集的启用模组启动 `v2game.exe`。
- 在英文和简体中文界面之间切换。
- 将播放集、目录、语言和模组启用状态保存在本机。

## CreatineCore

选择游戏目录后，打开侧栏的 **CreatineCore → 安装与更新**。已安装的核心默认随游戏加载。首次启动未安装核心的游戏时可跳过安装。

- 面板自动对 GitHub 直连和四条公益代理请求发行包样本，显示首字节耗时和采样速度。自动模式从最快的可用线路开始下载。手动模式只使用所选线路。自定义 HTTPS 代理应能在前缀后直接拼接完整 GitHub URL，保存并重新测速后即可选择。
- 默认提供 v6.45 下载，也可检查更新或导入官方 RAR。安装依赖 Windows 自带的 `curl.exe` 和支持 RAR 的 `tar.exe`。仅安装与 v6.45 文件清单兼容的包。启动器不验证发行包来源，代理可以替换其中的 DLL。请仅使用可信线路、安装包和模组。
- 全局配置写入游戏目录的 INI。播放集独立覆盖在运行时暂时关闭 `LOCAL_MOD_CONFIG`，退出游戏后恢复。若启动器提前关闭，下次打开该目录时会尝试恢复。取消加载核心只停用 DLL，界面和贴图仍然生效。
- 退出游戏后可在 **安装与更新 → 卸载 CreatineCore** 恢复首次部署前的文件。当前文件另存到游戏目录下的 `.vic2-cc-backup-*`。请保留这些目录。手动安装且没有备份时，只移走可识别的加载器和核心 DLL，保留其余文件。

## 预期的游戏目录结构

```text
Victoria II/
├─ v2game.exe
└─ mod/
   ├─ example.mod
   └─ ...
```

启动器会读取描述文件中的 `path` 或 `archive` 字段来定位模组内容，并将选中的描述文件作为 `-mod` 参数传给游戏。

## 本地状态

Tauri 会将启动器状态保存到应用数据目录中的 `launcher-state.json`。其中包含语言设置、播放集、每个播放集的游戏目录和模组启用状态。最近一次启动命令会记录在同一目录下的 `last-launch.txt`，用于排查启动参数。

## 当前限制

- 当前只支持 Windows 桌面环境。
- 游戏启动入口固定为游戏目录下的 `v2game.exe`。
- 模组必须位于本地 `mod` 文件夹，不包含 Steam Workshop 下载和在线同步功能。
- 排序规则按钮目前仅保留界面入口，实际排序通过拖拽完成。

## 发布自动化

GitHub Actions 会在推送到 `main` 或 `master` 时构建 Windows x64 portable 压缩包，并在推送 `v*` 标签时将同一个压缩包附加到 GitHub Release。流程直接构建可执行文件，不生成 MSI 或 NSIS 安装包。

## 许可证

项目许可证尚未确定。

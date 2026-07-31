import type { Locale } from "./types";

export type Messages = {
  ready: string;
  detectedScanFailed: string;
  enterGameRoot: string;
  scanComplete: (count: number) => string;
  scanFailed: string;
  scanning: string;
  selectRootTitle: string;
  selectedScanning: string;
  chooseScanFailed: string;
  selectPlaysetAndRoot: string;
  launching: (count: number) => string;
  launched: (pid: number) => string;
  launchFailed: string;
  newPlaysetPrompt: string;
  newPlaysetDefault: string;
  customCombination: string;
  switchingAndScanning: string;
  noGameRoot: string;
  loading: string;
  enabledMods: (count: number) => string;
  openPlaysetMenu: string;
  deletePlayset: string;
  newPlayset: string;
  launcherSettings: string;
  help: string;
  noPlayset: string;
  launchingButton: string;
  launchGame: string;
  gameInstallation: string;
  rootPlaceholder: string;
  browse: string;
  rescan: string;
  currentPlayset: string;
  delete: string;
  sortRules: string;
  loadoutNote: string;
  emptyPlaysetTitle: string;
  emptyPlaysetDescription: string;
  modLibrary: string;
  searchMods: string;
  scanToShowMods: string;
  noAvailableMods: string;
  version: (version: string) => string;
  localMod: string;
  statusSummary: (enabled: number, total: number) => string;
  dragToReorder: string;
  waitingDescriptor: string;
  dependencies: (count: number) => string;
  showDependencies: (count: number) => string;
  hideDependencies: string;
  dependencyEnabled: string;
  dependencyDisabled: string;
  dependencyAvailable: string;
  dependencyMissing: string;
  dependencyCycle: string;
  dependencyWarningTitle: string;
  dependencyWarningDescription: string;
  dependencyRelation: (dependent: string, dependency: string) => string;
  dependencyContinue: string;
  dependencyCancel: string;
  closeDependencyWarning: string;
  toggleMod: string;
  openModMenu: string;
  removeFromPlayset: string;
  defaultPlayset: string;
  defaultDescription: string;
  language: string;
};

const messages: Record<Locale, Messages> = {
  en: {
    ready: "Ready",
    detectedScanFailed: "Game directory found, but the mod scan failed. Check the mod folder.",
    enterGameRoot: "Enter the Victoria II installation directory first.",
    scanComplete: (count) => `Scan complete. Found ${count} mod${count === 1 ? "" : "s"}.`,
    scanFailed: "Scan failed. Check the game directory.",
    scanning: "Scanning .mod descriptor files...",
    selectRootTitle: "Select the Victoria II game directory",
    selectedScanning: "Game directory selected. Scanning mods...",
    chooseScanFailed: "Could not select or scan the game directory.",
    selectPlaysetAndRoot: "Select a playset and set its game directory first.",
    launching: (count) => `Launching with ${count} enabled mod${count === 1 ? "" : "s"}...`,
    launched: (pid) => `Game launched · PID ${pid}`,
    launchFailed: "Could not launch the game.",
    newPlaysetPrompt: "New playset name",
    newPlaysetDefault: "My New Playset",
    customCombination: "Custom mod combination",
    switchingAndScanning: "Switching game directory and scanning mods...",
    noGameRoot: "This playset does not have a game directory yet.",
    loading: "Loading launcher...",
    enabledMods: (count) => `${count} enabled mod${count === 1 ? "" : "s"}`,
    openPlaysetMenu: "Open playset actions",
    deletePlayset: "Delete playset",
    newPlayset: "New playset",
    launcherSettings: "Launcher settings",
    help: "Help",
    noPlayset: "No playset selected",
    launchingButton: "Launching",
    launchGame: "Launch game",
    gameInstallation: "GAME INSTALLATION · CURRENT PLAYSET",
    rootPlaceholder: "Enter the Victoria II directory, e.g. D:\\Games\\Victoria 2",
    browse: "Browse",
    rescan: "Rescan",
    currentPlayset: "Current playset",
    delete: "Delete",
    sortRules: "Sort rules",
    loadoutNote: "Drag mods to change load order. Use the switch to temporarily disable one.",
    emptyPlaysetTitle: "This playset has no mods",
    emptyPlaysetDescription: "Add mods from the library to build your Victoria II setup.",
    modLibrary: "Mod library",
    searchMods: "Search mods...",
    scanToShowMods: "Scan a game directory to show its mods here.",
    noAvailableMods: "No available mods match your search.",
    version: (version) => `Version ${version}`,
    localMod: "Local mod",
    statusSummary: (enabled, total) => `${enabled} ENABLED · ${total} IN PLAYSET`,
    dragToReorder: "Drag to change load order",
    waitingDescriptor: "Waiting for mod descriptor scan",
    dependencies: (count) => `${count} dependenc${count === 1 ? "y" : "ies"}`,
    showDependencies: (count) => `Show ${count} dependenc${count === 1 ? "y" : "ies"}`,
    hideDependencies: "Hide dependencies",
    dependencyEnabled: "Enabled",
    dependencyDisabled: "Disabled",
    dependencyAvailable: "Available, not in playset",
    dependencyMissing: "Missing",
    dependencyCycle: "Cycle detected",
    dependencyWarningTitle: "Mod dependencies detected",
    dependencyWarningDescription: "Review these dependency relationships before launching. Continue with the current loadout?",
    dependencyRelation: (dependent, dependency) => `${dependent} depends on ${dependency}`,
    dependencyContinue: "Continue launch",
    dependencyCancel: "Cancel",
    closeDependencyWarning: "Close dependency warning",
    toggleMod: "Enable or disable mod",
    openModMenu: "Open mod actions",
    removeFromPlayset: "Remove from playset",
    defaultPlayset: "Default Playset",
    defaultDescription: "Create a playset, then add the mods you want from the library.",
    language: "Language",
  },
  "zh-CN": {
    ready: "准备就绪",
    detectedScanFailed: "已找到游戏目录，但模组扫描失败，请检查 mod 文件夹。",
    enterGameRoot: "请先输入 Victoria II 安装目录。",
    scanComplete: (count) => `扫描完成，发现 ${count} 个模组。`,
    scanFailed: "扫描失败，请检查游戏目录。",
    scanning: "正在扫描 .mod 描述文件...",
    selectRootTitle: "选择 Victoria II 游戏根目录",
    selectedScanning: "已选择游戏目录，正在扫描模组...",
    chooseScanFailed: "选择或扫描游戏目录失败。",
    selectPlaysetAndRoot: "请先选择播放集并填写游戏目录。",
    launching: (count) => `正在使用 ${count} 个启用模组启动...`,
    launched: (pid) => `游戏已启动 · PID ${pid}`,
    launchFailed: "游戏启动失败。",
    newPlaysetPrompt: "新播放集名称",
    newPlaysetDefault: "我的新组合",
    customCombination: "自定义模组组合",
    switchingAndScanning: "正在切换游戏目录并扫描模组...",
    noGameRoot: "这个播放集还没有指定游戏目录。",
    loading: "正在载入启动器...",
    enabledMods: (count) => `${count} 个启用模组`,
    openPlaysetMenu: "打开播放集操作菜单",
    deletePlayset: "删除播放集",
    newPlayset: "新建播放集",
    launcherSettings: "启动器设置",
    help: "使用说明",
    noPlayset: "未选择播放集",
    launchingButton: "启动中",
    launchGame: "启动游戏",
    gameInstallation: "游戏安装目录 · 当前播放集",
    rootPlaceholder: "输入 Victoria II 安装目录，例如 D:\\Games\\Victoria 2",
    browse: "浏览",
    rescan: "重新扫描",
    currentPlayset: "当前播放集",
    delete: "删除",
    sortRules: "排序规则",
    loadoutNote: "拖动模组调整加载顺序，关闭开关可暂时停用。",
    emptyPlaysetTitle: "这个播放集还没有模组",
    emptyPlaysetDescription: "从右侧模组库添加内容，组合出你的 Victoria II 体验。",
    modLibrary: "模组库",
    searchMods: "搜索模组...",
    scanToShowMods: "扫描游戏目录后，模组会显示在这里。",
    noAvailableMods: "没有符合条件的可用模组。",
    version: (version) => `版本 ${version}`,
    localMod: "本地模组",
    statusSummary: (enabled, total) => `${enabled} 个已启用 · 播放集共 ${total} 个`,
    dragToReorder: "拖拽调整顺序",
    waitingDescriptor: "等待扫描模组描述文件",
    dependencies: (count) => `依赖 ${count} 个模组`,
    showDependencies: (count) => `展开 ${count} 个依赖关系`,
    hideDependencies: "收起依赖关系",
    dependencyEnabled: "已启用",
    dependencyDisabled: "已禁用",
    dependencyAvailable: "已安装，未加入播放集",
    dependencyMissing: "未找到",
    dependencyCycle: "检测到循环依赖",
    dependencyWarningTitle: "检测到模组依赖关系",
    dependencyWarningDescription: "启动前请确认以下依赖关系。是否继续使用当前模组组合启动？",
    dependencyRelation: (dependent, dependency) => `${dependent} 依赖 ${dependency}`,
    dependencyContinue: "继续启动",
    dependencyCancel: "取消",
    closeDependencyWarning: "关闭依赖提醒",
    toggleMod: "启用或禁用模组",
    openModMenu: "打开模组操作菜单",
    removeFromPlayset: "从播放集删除",
    defaultPlayset: "默认播放集",
    defaultDescription: "创建一个播放集，然后从模组库中加入想要的内容。",
    language: "语言",
  },
};

export function getMessages(locale: Locale): Messages {
  return messages[locale] ?? messages.en;
}

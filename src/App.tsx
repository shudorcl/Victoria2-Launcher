import { invoke } from "@tauri-apps/api/core";
import CorePanel from "./components/CorePanel";
import { defaultProfile, type CoreInfo } from "./coreSettings";
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import {
  Check,
  ChevronDown,
  CircleHelp,
  FolderOpen,
  Gamepad2,
  Layers3,
  Library,
  ListFilter,
  LoaderCircle,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Settings2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import DependencyWarningDialog from "./components/DependencyWarningDialog";
import ActionMenu from "./components/ActionMenu";
import SortableMod from "./components/SortableMod";
import { getMessages, Messages } from "./i18n";
import { collectDependencyRelations, dependencyTreeFor, type DependencyRelation } from "./lib/dependencies";
import { detectGameRoot, launchGame, loadLauncherState, saveLauncherState, scanMods } from "./lib/tauri";
import { emptyState, LauncherState, Locale, ModRecord, Playset, PlaysetEntry } from "./types";

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const generatedDefaultNames = new Set(["Default Playset", "默认播放集", "原版增强"]);
const generatedDefaultDescriptions = new Set([
  "Create a playset, then add the mods you want from the library.",
  "创建一个播放集，然后从模组库中加入想要的内容。",
]);

function playsetName(playset: Playset, copy: Messages) {
  return playset.id === "default" && generatedDefaultNames.has(playset.name)
    ? copy.defaultPlayset
    : playset.name;
}

function playsetDescription(playset: Playset, copy: Messages) {
  return playset.id === "default" && generatedDefaultDescriptions.has(playset.description)
    ? copy.defaultDescription
    : playset.description;
}

function App() {
  const [state, setState] = useState<LauncherState>(() => emptyState());
  const copy = getMessages(state.locale);
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false);
  const [dependencyWarning, setDependencyWarning] = useState<DependencyRelation[] | null>(null);
  const [notice, setNotice] = useState("Ready");
  const scanRequestRef = useRef(0);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const activePlayset = state.playsets.find((item) => item.id === state.activePlaysetId) ?? state.playsets[0];
  const activeGameRoot = activePlayset?.gameRoot ?? state.gameRoot;

  const activeMods = useMemo(() => {
    if (!activePlayset) return [];
    return [...activePlayset.entries]
      .sort((a, b) => a.order - b.order)
      .map((entry) => ({ entry, mod: state.mods.find((mod) => mod.id === entry.modId) }))
      .filter((item): item is { entry: PlaysetEntry; mod: ModRecord } => Boolean(item.mod));
  }, [activePlayset, state.mods]);

  const zh = state.locale === "zh-CN";
  const [panel, setPanel] = useState(false);
  const [coreInfo, setCoreInfo] = useState<CoreInfo>();
  const [coreError, setCoreError] = useState("");
  const profile = activePlayset?.core ?? defaultProfile;
  const gameRoot = activeGameRoot.trim();
  const coreMods = JSON.stringify(activeMods.filter(m=>m.entry.enabled).map(m=>m.mod.contentPath));
  const readCore = () => invoke<CoreInfo>("core_info", {gameRoot,mods:JSON.parse(coreMods)});
  async function reloadCore() {
    const next = await readCore();
    setCoreInfo(next);
    setCoreError("");
    return next;
  }
  useEffect(() => {
    setCoreInfo(undefined);
    setCoreError("");
    if (!gameRoot) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void readCore().then(next=>{if(active) setCoreInfo(next)})
        .catch(error=>{if(active) setCoreError(String(error))});
    },200);
    return () => {active=false;window.clearTimeout(timer)};
  }, [gameRoot, coreMods, isLaunching]);
  const coreLabel = coreInfo?.state === "on" ?
    (profile.disabled ? (zh?"已停用":"Disabled") : (coreInfo.version ?? (zh?"已识别":"Detected"))) :
    coreInfo?.state==="missing" ? (zh?"安装":"Install") : coreInfo ? (zh?"需修复":"Repair") :
    coreError ? (zh?"重试":"Retry") : "…";

  const activeDependencyTrees = useMemo(() => {
    if (!activePlayset) return new Map<string, ReturnType<typeof dependencyTreeFor>>();
    return new Map(
      activeMods.map(({ mod }) => [mod.id, dependencyTreeFor(mod, state.mods, activePlayset.entries)]),
    );
  }, [activeMods, activePlayset, state.mods]);

  const availableMods = useMemo(() => {
    const activeIds = new Set(activePlayset?.entries.map((entry) => entry.modId));
    return state.mods.filter(
      (mod) => !activeIds.has(mod.id) && mod.name.toLowerCase().includes(query.toLowerCase()),
    );
  }, [activePlayset, query, state.mods]);

  useEffect(() => {
    void (async () => {
      try {
        let nextState = await loadLauncherState();
        const initialCopy = getMessages(nextState.locale);
        const loadedPlayset = nextState.playsets.find(
          (playset) => playset.id === nextState.activePlaysetId,
        ) ?? nextState.playsets[0];
        let initialGameRoot = loadedPlayset?.gameRoot ?? nextState.gameRoot;

        if (!initialGameRoot) {
          const detected = await detectGameRoot();
          if (detected) {
            initialGameRoot = detected;
            nextState = {
              ...nextState,
              gameRoot: detected,
              playsets: nextState.playsets.map((playset) =>
                playset.id === loadedPlayset?.id ? { ...playset, gameRoot: detected } : playset,
              ),
            };
          }
        }
        setState(nextState);

        if (initialGameRoot) {
          try {
            const mods = await scanMods(initialGameRoot, nextState.locale);
            setState((current) => ({
              ...current,
              gameRoot: initialGameRoot,
              mods,
              playsets: current.playsets.map((playset) =>
                playset.id === current.activePlaysetId
                  ? { ...playset, gameRoot: initialGameRoot }
                  : playset,
              ),
            }));
          } catch {
            setNotice(initialCopy.detectedScanFailed);
          }
        }
      } catch {
        // Vite browser preview intentionally uses the empty local state.
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    document.documentElement.lang = state.locale;
  }, [state.locale]);

  useEffect(() => {
    if (!isLoading) {
      void saveLauncherState(state).catch(() => undefined);
    }
  }, [isLoading, state]);

  function updateState(updater: (current: LauncherState) => LauncherState) {
    setState((current) => updater(current));
  }

  function updateActivePlayset(updater: (playset: Playset) => Playset) {
    updateState((current) => ({
      ...current,
      playsets: current.playsets.map((playset) =>
        playset.id === current.activePlaysetId ? updater(playset) : playset,
      ),
    }));
  }

  async function scanPlayset(playsetId: string, gameRoot: string, pendingNotice: string) {
    const root = gameRoot.trim();
    if (!root) {
      setNotice(copy.enterGameRoot);
      return;
    }

    const requestId = ++scanRequestRef.current;
    setIsScanning(true);
    setNotice(pendingNotice);
    try {
      const mods = await scanMods(root, state.locale);
      if (requestId !== scanRequestRef.current) return;
      updateState((current) => {
        if (current.activePlaysetId !== playsetId) return current;
        return {
          ...current,
          gameRoot: root,
          mods,
          playsets: current.playsets.map((playset) =>
            playset.id === playsetId ? { ...playset, gameRoot: root } : playset,
          ),
        };
      });
      setNotice(copy.scanComplete(mods.length));
    } catch (error) {
      if (requestId !== scanRequestRef.current) return;
      setNotice(error instanceof Error ? error.message : copy.scanFailed);
    } finally {
      if (requestId === scanRequestRef.current) {
        setIsScanning(false);
      }
    }
  }

  async function handleScan() {
    if (!activePlayset) return;
    await scanPlayset(activePlayset.id, activeGameRoot, copy.scanning);
  }

  async function chooseGameRoot() {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: copy.selectRootTitle,
      });
      if (typeof selected !== "string") return;
      if (!activePlayset) return;
      updateActivePlayset((playset) => ({ ...playset, gameRoot: selected }));
      updateState((current) => ({ ...current, mods: [] }));
      await scanPlayset(activePlayset.id, selected, copy.selectedScanning);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : copy.chooseScanFailed);
    }
  }

  function handleLaunch() {
    if (!activePlayset || !activeGameRoot.trim()) {
      setNotice(copy.selectPlaysetAndRoot);
      return;
    }
    if (coreInfo?.state === "missing" && !profile.disabled && !localStorage.getItem("cc.prompt."+gameRoot)) {
      localStorage.setItem("cc.prompt."+gameRoot,"1");
      if(window.confirm(zh ? "此目录尚未安装 CreatineCore。打开安装面板？取消可直接启动游戏。" : "Install CreatineCore? Cancel to launch without it.")){
        setPanel(true);
        return;
      }
    }
    const enabledMods = activeMods.filter(({ entry }) => entry.enabled).map(({ mod }) => mod);
    const relations = collectDependencyRelations(enabledMods, state.mods, activePlayset.entries);
    if (relations.length > 0) {
      setDependencyWarning(relations);
      return;
    }
    void launchCurrentLoadout();
  }

  async function launchCurrentLoadout() {
    if (!activePlayset || !activeGameRoot.trim()) {
      setNotice(copy.selectPlaysetAndRoot);
      return;
    }
    const modPaths = activeMods
      .filter(({ entry }) => entry.enabled)
      .map(({ mod }) => mod.descriptorPath);
    setIsLaunching(true);
    setNotice(copy.launching(modPaths.length));
    try {
      const pid = await launchGame({ core: profile, gameRoot: activeGameRoot.trim(), modPaths, locale: state.locale });
      setNotice(copy.launched(pid));
    } catch (error) {
      setNotice(String(error || copy.launchFailed));
    } finally {
      setIsLaunching(false);
    }
  }

  function createPlayset() {
    const name = window.prompt(copy.newPlaysetPrompt, copy.newPlaysetDefault);
    if (!name?.trim()) return;
    const next: Playset = {
      id: createId("playset"),
      name: name.trim(),
      description: copy.customCombination,
      entries: [],
      userDir: null,
      gameRoot: activeGameRoot,
    };
    updateState((current) => ({
      ...current,
      activePlaysetId: next.id,
      playsets: [...current.playsets, next],
    }));
  }

  function deleteActivePlayset() {
    if (!activePlayset || state.playsets.length === 1) return;
    const nextPlaysets = state.playsets.filter((playset) => playset.id !== activePlayset.id);
    const nextPlayset = nextPlaysets[0];
    const nextGameRoot = nextPlayset.gameRoot ?? state.gameRoot;
    updateState((current) => ({
      ...current,
      playsets: nextPlaysets,
      activePlaysetId: nextPlayset.id,
      mods: [],
    }));
    if (nextGameRoot.trim()) {
      void scanPlayset(nextPlayset.id, nextGameRoot, copy.switchingAndScanning);
    }
  }

  function selectPlayset(playset: Playset) {
    if (playset.id === activePlayset?.id) return;
    const gameRoot = playset.gameRoot ?? state.gameRoot;
    scanRequestRef.current += 1;
    setIsScanning(false);
    updateState((current) => ({
      ...current,
      activePlaysetId: playset.id,
      mods: [],
    }));
    if (gameRoot.trim()) {
      void scanPlayset(playset.id, gameRoot, copy.switchingAndScanning);
    } else {
      setNotice(copy.noGameRoot);
    }
  }

  function updateActiveGameRoot(gameRoot: string) {
    scanRequestRef.current += 1;
    setIsScanning(false);
    updateActivePlayset((playset) => ({ ...playset, gameRoot }));
    updateState((current) => ({ ...current, mods: [] }));
  }

  function changeLocale(locale: Locale) {
    updateState((current) => ({ ...current, locale, version: 3 }));
    setNotice(getMessages(locale).ready);
  }

  function addMod(mod: ModRecord) {
    updateActivePlayset((playset) => ({
      ...playset,
      entries: [
        ...playset.entries,
        { modId: mod.id, enabled: true, order: playset.entries.length },
      ],
    }));
  }

  function removeMod(modId: string) {
    updateActivePlayset((playset) => ({
      ...playset,
      entries: playset.entries
        .filter((entry) => entry.modId !== modId)
        .map((entry, order) => ({ ...entry, order })),
    }));
  }

  function toggleMod(modId: string) {
    updateActivePlayset((playset) => ({
      ...playset,
      entries: playset.entries.map((entry) =>
        entry.modId === modId ? { ...entry, enabled: !entry.enabled } : entry,
      ),
    }));
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id || !activePlayset) return;
    const sortedEntries = [...activePlayset.entries].sort((a, b) => a.order - b.order);
    const oldIndex = sortedEntries.findIndex((entry) => entry.modId === active.id);
    const newIndex = sortedEntries.findIndex((entry) => entry.modId === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const nextEntries = sortedEntries;
    const [moved] = nextEntries.splice(oldIndex, 1);
    nextEntries.splice(newIndex, 0, moved);
    updateActivePlayset((playset) => ({
      ...playset,
      entries: nextEntries.map((entry, order) => ({ ...entry, order })),
    }));
  }

  if (isLoading) {
    return <div className="loading-screen"><LoaderCircle className="spin" size={28} />{copy.loading}</div>;
  }

  return (
    <div className="app-shell">
      <div className="grain" />
      <header className="topbar">
        <div className="brand-mark"><Gamepad2 size={20} /><span>VICTORIA II</span><small>MOD ORGANIZER</small></div>
        <div className="topbar-tools">
          <div className="language-switch" role="group" aria-label={copy.language}>
            <button
              type="button"
              className={state.locale === "en" ? "active" : ""}
              aria-pressed={state.locale === "en"}
              onClick={() => changeLocale("en")}
            >
              EN
            </button>
            <button
              type="button"
              className={state.locale === "zh-CN" ? "active" : ""}
              aria-pressed={state.locale === "zh-CN"}
              onClick={() => changeLocale("zh-CN")}
            >
              中文
            </button>
          </div>
          <div className="topbar-status"><span className="status-dot" /> LOCAL WORKSPACE <CircleHelp size={17} /></div>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <div className="sidebar-kicker">PLAYSETS <span>{state.playsets.length.toString().padStart(2, "0")}</span></div>
          <div className="playset-list">
            {state.playsets.map((playset) => (
              <div
                key={playset.id}
                className={`playset-item ${playset.id === activePlayset?.id ? "active" : ""}`}
              >
                <button
                  type="button"
                  className="playset-select"
                  onClick={() => selectPlayset(playset)}
                >
                  <span className="playset-icon"><Layers3 size={17} /></span>
                  <span className="playset-label"><strong>{playsetName(playset, copy)}</strong><small>{copy.enabledMods(playset.entries.filter((entry) => entry.enabled).length)}</small></span>
                </button>
                {playset.id === activePlayset?.id && (
                  <ActionMenu
                    triggerIcon={<ChevronDown size={16} />}
                    triggerLabel={copy.openPlaysetMenu}
                    deleteLabel={copy.deletePlayset}
                    deleteDisabled={state.playsets.length === 1}
                    onDelete={deleteActivePlayset}
                  />
                )}
              </div>
            ))}
          </div>
          <button className="new-playset" onClick={createPlayset}><Plus size={17} />{copy.newPlayset}</button>
          <div className="sidebar-footer">
            <button className="footer-link cc-link" title={coreError} disabled={!gameRoot || isLaunching}
              onClick={()=>void reloadCore().then(()=>setPanel(true)).catch(err=>setNotice(String(err)))}>
              <Sparkles size={16}/> CreatineCore <small>{coreLabel}</small>
            </button>
            <button className="footer-link"><Settings2 size={17} />{copy.launcherSettings}</button>
            <button className="footer-link"><CircleHelp size={17} />{copy.help}</button>
            <span className="build-number">BUILD 0.1.2 · LOCAL FIRST</span>
          </div>
        </aside>

        <main className="main-content">
          <section className="hero-row">
            <div>
              <div className="eyebrow"><Sparkles size={15} /> MOD ASSEMBLY DESK</div>
              <h1>{activePlayset ? playsetName(activePlayset, copy) : copy.noPlayset}</h1>
              <p>{activePlayset ? playsetDescription(activePlayset, copy) : ""}</p>
            </div>
            <button className="launch-button" onClick={handleLaunch} disabled={isLaunching}>
              {isLaunching ? <LoaderCircle className="spin" size={19} /> : <Rocket size={19} />}
              {isLaunching ? copy.launchingButton : copy.launchGame}
            </button>
          </section>

          <section className="game-path-card">
            <div className="path-icon"><FolderOpen size={19} /></div>
            <div className="path-copy"><span>{copy.gameInstallation}</span><input value={activeGameRoot} onChange={(event) => updateActiveGameRoot(event.target.value)} placeholder={copy.rootPlaceholder} /></div>
            <div className="path-actions"><button className="scan-button" onClick={() => void chooseGameRoot()} disabled={isScanning}><FolderOpen size={17} />{copy.browse}</button><button className="scan-button" onClick={() => void handleScan()} disabled={isScanning}>{isScanning ? <LoaderCircle className="spin" size={17} /> : <RefreshCw size={17} />}{copy.rescan}</button></div>
          </section>

          <div className="content-grid">
            <section className="active-column">
              <div className="section-heading"><div><span className="section-label">ACTIVE LOADOUT</span><h2>{copy.currentPlayset} <em>{activeMods.filter(({ entry }) => entry.enabled).length}</em></h2></div><div className="heading-actions"><button className="subtle-button" onClick={deleteActivePlayset} disabled={state.playsets.length === 1}><Trash2 size={16} />{copy.delete}</button><button className="subtle-button"><ListFilter size={16} />{copy.sortRules}</button></div></div>
              <div className="loadout-note"><Check size={16} /> {copy.loadoutNote}</div>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={activeMods.map(({ mod }) => mod.id)} strategy={verticalListSortingStrategy}>
                  <div className="mod-list">
                    {activeMods.length === 0 ? <div className="empty-card"><Layers3 size={28} /><strong>{copy.emptyPlaysetTitle}</strong><span>{copy.emptyPlaysetDescription}</span></div> : activeMods.map(({ mod, entry }) => <SortableMod key={mod.id} mod={mod} entry={entry} dependencyNodes={activeDependencyTrees.get(mod.id) ?? []} copy={copy} onToggle={() => toggleMod(mod.id)} onRemove={() => removeMod(mod.id)} />)}
                  </div>
                </SortableContext>
              </DndContext>
            </section>

            <aside className="library-column">
              <div className="section-heading library-heading"><div><span className="section-label">MOD LIBRARY</span><h2>{copy.modLibrary} <em>{state.mods.length}</em></h2></div><Library size={19} /></div>
              <label className="search-box"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={copy.searchMods} /></label>
              <div className="library-list">
                {availableMods.length === 0 ? <div className="library-empty"><Library size={24} /><span>{state.mods.length === 0 ? copy.scanToShowMods : copy.noAvailableMods}</span></div> : availableMods.map((mod) => <div className="library-item" key={mod.id}><div className="library-art"><PuzzleGlyph /></div><div className="library-copy"><strong>{mod.name}</strong><span>{mod.version ? copy.version(mod.version) : copy.localMod}</span>{mod.dependencies.length > 0 && <span className="dependency-note">{copy.dependencies(mod.dependencies.length)}</span>}</div><button className="add-button" onClick={() => addMod(mod)}><Plus size={17} /></button></div>)}
              </div>
            </aside>
          </div>
          <div className="statusbar"><span>{notice}</span><span>{copy.statusSummary(activeMods.filter(({ entry }) => entry.enabled).length, activeMods.length)}</span></div>
        </main>
        {panel && coreInfo && activePlayset && <CorePanel
          zh={zh} profile={profile} info={coreInfo} gameRoot={gameRoot} playset={playsetName(activePlayset,copy)}
          reload={reloadCore} close={()=>setPanel(false)}
          save={core=>updateActivePlayset(current=>({...current,core}))}/>}
        {dependencyWarning && (
          <DependencyWarningDialog
            relations={dependencyWarning}
            copy={copy}
            onCancel={() => setDependencyWarning(null)}
            onContinue={() => {
              setDependencyWarning(null);
              void launchCurrentLoadout();
            }}
          />
        )}
      </div>
    </div>
  );
}

function PuzzleGlyph() {
  return <span className="puzzle-glyph">✦</span>;
}

export default App;

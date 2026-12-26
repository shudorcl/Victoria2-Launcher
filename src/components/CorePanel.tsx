import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { X, RotateCcw } from "lucide-react";
import {
  type CoreInfo,
  type CoreProfile,
  type Values,
  fields,
  groups,
  numeric,
  difference,
} from "../coreSettings";
import CoreDownload from "./CoreDownload";
import "./core.css";

type Props = {
  zh: boolean;
  gameRoot: string;
  playset: string;
  profile: CoreProfile;
  info: CoreInfo;
  reload: () => Promise<CoreInfo>;
  close: () => void;
  save: (profile: CoreProfile) => void;
};
export default function CorePanel({ zh, gameRoot, playset, profile, info, reload, close, save }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en);
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [download, setDownload] = useState(info.state !== "on");
  const [draft, setDraft] = useState(profile);
  const [global, setGlobal] = useState(info.values);
  const [group, setGroup] = useState(0);
  const [query, setQuery] = useState("");
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const independent = draft.independent;
  const values = independent ? ({ ...global, ...draft.overrides, LOCAL_MOD_CONFIG: "0" } as Values) : global;
  const edits = difference(global, info.values);
  const dirty = Object.keys(edits).length > 0 || JSON.stringify(profile) !== JSON.stringify(draft);
  const invalid =
    values.TRADE_PRICE_DELTA_PERCENTUAL === "1" && values.TRADE_PRICE_DELTA_EXPONENTIAL === "1"
      ? t("两种价格调整规则互斥", "Price rules conflict")
      : values.COMBAT_ENABLE_ROLL_CHANGES === "1" &&
          Number(values.COMBAT_ROLL_MIN) > Number(values.COMBAT_ROLL_MAX)
        ? t("骰子下限不能高于上限", "Invalid dice range")
        : Object.keys(values).some(
              (key) =>
                numeric.has(key) &&
                (!/^\d+$/.test(values[key]) ||
                  Number(values[key]) > (key === "VASSAL_COLOR_PERCENT" ? 100 : 2147483647)),
            )
          ? t("请检查数值范围", "Invalid number")
          : "";
  function cancel() {
    if (!busy && (!dirty || window.confirm(t("放弃未保存的更改？", "Discard unsaved changes?")))) close();
  }
  async function run(action: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await action());
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }
  async function refresh() {
    const next = await reload();
    setGlobal(next.values);
  }
  function apply() {
    void run(async () => {
      if (Object.keys(edits).length) {
        await invoke("save_core", { gameRoot, revision: info.revision, changes: edits });
        await refresh();
      }
      save(draft);
      return t("配置已保存", "Configuration saved");
    });
  }
  function update(changes: Values) {
    if (independent) {
      const overrides = difference({ ...draft.overrides, ...changes }, global);
      delete overrides.LOCAL_MOD_CONFIG;
      setDraft({ ...draft, overrides });
    } else setGlobal({ ...global, ...changes });
    setMessage("");
  }
  function setField(key: string, value: string) {
    const delta: Values = { [key]: value };
    if (value === "1" && key.startsWith("TRADE_PRICE_DELTA_")) {
      const other = key.endsWith("PERCENTUAL")
        ? "TRADE_PRICE_DELTA_EXPONENTIAL"
        : "TRADE_PRICE_DELTA_PERCENTUAL";
      if (other in global) delta[other] = "0";
    }
    update(delta);
  }
  const filter = query.trim().toLowerCase();
  const keys = Object.keys(global).filter((key) => {
    const field = fields[key];
    return (
      (!group || (field?.[0] ?? 9) === group) &&
      (!changed || values[key] !== field?.[2]) &&
      (key.replace(/_/g, " ") + " " + key + " " + (field?.[1] ?? "")).toLowerCase().includes(filter)
    );
  });
  return (
    <dialog
      ref={ref}
      className="cc"
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <div className="cc-row">
        <div>
          <div className="eyebrow">MODDING TOOLKIT · {playset}</div>
          <h2>
            CreatineCore <em>{info.version}</em>
          </h2>
        </div>
        <button className="icon-button" onClick={cancel} disabled={busy} aria-label={t("关闭", "Close")}>
          <X />
        </button>
      </div>
      <div className="cc-row cc-tabs">
        <button
          disabled={busy || info.state !== "on"}
          aria-pressed={!download}
          onClick={() => {
            setDownload(false);
            setMessage("");
          }}
        >
          {t("配置", "Configuration")}
        </button>
        <button
          disabled={busy || dirty}
          aria-pressed={download}
          onClick={() => {
            setDownload(true);
            setMessage("");
          }}
        >
          {t("安装与更新", "Install & update")}
        </button>
        <small title={gameRoot}>{gameRoot}</small>
      </div>
      {download ? (
        <CoreDownload
          {...{ zh, gameRoot, busy, run }}
          installed={info.version}
          hasBackup={info.hasBackup}
          canRemove={info.hasBackup || info.state === "on" || info.state === "broken"}
          blocked={!info.managed}
          reload={refresh}
        />
      ) : (
        <fieldset disabled={busy} className="cc-editor">
          <div className="cc-row">
            <label>
              <input
                type="checkbox"
                checked={!draft.disabled}
                disabled={!info.managed}
                onChange={(e) => setDraft({ ...draft, disabled: !e.target.checked })}
              />{" "}
              {t("此播放集加载核心", "Load core for this playset")}
            </label>
            <select
              value={independent ? "playset" : "global"}
              disabled={!!Object.keys(edits).length}
              onChange={(e) => setDraft({ ...draft, independent: e.target.value === "playset" })}
            >
              <option value="global">{t("游戏目录全局配置", "Game folder defaults")}</option>
              <option value="playset">{t("播放集独立覆盖", "Playset overrides")}</option>
            </select>
          </div>
          <p>
            {draft.disabled
              ? t(
                  "仅暂停 DLL 加载，已安装的界面与贴图仍在。",
                  "Disables the DLL only. Installed interface and textures remain.",
                )
              : independent
                ? t(
                    "仅覆盖改动项，运行时关闭模组本地配置，退出后恢复。",
                    "Only changed values override the folder INI. Mod-local settings are bypassed until exit.",
                  )
                : t(
                    "保存会修改此目录下所有播放集共享的 INI。",
                    "Saves to the INI shared by all playsets in this folder.",
                  )}
          </p>
          {values.LOCAL_MOD_CONFIG === "1" && info.localMods.length > 0 && (
            <p className="cc-warning">
              {t("可能覆盖全局配置的模组", "Possible mod overrides")} · {info.localMods.join(", ")}
            </p>
          )}
          <div className="cc-row">
            <input
              type="search"
              placeholder={t("搜索中文名称或 INI 键名", "Search setting or INI key")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setGroup(0);
              }}
            />
            <label>
              <input type="checkbox" checked={changed} onChange={(e) => setChanged(e.target.checked)} />{" "}
              {t("不同于 v6.45 默认值", "Differs from v6.45")}
            </label>
          </div>
          <div className="cc-grid">
            <nav>
              {groups.map((pair, i) => (
                <button key={i} aria-pressed={group === i} onClick={() => setGroup(i)}>
                  {pair[zh ? 0 : 1]}
                </button>
              ))}
            </nav>
            <div className="cc-fields" key={group}>
              {!keys.length && <p>{t("没有匹配项", "No matching settings")}</p>}
              {keys.map((key) => {
                const field = fields[key];
                const label = zh && field ? field[1] : key.toLowerCase().replace(/_/g, " ");
                const value = values[key];
                const disabled =
                  (independent && key === "LOCAL_MOD_CONFIG") ||
                  (key.startsWith("COMBAT_ROLL_") && values.COMBAT_ENABLE_ROLL_CHANGES !== "1") ||
                  (key === "VASSAL_COLOR_PERCENT" && values.ENABLE_VASSAL_COLORS !== "1") ||
                  (key.startsWith("FACTORY_COLONIAL_") &&
                    values.FACTORY_ALLOW_CONSTRUCTION_IN_COLONIAL !== "1");
                const bool = !numeric.has(key) && ["0", "1"].includes(field?.[2] ?? global[key]);
                const reset = independent ? global[key] : field?.[2];
                return (
                  <div className="cc-field" key={key}>
                    <label htmlFor={key}>
                      {label}
                      <small>
                        {key}
                        {field && " · " + t("默认 ", "Default ") + (field[2] || "—")}
                      </small>
                      {key === "TRADE_MAX_PRICE_20X_MULTIPLIER" && value === "1" && (
                        <small className="cc-warning">
                          {t("工厂储蓄不足可能导致溢出", "May cause overflow with low factory savings")}
                        </small>
                      )}
                      {key === "LOAD_DLL_FROM_MOD_FOLDER" && value === "1" && (
                        <small className="cc-warning">{t("仅使用可信模组", "Use trusted mods only")}</small>
                      )}
                    </label>
                    {bool ? (
                      <input
                        type="checkbox"
                        role="switch"
                        id={key}
                        checked={value === "1"}
                        disabled={disabled}
                        onChange={(e) => setField(key, e.target.checked ? "1" : "0")}
                      />
                    ) : (
                      <input
                        id={key}
                        type={numeric.has(key) ? "number" : "text"}
                        min="0"
                        disabled={disabled}
                        value={value}
                        onChange={(e) => setField(key, e.target.value)}
                      />
                    )}
                    <button
                      className="icon-button"
                      disabled={disabled || reset === undefined || reset === value}
                      title={t("恢复", "Reset")}
                      onClick={() => setField(key, reset)}
                    >
                      <RotateCcw size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </fieldset>
      )}
      <div className="cc-row cc-foot">
        <span role="status">
          {busy
            ? t("正在处理，请稍候…", "Working…")
            : message ||
              (!download && (invalid || t("共 " + keys.length + " 项", keys.length + " settings")))}
        </span>
        {!download && (
          <>
            <button
              className="subtle-button"
              disabled={busy}
              onClick={() => {
                setGlobal(info.values);
                setDraft(profile);
                setMessage("");
              }}
            >
              {t("撤销更改", "Revert")}
            </button>
            <button className="launch-button" disabled={busy || !dirty || !!invalid} onClick={apply}>
              {t("保存配置", "Save")}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

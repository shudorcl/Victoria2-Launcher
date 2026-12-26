import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState } from "react";
import { Gauge, RefreshCw } from "lucide-react";

// AstrBot dashboard/src/components/shared/ProxySelector.vue
const presets = [
  "",
  "https://gh.dpik.top",
  "https://gh-proxy.com",
  "https://hk.gh-proxy.com",
  "https://edgeone.gh-proxy.com",
];
type Sample = [number, number] | null;
type Props = {
  zh: boolean;
  gameRoot: string;
  busy: boolean;
  installed: string | null;
  hasBackup: boolean;
  canRemove: boolean;
  blocked: boolean;
  run: (action: () => Promise<string>) => void;
  reload: () => Promise<void>;
};
export default function CoreDownload({
  zh,
  gameRoot,
  busy,
  installed,
  hasBackup,
  canRemove,
  blocked,
  run,
  reload,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en);
  const [tag, setTag] = useState("v6.45");
  const [custom, setCustom] = useState(() => localStorage.getItem("cc.custom") ?? "");
  const [selection, setSelection] = useState(() => localStorage.getItem("cc.route") ?? "auto");
  const [samples, setSamples] = useState<Record<string, Sample>>({});
  const [testing, setTesting] = useState(true);
  const generation = useRef(0);
  const customUrl = custom.trim().replace(/\/+$/, "");
  const routes = Array.from(new Set(customUrl ? [...presets, customUrl] : presets));
  const ranked = routes.filter((url) => samples[url]).sort((a, b) => samples[b]![1] - samples[a]![1]);
  const name = (url: string) => (url ? url.replace(/^https:\/\//, "") : t("GitHub 直连", "GitHub direct"));
  function choose(url: string) {
    localStorage.setItem("cc.route", url);
    setSelection(url);
  }
  async function measure(targets: string[], release: string) {
    const id = ++generation.current;
    setTesting(true);
    setSamples({});
    await Promise.all(
      targets.map(async (route) => {
        const sample = await invoke<Sample>("probe_core", { route, tag: release }).catch(() => null);
        if (id === generation.current) setSamples((old) => ({ ...old, [route]: sample }));
      }),
    );
    if (id === generation.current) setTesting(false);
  }
  useEffect(() => {
    const timer = window.setTimeout(() => void measure(routes, tag), 0);
    return () => {
      window.clearTimeout(timer);
      generation.current++;
    };
  }, [tag]);
  function test() {
    if (customUrl && !/^https:\/\/[^\s@?#]+$/i.test(customUrl)) {
      window.alert(
        t(
          "请输入不带凭据和查询参数的 HTTPS 前缀",
          "Enter an HTTPS prefix without credentials or query parameters",
        ),
      );
      return;
    }
    localStorage.setItem("cc.custom", customUrl);
    void measure(routes, tag);
  }
  function check() {
    run(async () => {
      try {
        const result = await invoke<{ tag: string }>("check_core", {
          routes: selection === "auto" ? ["", ...ranked.filter(Boolean)] : [selection],
        });
        setTag(result.tag);
        return result.tag === installed
          ? t("已是最新版", "Up to date")
          : t("官方最新版本 ", "Latest release ") + result.tag;
      } catch (error) {
        return (
          t(
            "检查失败，仍可安装当前所选版本。",
            "Check failed. You can still install the selected version. ",
          ) + String(error)
        );
      }
    });
  }
  function uninstall() {
    const warning = hasBackup
      ? t(
          "恢复首次安装前的文件，当前文件将另存到备份目录。如果原来已装有核心，将恢复旧版。",
          "Restore the original files, including any previous core. Current files will be backed up.",
        )
      : t(
          "此安装没有启动器备份。仅移走加载器和核心 DLL，保留配置、贴图及界面文件。",
          "No launcher backup exists. Only the loader and core DLL will be moved aside. Settings and UI files will remain.",
        );
    if (
      !window.confirm(t("卸载 CreatineCore？", "Uninstall CreatineCore?") + "\n" + warning + "\n" + gameRoot)
    )
      return;
    run(async () => {
      const backup = await invoke<string>("uninstall_core", { gameRoot });
      await reload();
      return t("已卸载，备份位于 ", "Uninstalled. Backup in ") + backup;
    });
  }
  function install(offline: boolean) {
    run(async () => {
      const local = offline
        ? await open({ multiple: false, filters: [{ name: "CreatineCore", extensions: ["rar"] }] })
        : null;
      if (offline && !local) return "";
      if (
        !window.confirm(
          t(
            "将备份并替换游戏目录中的加载器、DLL、界面、贴图和本地化文件。不验证文件来源，请仅使用可信线路和安装包。继续安装？",
            "Back up and replace loader, DLLs, interface, textures and localization files? Source authenticity is not verified. Use trusted routes and archives only.",
          ) +
            "\n" +
            gameRoot +
            "\n" +
            tag,
        )
      )
        return "";
      const message = await invoke<string>("install_core", {
        gameRoot,
        local,
        tag,
        routes: selection === "auto" ? ranked : [selection],
      });
      await reload();
      return message;
    });
  }
  const ready = selection === "auto" ? ranked.length > 0 : routes.includes(selection) && !!samples[selection];
  return (
    <section className="cc-download">
      <div className="cc-row">
        <strong>CreatineCore MTK · {tag}</strong>
        <button
          className="subtle-button"
          disabled={busy || testing || (selection !== "auto" && !ready)}
          onClick={check}
        >
          <RefreshCw size={14} />
          {t("检查更新", "Check for updates")}
        </button>
      </div>
      <p>
        {t(
          "检查更新使用 GitHub API。自动模式优先直连查询版本，失败后尝试可用代理。",
          "Automatic mode checks the GitHub API directly, then tries available proxies.",
        )}
      </p>
      <div className="cc-row">
        <h3>{t("下载线路", "Download routes")}</h3>
        <button className="subtle-button" disabled={busy || testing} onClick={test}>
          <Gauge size={16} />
          {testing ? t("测速中…", "Testing…") : t("保存地址并重新测速", "Save URL & retest")}
        </button>
      </div>
      <p>
        {t(
          "测速会向各线路请求发行包样本。首字节耗时和采样速度仅供参考。",
          "Tests request an archive sample from each endpoint. Timings and speeds are estimates.",
        )}
      </p>
      <label className="cc-route">
        <input
          type="radio"
          name="route"
          disabled={busy || testing}
          checked={selection === "auto"}
          onChange={() => choose("auto")}
        />
        {t("自动 · 按测速排序，失败时换线", "Automatic · fastest first with fallback")}
        <b>{!testing && ranked.length > 0 && name(ranked[0])}</b>
      </label>
      {routes.map((url) => {
        const result = samples[url];
        return (
          <label className="cc-route" key={url}>
            <input
              type="radio"
              name="route"
              disabled={testing || busy || !result}
              checked={url === selection}
              onChange={() => choose(url)}
            />
            <span>{name(url)}</span>
            <b>
              {result
                ? Math.round(result[0]) + " ms · " + Math.round(result[1]) + " KiB/s"
                : result === null
                  ? t("不可用", "Unavailable")
                  : t("待测速", "Pending")}
            </b>
          </label>
        );
      })}
      <label className="cc-row">
        {t("自定义代理", "Custom prefix")}
        <input
          type="text"
          placeholder="https://proxy.example.com/"
          value={custom}
          disabled={busy || testing}
          onChange={(e) => {
            if (selection === customUrl && !presets.includes(selection)) choose("auto");
            setCustom(e.target.value);
          }}
        />
      </label>
      <p>
        {t(
          "填写 HTTPS 前缀，点击重新测速后选择。代理后会拼接完整的 GitHub 下载链接。",
          "Enter an HTTPS prefix, then retest to select it. The full GitHub URL is appended.",
        )}
      </p>
      {blocked && (
        <p className="cc-warning">
          {t(
            "检测到未知或冲突的 dinput8.dll，已阻止安装。",
            "Unknown or conflicting dinput8.dll. Installation blocked.",
          )}
        </p>
      )}
      <div className="cc-row">
        {canRemove && (
          <button className="subtle-button cc-warning" disabled={busy || blocked} onClick={uninstall}>
            {t("卸载 CreatineCore", "Uninstall CreatineCore")}
          </button>
        )}
        <button className="subtle-button" disabled={busy || blocked} onClick={() => install(true)}>
          {t("导入官方 RAR", "Import official RAR")}
        </button>
        <button
          className="launch-button"
          disabled={busy || blocked || testing || !ready}
          onClick={() => install(false)}
        >
          {t("下载并安装 ", "Download & install ")}
          {tag}
        </button>
      </div>
    </section>
  );
}

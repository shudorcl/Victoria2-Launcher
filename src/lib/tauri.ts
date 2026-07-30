import { invoke } from "@tauri-apps/api/core";
import type { LauncherState, LaunchRequest, Locale, ModRecord } from "../types";

export async function loadLauncherState(): Promise<LauncherState> {
  return invoke<LauncherState>("load_launcher_state");
}

export async function saveLauncherState(state: LauncherState): Promise<void> {
  await invoke("save_launcher_state", { state });
}

export async function detectGameRoot(): Promise<string | null> {
  return invoke<string | null>("detect_game_root");
}

export async function scanMods(gameRoot: string, locale: Locale): Promise<ModRecord[]> {
  return invoke<ModRecord[]>("scan_mods", { gameRoot, locale });
}

export async function launchGame(request: LaunchRequest): Promise<number> {
  return invoke<number>("launch_game", { request });
}

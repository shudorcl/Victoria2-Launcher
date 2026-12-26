export type ModRecord = {
  id: string;
  name: string;
  descriptorPath: string;
  contentPath: string;
  dependencies: string[];
  userDir: string | null;
  version: string | null;
};

export type PlaysetEntry = {
  modId: string;
  enabled: boolean;
  order: number;
};

export type Playset = {
  core?: import('./coreSettings').CoreProfile;
  id: string;
  name: string;
  description: string;
  entries: PlaysetEntry[];
  userDir: string | null;
  gameRoot: string | null;
};

export type Locale = "en" | "zh-CN";

export type LauncherState = {
  version: number;
  locale: Locale;
  gameRoot: string;
  activePlaysetId: string;
  mods: ModRecord[];
  playsets: Playset[];
};

export type LaunchRequest = {
  core: import('./coreSettings').CoreProfile;
  gameRoot: string;
  modPaths: string[];
  locale: Locale;
};

export const emptyState = (): LauncherState => ({
  version: 3,
  locale: "en",
  gameRoot: "",
  activePlaysetId: "default",
  mods: [],
  playsets: [
    {
      id: "default",
      name: "Default Playset",
      description: "Create a playset, then add the mods you want from the library.",
      entries: [],
      userDir: null,
      gameRoot: null,
    },
  ],
});

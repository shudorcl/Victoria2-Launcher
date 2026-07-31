import type { ModRecord, PlaysetEntry } from "../types";

export type DependencyState = "enabled" | "disabled" | "available" | "missing" | "cycle";

export type DependencyTreeNode = {
  id: string;
  name: string;
  state: DependencyState;
  children: DependencyTreeNode[];
};

export type DependencyRelation = {
  dependent: string;
  dependency: string;
  state: DependencyState;
};

function dependencyKey(value: string) {
  return value.trim().replace(/^\"|\"$/g, "").toLowerCase();
}

function createModIndex(mods: ModRecord[]) {
  const index = new Map<string, ModRecord | null>();
  for (const mod of mods) {
    const key = dependencyKey(mod.name);
    if (!key) continue;
    if (index.has(key)) {
      index.set(key, null);
    } else {
      index.set(key, mod);
    }
  }
  return index;
}

function findMod(index: Map<string, ModRecord | null>, name: string) {
  return index.get(dependencyKey(name)) ?? null;
}

function entryState(mod: ModRecord, entries: PlaysetEntry[]) {
  const entry = entries.find((item) => item.modId === mod.id);
  if (!entry) return "available" as const;
  return entry.enabled ? "enabled" as const : "disabled" as const;
}

function uniqueDependencyNames(names: string[]) {
  const seen = new Set<string>();
  return names.filter((name) => {
    const key = dependencyKey(name);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function dependencyTreeFor(
  mod: ModRecord,
  mods: ModRecord[],
  entries: PlaysetEntry[],
): DependencyTreeNode[] {
  const index = createModIndex(mods);

  function walk(name: string, ancestry: Set<string>, path: string): DependencyTreeNode {
    const dependency = findMod(index, name);
    if (!dependency) {
      return {
        id: `${path}:missing:${dependencyKey(name)}`,
        name,
        state: "missing",
        children: [],
      };
    }

    if (ancestry.has(dependency.id)) {
      return {
        id: `${path}:cycle:${dependency.id}`,
        name: dependency.name,
        state: "cycle",
        children: [],
      };
    }

    const nextAncestry = new Set(ancestry);
    nextAncestry.add(dependency.id);
    return {
      id: `${path}:${dependency.id}`,
      name: dependency.name,
      state: entryState(dependency, entries),
      children: uniqueDependencyNames(dependency.dependencies).map((child, index) =>
        walk(child, nextAncestry, `${path}.${index}`),
      ),
    };
  }

  const ancestry = new Set([mod.id]);
  return uniqueDependencyNames(mod.dependencies).map((dependency, index) =>
    walk(dependency, ancestry, `${mod.id}.${index}`),
  );
}

export function collectDependencyRelations(
  roots: ModRecord[],
  mods: ModRecord[],
  entries: PlaysetEntry[],
): DependencyRelation[] {
  const index = createModIndex(mods);
  const relations: DependencyRelation[] = [];
  const seenRelations = new Set<string>();
  const visited = new Set<string>();
  const visiting = new Set<string>();

  function visit(mod: ModRecord) {
    if (visited.has(mod.id)) return;
    visiting.add(mod.id);

    for (const dependencyName of uniqueDependencyNames(mod.dependencies)) {
      const dependency = findMod(index, dependencyName);
      const relationKey = `${mod.id}:${dependencyKey(dependencyName)}`;
      const isCycle = Boolean(dependency && visiting.has(dependency.id));
      if (!seenRelations.has(relationKey)) {
        relations.push({
          dependent: mod.name,
          dependency: dependency?.name ?? dependencyName,
          state: !dependency ? "missing" : isCycle ? "cycle" : entryState(dependency, entries),
        });
        seenRelations.add(relationKey);
      }
      if (dependency && !isCycle) visit(dependency);
    }

    visiting.delete(mod.id);
    visited.add(mod.id);
  }

  for (const root of roots) visit(root);
  return relations;
}

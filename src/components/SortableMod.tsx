import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  GitBranch,
  GripVertical,
  MoreHorizontal,
  Puzzle,
} from "lucide-react";
import { useState } from "react";
import type { ModRecord, PlaysetEntry } from "../types";
import type { Messages } from "../i18n";
import type { DependencyState, DependencyTreeNode } from "../lib/dependencies";
import ActionMenu from "./ActionMenu";

type SortableModProps = {
  mod: ModRecord;
  entry: PlaysetEntry;
  dependencyNodes: DependencyTreeNode[];
  copy: Messages;
  onToggle: () => void;
  onRemove: () => void;
};

export default function SortableMod({ mod, entry, dependencyNodes, copy, onToggle, onRemove }: SortableModProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: mod.id,
  });
  const [isDependencyTreeOpen, setIsDependencyTreeOpen] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 2 : 1,
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={`mod-row ${entry.enabled ? "is-enabled" : "is-muted"} ${isDragging ? "is-dragging" : ""}`}
    >
      <button className="drag-handle" aria-label={copy.dragToReorder} {...attributes} {...listeners}>
        <GripVertical size={18} />
      </button>
      <div className="mod-index">{entry.order + 1}</div>
      <div className="mod-art">
        <Puzzle size={21} strokeWidth={1.7} />
      </div>
      <div className="mod-copy">
        <div className="mod-name-line">
          <strong>{mod.name}</strong>
          {mod.version && <span className="version-chip">v{mod.version}</span>}
        </div>
        <span className="mod-path">{mod.descriptorPath || copy.waitingDescriptor}</span>
        {mod.dependencies.length > 0 && (
          <div className="dependency-section">
            <button
              type="button"
              className="dependency-disclosure"
              aria-expanded={isDependencyTreeOpen}
              onClick={() => setIsDependencyTreeOpen((open) => !open)}
            >
              {isDependencyTreeOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <GitBranch size={13} />
              <span>{isDependencyTreeOpen ? copy.hideDependencies : copy.showDependencies(mod.dependencies.length)}</span>
            </button>
            {isDependencyTreeOpen && <DependencyTree nodes={dependencyNodes} copy={copy} />}
          </div>
        )}
      </div>
      <button className={`toggle ${entry.enabled ? "on" : ""}`} onClick={onToggle} aria-label={copy.toggleMod}>
        <span />
      </button>
      <ActionMenu
        triggerIcon={<MoreHorizontal size={19} />}
        triggerLabel={copy.openModMenu}
        deleteLabel={copy.removeFromPlayset}
        onDelete={onRemove}
      />
    </article>
  );
}

function DependencyTree({ nodes, copy }: { nodes: DependencyTreeNode[]; copy: Messages }) {
  return (
    <div className="dependency-tree" role="list">
      {nodes.map((node) => (
        <div className="dependency-node" role="listitem" key={node.id}>
          <div className={`dependency-node-line dependency-node-${node.state}`}>
            <span className="dependency-state-icon"><DependencyStateIcon state={node.state} /></span>
            <strong>{node.name}</strong>
            <span className="dependency-node-status">{dependencyStateLabel(node.state, copy)}</span>
          </div>
          {node.children.length > 0 && (
            <div className="dependency-children">
              <DependencyTree nodes={node.children} copy={copy} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function DependencyStateIcon({ state }: { state: DependencyState }) {
  if (state === "enabled") return <CheckCircle2 size={13} />;
  if (state === "available") return <CircleDashed size={13} />;
  return <AlertTriangle size={13} />;
}

function dependencyStateLabel(state: DependencyState, copy: Messages) {
  if (state === "enabled") return copy.dependencyEnabled;
  if (state === "disabled") return copy.dependencyDisabled;
  if (state === "available") return copy.dependencyAvailable;
  if (state === "cycle") return copy.dependencyCycle;
  return copy.dependencyMissing;
}

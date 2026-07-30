import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, MoreHorizontal, Puzzle } from "lucide-react";
import type { ModRecord, PlaysetEntry } from "../types";
import type { Messages } from "../i18n";
import ActionMenu from "./ActionMenu";

type SortableModProps = {
  mod: ModRecord;
  entry: PlaysetEntry;
  copy: Messages;
  onToggle: () => void;
  onRemove: () => void;
};

export default function SortableMod({ mod, entry, copy, onToggle, onRemove }: SortableModProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: mod.id,
  });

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
          <span className="dependency-note">{copy.dependencies(mod.dependencies.length)}</span>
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

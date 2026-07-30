import { ReactNode, useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";

type ActionMenuProps = {
  triggerIcon: ReactNode;
  triggerLabel: string;
  deleteLabel?: string;
  deleteDisabled?: boolean;
  onDelete: () => void;
};

export default function ActionMenu({
  triggerIcon,
  triggerLabel,
  deleteLabel = "Delete",
  deleteDisabled = false,
  onDelete,
}: ActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  function handleDelete() {
    if (deleteDisabled) return;
    setIsOpen(false);
    onDelete();
  }

  return (
    <div className="action-menu" ref={rootRef}>
      <button
        type="button"
        className={`action-menu-trigger ${isOpen ? "is-open" : ""}`}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((current) => !current)}
      >
        {triggerIcon}
      </button>
      {isOpen && (
        <div className="action-menu-popover" role="menu">
          <button
            type="button"
            className="action-menu-item danger"
            role="menuitem"
            disabled={deleteDisabled}
            onClick={handleDelete}
          >
            <Trash2 size={15} />
            {deleteLabel}
          </button>
        </div>
      )}
    </div>
  );
}

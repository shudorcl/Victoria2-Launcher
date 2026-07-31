import { AlertTriangle, CheckCircle2, CircleDashed, GitBranch, X } from "lucide-react";
import type { Messages } from "../i18n";
import type { DependencyRelation, DependencyState } from "../lib/dependencies";

type DependencyWarningDialogProps = {
  relations: DependencyRelation[];
  copy: Messages;
  onCancel: () => void;
  onContinue: () => void;
};

export default function DependencyWarningDialog({
  relations,
  copy,
  onCancel,
  onContinue,
}: DependencyWarningDialogProps) {
  return (
    <div className="dependency-dialog-backdrop" role="presentation" onMouseDown={onCancel}>
      <section
        className="dependency-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dependency-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="dependency-dialog-header">
          <div className="dependency-dialog-heading">
            <span className="dependency-dialog-icon"><AlertTriangle size={19} /></span>
            <div>
              <span className="section-label">LOADOUT CHECK</span>
              <h2 id="dependency-dialog-title">{copy.dependencyWarningTitle}</h2>
            </div>
          </div>
          <button type="button" className="icon-button" aria-label={copy.closeDependencyWarning} onClick={onCancel}>
            <X size={18} />
          </button>
        </header>

        <p className="dependency-dialog-description">{copy.dependencyWarningDescription}</p>

        <div className="dependency-warning-list" role="list">
          {relations.map((relation, index) => (
            <div className="dependency-warning-row" role="listitem" key={`${relation.dependent}:${relation.dependency}:${index}`}>
              <span className="dependency-warning-relation">
                <strong>{relation.dependent}</strong>
                <GitBranch size={14} />
                <strong>{relation.dependency}</strong>
              </span>
              <span className={`dependency-warning-status dependency-warning-status-${relation.state}`}>
                <DependencyStatusIcon state={relation.state} />
                {dependencyStateLabel(relation.state, copy)}
              </span>
            </div>
          ))}
        </div>

        <footer className="dependency-dialog-actions">
          <button type="button" className="subtle-button" onClick={onCancel}>{copy.dependencyCancel}</button>
          <button type="button" className="launch-button" onClick={onContinue}>
            <GitBranch size={17} />
            {copy.dependencyContinue}
          </button>
        </footer>
      </section>
    </div>
  );
}

function DependencyStatusIcon({ state }: { state: DependencyState }) {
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

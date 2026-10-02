import { Button } from "../aqua/controls";
import type { ApplyResult, PreflightIssue, WriterProgress } from "../../shared/history";
import type { ApplyPlan } from "../applyPlan";
import { useInterface } from "../aqua/appearance";
import { useAttachedSheet } from "../aqua/useAttachedSheet";
import { Progress } from "../aqua/Progress";
import { useDialog } from "../aqua/useDialog";

interface Props {
  plan: ApplyPlan | null;
  applying: boolean;
  progress: WriterProgress | null;
  result: ApplyResult | null;
  onClose(): void;
  onApply(): void;
}

function IssueList({ issues }: { issues?: PreflightIssue[] }) {
  if (!issues?.length) return null;
  return <div className="apply-issues" role="alert">
    {issues.map((issue, index) => <div key={`${issue.code}-${index}`}>
      <strong>{issue.message}</strong>
      {issue.persistentIds.length > 0 && <span>{issue.persistentIds.length.toLocaleString()} affected {issue.persistentIds.length === 1 ? "song" : "songs"}</span>}
    </div>)}
  </div>;
}

export function ApplySheet({ plan, applying, progress, result, onClose, onApply }: Props) {
  const { classic } = useInterface();
  const dialogRef = useDialog(Boolean(plan) && !classic, onClose, !applying);
  const attached = useAttachedSheet(Boolean(plan) && classic, onClose, !applying);
  if (!plan) return null;
  const completed = result?.ok ? result.batch.operations.filter((operation) => operation.status === "applied").length : 0;
  const problems = result?.ok ? result.batch.operations.length - completed : 0;
  const progressLabel = !progress
    ? "Checking the current Music library"
    : progress.completed === 0
      ? `${progress.phase === "restoring" ? "Restoring" : "Applying"} ${progress.total} ${progress.total === 1 ? "change" : "changes"} in Music`
      : `${progress.completed} of ${progress.total} changes confirmed`;
  const content = <>
      <header>
        <h2 id="apply-title">{result ? (result.ok ? "Changes finished" : "Nothing was changed") : applying ? "Applying changes" : "Review before applying"}</h2>
        <p>{result ? (result.ok ? "Every write was recorded in History." : result.message) : "The app will run a fresh identity and same-name check before touching Music."}</p>
      </header>
      <div className="apply-sheet-body">
        {!result && <>
          <div className="apply-summary">
            <div><strong>{plan.readyTrackCount}</strong><span>songs</span></div>
            <div><strong>{plan.titleChangeCount}</strong><span>title changes</span></div>
            <div><strong>{plan.albumChangeCount}</strong><span>album changes</span></div>
          </div>
          {plan.manuallyApprovedCount > 0 && <p className="manual-approval-note">{plan.manuallyApprovedCount} checked {plan.manuallyApprovedCount === 1 ? "song has" : "songs have"} a Review needed proposal. Applying confirms that you approve the displayed deletion.</p>}
          {plan.deferredAlbumCount > 0 && <p className="inline-warning">{plan.deferredAlbumCount} album {plan.deferredAlbumCount === 1 ? "change is" : "changes are"} not included because every song in the affected album is not checked.</p>}
          <p className="backup-note">Back up your Music library first. History can restore title and album values, but it cannot restore media files or every Music database change.</p>
          {applying && <div className="apply-progress"><Progress aria-label="Music changes" max={progress?.total || 1} value={progress && progress.total > 0 ? progress.completed : undefined} /><span>{progressLabel}</span></div>}
        </>}
        {result?.ok && <div className="apply-summary result-summary">
          <div><strong>{completed}</strong><span>confirmed</span></div>
          <div><strong>{problems}</strong><span>need attention</span></div>
        </div>}
        {result && !result.ok && <IssueList issues={result.issues} />}
      </div>
      <footer>
        <Button className="button" disabled={applying} onClick={classic ? attached.close : onClose}>{result ? "Close" : "Cancel"}</Button>
        {!result && <Button className="button primary" disabled={applying || plan.readyTrackCount === 0} onClick={onApply}>{applying ? "Applying…" : `Apply ${plan.readyTrackCount} ${plan.readyTrackCount === 1 ? "Song" : "Songs"}`}</Button>}
      </footer>
  </>;
  return classic ? <dialog ref={attached.ref} className="sheet-backdrop aqua-attached-sheet" aria-labelledby="apply-title">
    <div className="settings-sheet apply-sheet aqua-sheet-surface">{content}</div>
  </dialog> : <div className="sheet-backdrop" role="presentation">
    <section ref={dialogRef} tabIndex={-1} className="settings-sheet apply-sheet" role="dialog" aria-modal="true" aria-labelledby="apply-title">{content}</section>
  </div>;
}

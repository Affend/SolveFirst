import { useState } from "react";
import { LoaderCircle, Trash2 } from "lucide-react";
import { AlertDialog } from "radix-ui";
import { cn } from "cn";
import { deleteMyDocument, toApiError } from "../api";
import { secondaryButton } from "./workspace-ui";

// The trash button at the end of a table row: as tall as the row's other button.
const trashButton =
  "grid size-[34px] min-[900px]:size-9 flex-none cursor-pointer place-items-center rounded-[7px] border border-[#46365d] bg-[#211830] text-db-muted hover:border-[#6b2b3f] hover:bg-[#2a1420] hover:text-[#ffb3c4] disabled:pointer-events-none disabled:opacity-60";
// White text on this red has a contrast of about 10:1.
const dangerButton =
  "inline-flex h-[38px] cursor-pointer items-center gap-[7px] rounded-[7px] bg-[#b3264a] px-3.5 text-[13px] font-semibold text-white hover:bg-[#c42f55] disabled:cursor-default disabled:opacity-70";

interface DeleteGuideButtonProps {
  documentId: string;
  title: string;
  disabled?: boolean; // the deck is being processed: deleting it now would fail that request
  onDeleted: () => void;
}

/** A trash button that asks first, then removes the deck from the user's study guides. */
export function DeleteGuideButton({ documentId, title, disabled = false, onDeleted }: DeleteGuideButtonProps) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onOpenChange(next: boolean) {
    if (deleting) return; // wait for the backend's answer
    setOpen(next);
    setError(null);
  }

  async function confirmDelete() {
    setDeleting(true);
    setError(null);
    try {
      await deleteMyDocument(documentId);
      setOpen(false);
      onDeleted();
    } catch (caught) {
      setError(toApiError(caught).message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Trigger
        className={trashButton}
        disabled={disabled}
        aria-label={`Delete ${title}`}
        title={disabled ? "Wait until processing ends to delete" : "Delete"}
      >
        <Trash2 size={15} aria-hidden="true" />
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-[#08060fc4] data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none" />
        <AlertDialog.Content
          data-workspace
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-[440px] -translate-1/2 flex-col gap-4 overflow-y-auto rounded-[15px] border border-[#493a60] bg-db-surface p-5 font-inter text-db-text shadow-[0_24px_64px_rgb(0_0_0/0.45)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none min-[480px]:p-6"
          onEscapeKeyDown={(event) => deleting && event.preventDefault()}
        >
          <AlertDialog.Title className="text-[21px] leading-[1.3] font-bold tracking-[-0.02em]">
            Delete this study guide?
          </AlertDialog.Title>
          <AlertDialog.Description className="text-[14px] leading-[1.5] text-db-muted">
            <span className="font-semibold wrap-anywhere text-db-text">{title}</span> and its worked problems
            will be removed from your study guides. You can’t undo this.
          </AlertDialog.Description>
          {error && (
            <p
              className="rounded-lg border border-[#6b2b3f] bg-[#2a1420] px-3 py-2.5 text-[13px] leading-[1.5] text-[#ffb3c4]"
              role="alert"
            >
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2.5 pt-0.5">
            <AlertDialog.Cancel className={cn(secondaryButton, "cursor-pointer")} disabled={deleting}>
              Cancel
            </AlertDialog.Cancel>
            {/* Not AlertDialog.Action: that closes the dialog at once, before the backend answers. */}
            <button type="button" className={dangerButton} onClick={confirmDelete} disabled={deleting}>
              {deleting ? (
                <LoaderCircle size={15} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
              ) : (
                <Trash2 size={15} aria-hidden="true" />
              )}
              <span>{deleting ? "Deleting…" : "Delete"}</span>
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

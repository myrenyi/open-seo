import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({
  maxWidth = "max-w-sm",
  children,
  onClose,
  labelledBy,
}: {
  maxWidth?: string;
  children: ReactNode;
  onClose?: () => void;
  labelledBy?: string;
}) {
  useEffect(() => {
    if (!onClose) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      // Clicking the backdrop closes the dialog; a click inside must not.
      onClick={(event) => {
        if (!onClose) return;
        if (event.target !== event.currentTarget) return;
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`card bg-base-100 border border-base-300 w-full ${maxWidth} max-h-full shadow-xl relative`}
      >
        {/* Every dialog needs a way out. Without this a dialog whose body
            happens to be an empty state (no rows, nothing to act on) left the
            user stuck — only the Escape key worked. */}
        {onClose ? (
          <button
            type="button"
            className="btn btn-ghost btn-xs btn-square absolute right-2 top-2 z-10 text-base-content/50 hover:text-base-content"
            onClick={onClose}
            aria-label="关闭"
            title="关闭"
          >
            <X className="size-4" />
          </button>
        ) : null}
        <div className="card-body gap-4 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

import * as React from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Modal } from "@/client/components/Modal";

/** Confirmation for the permanent project delete. The project name has to be
 *  typed out — the action cannot be undone, and a project holds its audits,
 *  saved keywords, rank tracking and Search Console / GA4 connections. */
export function DeleteProjectModal({
  projectName,
  projectDomain,
  isPending,
  onClose,
  onConfirm,
}: {
  projectName: string;
  projectDomain: string | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = React.useState("");
  const matches = typed.trim() === projectName;

  return (
    <Modal
      maxWidth="max-w-md"
      onClose={isPending ? undefined : onClose}
      labelledBy="delete-project-title"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-error/15 text-error">
            <AlertTriangle className="size-4" />
          </span>
          <div>
            <h2 id="delete-project-title" className="text-lg font-semibold">
              永久删除项目？
            </h2>
            <p className="mt-1 text-sm text-base-content/70">
              即将删除{" "}
              <span className="font-medium text-base-content">
                {projectName}
              </span>
              {projectDomain ? `（${projectDomain}）` : ""}。
              该项目的站点审计、已保存关键词、排名跟踪、Search Console 与 GA4
              连接将一并删除，且无法恢复。
            </p>
          </div>
        </div>

        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">
            输入项目名称 <span className="font-mono">{projectName}</span> 以确认
          </span>
          <input
            type="text"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={projectName}
            className="input input-bordered w-full"
            autoFocus
          />
        </label>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={isPending}
          >
            取消
          </button>
          <button
            type="button"
            className="btn btn-error btn-sm gap-1"
            onClick={onConfirm}
            disabled={isPending || !matches}
          >
            {isPending ? <Loader2 className="size-3 animate-spin" /> : null}
            永久删除
          </button>
        </div>
      </div>
    </Modal>
  );
}

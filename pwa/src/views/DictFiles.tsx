import type { UploadLimits } from "../api/app";
import { getLocale, t } from "../i18n";
import { checkFiles, formatBytes, type UploadProgress } from "../lib/upload";
import { Notice } from "./Field";

export function FileSummary({ files, total }: { files: File[]; total: number }) {
  return (
    <p class="small muted">
      {files.map((f) => f.name).join(", ")} · {formatBytes(total, getLocale())}
    </p>
  );
}

export function DictFiles({ limits, files, onFiles, disabled = false }: {
  limits: UploadLimits | null;
  files: File[];
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const locale = getLocale();
  const { total, refused, tooLarge } = checkFiles(files, limits);
  return (
    <>
      <label class="field" for="f-files">
        <span>{t("proposals.files")}</span>
        <input
          id="f-files"
          type="file"
          disabled={disabled}
          multiple
          accept={limits?.extensions.join(",")}
          onChange={(e) => {
            onFiles([...(e.currentTarget.files ?? [])]);
          }}
        />
        {limits && <small class="hint">{t("proposals.filesHint", { size: formatBytes(limits.maxUploadBytes, locale) })}</small>}
      </label>
      {files.length > 0 && <FileSummary files={files} total={total} />}
      {refused.length > 0 && <Notice kind="error">{t("proposals.badType", { names: refused.join(", ") })}</Notice>}
      {tooLarge && limits && <Notice kind="error">{t("proposals.tooLarge", { size: formatBytes(limits.maxUploadBytes, locale) })}</Notice>}
    </>
  );
}

export function ProgressLine({ p }: { p: UploadProgress | "checking" | null }) {
  if (!p) return null;
  if (p === "checking") return <p role="status">{t("proposals.checking")}</p>;
  const locale = getLocale();
  return (
    <p role="status">
      <progress max={p.total} value={p.sent} />{" "}
      {t("proposals.uploading", { file: p.file || "…", sent: formatBytes(p.sent, locale), total: formatBytes(p.total, locale) })}
    </p>
  );
}

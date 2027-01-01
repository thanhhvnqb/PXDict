import { useLayoutEffect, useRef, useState } from "preact/hooks";
import {
  ApiError,
  approveProposal,
  createProposal,
  getProposal,
  getUploadLimits,
  submitProposal,
  withdrawProposal,
  type AdminDict,
  type ApproveProposalRequest,
  type Proposal,
  type UploadLimits,
} from "../api/app";
import { t } from "../i18n";
import { errorMessage } from "../lib/errors";
import { navigate } from "../lib/router";
import { checkFiles, suggestDictId, titleFromFiles, uploadFiles, type UploadProgress } from "../lib/upload";
import { DictFiles, FileSummary, ProgressLine } from "./DictFiles";
import { Field, Notice } from "./Field";

export type UploadStage = "form" | "working" | "review";
type Scope = ApproveProposalRequest["scope"];

export function AdminUpload({ dicts, onStage, onAdded, onClose }: {
  dicts: readonly AdminDict[];
  onStage: (stage: UploadStage) => void;
  onAdded: (title: string) => void;
  onClose: () => void;
}) {
  const [limits, setLimits] = useState<UploadLimits | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState("");
  const [dictId, setDictId] = useState("");
  const [scope, setScope] = useState<Scope>("global");
  const edited = useRef({ title: false, dictId: false });
  const [progress, setProgress] = useState<UploadProgress | "checking" | null>(null);
  const [pending, setPending] = useState<Proposal | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [controller] = useState(() => new AbortController());
  const signal = controller.signal;
  const active = () => !signal.aborted;
  const stage: UploadStage = pending ? "review" : progress ? "working" : "form";
  const busy = progress !== null || deciding;
  const warned = pending !== null && pending.warnings.length > 0;
  const off = limits?.maxPendingProposals === 0;
  const { total, refused, tooLarge } = checkFiles(files, limits);
  const taken = dicts.some((d) => d.id === dictId);
  const canSubmit = !busy && limits !== null && !off && files.length > 0 && !refused.length && !tooLarge &&
    title.trim().length > 0 && /^[a-z0-9][a-z0-9-]{0,63}$/.test(dictId) && !taken;

  // Abort synchronously on navigation, even when a request has already returned its response.
  useLayoutEffect(() => {
    getUploadLimits(signal).then(
      (value) => { if (!signal.aborted) setLimits(value); },
      (err: unknown) => { if (!signal.aborted) setError(errorMessage(err)); },
    );
    return () => { controller.abort(); };
  }, [controller, signal]);

  useLayoutEffect(() => {
    onStage(stage);
    if (stage === "review") heading.current?.focus();
  }, [stage, onStage]);

  const pick = (selection: File[]) => {
    setFiles(selection);
    setError(null);
    const suggestion = titleFromFiles(selection);
    if (!edited.current.title) setTitle(suggestion);
    if (!edited.current.dictId) setDictId(suggestion ? suggestDictId(suggestion) : "");
  };

  const approve = async (proposal: Proposal) => {
    if (!active()) return;
    try {
      // Approval may commit after the form closes. Let the request finish and ignore a late answer.
      await approveProposal(proposal.id, { title: title.trim(), dictId, scope, trustedRender: false });
    } catch (err) {
      if (!active()) return;
      // A lost response can hide a successful approval. Keep the checked files if the read fails.
      const current = await getProposal(proposal.id, signal).catch(() => undefined);
      if (!active()) return;
      if (current?.status !== "approved") {
        setPending(current && current.status !== "pending" ? null : current ?? proposal);
        setError(errorMessage(err));
        setProgress(null);
        setDeciding(false);
        return;
      }
    }
    if (active()) onAdded(title.trim());
  };

  const upload = async (chunkBytes: number) => {
    setProgress({ sent: 0, total, file: "" });
    let created: Proposal | undefined;
    let checking = false;
    let checked: Proposal;
    try {
      created = await createProposal({ title: title.trim(), files: files.map((f) => ({ name: f.name, size: f.size })) });
      if (!active()) return;
      await uploadFiles(created, files, chunkBytes, (p) => {
        if (active()) setProgress(p);
      }, signal);
      if (!active()) return;
      checking = true;
      setProgress("checking");
      checked = await submitProposal(created.id);
      if (!active()) return;
    } catch (err) {
      if (!active()) return;
      setError(errorMessage(err));
      setProgress(null);
      // The check deletes refused files. Other interruptions leave the proposal available to resume.
      if (created && !(checking && err instanceof ApiError && err.code === "invalid_upload")) setInterrupted(true);
      return;
    }
    if (checked.warnings.length) {
      setPending(checked);
      setProgress(null);
    } else {
      await approve(checked);
    }
  };

  const submit = (event: Event) => {
    event.preventDefault();
    if (!limits || !canSubmit || interrupted || !active()) return;
    setError(null);
    if (pending) {
      setDeciding(true);
      void approve(pending);
    } else {
      void upload(limits.chunkBytes);
    }
  };

  const discard = async () => {
    if (!pending || busy || !confirm(t("admin.upload.discardConfirm", { title }))) return;
    setDeciding(true);
    setError(null);
    try {
      await withdrawProposal(pending.id);
      if (active()) onClose();
    } catch (err) {
      if (!active()) return;
      setError(errorMessage(err));
      setDeciding(false);
    }
  };

  const cancel = <button type="button" class="btn btn-secondary" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>;
  return (
    <form class="card stack admin-upload" onSubmit={submit}>
      <h3 ref={heading} tabIndex={-1}>{t("dicts.upload")}</h3>
      {error && <Notice kind="error">{error}</Notice>}
      {off ? (
        <>
          <Notice kind="info">{t("admin.upload.off")}</Notice>
          <div class="row">{cancel}</div>
        </>
      ) : interrupted ? (
        <>
          <Notice kind="info">{t("admin.upload.interrupted")}</Notice>
          <div class="row">
            <a href="/proposals" onClick={(e) => { e.preventDefault(); navigate("/proposals"); }}>
              {t("admin.upload.continue")}
            </a>
            {cancel}
          </div>
        </>
      ) : (
        <>
          {pending ? (
            <>
              <Notice kind="info">{t(warned ? "admin.upload.warned" : "admin.upload.notAdded")}</Notice>
              <FileSummary files={files} total={total} />
              {warned && (
                <>
                  <h4>{t("admin.warnings")}</h4>
                  <ul class="warnings">
                    {pending.warnings.map((w, i) => (
                      <li key={i}>{w.path && <code>{w.path}</code>} {w.message}</li>
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : (
            <DictFiles limits={limits} files={files} onFiles={pick} disabled={busy} />
          )}
          <fieldset class="plain stack" disabled={busy}>
            <div class="upload-fields">
              <Field label={t("admin.dictTitle")} name="title" value={title} required onInput={(value) => {
                edited.current.title = true;
                setTitle(value);
              }} />
              <Field label={t("admin.dictId")} name="dictId" value={dictId} required onInput={(value) => {
                edited.current.dictId = true;
                if (error === t("error.dictIdTaken")) setError(null);
                setDictId(value);
              }} {...(!pending ? { hint: t("admin.dictIdHint") } : {})} />
            </div>
            {taken && <Notice kind="error">{t("error.dictIdTaken")}</Notice>}
            <label class="field">
              <span>{t("admin.scope")}</span>
              <select value={scope} onChange={(e) => { setScope(e.currentTarget.value as Scope); }}>
                <option value="global">{t("admin.scope.global")}</option>
                <option value="private">{t("admin.upload.onlyMe")}</option>
                <option value="hidden">{t("admin.scope.hidden")}</option>
              </select>
              {!pending && <small class="hint">{t("admin.upload.hiddenHint")}</small>}
            </label>
          </fieldset>
          <ProgressLine p={progress} />
          <div class="row">
            <button type="submit" class="btn btn-primary" disabled={!canSubmit}>
              {t(!pending ? "admin.upload.submit" : warned ? "admin.upload.addAnyway" : "admin.upload.add")}
            </button>
            {pending ? (
              <button type="button" class="btn btn-danger" disabled={busy} onClick={() => { void discard(); }}>
                {t("admin.upload.discard")}
              </button>
            ) : cancel}
          </div>
          {pending && <small class="hint">{t("admin.upload.leaveHint")}</small>}
        </>
      )}
    </form>
  );
}

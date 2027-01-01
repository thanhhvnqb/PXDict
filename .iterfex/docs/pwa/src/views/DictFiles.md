# Function docs: `pwa/src/views/DictFiles.tsx`

<!-- Managed by iterfex. Do not edit directly in implementation tasks. -->

## `DictFiles`

- **Source:** `pwa/src/views/DictFiles.tsx`
- **Signature:** `export function DictFiles(props: { limits: UploadLimits | null; files: File[]; onFiles: (files: File[]) => void; disabled?: boolean })`
- **Inputs:** the limits, the current selection, a change callback, and whether the picker is disabled (default false).
- **Returns:** the labelled file input with id `f-files`, the size hint once limits are loaded, the selected names with their total size, and an error notice each for refused types and for the size.
- **Behaviour:** each change calls `onFiles` with the whole new selection, which replaces the old one; an emptied picker gives `[]`. The parent owns `files`, and the names and notices are drawn from that prop. The native input value is never cleared by the component. `disabled` affects only the input; names, size and notices stay visible.
- **Errors:** none; problems are rendered as notices from `checkFiles`.
- **Side effects:** none.

## `ProgressLine`

- **Source:** `pwa/src/views/DictFiles.tsx`
- **Signature:** `export function ProgressLine({ p }: { p: UploadProgress | "checking" | null })`
- **Inputs:** `p`, upload progress, `"checking"`, or null when idle.
- **Returns:** null when idle; otherwise one paragraph with `role="status"`.
- **Behaviour:** for progress it holds a `<progress>` with `max` = `p.total` and `value` = `p.sent` (bytes stored on the server), then the `proposals.uploading` text with the file name ("…" when empty) and both sizes. For `"checking"` it holds only the `proposals.checking` text, without a bar. Moved from `Proposals.tsx` with the same markup.
- **Errors:** none.
- **Side effects:** none.

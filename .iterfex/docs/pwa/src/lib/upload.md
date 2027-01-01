# Function docs: `pwa/src/lib/upload.ts`

<!-- Managed by iterfex. Do not edit directly in implementation tasks. -->

## `checkFiles`

- **Source:** `pwa/src/lib/upload.ts`
- **Signature:** `export function checkFiles(files: readonly File[], limits: UploadLimits | null): { total: number; refused: string[]; tooLarge: boolean }`
- **Inputs:** `files`, the picked files; `limits`, the answer of `getUploadLimits`, or null while it loads.
- **Returns:** `total`, the sum of the sizes in bytes; `refused`, the names whose ending is not in `limits.extensions`; `tooLarge`, whether `total` is greater than `limits.maxUploadBytes`.
- **Behaviour:** the accepted extensions come only from `limits.extensions`, which the gateway sends, and are compared case-insensitively. `refused` keeps the picked order and spelling and has one entry per refused file, so a name can repeat. An empty selection gives `{ total: 0, refused: [], tooLarge: false }`; callers disable submit for it themselves. With null limits, `refused` is empty and `tooLarge` is false. Zero-byte files, duplicate names and more than 50 files are not reported here. The gateway's `CreateProposalRequest` schema requires each `size` to be at least 1, names to be unique ignoring case, and at most 50 files. `POST /app-api/proposals` answers 400 `bad_request` otherwise, creates nothing, and the page shows the generic error text.
- **Errors:** none.
- **Side effects:** none.
- **Example:** `checkFiles([new File(["x"], "a.exe")], limits).refused` is `["a.exe"]`

## `titleFromFiles`

- **Source:** `pwa/src/lib/upload.ts`
- **Signature:** `export function titleFromFiles(files: readonly { name: string }[]): string`
- **Inputs:** `files`, the picked files in picker order.
- **Returns:** a file name without its extension, or `""` when no main file or zip is picked.
- **Behaviour:** uses the first file ending in `.dsl.dz`, `.mdx`, `.dsl`, `.ifo`, `.slob`, `.bgl` or `.zim`. Only when there is none does it use the first `.zip`, wherever the zip stands in the list. Endings match case-insensitively, with `.dsl.dz` as one ending. Only that ending is cut off; the rest keeps its case, spaces and dots.
- **Errors:** none.
- **Side effects:** none.
- **Example:** `titleFromFiles([{ name: "a.zip" }, { name: "WordNet 3.1.MDX" }])` is `"WordNet 3.1"`

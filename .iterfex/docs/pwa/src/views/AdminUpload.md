# Function docs: `pwa/src/views/AdminUpload.tsx`

<!-- Managed by iterfex. Do not edit directly in implementation tasks. -->

## `AdminUpload`

- **Source:** `pwa/src/views/AdminUpload.tsx`
- **Signature:** `export function AdminUpload(props: { dicts: readonly AdminDict[]; onStage: (stage: UploadStage) => void; onAdded: (title: string) => void; onClose: () => void })`
- **Inputs:** `dicts`, listed dictionaries for the id check; `onStage`, called on mount and on each stage change; `onAdded`, called once after approval with the title; `onClose`, called after Cancel or a successful discard.
- **Returns:** the upload card.
- **Behaviour:**
  creates, uploads and submits a proposal, then approves it with trusted rendering off when there are no warnings. With warnings it stays in `review` until "Add anyway" or "Discard the files".
  Leaving before approval is sent: unmounting aborts the current upload request. The abort signal is checked after every awaited step and directly before approval, so a create, last chunk or check that finishes after unmount is not followed by an approve request, a callback or a state change.
  Leaving after approval is sent: the request is not cancelled and may still take effect. Its late answer, success or failure, is ignored: no `onAdded`, `onClose` or `onStage` call, no state change and no `getProposal` request. No message tells the admin the outcome. They find it on return: an approved dictionary is listed under Admin → Dictionaries with its indexing status, and one that was not approved still waits under Admin → Proposals.
- **Errors:**
  every failure is shown in the card and never thrown to the parent. What follows depends on the step:
  - Loading the limits fails: stage `form`, submit disabled.
  - Creating the proposal fails: stage `form` with the input kept; nothing is said about kept files.
  - `invalid_upload` from the check: stage `form` with the input kept; the server has deleted the files, so there is no kept-files text or link.
  - Any other upload or check error after creation: stage `form` in its interrupted state, with the kept-files text, a link to `/proposals` and "Cancel", but no fields or submit button. The proposal stays on the server.
  - Approval fails or its answer is lost: calls `getProposal` and follows the status. `approved`, also when another admin approved it, counts as success and calls `onAdded`. `pending`, or a failed read, gives `review` with the approval error; the checked files on the server, title, id and scope stay, and the admin can retry or discard.
  - Approval fails and the status is `rejected` or `withdrawn` (changed elsewhere): the server has deleted the files and that proposal cannot be recovered. The form returns to stage `form` with the error, without the kept-files text. The files selected in the browser, title, id and scope are kept, and "Upload and add" uploads them again as a new proposal. `uploading` cannot follow a successful check; if it is ever answered, it is treated the same way.
  - Discarding fails: stays in `review` with the error.
- **Side effects:** calls the limits, proposal and approval endpoints. An open proposal left behind counts towards the quotas.

## `UploadStage`

- **Source:** `pwa/src/views/AdminUpload.tsx`
- **Signature:** `export type UploadStage = "form" | "working" | "review"`
- **Inputs:** none.
- **Returns:** a type.
- **Behaviour:** `form` includes the interrupted and turned-off states. `working` lasts from "Upload and add" until the sequence succeeds, fails or needs a decision. `review` means checked files wait for a decision, including while that decision is being sent.
- **Errors:** none.
- **Side effects:** none.

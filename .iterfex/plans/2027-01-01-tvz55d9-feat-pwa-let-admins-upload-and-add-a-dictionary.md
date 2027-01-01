# Task tvz55d9: feat(pwa): let admins upload and add a dictionary in one step

- Task: `tvz55d9`
- Base: `main` @ `a6e2153ed6546687f8d50491cc286ac9bcc86074`
- Created: 2027-01-01T11:18:04.178Z

## Brief

### Goal

Request restated in English: "Add a feature that lets people upload dictionaries."

PXDict already has dictionary upload, but it is hard to find and slow for an admin. Any user can upload under **Propose**, and an admin then approves it under **Admin → Proposals**. The Dictionaries page does not mention it. An admin who wants to add a dictionary has to submit a proposal to themselves, switch pages and approve it, or copy files to the server with rsync.

This task lets an admin upload and publish a dictionary from **Admin → Dictionaries** in one step. It also puts an **Upload a dictionary** button on the Dictionaries page for everyone. Q1 checks that this is the gap you meant.

### Premises

1. Exists already: the user upload form, with resumable chunks, progress, and continue or withdraw (`pwa/src/views/Proposals.tsx:79-184`, `pwa/src/lib/upload.ts:56`). The menu calls it "Propose" (`pwa/src/App.tsx:262`).
2. Exists already: server checks for file type, size, quotas, free disk, zip limits, duplicates and scripts (`gateway/src/proposals/service.ts:244-535`). Approval then moves the files, indexes them and publishes the dictionary (`service.ts:594-671`, `gateway/src/dicts/publisher.ts:121-169`). A test covers upload, approval and lookup of a small DSL dictionary (`gateway/src/wudict/contract.test.ts:188`); it was read, not run.
3. Missing: Admin → Dictionaries offers only "Rescan the dictionary folder" (`pwa/src/views/AdminDicts.tsx:76`). `docs/operations.md:204-220` lists only proposals, rsync and off-box indexing as ways to add a dictionary.
4. Missing: the Dictionaries page has no way to add one, whether the list is empty or not (`pwa/src/views/Dictionaries.tsx:64-71`).
5. Smallest version that only fixes finding it: the button on the Dictionaries page, opening Propose (approach A2). Smallest version that also gives admins a direct upload: that button plus one admin form that runs the existing create, upload, check and approve steps in sequence (approach A1, recommended).
6. Regular users still need an admin's approval. Their button opens the existing Propose page; an admin's button opens the new form.
7. The checks are not weakened. Files wait outside the dictionary folder until they pass, and trusted rendering stays off. The admin chooses who can use the dictionary before uploading. If the check returns warnings (scripts, duplicate, encrypted, unreadable header), the form stops and shows them with "Add anyway" and "Discard the files".
8. If the id is taken or the approval step fails, the checked files stay as a pending proposal. The admin can correct the id or finish under Admin → Proposals without uploading again. Files that break a rule are deleted at once, as today (`service.ts:443-449`).
9. An admin who adds a dictionary gets no "Your proposal was approved" banner about their own upload. Today they would, because approval always marks the decision as unseen (`service.ts:651`).
10. The admin form keeps the existing quotas: 500 MB per upload, 3 open proposals per person, 5 GB waiting in total (`gateway/src/config.ts:122-124`). If proposals are turned off on the server (a limit of 0), the admin form is off too and says so.
11. Assumed: A1 needs no database migration, new endpoint or new dependency. All the steps it calls exist today.
12. Done when: an admin picks an `.mdx` with its `.mdd` on Admin → Dictionaries and presses "Upload and add", the dictionary appears in that list, indexing finishes, and a lookup finds its words, all without opening the Proposals page. A regular user can reach the Propose file picker from the Dictionaries page by keyboard or touch, with an empty or a filled list, in English and Vietnamese, and still gets 403 on the admin step.

### Questions

**Q1** (challenge) Uploading dictionaries already works through "Propose" followed by admin approval. What is missing for you?
   - a) Admins upload and publish in one step on Admin → Dictionaries, and everyone gets an "Upload a dictionary" button on the Dictionaries page
   - b) Only the button on the Dictionaries page; every upload still goes through the current review
   - c) Every user can upload a dictionary for their own use, without waiting for an admin
   - d) The current upload fails for me (reply with the file type, the step and the message)
   - Default: Admins upload and publish in one step on Admin → Dictionaries, and everyone gets an "Upload a dictionary" button on the Dictionaries page
   - Changes: Sets the whole task. The second option is a small button and text change (A2), and Q2 and Q3 no longer matter. The third lets unreviewed files reach the dictionary server, so it needs per-user storage limits and a new ADR. The fourth turns this into a bug fix. If the current Propose flow is already enough, cancel the task.
   - Found: Upload form: pwa/src/views/Proposals.tsx:154-186, linked as "Propose" in pwa/src/App.tsx:262. Approval: pwa/src/views/AdminProposals.tsx:166-234. The Dictionaries page has no upload action (pwa/src/views/Dictionaries.tsx:64-71), and Admin → Dictionaries has only a rescan button (pwa/src/views/AdminDicts.tsx:76). docs/contributor-reference.md:44 says an admin reviews every user upload.

**Q2** (blindspot) The upload limit is 500 MB per dictionary by default, and dictionaries with audio or pictures can be larger. Should admins get a higher limit?
   - a) Same limit for everyone; raise MAX_UPLOAD_BYTES on the server if needed
   - b) A separate, higher limit for admins (new setting, 2 GB by default)
   - Default: Same limit for everyone; raise MAX_UPLOAD_BYTES on the server if needed
   - Changes: The second option adds a setting, a role-dependent limit in the gateway, and its docs and tests.
   - Found: MAX_UPLOAD_BYTES defaults to 500MB (gateway/src/config.ts:122) and applies to everyone (gateway/src/proposals/service.ts:260). A zip may unpack to 4 times that (gateway/src/proposals/zip.ts:32). Uploads are sent in chunks of at most 32 MiB, so Cloudflare's 100 MB request limit does not matter (docs/operations.md:92).

**Q3** (taste) In the admin upload form, who should be preselected as able to use the new dictionary?
   - a) Everyone
   - b) Nobody yet (try it first, then publish from the list)
   - c) Only me
   - Default: Everyone
   - Changes: Only the preselected value; the form offers all three choices either way.
   - Found: The approval form preselects "Everyone" (pwa/src/views/AdminProposals.tsx:75). In every case the dictionary stays hidden until indexing succeeds (gateway/src/dicts/publisher.ts:159-163).

### Approaches

**A1: Admin form that runs the existing steps, plus the button on Dictionaries** (recommended)
   - Effort: Small to medium: one PWA form, shared upload pieces, the button, a small gateway change for the self-approval banner, tests and docs.; risk: Low. If the tab closes between the check and the approval, the upload waits under Admin → Proposals and is not lost.
   - Reuse: The existing create, chunk, submit and approve endpoints, lib/upload.ts and the indexing status in AdminDicts. No new endpoint, migration or setting.
   - Trade-off: The dictionary still carries the "proposal" badge, and the upload appears in the approved proposals and in the audit log as proposal.approve.

**A2: Only the button on Dictionaries, opening the current Propose page**
   - Effort: Small: one screen, one string in each language, navigation tests.; risk: Low. It opens the form users can already reach.
   - Reuse: The /proposals page, file picker, chunk uploader, status list and admin review, all unchanged.
   - Trade-off: Makes upload easy to find, but an admin still has to propose to themselves and approve on another page.

**A3: A dedicated admin upload in the gateway, plus the button on Dictionaries**
   - Effort: Medium to large: new admin endpoints and contracts, a new dictionary source value with a migration, origin and role tests, plus the same PWA form and button.; risk: Medium. It is a second path into the dictionary folder that must keep every check, and a table constraint has to change through a migration.
   - Reuse: The checking and publishing internals of ProposalService, behind new routes.
   - Trade-off: Admin uploads get their own "uploaded" label and audit action, and the server finishes even if the tab closes after the last chunk. More code for nearly the same visible result.

### Shapers

Briefs by claude-sub and codex-sub, merged by claude-sub.

- **What is missing, and which approach to recommend**: claude-sub: Admins lack a direct upload: Admin → Dictionaries only has a rescan button (pwa/src/views/AdminDicts.tsx:76). Recommends a one-step admin form plus a link on the Dictionaries page.; codex-sub: The uploader is only hard to find: the Dictionaries page has no upload action (pwa/src/views/Dictionaries.tsx:64). Recommends just a link to /proposals and treats the admin form as the larger alternative, useful only if the intended uploader is an admin.. Owner decides in Q1.
- **Uploads without admin review**: claude-sub: Offers it as a choice: every user could upload for their own use only, at the cost of per-user storage limits and a new ADR.; codex-sub: Does not offer it and lists direct publication as out of scope for its recommendation; approval controls who can search an upload (docs/adr/0008-dictionary-proposals.md:48).. Owner decides in Q1.
- **Whether to do nothing is an option**: claude-sub: Does not offer closing the task; its lightest option is making the current upload easier to find.; codex-sub: Offers "the current Propose flow is sufficient, no code change is needed" as an answer.. Owner decides in Q1.
- **Upload size limit**: claude-sub: Asks whether admins need more than 500 MB, because MAX_UPLOAD_BYTES applies to everyone (gateway/src/proposals/service.ts:260).; codex-sub: Puts higher upload limits out of scope without asking.. Owner decides in Q2.
- **How explicit the admin's approval must be**: claude-sub: One button uploads and publishes; the form stops only when the check returns warnings.; codex-sub: The admin needs to see file warnings and choose visibility before publication, with an explicit approval action.. Decided: One button, with both safeguards. The code allows it: submit returns the warnings (gateway/src/proposals/service.ts:412, 441) before the separate approve call, so nothing is published until the admin has seen any warnings and pressed "Add anyway". Visibility is chosen in the form before uploading.
- **Size of the admin form work**: claude-sub: Small: one form over existing endpoints and a one-line gateway change.; codex-sub: Larger: file selection, validation results and approval have to be connected in the admin UI.. Decided: Small to medium. Every endpoint it needs exists (gateway/src/proposals/routes.ts:75-128), so there is no new server path, but the warning, id-taken and interrupted states need their own UI and tests.
- **Button text and where it leads**: claude-sub: "Add a dictionary"; regular users go to Propose and admins to the new form.; codex-sub: "Upload a dictionary" beside the heading, in both list states, always opening /proposals.. Decided: "Upload a dictionary" beside the heading in both list states, because it is the word you used. With A1 or A3 an admin goes to the new form and everyone else to Propose; with A2 everyone goes to Propose.

### Out of scope

- Uploads that skip admin review for regular users, unless you choose that in Q1.
- Adding several dictionaries in one upload, uploading a whole folder, and drag and drop.
- Replacing or updating the files of an existing dictionary.
- Downloading a dictionary from a URL on the server. Source URLs are never fetched today.
- New file formats, and a second upload protocol.
- A higher upload limit, unless you choose it in Q2.

### Decisions

- D1 [owner_default] (Uploading dictionaries already works through "Propose" followed by admin approval. What is missing for you?): Admins upload and publish in one step on Admin → Dictionaries, and everyone gets an "Upload a dictionary" button on the Dictionaries page
- D2 [owner_default] (The upload limit is 500 MB per dictionary by default, and dictionaries with audio or pictures can be larger. Should admins get a higher limit?): Same limit for everyone; raise MAX_UPLOAD_BYTES on the server if needed
- D3 [owner_default] (In the admin upload form, who should be preselected as able to use the new dictionary?): Everyone
- D4 [owner_default] (Approach): A1: Admin form that runs the existing steps, plus the button on Dictionaries

### Left to the planner

- Sharing the file picker, size and type checks and progress line between `Proposals.tsx` and the new form instead of copying them (mechanical).
- Prefilling the title from the main file's name and the id with the existing `suggestDictId` (`pwa/src/lib/upload.ts:110`), and flagging an id already in the loaded list before the upload starts.
- Interrupted uploads: the existing "Continue the upload" on the Propose page is enough, and the error text should say so.
- How the Dictionaries page learns whether the user is an admin, and how its button opens the form.
- New strings in both `en.json` and `vi.json`. "Only the proposer" becomes "Only me" in the admin form.
- Existing button styles and the client-side router for the new button.
- Tests: the button in both list states and for both roles; the admin form (success, warnings, id taken, proposals turned off); a gateway test that approving one's own proposal leaves no unseen decision, while approving someone else's still does.
- Docs: `docs/operations.md` "Adding dictionaries", a dated addition to ADR 0008, and `CHANGELOG.md`. `AGENTS.md` is protected and its rules do not change.

## Plan

## Goal

Size: medium. Risk: low. One PWA form over existing endpoints, a link, and a one-line gateway change; no migration, endpoint or dependency.
Commit: feat(pwa): let admins upload and add a dictionary in one step

Function docs: yes. New PWA components and helpers, and changed props and approval behaviour.
App test: yes. Admins get an upload form and everyone gets an upload button.

An admin can add a dictionary from Admin → Dictionaries in one step: pick files, choose who can use it, press "Upload and add". Today they must submit a proposal to themselves and approve it on another page. Everyone gets an "Upload a dictionary" button on the Dictionaries page: regular users land on the existing Propose page, admins on the new form. Every existing check, quota and the quarantine stay in force.

## Plan changes

- I1 names the gateway rule for zero-byte files (DP11): the request schema requires a size of at least 1 and answers 400 `bad_request`.
- I5 says what each proposal status leads to after a failed approval, and what the form keeps (DP12).
- I5, R4 and T4 cover leaving after the approve request was sent (DP13).
- New in I7 and T4, found while answering DP13: closing the form always reloads the list and resets the stage. Otherwise Back during an upload would leave the upload button disabled and the list stale.

## Requirements

### R1: Upload button on the Dictionaries page

The Dictionaries page MUST show an "Upload a dictionary" link, styled as a secondary button beside the heading, whether the list is empty or filled. It SHALL open `/proposals` for a regular user and `/admin/dicts?upload=1` for an admin.

#### Scenario: Regular user with an empty list
- GIVEN a signed-in regular user with no dictionaries
- WHEN they activate "Upload a dictionary" by keyboard, mouse or touch
- THEN the Propose page with its file picker opens

#### Scenario: Regular user with a filled list
- WHEN a regular user opens Dictionaries with at least one dictionary listed
- THEN the same button is shown and opens the Propose page

#### Scenario: Admin
- WHEN an admin activates the button
- THEN Admin → Dictionaries opens with the upload form already open

### R2: Admin adds a dictionary in one step

Admin → Dictionaries MUST offer an "Upload a dictionary" button that opens a form with Files, Title shown to users, Dictionary id and Who can use it (Everyone preselected, Only me, Nobody yet). "Upload and add" SHALL upload, check and approve the files with trusted rendering off, without another page.

#### Scenario: Clean upload
- GIVEN an admin with the form open
- WHEN they pick `WordNet 3.1.mdx` and `WordNet 3.1.mdd` and press "Upload and add"
- THEN progress is shown, the form closes, a message names the dictionary, and it appears in the list with its indexing status, which refreshes until indexing ends

#### Scenario: Suggested title and id
- WHEN the admin picks `WordNet 3.1.mdx`
- THEN the title is `WordNet 3.1` and the id is `wordnet-3-1`, and a field the admin has edited is not overwritten by a later pick

#### Scenario: Refused files
- WHEN the chosen files include a type that is not accepted, or exceed the upload limit
- THEN the reason is shown and "Upload and add" is disabled

#### Scenario: Cancel
- WHEN the admin presses "Cancel" before uploading
- THEN the form closes, nothing was sent, and focus returns to "Upload a dictionary"

### R3: Warnings stop the form before publishing

When the check returns warnings, the form MUST NOT approve the upload. It SHALL list the warnings and offer "Add anyway" and "Discard the files".

#### Scenario: Add anyway
- GIVEN an upload whose check returned a script warning
- WHEN the admin presses "Add anyway"
- THEN the dictionary is added with the title, id and visibility currently in the form

#### Scenario: Discard
- GIVEN the same warning state
- WHEN the admin presses "Discard the files" and confirms
- THEN the files are deleted, nothing is added and the form closes

#### Scenario: Leaving the page
- WHEN the admin leaves while warnings are shown
- THEN the upload waits under Admin → Proposals as pending

### R4: Failures do not lose work or publish by surprise

An id already in the loaded list MUST be flagged before any upload starts. A failed approval SHALL keep the checked files and allow correction and retry while the proposal is still pending. An interrupted upload SHALL tell the admin where to continue. Leaving before the approve request is sent MUST NOT lead to a later approval.

#### Scenario: Id already listed
- WHEN the admin enters the id of a listed dictionary
- THEN "A dictionary with this id already exists." is shown and the submit button is disabled

#### Scenario: Id taken only on the server
- GIVEN the upload passed its check
- WHEN approval answers `dict_id_taken`
- THEN the form stays open with the error, and a corrected id can be added without uploading again

#### Scenario: Interrupted upload
- WHEN sending or checking fails after the proposal was created, other than with `invalid_upload`
- THEN the form shows the error, says what arrived is kept, and links to the Propose page

#### Scenario: Files refused by the check
- WHEN submit answers `invalid_upload`
- THEN the reason is shown, the form stays usable, and nothing claims the files were kept

#### Scenario: Going back during an upload
- WHEN the admin presses Back while files are being sent
- THEN the form closes, no dictionary is added later, and "Upload a dictionary" can be used again

#### Scenario: Uploads turned off
- GIVEN the server reports `maxPendingProposals` of 0
- WHEN an admin opens the form
- THEN it says uploads are turned off and offers no file picker

### R5: No approval notice for one's own upload

Approving one's own proposal MUST NOT leave an unseen decision; approving someone else's MUST still notify that person.

#### Scenario: Own upload
- WHEN an admin approves a proposal they created
- THEN `GET /app-api/me` returns an empty `proposalUpdates` for them

#### Scenario: Another user's proposal
- WHEN an admin approves a user's proposal
- THEN that user's `proposalUpdates` contains the approval

#### Scenario: Regular user cannot approve
- WHEN a regular user posts to the approve endpoint for their own pending proposal
- THEN the answer is 403 and the proposal stays pending

### R6: Both languages and the documentation cover the feature

Every new string MUST exist in English and Vietnamese, and the operations guide, ADR 0008 and changelog SHALL describe the admin upload.

#### Scenario: Vietnamese interface
- GIVEN an admin using Vietnamese
- WHEN they open the Dictionaries page and the upload form
- THEN the new button, labels and messages are in Vietnamese

## Decisions

### D5: Open state lives in the URL (`/admin/dicts?upload=1`)
Instead of: component state, or a separate `/admin/upload` page.
Because: the Dictionaries page can link straight to it, Back closes it, and a login redirect keeps it.

### D6: `AdminUpload` owns the whole sequence and reports only its stage
Instead of: a shared "upload and maybe approve" component used by both pages.
Because: the pages differ after the check. Only the file picker, file validation and progress line are common, so only those are shared.

### D7: Leaving the form aborts the upload
Instead of: letting it continue in the background, as the Propose page does.
Because: a background run would publish a dictionary after the admin had left the form.

### D8: An interrupted form links to Propose
Instead of: resuming inside the admin form.
Because: the brief settles on the existing "Continue the upload". Hiding "Upload and add" in this state avoids a second proposal that uses up the quota of three.

### D9: The title suggestion uses a small list of main extensions in the PWA
Instead of: adding main extensions to the upload-limits response.
Because: no API change is needed. A missing entry only leaves the suggestion empty; the server still decides what is accepted.

## Interfaces

### I1: New `pwa/src/lib/upload.ts:checkFiles`
Signature: `export function checkFiles(files: readonly File[], limits: UploadLimits | null): { total: number; refused: string[]; tooLarge: boolean }`
Inputs: `files`, the picked files; `limits`, the answer of `getUploadLimits`, or null while it loads.
Returns: `total`, the sum of the sizes in bytes; `refused`, the names whose ending is not in `limits.extensions`; `tooLarge`, whether `total` is greater than `limits.maxUploadBytes`.
Behaviour: the accepted extensions come only from `limits.extensions`, which the gateway sends, and are compared case-insensitively. `refused` keeps the picked order and spelling and has one entry per refused file, so a name can repeat. An empty selection gives `{ total: 0, refused: [], tooLarge: false }`; callers disable submit for it themselves. With null limits, `refused` is empty and `tooLarge` is false. Zero-byte files, duplicate names and more than 50 files are not reported here. The gateway's `CreateProposalRequest` schema requires each `size` to be at least 1, names to be unique ignoring case, and at most 50 files. `POST /app-api/proposals` answers 400 `bad_request` otherwise, creates nothing, and the page shows the generic error text.
Errors: none.
Side effects: none.
Example: `checkFiles([new File(["x"], "a.exe")], limits).refused` is `["a.exe"]`

### I2: New `pwa/src/lib/upload.ts:titleFromFiles`
Signature: `export function titleFromFiles(files: readonly { name: string }[]): string`
Inputs: `files`, the picked files in picker order.
Returns: a file name without its extension, or `""` when no main file or zip is picked.
Behaviour: uses the first file ending in `.dsl.dz`, `.mdx`, `.dsl`, `.ifo`, `.slob`, `.bgl` or `.zim`. Only when there is none does it use the first `.zip`, wherever the zip stands in the list. Endings match case-insensitively, with `.dsl.dz` as one ending. Only that ending is cut off; the rest keeps its case, spaces and dots.
Errors: none.
Side effects: none.
Example: `titleFromFiles([{ name: "a.zip" }, { name: "WordNet 3.1.MDX" }])` is `"WordNet 3.1"`

### I3: New `pwa/src/views/DictFiles.tsx:DictFiles`
Signature: `export function DictFiles(props: { limits: UploadLimits | null; files: File[]; onFiles: (files: File[]) => void; disabled?: boolean })`
Inputs: the limits, the current selection, a change callback, and whether the picker is disabled (default false).
Returns: the labelled file input with id `f-files`, the size hint once limits are loaded, the selected names with their total size, and an error notice each for refused types and for the size.
Behaviour: each change calls `onFiles` with the whole new selection, which replaces the old one; an emptied picker gives `[]`. The parent owns `files`, and the names and notices are drawn from that prop. The native input value is never cleared by the component. `disabled` affects only the input; names, size and notices stay visible.
Errors: none; problems are rendered as notices from `checkFiles`.
Side effects: none.

### I4: New `pwa/src/views/DictFiles.tsx:ProgressLine`
Signature: `export function ProgressLine({ p }: { p: UploadProgress | "checking" | null })`
Inputs: `p`, upload progress, `"checking"`, or null when idle.
Returns: null when idle; otherwise one paragraph with `role="status"`.
Behaviour: for progress it holds a `<progress>` with `max` = `p.total` and `value` = `p.sent` (bytes stored on the server), then the `proposals.uploading` text with the file name ("…" when empty) and both sizes. For `"checking"` it holds only the `proposals.checking` text, without a bar. Moved from `Proposals.tsx` with the same markup.
Errors: none.
Side effects: none.

### I5: New `pwa/src/views/AdminUpload.tsx:AdminUpload`
Signature: `export function AdminUpload(props: { dicts: readonly AdminDict[]; onStage: (stage: UploadStage) => void; onAdded: (title: string) => void; onClose: () => void })`
Inputs: `dicts`, listed dictionaries for the id check; `onStage`, called on mount and on each stage change; `onAdded`, called once after approval with the title; `onClose`, called after Cancel or a successful discard.
Returns: the upload card.
Behaviour: creates, uploads and submits a proposal, then approves it with trusted rendering off when there are no warnings. With warnings it stays in `review` until "Add anyway" or "Discard the files".
Leaving before approval is sent: unmounting aborts the current upload request. The abort signal is checked after every awaited step and directly before approval, so a create, last chunk or check that finishes after unmount is not followed by an approve request, a callback or a state change.
Leaving after approval is sent: the request is not cancelled and may still take effect. Its late answer, success or failure, is ignored: no `onAdded`, `onClose` or `onStage` call, no state change and no `getProposal` request. No message tells the admin the outcome. They find it on return: an approved dictionary is listed under Admin → Dictionaries with its indexing status, and one that was not approved still waits under Admin → Proposals.
Errors: every failure is shown in the card and never thrown to the parent. What follows depends on the step:
- Loading the limits fails: stage `form`, submit disabled.
- Creating the proposal fails: stage `form` with the input kept; nothing is said about kept files.
- `invalid_upload` from the check: stage `form` with the input kept; the server has deleted the files, so there is no kept-files text or link.
- Any other upload or check error after creation: stage `form` in its interrupted state, with the kept-files text, a link to `/proposals` and "Cancel", but no fields or submit button. The proposal stays on the server.
- Approval fails or its answer is lost: calls `getProposal` and follows the status. `approved`, also when another admin approved it, counts as success and calls `onAdded`. `pending`, or a failed read, gives `review` with the approval error; the checked files on the server, title, id and scope stay, and the admin can retry or discard.
- Approval fails and the status is `rejected` or `withdrawn` (changed elsewhere): the server has deleted the files and that proposal cannot be recovered. The form returns to stage `form` with the error, without the kept-files text. The files selected in the browser, title, id and scope are kept, and "Upload and add" uploads them again as a new proposal. `uploading` cannot follow a successful check; if it is ever answered, it is treated the same way.
- Discarding fails: stays in `review` with the error.
Side effects: calls the limits, proposal and approval endpoints. An open proposal left behind counts towards the quotas.

### I6: New `pwa/src/views/AdminUpload.tsx:UploadStage`
Signature: `export type UploadStage = "form" | "working" | "review"`
Inputs: none.
Returns: a type.
Behaviour: `form` includes the interrupted and turned-off states. `working` lasts from "Upload and add" until the sequence succeeds, fails or needs a decision. `review` means checked files wait for a decision, including while that decision is being sent.
Errors: none.
Side effects: none.

### I7: Changed `pwa/src/views/AdminDicts.tsx:AdminDicts`
Now: takes no props and shows the rescan button and the list.
Becomes: also shows the upload button, and the upload card when `uploadOpen` is true.
Callers: only `pwa/src/App.tsx`, for `/admin/dicts` when the user is an admin; a repository search finds no other.
Signature: `export function AdminDicts({ uploadOpen }: { uploadOpen: boolean })`
Inputs: `uploadOpen`, true when the URL has `upload=1`.
Returns: the admin dictionaries page.
Behaviour: the upload button navigates to `/admin/dicts?upload=1`. Cancel, discard and a successful approval replace the URL with `/admin/dicts` and focus the upload button; success also shows a `role="status"` notice naming the title. Whenever `uploadOpen` turns false, browser Back included, the list is loaded once more and the stage counts as `form` again, so the upload button is usable. The list then refreshes every 2 seconds while indexing runs, as today. If the form was left after approval was sent and the server finishes after that reload, the dictionary appears at the next load.
Errors: load and change errors are shown as notices; a failed reload after success keeps the success notice.
Side effects: admin dictionary requests and client-side navigation.

### I8: Changed `pwa/src/views/Dictionaries.tsx:Dictionaries`
Now: takes only `onSeen` and has no upload action.
Becomes: also takes `uploadPath` and shows the upload link beside the heading.
Callers: only `pwa/src/App.tsx`, for `/dictionaries` when the user is loaded.
Signature: `export function Dictionaries({ onSeen, uploadPath }: { onSeen: () => void; uploadPath: string })`
Inputs: `onSeen`, called once new dictionaries are acknowledged; `uploadPath`, an in-app path. `App` always passes `/admin/dicts?upload=1` for an admin and `/proposals` for anyone else.
Returns: the user's dictionaries page.
Behaviour: the link is an `<a>` whose `href` is `uploadPath`. Its click handler prevents the page load and calls `navigate(uploadPath)`, like the other in-app links. It is present while loading, after a load error, and with an empty or filled list. `uploadPath` is not validated; an empty or malformed value is a caller error.
Errors: load and save errors are shown as notices.
Side effects: as today, plus client-side navigation.

### I9: Changed `gateway/src/proposals/service.ts:approve`
Now: every approval is stored as an unseen decision for the proposer.
Becomes: the decision is stored as seen when the approving admin is the proposer.
Callers: only the approve route in `gateway/src/proposals/routes.ts`.
Signature: `async approve(adminId: string, id: string, req: { dictId: string; scope: ApprovalScope; trustedRender: boolean; title?: string | undefined; note?: string | undefined }): Promise<AdminProposal>`
Inputs: `adminId`, the approving user's id; the proposal id; the approval choices. The route takes `adminId` from the session, never from the request, and `/app-api/admin/*` requires an admin. The method does not check the role itself.
Returns: the approved proposal.
Behaviour: creates the hidden dictionary, moves the files and starts indexing; `scope` applies after indexing succeeds. `decisionSeen` controls only whether the approval appears in the proposer's `proposalUpdates`, which feeds the banner. It is true for one's own proposal and false for another person's or when the proposer's account is gone. It does not change the status, audit entry, visibility or the "My proposals" list. `reject` still always stores an unseen decision.
Errors: `ProposalError` `not_found`, `not_pending`, `no_proposer`, `needs_main_file`, `dict_id_taken`, `files_missing` or `busy`.
Side effects: database rows, a file move, an audit entry and background indexing.

## Files to change

- `gateway/src/proposals/service.ts`: in `approve`, set `decisionSeen` to whether `p.userId` equals `adminId`.
- `gateway/src/proposals/routes.test.ts`: own approval, and 403 for a regular user.
- `pwa/src/lib/upload.ts`: add `checkFiles` and `titleFromFiles`.
- `pwa/src/lib/upload.test.ts`: tests for both helpers.
- `pwa/src/views/DictFiles.tsx`: new; shared file picker and progress line.
- `pwa/src/views/Proposals.tsx`: use the shared pieces; no visible change.
- `pwa/src/views/Proposals.test.tsx`: cover the picker's refused-type and size notices.
- `pwa/src/views/AdminUpload.tsx`: new; the admin form.
- `pwa/src/views/AdminUpload.test.tsx`: new; form scenarios, mounted through `App`.
- `pwa/src/views/AdminDicts.tsx`: upload button, form and success message.
- `pwa/src/views/Dictionaries.tsx`: heading row with the upload link.
- `pwa/src/views/PerUser.test.tsx`: the link in both list states and for both roles.
- `pwa/src/App.tsx`: pass `uploadOpen` and `uploadPath`.
- `pwa/src/styles.css`: heading row, upload card, two-column fields, `a.btn` without underline.
- `pwa/src/i18n/en.json`: new strings.
- `pwa/src/i18n/vi.json`: the same keys in Vietnamese.
- `docs/operations.md`: "Adding dictionaries" gains the admin upload.
- `docs/adr/0008-dictionary-proposals.md`: dated addition.
- `docs/contributor-reference.md`: one sentence in the dictionary proposals bullet of section 1.
- `CHANGELOG.md`: entry under Unreleased → Added.
- Reuse: `pwa/src/api/app.ts` `getUploadLimits`, `createProposal`, `submitProposal`, `approveProposal`, `getProposal`, `withdrawProposal`.
- Reuse: `pwa/src/lib/upload.ts` `uploadFiles` (takes an abort signal), `suggestDictId`, `formatBytes`.
- Reuse: `pwa/src/views/Field.tsx` `Field` and `Notice`; `pwa/src/lib/errors.ts` `errorMessage`.
- Reuse: `pwa/src/test/backend.ts` `stubBackend` for component tests.
- Do not change: `gateway/src/proposals/routes.ts` (every endpoint needed exists).
- Do not change: `gateway/src/config.ts` (D2 keeps one limit for everyone).
- Do not change: `AGENTS.md` (protected; its rules stay the same).

## Tasks

### T1: Mark one's own approval as seen

Add gateway tests first. An admin proposes and approves their own dictionary and has no `proposalUpdates`. A regular user's approve call on their own pending proposal gets 403 and the proposal stays pending. Keep the existing assertion that another user is notified. Then change `decisionSeen` in `approve`; leave `reject` alone.

Verify: `npm test -w @pxdict/gateway -- src/proposals/routes.test.ts` passes.
Requirements: R5
Interfaces: I9

### T2: Share the file picker, validation and progress line

Add `checkFiles` and `titleFromFiles` with unit tests, including an empty selection, a zero-byte file, null limits, `.DSL.DZ`, a zip listed before a main file, a zip alone, and no main file. Note in a comment that the extension list follows `gateway/src/proposals/formats.ts` and only affects a suggestion. Move the picker markup and `ProgressLine` from `Proposals.tsx` into `DictFiles.tsx` and use them there. The Propose page must look and behave as before.

Verify: `npm test -w @pxdict/pwa -- src/lib/upload.test.ts src/views/Proposals.test.tsx` passes.
Requirements: R2
Interfaces: I1, I2, I3, I4

### T3: Add the strings in both languages

Add these keys to both catalogues:

| Key | en | vi |
|---|---|---|
| `dicts.upload` | Upload a dictionary | Tải từ điển lên |
| `admin.upload.submit` | Upload and add | Tải lên và thêm |
| `admin.upload.hiddenHint` | It stays hidden until indexing has finished. | Từ điển được ẩn cho đến khi lập chỉ mục xong. |
| `admin.upload.onlyMe` | Only me | Chỉ mình tôi |
| `admin.upload.warned` | The files are uploaded but not added yet. Read the warnings first. | Các tệp đã tải lên nhưng chưa được thêm. Hãy đọc cảnh báo trước. |
| `admin.upload.notAdded` | The files are uploaded but not added yet. | Các tệp đã tải lên nhưng chưa được thêm. |
| `admin.upload.addAnyway` | Add anyway | Vẫn thêm |
| `admin.upload.add` | Add the dictionary | Thêm từ điển |
| `admin.upload.discard` | Discard the files | Bỏ các tệp |
| `admin.upload.discardConfirm` | Discard “{title}”? Its uploaded files are deleted. | Bỏ “{title}”? Các tệp đã tải lên sẽ bị xoá. |
| `admin.upload.leaveHint` | If you leave this page, the upload waits under Admin → Proposals. | Nếu bạn rời trang này, bản tải lên sẽ chờ ở Quản trị → Đề xuất. |
| `admin.upload.interrupted` | What arrived is kept for 24 hours. Continue the upload on the Propose page, then approve it under Admin → Proposals. | Phần đã tải được giữ trong 24 giờ. Hãy tiếp tục tải ở trang Đề xuất, rồi duyệt ở Quản trị → Đề xuất. |
| `admin.upload.continue` | Open the Propose page | Mở trang Đề xuất |
| `admin.upload.added` | “{title}” was uploaded. It can be used once indexing has finished. | Đã tải lên “{title}”. Có thể dùng sau khi lập chỉ mục xong. |
| `admin.upload.off` | Uploads are turned off on this server (MAX_PENDING_PROPOSALS_PER_USER is 0). | Máy chủ này đã tắt tải lên (MAX_PENDING_PROPOSALS_PER_USER bằng 0). |

Reuse existing keys for the field labels, the three-way scope's other two options, warnings, progress, Cancel and the taken id.

Verify: `npm test -w @pxdict/pwa -- src/i18n/i18n.test.ts` passes.
Requirements: R6

### T4: Build the admin form and open it from Admin → Dictionaries

Write the tests in `AdminUpload.test.tsx` with the code, covering every R2, R3 and R4 scenario.

- **Layout:** follow mockups M1 and M2. In the review stage the upload button is hidden and the rescan button sits below the card; otherwise both buttons sit in a row above it. The upload button has `aria-expanded` and is disabled while working.
- **Opening and closing:** opening navigates to `/admin/dicts?upload=1`. Cancel, discard and success return to `/admin/dicts` with `replace` and focus the upload button. Any close, including browser Back, reloads the list once and resets the stage to `form`.
- **Sequence:** create, `uploadFiles` with the abort signal, submit, then approve with `trustedRender: false` and the chosen title, id and scope. Check the signal after each await, including the approval, and always before approving.
- **While working:** disable the inputs and "Cancel".
- **Review stage:** show the picked files with their total, the warnings if any, and editable title, id and scope. The primary button reads "Add anyway" with warnings and "Add the dictionary" without. Move focus to the card heading when this stage starts.
- **Creation failed:** return to the form with the error and the input kept.
- **Failed approval:** call `getProposal`. If it is already `approved`, treat it as success. If it is still `pending`, or cannot be read, stay in review with the error. For any other status return to the form with the error, keep the selected files, title, id and scope, and forget the old proposal so that a retry creates a new one.
- **Interrupted:** show the error, the kept-files text, the link to `/proposals` and "Cancel"; hide the fields and "Upload and add".
- **Discard:** confirm, then `withdrawProposal`; on failure stay in review with the error.

Tests must simulate an interruption with a non-retryable answer (such as 413), because network errors retry for about 30 seconds. Test leaving while the last chunk, the check and the approval are pending, and resolve each request afterwards. Test a failed approval whose proposal is now `rejected`.

Verify: `npm test -w @pxdict/pwa -- src/views/AdminUpload.test.tsx src/views/Admin.test.tsx` passes.
Requirements: R2, R3, R4
Interfaces: I5, I6, I7

### T5: Add the button to the Dictionaries page

Show the link beside the heading as in mockups M3 and M4, wrapping below the heading when it does not fit. Use an `<a href>` with `navigate`, like the other in-app links. `App` picks the path from the user's role. Test the target for both roles and both list states.

Verify: `npm test -w @pxdict/pwa -- src/views/PerUser.test.tsx` passes.
Requirements: R1
Interfaces: I8

### T6: Update the docs and changelog, then run every check

In `docs/operations.md`, list the admin upload as a way to add dictionaries, with its limit (`MAX_UPLOAD_BYTES`, the same for everyone) and what happens to a held or interrupted upload; correct the count of ways. In ADR 0008, add a section dated 2027-01-01: an admin's upload runs the same steps, stops on warnings, is audited as `proposal.approve`, and gives no notice to its own proposer. Add the sentence to `docs/contributor-reference.md` and the changelog entry.

Verify: `npm run typecheck && npm run lint && npm test && npm run build` passes.
Requirements: R6

## Review focus

- The admin navigates away during the last chunk or during the check: no approve request is sent afterwards (T4).
- The approve response is lost but the server approved: the form reports success instead of a dead-end error (T4).
- A refused zip (`invalid_upload`) must not show the "what arrived is kept" text, because its files are deleted (T4).
- Picking other files after editing only the id: the title updates and the edited id stays (T4).
- Moving the picker out of `Proposals.tsx` must keep resume, withdraw and the submit button's disabled rules unchanged (T2).

## Risks

- A dictionary added this way can reach every user without a second look when the check finds no warnings. This is what D1 and D3 ask for; it stays hidden until indexing succeeds and trusted rendering stays off.
- Files of a held or interrupted upload count towards the existing quotas until they are added, discarded or cleaned up.

## Out of scope

- Uploads that skip review for regular users, and a higher limit for admins.
- Several dictionaries at once, folders, and drag and drop.
- Replacing the files of an existing dictionary.
- A separate "uploaded" badge or audit action; the dictionary keeps the "proposal" badge.

## Uncertainties

- Assumption: leaving the form during an upload stops it; what arrived is kept for 24 hours and can be continued on the Propose page.
- Assumption: leaving after the approve request was sent may still add the dictionary; no message follows, and the outcome is visible in the dictionary list or under Admin → Proposals.
- Assumption: an interrupted upload is continued on the Propose page and then approved under Admin → Proposals, as the brief settles.
- Assumption: "Discard the files" asks for confirmation, like withdrawing a proposal today; the mockup does not show this step.
- Assumption: states without a mockup (interrupted, taken id, uploads turned off, failed approval) use the existing notice styles.
- Assumption: warning texts come from the server in English in both languages, as on the review page today.
- Assumption: a zero-byte file gets the generic error text, as on the Propose page today; no specific message is added.

## Agents

| role | profile(s) | model | effort | source | reason |
|---|---|---|---|---|---|
| app_tester | claude-sub | fast | low | default/default |  |
| consistency_checker | claude-sub > codex-sub | fast | low | default/default |  |
| doc_reviewer | claude-sub > codex-sub | fast | low | default/default |  |
| implementer | codex-sub > claude-sub | standard | medium | planner/planner | The form has several async failure, abort and retry states that need careful tests, beyond a routine change. |
| planner | claude-sub > codex-sub | strong | medium | default/default |  |
| reviewer | claude-sub > codex-sub | strong | medium | planner/planner | The reviewer must trace races between leaving, checking and approving, since approval publishes to all users. |
| shaper | claude-sub > codex-sub | strong | high | default/default |  |

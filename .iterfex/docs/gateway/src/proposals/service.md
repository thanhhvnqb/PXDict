# Function docs: `gateway/src/proposals/service.ts`

<!-- Managed by iterfex. Do not edit directly in implementation tasks. -->

## `approve`

- **Source:** `gateway/src/proposals/service.ts`
- **Signature:** `async approve(adminId: string, id: string, req: { dictId: string; scope: ApprovalScope; trustedRender: boolean; title?: string | undefined; note?: string | undefined }): Promise<AdminProposal>`
- **Inputs:** `adminId`, the approving user's id; the proposal id; the approval choices. The route takes `adminId` from the session, never from the request, and `/app-api/admin/*` requires an admin. The method does not check the role itself.
- **Returns:** the approved proposal.
- **Behaviour:** creates the hidden dictionary, moves the files and starts indexing; `scope` applies after indexing succeeds. `decisionSeen` controls only whether the approval appears in the proposer's `proposalUpdates`, which feeds the banner. It is true for one's own proposal and false for another person's or when the proposer's account is gone. It does not change the status, audit entry, visibility or the "My proposals" list. `reject` still always stores an unseen decision.
- **Errors:** `ProposalError` `not_found`, `not_pending`, `no_proposer`, `needs_main_file`, `dict_id_taken`, `files_missing` or `busy`.
- **Side effects:** database rows, a file move, an audit entry and background indexing.

# Function docs: `pwa/src/views/AdminDicts.tsx`

<!-- Managed by iterfex. Do not edit directly in implementation tasks. -->

## `AdminDicts`

- **Source:** `pwa/src/views/AdminDicts.tsx`
- **Signature:** `export function AdminDicts({ uploadOpen }: { uploadOpen: boolean })`
- **Inputs:** `uploadOpen`, true when the URL has `upload=1`.
- **Returns:** the admin dictionaries page.
- **Behaviour:** the upload button navigates to `/admin/dicts?upload=1`. Cancel, discard and a successful approval replace the URL with `/admin/dicts` and focus the upload button; success also shows a `role="status"` notice naming the title. Whenever `uploadOpen` turns false, browser Back included, the list is loaded once more and the stage counts as `form` again, so the upload button is usable. The list then refreshes every 2 seconds while indexing runs, as today. If the form was left after approval was sent and the server finishes after that reload, the dictionary appears at the next load.
- **Errors:** load and change errors are shown as notices; a failed reload after success keeps the success notice.
- **Side effects:** admin dictionary requests and client-side navigation.

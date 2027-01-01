# Function docs: `pwa/src/views/Dictionaries.tsx`

<!-- Managed by iterfex. Do not edit directly in implementation tasks. -->

## `Dictionaries`

- **Source:** `pwa/src/views/Dictionaries.tsx`
- **Signature:** `export function Dictionaries({ onSeen, uploadPath }: { onSeen: () => void; uploadPath: string })`
- **Inputs:** `onSeen`, called once new dictionaries are acknowledged; `uploadPath`, an in-app path. `App` always passes `/admin/dicts?upload=1` for an admin and `/proposals` for anyone else.
- **Returns:** the user's dictionaries page.
- **Behaviour:** the link is an `<a>` whose `href` is `uploadPath`. Its click handler prevents the page load and calls `navigate(uploadPath)`, like the other in-app links. It is present while loading, after a load error, and with an empty or filled list. `uploadPath` is not validated; an empty or malformed value is a caller error.
- **Errors:** load and save errors are shown as notices.
- **Side effects:** as today, plus client-side navigation.

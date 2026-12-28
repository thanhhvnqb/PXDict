# Task t32pvxv: fix(pwa): name the word in saved-word button labels

- Task: `t32pvxv`
- Base: `main` @ `0ae85dccba0d56834a61f5d33b3809183337476b`
- Created: 2026-12-28T04:36:37.097Z

## Plan

## Goal

Size: small. Risk: low. Two `aria-label`s in one view, six strings per locale, and tests.
Commit: fix(pwa): name the word in saved-word button labels

Function docs: no. The exported `Favorites` component keeps its signature; only its markup and private code change.
App test: no. The owner decided this task runs without an app test (approve with `--app-test no`).

In the Saved words list, every entry's note button and Remove button sound the same to a screen reader. After this change each one names its headword. It also names the dictionary when the same word is saved more than once. Visible text does not change.

## Requirements

### R1: Labels name the headword

When an entry's headword occurs once in the full saved list, its buttons SHALL have the `aria-label` below for the current state and language, and their visible text MUST stay as it is today.

| Button | en | vi |
| --- | --- | --- |
| No note | `Add a note to “{word}”` | `Thêm ghi chú cho “{word}”` |
| Has a note | `Edit note for “{word}”` | `Sửa ghi chú cho “{word}”` |
| Remove | `Remove “{word}” from saved words` | `Bỏ lưu “{word}”` |

#### Scenario: Single word without a note
- GIVEN the only saved entry is `cat` from Alpha, without a note
- WHEN the list is shown in English
- THEN the labels are `Add a note to “cat”` and `Remove “cat” from saved words`
- THEN the visible texts are `Add a note` and `Remove`

#### Scenario: A note is added
- GIVEN the same entry
- WHEN the user saves a note on it
- THEN the note button reads `Edit note` and its label is `Edit note for “cat”`

### R2: Repeated headwords also name the dictionary

When a headword, ignoring case, occurs more than once in the user's full saved list, the labels of each such entry SHALL also contain the dictionary text shown on its row, using these strings:

| Button | en | vi |
| --- | --- | --- |
| No note | `Add a note to “{word}” ({dict})` | `Thêm ghi chú cho “{word}” ({dict})` |
| Has a note | `Edit note for “{word}” ({dict})` | `Sửa ghi chú cho “{word}” ({dict})` |
| Remove | `Remove “{word}” from saved words ({dict})` | `Bỏ lưu “{word}” ({dict})` |

#### Scenario: Same word from two dictionaries
- GIVEN `Cat` from Alpha, `cat` from Beta and `dog` from Alpha are saved
- WHEN the list is shown
- THEN the Remove labels are `Remove “Cat” from saved words (Alpha)`, `Remove “cat” from saved words (Beta)` and `Remove “dog” from saved words`
- THEN the note labels of `Cat` and `cat` name Alpha and Beta, and that of `dog` names no dictionary

#### Scenario: Missing dictionary title
- GIVEN `cat` is saved from Alpha and from a dictionary whose `dictTitle` is null
- WHEN the list is shown
- THEN the second entry's labels end with `(Dictionary unavailable)`

#### Scenario: Filter hides the other duplicate
- GIVEN `cat` is saved from Alpha with the note `pet` and from Beta without a note
- WHEN the user filters by `pet`
- THEN only the Alpha entry is shown and its labels still name Alpha

#### Scenario: A duplicate is removed
- GIVEN `cat` is saved from Alpha and Beta
- WHEN the user removes the Beta entry and the request succeeds
- THEN the remaining entry's labels are `Add a note to “cat”` and `Remove “cat” from saved words`

### R3: Labels contain the visible text

In every language, each label MUST contain the button's visible text as one unbroken substring (WCAG 2.5.3).

#### Scenario: Vietnamese interface
- GIVEN the interface is Vietnamese and the saved list holds a single word without a note, a single word with a note, and one word from two dictionaries
- WHEN the list is shown
- THEN the labels match the Vietnamese strings in R1 and R2
- THEN each label contains its button's visible text (`Thêm ghi chú`, `Sửa ghi chú` or `Bỏ lưu`)

## Decisions

### D1: Separate strings with and without the dictionary
Instead of: appending ` ({dict})` to the short label in code.
Because: whole sentences keep word order with the translator, and the brief asks for `({dict})` variants.

### D2: Count headwords from the unfiltered `list` on each render
Instead of: counting `shown`, or storing the counts in state.
Because: the brief defines duplicates over the full list, and a derived count stays correct after a removal.

### D3: New test file that renders `<Favorites />` directly
Instead of: more cases in `PerUser.test.tsx` through `<App />`.
Because: these cases need no sign-in or routing, and that file covers several views.

## Files to change

- `pwa/src/i18n/en.json`: add `favorites.addNoteTo`, `favorites.addNoteToIn`, `favorites.editNoteFor`, `favorites.editNoteForIn`, `favorites.removeWord` and `favorites.removeWordIn` beside the other `favorites.*` keys. The `In` keys are the `({dict})` variants.
- `pwa/src/i18n/vi.json`: add the same six keys in the same place.
- `pwa/src/views/Favorites.tsx`: count headwords, tell `FavoriteItem` whether its headword repeats, and set the two `aria-label`s.
- `pwa/src/views/Favorites.test.tsx`: new tests for R1 to R3.
- `CHANGELOG.md`: one entry under Unreleased, `### Fixed`.
- Reuse: `pwa/src/test/backend.ts` `stubBackend` for the stubbed gateway.
- Reuse: `pwa/src/views/PerUser.test.tsx` its mount, cleanup and note-editing steps as the pattern.
- Do not change: `pwa/src/views/Results.tsx` (the star button correctly uses `favorites.save` and `favorites.unsave`).

## Tasks

### T1: Add the labels with their tests

1. Write `Favorites.test.tsx` with one test per scenario. Stub `GET /app-api/me/favorites`, `GET /app-api/me/dicts`, and the `POST` and `DELETE` favorites routes where used. In `afterEach`, unmount, call `vi.unstubAllGlobals()`, clear the document body, and reset with `setLocale(sourceLocale)`. Use `setLocale("vi")` before mounting for the Vietnamese test.
2. Add the six keys to both catalogs with the exact text from R1 and R2, including the curly quotes.
3. In `Favorites`, build a count per `headword.toLowerCase()` from `list`, and pass a boolean prop to `FavoriteItem`.
4. In `FavoriteItem`, compute `f.dictTitle ?? t("favorites.unavailable")` once and use it for both the row text and the labels. Set `aria-label` on the note and Remove buttons. Leave the open note form as it is.

Verify: `npm test -w @pxdict/pwa` passes, including the existing catalog key and placeholder test; `npm run typecheck && npm run lint` passes.
Requirements: R1, R2, R3

### T2: Add the changelog entry

Under Unreleased, `### Fixed`, state that the note and Remove buttons in Saved words now name their word to screen readers, and the dictionary when the word is saved more than once.

Verify: `git diff CHANGELOG.md` shows one added item under the Unreleased `### Fixed` heading.
Requirements: R1, R2

## Review focus

- `Cat` and `cat` count as the same headword, but each label keeps its own spelling (T1).
- Filtering down to one of two duplicates must not drop the dictionary from its label (T1).
- The Vietnamese Remove label must keep `Bỏ lưu` unbroken, unlike `favorites.unsave` (T1).
- The Vietnamese test must not leave the locale set for later tests (T1).

## Risks

- Two entries can still share a label when both the headword and the shown dictionary text match, such as two unavailable dictionaries. The rows look identical on screen too, and the brief sets this wording.

## Out of scope

- The open note form's controls.
- Keyboard focus after saving a note or removing an entry.

## Uncertainties

- Assumption: "ignoring case" means comparing with `toLowerCase()`, as the list's filter already does. `Cat` and `cat` from the same dictionary therefore also count as repeated.
- Assumption: the English Remove variant puts `({dict})` at the end, since the brief does not fix its position.

## Agents

| role | profile(s) | model | effort | source | reason |
|---|---|---|---|---|---|
| app_tester | claude-sub | fast | low | default/default |  |
| consistency_checker | claude-sub > codex-sub | fast | low | default/default |  |
| doc_reviewer | claude-sub > codex-sub | fast | low | default/default |  |
| implementer | codex-sub > claude-sub | fast | low | planner/planner | One view, fixed strings and spelled-out test scenarios; the default tier is enough. |
| planner | claude-sub > codex-sub | strong | medium | default/default |  |
| reviewer | claude-sub > codex-sub | standard | medium | planner/planner | Small, low-risk UI change with exact expected labels; still stronger than the implementer. |

# Letters and circulars, version one

Head teachers want to write and print circulars and letters on the school letterhead from inside the app.

## What version one does

- New screen: **Letters** (`/dashboard/letters`).
- Pick a template, edit the text, preview, then **Print / Save as PDF** on A4.
- Letterhead either drawn by the app, or a blank top margin for pre-printed paper.
- Full page, or two copies per A4 for short circulars.
- The head issues a letter: it gets a reference number and can no longer change.
- Saved letters can be opened, reprinted or copied for next term.

Not in version one: per-pupil merge, reply slips, SMS / WhatsApp / parent portal sending, rich text editor, uploading Word files, offline saving.

## What already exists

| Need | Already there |
|---|---|
| Name, logo, colour, phone, email, motto, address | columns on `schools` |
| Printing | `src/lib/print-window.ts` |
| Safe brand colour on paper | `src/lib/report-brand.ts` |
| Head teacher signature image | `schools.signature_headteacher_url`, uploaded in Settings |
| Per-school settings, admin-only writes | `school_settings` |

Gap: motto and address are only asked for at onboarding. Settings cannot edit them, so the letterhead setup has to.

Do not reuse the `notices` table. Notices are feed posts that any staff member can rewrite. An issued letter must not change.

## Who can do what

| Action | Head teacher / school admin | Secretary, Dean of Studies | Others, parents, pupils |
|---|---|---|---|
| Set up the letterhead | yes | no | no |
| Write and edit drafts, print drafts (marked DRAFT) | yes | yes | no |
| Issue (number, lock, signature) | yes | no | no |
| Reprint and copy issued letters | yes | yes | no |

Check extra roles in `user_roles` as well as `users.role`. Do not widen an existing role to grant this.

## Data

New migration `supabase/migrations/<date>_school_letters.sql`, and the same in `supabase/schema.sql`.

`school_letters`: `id`, `school_id`, `template_key`, `title`, `recipient`, `body` (text), `layout` (`full` or `two_up`), `status` (`draft` or `issued`), `reference_no`, `issued_at`, `issued_by`, `snapshot` (jsonb: letterhead, signatory and date as printed), `created_by`, `created_at`, `updated_at`.

- RLS: school-scoped with `my_school_id()`, limited to the roles above. Never readable by parents or pupils.
- Drafts can be updated and deleted. Issued rows cannot, enforced by policy and not only by the screen.
- `issue_school_letter(letter_id)`: `SECURITY DEFINER` function that checks the caller, takes the next number for that school and year under a lock, writes the snapshot and sets `issued`. Numbers look like `SCH001/2027/004`.
- Unique index on (`school_id`, `reference_no`).

Letterhead settings go in `school_settings` under `letterhead_v1`: mode (`app` or `preprinted`), top margin in mm, show motto, extra line (P.O. Box, registration number).

## Writing and rendering

No new dependency. The body is plain text with a few marks, turned into HTML by our own code:

- blank line: new paragraph
- `- item`: bullet list
- `**words**`: bold
- `| a | b |`: table row (for requirements and fees)

Every piece of text is HTML-escaped before the marks are applied, so typed or pasted HTML prints as text. Toolbar buttons insert the marks, so nobody has to learn them.

Templates are a static list in code: end of term, visitation day, parents' meeting, fees reminder, trip consent, discipline summons, recommendation, staff memo, blank. Blanks such as `[opening date]` are highlighted on screen, and issuing is blocked while any remain.

## Files

| File | Purpose |
|---|---|
| `src/lib/letters/markup.ts` | text to safe HTML |
| `src/lib/letters/render.ts` | letterhead, body, signature block, A4 and two-up CSS |
| `src/lib/letters/templates.ts` | starting templates |
| `src/app/dashboard/letters/page.tsx` | list, editor, preview |
| `src/components/letters/LetterheadSetup.tsx` | letterhead settings |
| `src/lib/navigation.ts`, `src/lib/modules/catalog.ts` | menu entry under Communications |

## Build order

1. **Print only.** Renderer, templates, letterhead from existing school details, signature image, editor, print. No database change. This can go to a head for feedback.
2. **Letterhead setup.** Pre-printed mode, motto, address, extra line, two-up.
3. **Save and issue.** Migration, drafts, issue function, reference numbers, copy.

## Tests

- Markup: HTML and script input is escaped; lists, bold and tables render.
- Render: both letterhead modes; draft watermark; two-up has two copies; a long letter falls back to full page.
- Database: a secretary cannot issue; an issued letter cannot be edited or deleted; another school and a parent see nothing; two issues at once get different numbers.
- Real A4 PDF of each mode, checked by eye. Then one print on a school printer with their pre-printed paper to set the margin.

## Decision: the signature

Version one prints the head teacher's signature image (`schools.signature_headteacher_url`).

- Offered only when the head teacher or a school admin is printing, behind a tick box. Anyone else, or a school with no signature uploaded, gets a blank line.
- Once letters can be issued (step 3), an issued letter carries the signature the head applied.

Known limit: the image sits in the `school-logos` bucket, which anyone with the link can read. Only school admins can replace it, but someone who has the address could copy it. The tick box controls what the app prints, not copies of the image. Moving signatures to a private bucket is separate work that also touches report cards.

## To ask the head teachers

- Do you print on pre-printed letterhead? How deep is the printed top?
- Please share your last three circulars.
- Who types them now, and who signs?
- Are two-per-page circulars used?

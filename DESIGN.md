# Nestmark interface

**Visual thesis**  A quiet field guide for revisiting saved posts. One woodcut, a bookish serif and a paper surface give the library its identity.

**Content plan**  Go from the cover to a live sample and installation guide. In the workspace, follow the index from folders to matches to one complete post.

**Interaction thesis**  Selection moves an ink highlight to the active row. The adjacent page changes immediately. Narrow screens retain the index scroll position while the reader is open.

## 1. Atmosphere

Warm, legible, deliberate. Keep the landscape on the cover and out of the reading surface. Use a working sample of the product as the explanation.

## 2. Colors

Parchment #f8f6ef for the cover, paper #fffef9 for reading, linen #eeeee4 for navigation, ink #182e25 for text, pine #164735 for actions, sage #e0ebdf for selection, moss #58685f for metadata, raw sienna #b34015 for emphasis, brick #a32d22 for destructive actions and hairline #d9dcd1 for divisions. See [theme.css](apps/web/src/theme.css) for shared web and extension tokens.

## 3. Type

Source Serif 4 from Adobe gives the title and saved text distinct, readable shapes at different optical sizes. Use its regular and italic Latin cuts locally with Songti SC and Noto Serif CJK fallbacks. System sans handles controls and lists. Use native CSS with locally scoped screen styles and shared global primitives. Avoid alternate styling runtimes.

| Role | Size | Weight | Leading |
| --- | --- | --- | --- |
| Cover | 42 to 88 | 500 | 1.03 |
| Section | 28 to 48 | 500 | 1.12 |
| Reader | 19 to 24 | 400 | 1.6, 1.8 for Han |
| Controls | 14 to 16 | 500 to 600 | 1.4 |
| Metadata | 12 to 14 | 400 to 600 | 1.5 |

Tighten Latin headlines only. Use tabular digits for counts and progress.

## 4. Components

Use 6px, 10px and 16px radii for controls, menus and panels. Pine fills the primary action. Hover darkens it, active uses a darker ink, disabled reduces opacity. A visible outline follows keyboard focus. Inputs have a paper fill and a hairline. Folder and result selection use sage, a check or a bookmark glyph and accessible state.

## 5. Layout

Use a 4px grid, 8/12/16px control spacing, 20/24/32px gutters and fluid section spacing. Keep reading lines under 65 characters. The feed virtualizes one fixed-height index row at a time. The full post has its own natural height.

## 6. Depth

Separate navigation, index and reader with paper changes and hairlines. Use shadow only for floating surfaces or the interactive sample lifted from its cover.

## 7. Guardrails

- Keep search and current scope visible.
- Do not truncate the single-post view.
- Keep sample data out of personal archives.
- Preserve explicit consent for remote media and AI.
- Keep sync and media downloads within the installed extension.
- Reserve dialogs for tasks that need a decision. Do not animate frequent reading actions.

## 8. Adaptation

At 1100px the folder index stays open. Below it the same filters move into a drawer. At 760px, list and reading pane become separate views. Touch targets are at least 40px. Honor safe areas, dynamic viewport height and reduced motion. Check narrow phones, short landscape screens and both sides of each breakpoint.

## 9. Extension guide

- Make a new 44px primary control with a #164735 fill, #fffef9 text, 6px radius and 14px system sans at weight 600 with normal tracking.
- Use a flat #e0ebdf selected row with #182e25 text, no radius, 14px system sans at weight 500 and normal tracking.
- Add a reading heading with #182e25 ink, 32px Source Serif 4 at weight 500, 1.12 leading and -0.022em Latin spacing on #fffef9 paper without a surrounding box.

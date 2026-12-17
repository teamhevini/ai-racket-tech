# 10IS look: the rules

Court white and ink do the work. One accent is loud, so it is used rarely.

## Color
| Token | Use it for | Never for |
|---|---|---|
| `bg` | the page | |
| `surface` | cards | |
| `surface-2` | a control or chip sitting on a card, a gray track | |
| `ink` | text, icons, whatever is **selected**, the second-strongest button | |
| `muted`, `faint` | supporting words | anything someone must not miss |
| `brand` (the accent) | the **one** main button on a screen | badges, icons, borders, decoration, a second button |
| `mark` | the one number that matters, when it needs attention (strings overdue) | headings |
| `danger` | error words, deleting something | |
| `ok` | an on switch | |
| `grass`, `clay` | a small icon or a few words about good / careful | fills, cards, charts |

- One `variant="primary"` button in view. A list of cards each with a button: the first (or most urgent) may be primary, the rest are `secondary` or `ink`.
- Selected = ink fill with `text-bg`. Never the accent.
- `ball`, `sun`, `navy`, `hard`, `board` and the `*-soft` colors are old names kept so nothing breaks. Replace them when you touch a file: `bg-ball text-ball-ink` → `bg-ink text-bg` for something selected or a small tag, `bg-surface` for a big card.
- No gradients, glows, blurred circles, colored card backgrounds or colored shadows.
- Charts: ink for the line or bar that matters, `ink/15` or `muted` for the rest. Accent for at most one point.

## Type
One typeface: the phone's own (San Francisco on Apple devices), Inter elsewhere. No serif, no mono.
| Role | Size |
|---|---|
| Page title | `display text-[2.125rem] leading-[1.1]` (34 px, the iOS large title) |
| Section title | `display text-[1.375rem] leading-tight` (22 px) |
| Row or card title | `text-[1.0625rem] font-semibold` (17 px) |
| Body | `text-[1.0625rem]` or `text-[0.9375rem]` (17 or 15 px) |
| Caption | `text-sm` / `text-xs` (14 / 12 px). Nothing smaller than 11 px. |
| The number that matters | 56 px or more, bold, tight |

- Sentence case. No ALL-CAPS labels, no letter-spaced eyebrows.
- Numbers in columns get `tabular`.

## Space and shape
- 16 px page margin, 12 px between cards, 40 to 56 px between sections. When unsure, remove something and add space.
- Cards `rounded-3xl` (22 px), inputs `rounded-xl`, buttons and chips fully round. Cards have no border and no shadow.
- A card never sits inside another card. Use a hairline (`divide-y divide-line`) or space instead.
- Every tap target is at least 44 by 44 px.
- Settings and lists are one card with hairlines between rows, like iPhone Settings.
- Icons are plain line icons in ink or muted. No icon inside a colored circle.
- At most two badges on a card. If a badge repeats what the words say, drop it to plain muted text.

## The three borrowed touches
- **Wayfinding signs:** ranks, steps and court numbers sit in a small solid ink square with rounded corners (`rounded-lg bg-ink text-bg font-bold`). Links that go somewhere end in an arrow.
- **Sports stamp:** the double ring around the icon on empty screens, and the success check. Nowhere else.
- **Product design (Braun):** gray, white and black controls with one colored button.

## Motion (`client/src/components/motion`)
| Piece | Where |
|---|---|
| `PopNumber` | a headline number arriving |
| `SwapText` | a button or label whose words change |
| `SuccessCheck` | something finished |
| `Shake` | around a form that was refused |
| `ClearInput` (ui/field) | search boxes |
| `Checkbox` (ui/field) | every check box |
| `Skeleton` then `.reveal` | lists that load |
| `ShimmerText` | "working on it" words |
| `.grow-down` | a list that drops from the box above it |
| `Burst` | saving or giving five stars |
| `OpenArrow` | "learn more" and menu links |
| `.lift` | cards that open something |
| `Tilt` | racket cards, mouse only |

All of it stops when the phone asks for reduced motion. Motion never delays anyone.

## Not to change
Words, prices, features, links, form fields, `shared/schema.ts`, emails. The 3D rackets (`components/holo`) stay as they are.
One exception since: our own Solution 1 now uses the real Blender model (`client/src/components/solution-one/`, see
`docs/goals/solution-one-3d.md`). Every other racket keeps its drawing.

# Design System

Extracted from the two design files. The customer site is **dark/energetic**; the
staff portal is **light/utilitarian**. They share the brand accent, fonts, and
shape language. Port these into design tokens (CSS variables or a Tailwind theme).

## Brand colors

| Token | Value | Use |
|---|---|---|
| `--orange` / brand primary | `#ff5e1a` | Primary CTAs, selected states, accents |
| `--orange-2` | `#ff7a33` | Hover accent, secondary orange text |
| `--acid` | `#c6ff00` | Success / "live" / member highlights |
| Event presets | `#ff5e1a` `#2f86d8`/`#2f6fdb` `#7b2ff7` `#0f9d58` `#e0a400` | Event color picker |

### Customer (dark) palette
| Token | Value |
|---|---|
| bg | `#0a0a0c` |
| surface | `#141418` / `#111115` |
| surface-raised | `#16161b`→`#101013` (gradients) |
| text | `#f4f4f2` |
| text-muted | `#c8c8cf` / `#9d9da6` |
| text-faint | `#6b6b74` |
| hairline | `rgba(255,255,255,.07–.16)` |
| booked cell | `#26262d` · maintenance cell `#3a3b42` · event cell `{color}cc` |

### Staff (light) palette
| Token | Value |
|---|---|
| bg | `#eef0f3` |
| surface | `#fff` |
| ink | `#1b212b` |
| ink-muted | `#687180` |
| sidebar | `#14171c` |
| hairline | `#e4e7ec` / `#d7dbe2` |
| status: confirmed | bg `#e7f6ee` / fg `#1f9d57` |
| status: cancelled | bg `#fdeceb` / fg `#d8453d` |
| status: no-show | bg `#fbf2dc` / fg `#c98a00` |
| tag: member | bg `#e7eefb` / fg `#2f6fdb` · walk-in `#eef0f3` / `#687180` |

## Typography
| Family | Use |
|---|---|
| **Anton** (display) | Hero, big numbers, section headings (customer). Uppercase. |
| **Space Grotesk** | Body / UI text (both surfaces). Weights 400–700. |
| **Space Mono** | Labels, eyebrows, meta, stats — uppercase, letter-spaced. |

Headings use `clamp()` for fluid sizing; mono labels use `letter-spacing:.1–.22em`
and `text-transform:uppercase`.

## Shape & motion
- **Radii**: cards `16–20px`, buttons/inputs `8–12px`, pills `6–8px`.
- **Shadows**: soft, large, low-opacity (`0 20px 60px rgba(...)`); orange glow on
  primary CTAs (`0 10px 36px rgba(255,94,26,.4)`).
- **Animations** (customer): `sm-marquee`, `sm-bounce` (the ball), `sm-pulse`
  (status dot), `sm-glow`, `sm-rise`, `sm-streak`. Subtle, brand-flavored.
- Hover: CTAs lift (`translateY(-2/-3px)`) and intensify shadow; cards lift and
  brighten their border.
- A faint SVG noise overlay sits over the customer page.

## Recurring UI patterns (become primitives)
- **Eyebrow label** — mono, uppercase, spaced, often "01 / RATES" numbered.
- **Stat block** — Anton number + mono caption.
- **Card** — surface + hairline border + lift-on-hover.
- **Status pill** — colored dot + label (open/closed; booking status).
- **Stepper** — − / value / + (start time, duration, players, table count).
- **Tab toggle** — segmented control (login/signup, booking filters, nav).
- **Modal** — centered, backdrop blur, close ×, click-outside-to-close.
- **Toast** — transient confirmation, colored by intent (acid = success,
  orange = warn, red = destructive).
- **Multi-select chips** — tables and weekday (Su–Sa) toggles.

See [09-components.md](./09-components.md) for how these map to React components.

---
version: alpha
name: Stats CC Dark
description: A stark gaming analytics system with restrained gold accents, compact navigation, and high-contrast dark surfaces.
colors:
  primary: "#D9BA87"
  primary-strong: "#C7A96D"
  secondary: "#232324"
  tertiary: "#2B2B2C"
  neutral: "#19191A"
  surface: "#232324"
  surface-elevated: "#2F2F31"
  on-surface: "#FFFFFF"
  on-surface-muted: "#BFBFBF"
  border: "#374151"
  border-soft: "#282829"
  overlay: "#00000080"
  error: "#D95C5C"
typography:
  headline-display:
    fontFamily: Roboto
    fontSize: 40px
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: 0px
  headline-lg:
    fontFamily: Roboto
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: 0px
  headline-md:
    fontFamily: Roboto
    fontSize: 27px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: 2px
  headline-sm:
    fontFamily: Roboto
    fontSize: 23px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  body-lg:
    fontFamily: Roboto
    fontSize: 18px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0.016px
  body-md:
    fontFamily: Roboto
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0.016px
  body-sm:
    fontFamily: Roboto
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0.016px
  label-lg:
    fontFamily: Roboto
    fontSize: 16px
    fontWeight: 500
    lineHeight: 24px
    letterSpacing: 0.5px
  label-md:
    fontFamily: Roboto
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.8px
  label-sm:
    fontFamily: Roboto
    fontSize: 12px
    fontWeight: 700
    lineHeight: 16px
    letterSpacing: 1.5px
  nav-link:
    fontFamily: Roboto
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  button:
    fontFamily: Roboto
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
rounded:
  none: 0px
  sm: 4px
  md: 6px
  lg: 8px
  xl: 12px
  full: 9999px
spacing:
  xs: 8px
  sm: 16px
  md: 24px
  lg: 40px
  xl: 80px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.neutral}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    padding: 4px 16px
    height: 40px
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface-muted}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    padding: 4px 16px
    height: 40px
  button-link:
    backgroundColor: transparent
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.none}"
    padding: 0px
  button-primary-hover:
    backgroundColor: "{colors.primary-strong}"
    textColor: "{colors.neutral}"
  card:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.lg}"
    padding: 16px
  input:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-surface-muted}"
    rounded: "{rounded.md}"
    padding: 12px 16px
    height: 56px
  chip:
    backgroundColor: "{colors.surface-elevated}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.full}"
    padding: 4px 8px
  banner:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: 12px 16px
  nav-item:
    backgroundColor: transparent
    textColor: "{colors.on-surface}"
    typography: "{typography.nav-link}"
    padding: 12px 16px
---

# Stats CC Dark

## Overview

Stats CC Dark feels utilitarian, competitive, and a little premium: a gaming/statistics dashboard built for users who want quick access to profiles, leaderboards, overlays, and tools. The interface is intentionally dense, with compact navigation and information grouped in clear horizontal bands. The mood is dark and serious, punctuated by warm gold accents that signal premium features and primary actions.

## Colors

- **Primary (#D9BA87):** A muted gold used for premium affordances, highlighted navigation states, emphasis text, and special callouts. It gives the product a restrained “VIP” feel without becoming flashy.
- **Primary Strong (#C7A96D):** A deeper gold for hover and active states where the interface needs slightly more contrast and interaction feedback.
- **Secondary (#232324):** The main elevated surface tone for cards, buttons, and fields. It sits just above the background so panels remain subtle and non-distracting.
- **Tertiary (#2B2B2C):** A slightly lighter dark layer used when a component needs additional separation from the base surface without introducing a bright border.
- **Neutral (#19191A):** The core background color for the page and large content regions. It creates the near-black base that supports the game-focused visual tone.
- **Surface (#232324):** A reusable dark surface for controls and banners, helping related UI elements read as part of the same system.
- **Surface Elevated (#2F2F31):** A lifted dark tone for chips, popovers, and denser component containers that need a bit more separation.
- **On-Surface (#FFFFFF):** Primary text and icon color for maximum legibility against the dark theme.
- **On-Surface Muted (#BFBFBF):** Secondary text used for labels, helper copy, and less important actions.
- **Border (#374151):** The main divider and panel outline color. It is subtle enough to stay in the background but still defines structure.
- **Border Soft (#282829):** A quieter border used inside component surfaces and compact controls.
- **Overlay (#00000080):** Used to dim the interface behind floating content and focus layers.
- **Error (#D95C5C):** Reserved for destructive states and validation feedback; it should stay rare.

## Typography

Roboto is the system typeface, used consistently across navigation, headings, body text, and controls. The overall typography is compact and highly readable, with bold headings and moderate body sizing suited to a data-rich product.

Headlines rely on strong weight contrast rather than decorative styling. `headline-lg` and `headline-md` provide the primary hierarchy, while `headline-sm` supports section titles and in-panel headings. `headline-md` uses wider letter spacing to mimic the uppercase, tracked heading style seen in the source.

Body text is clean and neutral at 16px, with 24px line height for comfortable scanning. Smaller body and label styles are used in navigation, utility actions, and button text, keeping the UI efficient without feeling cramped.

Labels and navigation items are slightly letterspaced to improve clarity in all-caps or short-form UI. Uppercase usage is appropriate for section labels like “PLAYER SEARCH” and compact nav items, but longer content should remain sentence case for readability.

## Layout

The layout is centered and horizontally structured, with strong top navigation and a large hero/content region beneath. Content areas feel like fixed-width modules placed within a full-bleed dark canvas rather than a spacious marketing layout.

Spacing follows a tight but consistent rhythm using 8px increments: `xs` at 8px, `sm` at 16px, `md` at 24px, `lg` at 40px, and `xl` at 80px. Use 16px padding for most cards and controls, with 24px reserved for section separation and 40px+ for vertical breathing room between major blocks.

Controls are compact, typically around 40px high, with short internal padding and minimal ornamental whitespace. Sections and banners should align to the same visual grid so the page reads as a single system rather than a collection of disconnected modules.

## Elevation & Depth

The system is mostly flat. Instead of heavy shadows, hierarchy is created through tonal contrast, thin borders, and slightly lighter panel surfaces against the base background.

Use borders sparingly to define cards, banners, and input shells. Shadows are minimal or absent, so surfaces should rely on color separation and clear spacing rather than depth effects. Overlays are used only for modal or popover states.

## Shapes

The shape language is modestly rounded and pragmatic. Buttons and inputs use a 6px radius, cards use 8px, and chips can move to full-pill rounding when needed.

This creates an interface that feels precise and modern, but not soft or playful. Corners should remain consistent across the system to preserve the disciplined, utility-first aesthetic.

## Components

**Buttons**

- Primary buttons should use `button-primary`: gold background, dark text, 6px radius, and compact 40px height. They are best reserved for the most important action in a region, such as login or download.
- Secondary buttons should use `button-secondary`: dark surface, muted text, and a subtle border. They are suitable for supporting actions and inline utility controls.
- Link buttons should use `button-link` when the action needs to read as text rather than a filled control.
- Hover states should shift toward `button-primary-hover` for gold actions, or slightly lighter/darker surface contrast for secondary actions.
- Padding should remain compact, typically 4px vertically and 16px horizontally, so buttons stay aligned with the dense layout.

**Cards**

- Cards should use `card`: flat dark background, 8px rounding, 16px padding, and a thin border.
- Keep cards visually quiet; content inside the card should provide the emphasis, not the container itself.
- Use cards for module blocks, search panels, and informational banners where a contained region is needed.

**Inputs**

- Inputs should be rectangular, dark, and understated, using `input` with a 6px radius and 16px horizontal padding.
- Labels and placeholders should stay muted until focus or value is present.
- Input height should feel compact and consistent with surrounding buttons; 56px is acceptable for search bars with leading icons.

**Chips and Badges**

- Chips should use `chip` with full rounding and small padding.
- Use gold only for special status or premium markers; most chips should stay within the dark surface family.
- Badges like “NEW” should be tiny, high-contrast, and unobtrusive.

**Navigation**

- Navigation items should use `nav-item` styling: transparent background, compact padding, and small uppercase-friendly typography.
- Active items may be accented with the primary gold, while inactive items remain white or muted white.

**Banners**

- Promotional strips should use `banner`: dark surface, gold text, and a subtle border.
- CTA buttons inside banners should remain compact and clearly separated from the message copy.

## Do's and Don'ts

- Do keep the interface dark, restrained, and high-contrast.
- Do use gold as an accent for premium or primary emphasis only.
- Do maintain compact spacing and short control heights to match the dense dashboard feel.
- Do prefer borders and tonal shifts over heavy shadows or glass effects.
- Don't introduce bright secondary hues that compete with the gold accent.
- Don't use overly rounded corners or pill shapes on core controls.
- Don't add large amounts of whitespace that make the layout feel like a marketing landing page.
- Don't make buttons or headings decorative; keep them functional and performance-oriented.

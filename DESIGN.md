---
version: alpha
name: VocaMori
colors:
  white: "#FFFFFF"
  brand:
    forest: "#064D40"
    mint: "#48DFBA"
    leaf: "#A6ED8A"
    paper: "#FFF9E9"
    ink: "#103F35"
  light:
    page: "#FDFCF8"
    surface: "{colors.white}"
    subtle: "#E8EFE8"
    hover: "#D1DDD0"
    selected: "#E1F2EF"
    text: "#292524"
    secondary: "#44403C"
    divider: "#E9E5DF"
    outline: "#78716C"
    primary: "#075D60"
    primary-hover: "{colors.brand.forest}"
    on-primary: "{colors.white}"
    info: "#0369A1"
    warning: "#B45309"
    success: "#15803D"
    danger: "#B42318"
    guide: "#006B57"
  dark:
    page: "#101217"
    surface: "#181B22"
    subtle: "#20242C"
    hover: "#2A303A"
    selected: "#1E3334"
    text: "#F2F4F8"
    secondary: "#AEB5C0"
    divider: "#343A45"
    outline: "#9BA5B3"
    primary: "{colors.brand.mint}"
    primary-hover: "#78EBCF"
    on-primary: "#141827"
    info: "#7DD3FC"
    warning: "#FBBF24"
    success: "#4ADE80"
    danger: "#FFA3A3"
    guide: "#50EDBB"
  learning:
    landscape: "#115657"
    scrim: "#080A0FCC"
    gold: "#FFE3AB"
    sage: "#A4D6B5"
    coral: "#FFE4E1"
    on-coral: "#A2382F"
    lilac: "#E6E6FA"
    on-lilac: "#574398"
  grade:
    again: "#DF7974"
    hard: "#D89838"
    good: "#43A487"
    easy: "#8796ED"
typography:
  display: { fontFamily: Outfit, fontSize: 80px, fontWeight: 700, lineHeight: 1.02, letterSpacing: -0.052em }
  title: { fontFamily: Outfit, fontSize: 32px, fontWeight: 700, lineHeight: 1.2, letterSpacing: -0.025em }
  heading: { fontFamily: Outfit, fontSize: 20px, fontWeight: 700, lineHeight: 1.35 }
  body: { fontFamily: Outfit, fontSize: 16px, fontWeight: 400, lineHeight: 1.5 }
  compact: { fontFamily: Outfit, fontSize: 14px, fontWeight: 400, lineHeight: 1.45 }
  label: { fontFamily: Outfit, fontSize: 14px, fontWeight: 600, lineHeight: 1.35 }
  metadata: { fontFamily: Outfit, fontSize: 12px, fontWeight: 500, lineHeight: 1.5 }
  term: { fontFamily: Outfit, fontSize: 24px, fontWeight: 700, lineHeight: 1.2 }
  prompt: { fontFamily: Outfit, fontSize: 56px, fontWeight: 700, lineHeight: 1.12 }
  caption: { fontFamily: system-ui, fontSize: 19px, fontWeight: 600, lineHeight: 1.38 }
  translation: { fontFamily: system-ui, fontSize: 16px, fontWeight: 500, lineHeight: 1.38 }
rounded:
  control: 8px
  group: 12px
  card: 16px
  feature: 22px
  pill: 999px
spacing:
  detail: 4px
  related: 8px
  compact: 12px
  inset: 16px
  roomy: 24px
  section: 32px
motion:
  state-change: { duration: 150ms, timingFunction: ease-in-out }
  surface-enter: { duration: 250ms, timingFunction: "cubic-bezier(0.16, 1, 0.3, 1)" }
---

# VocaMori

## Overview

VocaMori helps learners understand a phrase in context and recall it later. Keep the source language prominent, the translation close and the original sentence or video moment attached to the saved expression.

- **Side Panel** is the default. Place tools beside the source, or below it when space is tight. Keep the surrounding interface and native controls unobstructed.
- **Focus Mode** starts only by explicit choice. Set aside unrelated navigation and recommendations. Give the source, current exercise and playback controls priority, with a visible way back.

Switch modes without losing the reading position, playback time, play or pause state, active caption, selections, drafts or practice progress. Restore the surrounding interface at the learner’s current place on exit. Resizing changes only the layout.

## Colors

Default to the device theme, or the host theme for embedded lessons. Honor explicit preferences and preserve the lesson theme across modes.

Place white cards on cream and slate cards on charcoal. Group controls on subtle fills. Set source text in the main text color and translations in secondary. Use deep teal in light mode and mint in dark mode for primary actions, active destinations, links and focus. Pair primary fills with on-primary text.

Pair status colors with labels or symbols on the page or card surface. Reserve danger for errors and destructive actions. Keep reading progress, saved highlights and recall grades visually distinct.

Require 4.5:1 contrast for text, 3:1 for large text (at least 24px regular or 19px bold) and 3:1 for essential icons, boundaries and focus indicators against adjacent colors. Check overlays against the brightest underlying frame.

## Typography

Use Outfit for the interface and the system sans over video. Choose fallbacks that support the learner’s script, phonetic symbols and stacked accents. Use equal-width digits for times and counts.

Type sizes are defaults except for display and prompt, which specify maxima. Scale display headlines from 32px and recall prompts from 34px as width increases. Cap display at 48px on learning overviews. Apply user enlargement after scaling. Wrap long terms and translations without shrinking the text.

Use body for meanings and examples, compact for dense lists and metadata for supporting details. Limit examples to about 55 characters per line.

## Layout

Center introductions within 1232px, learning overviews within 1152px and single-card practice within 740px. Use compact gutters in narrow spaces, inset padding for cards and roomy padding for practice. Increase gaps from label–value pairs to related controls to sections.

- **Navigation.** Separate destinations from account and language controls. Keep panel navigation visible. Move the rail to the top at panel widths of 520px or less, or whenever labels would break mid-word. Let tabs wrap and group secondary actions in a menu.
- **Lookup.** A standalone popup uses the available width up to 368px. A floating word card uses up to 352px after reserving 12px on every side of the visible area. Both widths include padding and borders. Place the card below a selection or above a caption. Flip it and scroll long details internally as needed. If it would cover the selected text or native controls, show details inline.
- **Reflow.** As space tightens, stack columns, convert tables to labeled rows and let controls grow vertically. Keep content and focus visible without horizontal scrolling down to 320px wide and with text enlarged to 200%.

## Elevation & Depth

Separate flat cards and rows with decorative 1px dividers. Use the stronger outline for essential field edges. Give the review card a 5px lower edge like a stack of cards. Float menus and lookups with a black shadow 10px down, 22px blur at 12% opacity. For modals use 20px down, 44px blur at 24% and dim the background by half.

## Shapes

Apply the control radius to fields and buttons, group to inset tools, card to panels and feature to illustrations and review cards. Reserve pills for short status labels and navigation.

The mark is a forest green square with a corner radius of 27% of its side. Two paper-colored pages open beneath a small yellow-green leaf on the left and a taller mint leaf on the right. Keep the mark constant. Set the rounded monoline VocaMori wordmark in brand ink on light or paper on dark, with a leaf dotting the i.

Draw icons with rounded ends and joins, a 1.8px stroke at 20px and sizes from 16px inline to 24px for destinations. Keep 48px learning tiles pale with dark matching icons in both themes. Use teal layers on the light selection tint for words, a play triangle on coral for video and a speech bubble on lilac for sentences.

## Motion & Micro-interaction

Use state-change timing for fills and borders, surface-enter for panel fades. Show focus immediately. Follow playback without moving keyboard focus. When the learner scrolls away, stop automatic scrolling and offer a return to the current line. With reduced motion, switch states instantly and mark the current line without a sweep.

## Voice & Content Strategy

Use encouraging, sentence-case labels that name the outcome, such as “Save word” or “Replay line”. Keep interface, source and translation languages independent. Identify language changes for speech output. Label estimated timings and describe speaking feedback as a transcript comparison.

## Components

### Controls and feedback

Use one filled action per task, outlined alternatives and underlined inline links. Start controls at 40px high, 32px for compact tools. Aim for 44px touch targets with a 24px minimum per side for standalone controls. Keep field labels visible and give icon actions accessible names.

| State           | Treatment and priority                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Hover and press | Use the corresponding primary or neutral hover fill. Press adds an inset edge.                                            |
| Selected        | Selected rows retain their tint, primary label and 3px leading edge on hover. Underline active tabs.                      |
| Error           | Preserve the selection and edits. Keep the danger border and field message visible through hover and focus.               |
| Disabled        | Use secondary text on subtle fill unless selected. Suppress activation, hover and press. Retain selection and error cues. |
| Keyboard focus  | Add a 2px outer ring with a 2px gap to any state. Use primary on theme surfaces and white on the landscape or scrim.      |

Keep keyboard order aligned with reading order. Offer alternatives to dragging and hover. Contain focus in modals. Escape dismisses the innermost layer first. Return focus to its opener on dismissal. Announce results without interrupting typing.

### Discovery and lookup

Introduce learning through a working bilingual example. Underline the selectable term in brand ink on gold. On save, change the fill to sage and show a filled heart labeled “Saved”. Offer Undo where an item was removed.

Frame the next practice action with white copy and a paper-colored button with brand ink on the solid landscape background. Keep layered hills, pines, an amber sun and a winding path clear of text.

Lead with the term as encountered, followed by its base form, phonetics and available audio. Put the meaning, example and save destination before expanded definitions. Restore the selection on return. If a highlight would compromise contrast, keep the original text color and underline the term.

### Listening and recall

Place the current line below the picture and the transcript alongside when space allows. Highlight the active row and let timestamps replay the line. Keep playback controls clear when menus open.

Center overlaid captions above native controls, up to 980px wide. Set white source text above gold translation on the dark scrim. Scale source and translation together from 15/13px through their default sizes to 24/20px. When timing is available, sweep the reading guide in time with speech. Use the dark theme’s guide color over video and the panel theme’s guide elsewhere. Keep saved terms underlined throughout.

Pause for caption lookup. Bind replay and drafts to the selected line. In Dictation, mask the answer everywhere until check or reveal, with translation as an optional hint. In Shadowing, mark missing and extra words with distinct symbols and labels.

Show a count and thin progress bar above one centered prompt. Reveal meaning and original context together. Then offer **Again, Hard, Good, Easy** in that order with equal emphasis. Put a decorative 4px grade stripe above each label and the predicted interval below. Wrap to two columns, then one as needed.

## Do's and Don'ts

- Show the destination Deck beside Save. Don’t change it when the learner browses another collection.
- Use secondary for New, warning for Learning, info for Review and success for Mastered. Mark Due separately with a clock. Don’t confuse Known (self-reported) with Mastered (review history).
- Let learners rate their own recall. Don’t infer a grade from checking or revealing an answer.
- Offer Space to reveal a flashcard and 1–4 to grade in order. Don’t intercept shortcuts during text entry or composition.

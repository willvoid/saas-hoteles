---
name: professional-web-design
description: "Trigger: professional web design, diseño web profesional, landing page, redesign, hero, layout, visual review. Plan, build and check polished pages."
license: MIT
metadata:
  author: willvoid
  version: "1.0"
---

## Activation Contract

Load when designing, restyling or reviewing a page or a visible component. Colors come from the tokens in `src/index.css`; the landing ones are prefixed `--landing-`.

## Hard Rules

- Design for a 375px phone first; most visitors use one. Wider layouts are recomposed, not stretched.
- One main action per screen. Every other action looks quieter.
- State the idea of the page in one sentence before writing CSS. Cut whatever does not serve it.
- Take structure from a reference the user names; never copy its assets, text or brand.
- Real photos and video beat decoration. Decoration never crosses the logo or competes with text.
- Text over media needs an even tint or a solid panel. Check contrast on the brightest frame: 4.5:1, or 3:1 from 24px.
- Tap targets are 44px or larger, with 8px or more between them.
- Motion explains or reveals. No looping ornaments; respect `prefers-reduced-motion`.
- Do not change copy or behavior in a visual task without saying so.

## Decision Gates

| Situation | Action |
|-----------|--------|
| Direction unclear, or two valid looks | Show one concrete proposal and ask one question |
| New layout or hero | Read `../unslop/profiles/react-design.md` and avoid its defaults |
| Vertical media | Full bleed on phones, framed at its own ratio on wide screens |
| Background media while scrolling | Fix it on phones; give the sections above it a solid background |
| Reference conflicts with accessibility | Keep the idea, fix the contrast or size |

## Execution Steps

1. Look at the current page and the reference in the browser, on phone and desktop.
2. Write the idea, the hierarchy (first, second, third thing seen) and what will be removed.
3. Build with existing tokens and components; add a token only for a new role.
4. Run `references/checklist.md` in the browser and fix what fails.
5. Show the result with screenshots and name what was not checked.

## Output Contract

Return the idea in one sentence, what changed, the widths checked, and open issues.

## References

- `references/checklist.md` — visual quality checks before calling a page done.

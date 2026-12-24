# Visual quality checklist

## Widths
- 320, 375, 700, 820, 1024, 1366x768 and 1920px.
- No horizontal scroll: `document.documentElement.scrollWidth === innerWidth`.
- The main action is visible without scrolling at 375x812 and 1366x768.

## Hierarchy
- Squint at the screenshot: the first thing seen is the intended one.
- Related items sit closer to each other than to the next group.
- Edges line up: header, text block and media share the same margins.

## Type
- Two families at most, few sizes, no synthetic bold.
- Lines of 45 to 75 characters for reading text; headings break in natural places.

## Media
- Dimensions are declared so nothing jumps while loading.
- Video is muted, has a poster and a pause button, and weighs under 3 MB.
- Text is readable on the brightest and the busiest frame.

## States
- Hover, keyboard focus, loading, empty, error, long names, signed in and signed out.

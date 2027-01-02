# Sparklink site for every screen: design

Status: approved in conversation, 2027-01-02.

## Intent
Make the site easy to find in search, easy to understand, richer to look at, distinctly Sparklink,
and right on every screen. Our reading of why: people who find Sparklink should understand it
quickly and want to install it.

## Source of the look
The owner's canvas "Sparklink website for every screen", version `1798853912-a08f`:
https://claude.ai/artifact/7mKgQ4e5ndyYBhexP5Zq2w
It has home (phone, foldable, 4:3, laptop, ultra-wide, night), privacy, delete account, and the
playable level. Its text is the starting copy.

## Goals
- Home, privacy and delete account pages follow the canvas; the 404 page matches them.
- One responsive page from small phones to ultra-wide; night colours follow the device setting.
- Three playable levels, how to play, the city, the bosses, everything in the game, help.
- Search: all meaningful text is in the HTML, one h1, clear title and headings around "wiring
  puzzle game for Android", canonical links, sitemap.xml, robots.txt, structured game data,
  sharing previews.
- Text readable without scripts; images load lazily; keyboard and reduced motion work.

## Non-goals
- No new visual direction, blog, analytics, sign-up form or languages.
- No launch: "Coming soon on Google Play" stays, with the store link ready to swap in.
- No promise of a search ranking.

## Must not happen
- Changes to policy wording or to existing web addresses, CNAME or app-ads.txt.
- Claims the game does not support. Check each (for example 25 bosses, life refill time, offline
  play, Android version) against the spark-link project.
- Structured data with invented ratings, reviews or a live store offer.
- Sideways scrolling, clipped skylines or text that appears only after scripts run.

## Approaches
1. **Plain HTML, CSS and JavaScript built from the canvas (picked).** Same hosting as today, no
   build step, fast. The canvas's templated parts must be rewritten as real HTML.
2. Patch the current page. Smaller steps, but most of the page would be redone anyway.
3. A framework. Shared page parts, but adds a build and upkeep that a few pages do not need.

## Left to the builder
File layout, breakpoints, script structure, and how the canvas's drawing code is carried over.

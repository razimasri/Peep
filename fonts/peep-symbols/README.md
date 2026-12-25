# Peep Symbols

One letter: the script ℰ (U+2130) that exam papers print for the universal set.
Cambridge sets it in Kunstler Script, a commercial font Peep cannot ship, and the
text fonts' ℰ lacks the loop at its upper left (the maths font's has one, so formulas keep it). Students should meet the symbol
they will see in the exam, so Peep draws its own letter in that form (owner, 25
December 2026). It is original work under Peep's own licence; no outline is copied.

```sh
uv run --with fonttools==4.69.1 fonts/peep-symbols/build.py
```

The script writes the WOFF that `webui/fonts.css` gives to every text face for this
character, and `webui/universal-set.js`, the same outline for Native Venn diagrams
(`native/venn.js`).

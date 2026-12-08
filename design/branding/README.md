# Steady Income launch artwork

The approved launch reference specifies the metallic four-part mark, a charcoal textured background with orange and turquoise edge light, and the two-line `Steady / Income` name. The third reference panel with a progress bar is intentionally excluded.

## Source files

- `source/steady-income-mark-source.png` — 512 × 512 transparent metallic mark inherited from the established app symbol. The new icon and launch screen reuse this exact geometry and material.
- `source/steady-income-icon-background-source.png` — 1254 × 1254 icon background artwork.
- `source/steady-income-launch-background-source.png` — 910 × 1728 portrait launch background artwork.
- `steady-income-icon-master.png` — 1024 × 1024 combined icon master; no text.

Android packages optimized WebP layers, an adaptive foreground/background/monochrome icon, and square/round density fallbacks. WebView uses the same inherited mark and portrait artwork offline. The Web splash crops transparent padding to the alpha bounds for the 55–57% visible mark size; the Android mark retains its 512 px safe-area canvas for adaptive launcher and system splash use. The icon master combines the same inherited mark with the new generated graphite treatment.

The reference image was attached in the task conversation but was not exposed as a workspace file. This record preserves its requirements and the implementation source art; it does not claim that the original screenshot attachment was archived in Git.

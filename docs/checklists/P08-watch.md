# P08 — VFX readability watch

| VFX | colorBlindShape | Status | Notes |
|-----|-----------------|--------|-------|
| spark_hit | star_burst | **Pass** | Radial spikes |
| dust_cloud | oval_puff | **Pass** | Ellipse fill |
| heal_glow | ring | **Pass** | Hollow ring |
| crit_flash | diamond | **Pass** | Cross diamond |

**Overall:** **Pass** — `vfx.test.ts` asserts shape metadata + 24px strips.
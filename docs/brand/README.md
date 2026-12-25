# Jaunty artwork

The README banner and GitHub social preview use the paper plane and
Lisbon skyline from the [site](../../public/). The airmail stripe and
perforated edge frame the illustration like a postcard. The round
[logo](logo.svg) gives the plane a light backing on dark surfaces.
Keep its two paths in step with [the site icon](../../public/mark.svg).

## Render the PNGs

From the repository root, run `npm ci` and then

```sh
node docs/brand/render.js
```

This uses Playwright with headless Google Chrome and the project's
Fraunces and DM Sans fonts. To use an existing Playwright Chromium
installation, set `PLAYWRIGHT_CHANNEL=chromium`. Font rendering and
texture can vary across browser versions and platforms.

Edit [the layout](artwork.html) or the SVG sources, render again and
inspect all three exports before committing them together.

| File                                     | Pixels     | Use                           |
| ---------------------------------------- | ---------- | ----------------------------- |
| [banner.png](banner.png)                 | 1440 × 440 | Repository README             |
| [logo.png](logo.png)                     | 512 × 512  | Round logo with clear corners |
| [social-preview.png](social-preview.png) | 1280 × 640 | GitHub social preview         |

Upload the preview separately under **Settings → General → Social preview**.
Keep it [under 1 MB](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/customizing-your-repositorys-social-media-preview).

# How AI Agents Work

**Memory, Tools & Autonomous Decision-Making.** An interactive presentation website for an upper secondary school English assignment.

It is a fixed 16:9 presentation that runs in the browser. The animated neural network in the background changes shape for each chapter, and diagrams build step by step. A small platform game shows an AI agent writing code, failing a test and fixing the bug. Everything is static HTML, CSS and JavaScript, with no frameworks, no build step, no backend and no external requests.

| # | Slide |
|---|---|
| | Title |
| 01 | What Are AI Agents? |
| 02 | Memory |
| 03 | Tools |
| 04 | Autonomous Decision-Making |
| 05 | Building a Game with an AI Agent |
| 06 | The Future of AI Agents |
| 07 | Sources |

## Run it

**Without anything installed:** open `site/index.html` in Chrome or Edge. Everything works from the file, including the presenter view. No internet connection is needed (only the source links go online).

**With a local server** (Node.js 18 or newer):

```bash
npm run dev
```

Then open http://localhost:8080. The server also sends the same security headers as the live site (`site/_headers`).

## Presenting

1. Connect the projector as an **extended** display (not mirrored).
2. Open the presentation and move the window to the projector. Press **F** for fullscreen.
3. Press **P** to open the presenter view. Keep it on the laptop screen: it shows the notes for the current step, what comes next, a timer and Back/Next buttons.
4. Press **→** or **Space** to go forward.

| Key | Action |
|---|---|
| → ↓ Space Enter PageDown | Next step |
| ← ↑ Shift+Space Backspace PageUp | Previous step |
| Home or R | Restart from the title |
| End | Last slide |
| 1–8 | Jump to a slide |
| F | Fullscreen on or off |
| Esc | Leave fullscreen, black screen or help |
| P | Presenter view |
| B or . | Black screen |
| L | Light mode (fewer effects) |
| ? or H | Show the shortcuts |

The controls in the bottom corner appear when the mouse moves and fade out again. Most presentation clickers send → / ← or PageDown / PageUp, so they work too.

**Light mode.** If a computer is too slow for the full animation, the presentation switches to light mode by itself and shows a short message. Press **L** to switch by hand. Add `?quality=full` or `?quality=lite` to the address to override the automatic choice.

**Links to a step.** The address shows the position as `#slide.step`, for example `index.html#3.2`, so a reload keeps your place.

**Fallbacks.** Without JavaScript, or on a narrow phone screen, the slides are shown as a normal readable page. Without canvas support a static network image replaces the animation. Reduced-motion settings in the operating system are respected.

### Before the presentation

- Do a full run-through on the classroom computer and projector.
- Use Chrome or Edge. Firefox and Safari have not been tested.
- Keep a copy of the `site` folder on a USB stick. It works offline.

## Project structure

```
site/                    Everything that is published
  index.html             All slides, diagrams and speaker notes
  presenter.html         Presenter view (notes, timer, remote buttons)
  _headers               Security and cache headers (read by Cloudflare)
  robots.txt             Asks search engines not to index the site
  assets/css/            main.css (presentation), presenter.css
  assets/js/             boot, deck (navigation), scene (network animation),
                         game (platform game demo), sync (window link), presenter
  assets/fonts/          Archivo and JetBrains Mono (self-hosted, OFL licence)
  assets/img/            favicon and the static fallback network image
scripts/
  serve.mjs              Local server without dependencies
  test.mjs               Browser tests (Playwright)
  make-fallback.mjs      Regenerates assets/img/network.svg
wrangler.toml            Cloudflare settings (published folder: site)
```

## Editing the content

All text is in `site/index.html`, one `<section class="slide">` per slide.

- **Speaker notes:** `<aside class="notes">` inside each slide. A paragraph with `data-step="2"` is highlighted in the presenter view at step 2. The audience never sees the notes.
- **Steps:** `data-appear="2"` shows an element from step 2. `data-until="2"` hides it after step 2. `data-active="1,3"` or `data-active="2-4"` highlights it in those steps and dims the other items. The number of steps per slide is worked out from these attributes.
- **Diagrams:** a `.dnode` is a point on the 1920×1080 stage (`data-x`, `data-y`, `data-kind`, `data-label`), and a `.dedge` connects two nodes (`data-from`, `data-to`, optional `data-bend` and `data-flow`). The glow is drawn on the canvas and the label stays normal HTML text.
- **Background shape:** `data-formation` on a slide chooses the network formation (`brain`, `helix`, `ring`, `orbit`, `lattice`, `expand`, `drift`).
- **Colour theme:** `data-theme="violet"` or `data-theme="green"` on a slide. Slides 1–4 are violet and the presentation turns green from slide 5; the network, glows and page colours blend over about two seconds when the theme changes. The colours are defined at the top of `main.css` and in `THEMES` in `scene.js`.

Run the tests after changes.

## Tests

The tests need Playwright and Chromium. They are not added as a dependency, so publishing stays install-free:

```bash
npm install --no-save playwright
```

```bash
npx playwright install chromium
```

```bash
npm test
```

They check:

- every slide and step, and all keyboard shortcuts
- fullscreen, black screen, help and light mode
- that no text overflows the 16:9 stage
- the presenter view, both over http and from a file
- screen sizes from 844×390 to 2560×1440, plus a phone in portrait
- no JavaScript, no canvas, reduced motion and a slow computer
- that the Content Security Policy blocks nothing
- the exact source links, and that there are no console errors

To save a screenshot of every step, run `SHOTS=test-shots npm test`.

## Deploying to Cloudflare

The site is published as a **Cloudflare Worker with static assets**: Cloudflare serves the `site` folder directly, and no Worker code runs. It fits the free Workers plan. It uses no databases, storage, secrets or environment variables, and it does not touch any other Cloudflare project.

`wrangler.toml` holds the settings:

- `name` must match the Worker's name in the Cloudflare dashboard (`school-presentation-submission`).
- `[assets] directory = "./site"` is the folder that is published.
- `workers_dev = true` serves the site at `https://school-presentation-submission.<your-subdomain>.workers.dev`.

**Visibility.** A `workers.dev` address can be opened by anyone who has the link. The headers and `robots.txt` ask search engines not to index it, but that is not access control. To limit access to certain people, turn on Cloudflare Access for the Worker (Worker → Settings → Domains & Routes). Check the plan and price before you turn it on.

### Automatic deploys from GitHub (current setup)

The Worker is connected to this repository with Workers Builds:

- Branch: `main`
- Build command: *(empty)*
- Deploy command: `npx wrangler deploy`
- Root directory: `/`

Every push to `main` publishes the site again. You can follow the builds in the dashboard under **Workers & Pages → school-presentation-submission → Deployments**.

### Deploy from your computer

```bash
npx wrangler login
```

```bash
npx wrangler deploy
```

After deploying, open the address, press **F** and go through every slide once. Then open the presenter view with **P**.

## Sources

The presentation uses only these three sources:

1. Anthropic (2024). *Building effective agents.* https://www.anthropic.com/research/building-effective-agents
2. OpenAI (2026). *A practical guide to building agents.* https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/
3. Zhang, Z., Bo, X., Ma, C., Li, R., Chen, X., Dai, Q., Zhu, J., Dong, Z. & Wen, J.-R. (2024). *A Survey on the Memory Mechanism of Large Language Model based Agents.* https://arxiv.org/abs/2404.13501

## Fonts

- [Archivo](https://github.com/Omnibus-Type/Archivo), © The Archivo Project Authors, SIL Open Font License 1.1
- [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), © The JetBrains Mono Project Authors, SIL Open Font License 1.1

The licence texts are in `site/assets/fonts/`.

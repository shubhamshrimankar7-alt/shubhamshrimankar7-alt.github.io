# Shubham Shrimankar — Portfolio

Static personal portfolio for Shubham Shrimankar: Business, Financial, and Geopolitical Analysis. Telecom QC professional building expertise in data, financial and geopolitical analysis.

Live site: [https://shubhamshrimankar7-alt.github.io](https://shubhamshrimankar7-alt.github.io)

Research desks on this site:

- [India Geopolitical Risk Calculator](https://shubhamshrimankar7-alt.github.io/risk/) — theatre scores, delayed Indian market prints, and scenario ranges.
- [Indian Stock Quant](https://shubhamshrimankar7-alt.github.io/quant/)
- [India Geopolitical Shock Study](https://shubhamshrimankar7-alt.github.io/shock-study/)
- [Paper Trading Desk](https://shubhamshrimankar7-alt.github.io/desk/)
- [Reports](https://shubhamshrimankar7-alt.github.io/reports/)

GitHub Actions refreshes delayed market and risk data at 07:00 IST every day and at 16:30 IST on weekdays. Values are delayed prints, not live ticks.

GitHub Pages publishes the files at the repository root from the `main` branch. There is no build step.

## Local preview

From the repository root:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open [http://127.0.0.1:8000](http://127.0.0.1:8000).

## How to add a new project

Projects are data-driven. The page reads `data/projects.json` and renders cards plus case-study views automatically.

1. Add screenshots under `assets/projects/`.
2. Open `data/projects.json`.
3. Copy the existing project object and fill in the new entry.
4. Keep `id` unique and URL-safe, for example `market-notes-app`.
5. Set `category` to `Business`, `Financial`, or `Geopolitical` so the project appears under the matching filter tab. Empty category tabs stay hidden until that category has at least one project.
6. Commit and push to `main`. After GitHub Pages updates, the new card and case study appear on the site.

Required fields:

| Field | Purpose |
| --- | --- |
| `id` | Unique slug used in `#/projects/<id>` |
| `category` | Focus area: `Business`, `Financial`, or `Geopolitical` |
| `title` | Project name |
| `tagline` | One-line summary on the card |
| `description` | Short overview |
| `problem` | Case study: the problem |
| `built` | Case study: what you built |
| `result` | Case study: the result |
| `features` | Array of feature strings |
| `tech` | Array of tech-stack strings |
| `status` | For example `Live` or `In progress` |
| `liveUrl` | Public URL, or `""` if none |
| `repoUrl` | Repository URL, or `""` if none |
| `image` | Card and case-study cover image |
| `images` | Gallery array of `{ "src", "alt", "caption" }` |
| `date` | `YYYY-MM` or `YYYY-MM-DD` |
| `featured` | `true` to use the wide featured layout |
| `disclaimer` | Optional note shown on the case study |

Example skeleton:

```json
{
  "id": "example-project",
  "category": "Business",
  "title": "Example Project",
  "tagline": "One-line summary.",
  "description": "Short overview.",
  "problem": "What problem this solves.",
  "built": "What you built.",
  "result": "What the finished work does.",
  "features": ["Feature one", "Feature two"],
  "tech": ["Python", "SQL"],
  "status": "Live",
  "liveUrl": "https://example.com",
  "repoUrl": "",
  "image": "assets/projects/example-cover.jpg",
  "images": [
    { "src": "assets/projects/example-cover.jpg", "alt": "Example Project interface" }
  ],
  "date": "2026-12",
  "featured": false,
  "disclaimer": ""
}
```

## Open Source section

The Repositories section fetches public repos for `shubhamshrimankar7-alt` from the GitHub API in the browser. Results are cached in `localStorage`. If GitHub rate-limits the request, the site shows the last cached list or a link to the profile. New public repositories appear automatically.

## Files

- `index.html` — page structure and SEO metadata
- `styles.css` — black theme, layout, and motion
- `script.js` — navigation, project rendering, case studies, and GitHub fetch
- `data/projects.json` — project source of truth
- `assets/` — screenshots and Open Graph image
- `favicon.svg` — site icon
- `.nojekyll` — tells GitHub Pages to serve the files as-is

# Shubham Shrimankar — Personal Research Site

Static personal website for Shubham Shrimankar: Data Analyst and independent financial, macro, and geopolitical research.

Live site: [https://shubhamshrimankar7-alt.github.io](https://shubhamshrimankar7-alt.github.io)

## How it is served

This repository is a GitHub Pages user site. GitHub Pages publishes the files at the repository root from the `main` branch. There is no build step.

Required files at the root:

- `index.html` — page structure and content
- `styles.css` — layout and visual system
- `script.js` — navigation, toolkit filters, and methodology stepper
- `favicon.svg` — site icon
- `.nojekyll` — tells GitHub Pages to serve the files as-is

After this work is merged to `main`, GitHub Pages serves the site at the URL above.

## Local preview

From the repository root:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open [http://127.0.0.1:8000](http://127.0.0.1:8000).

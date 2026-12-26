# Vibeware homepage

A single static page. The wordmark is a WebGL 2 sand simulation: move the pointer to rake it, press and hold to vibrate it.

## Build

Needs [Bun](https://bun.sh). There are no dependencies to install.

```sh
cp .env.example .env   # then fill it in
bun run build          # writes dist/
npx serve dist         # preview, needs Node
```

`index.html` is a template, so open the built page in `dist/` rather than the one in the root.

## Projects and people

Both lists come from environment variables and are written into the page at build time. Rebuild after changing them.

| Variable | Format |
| --- | --- |
| `PROJECTS` | JSON array of `{"name", "url", "description"}`. The name links to `url`. |
| `PEOPLE` | Comma-separated GitHub usernames. |

Each list is shown in the order given. Both variables are required.

In `.env`, `PROJECTS` is wrapped in backticks so that descriptions can contain apostrophes.

## Discord preview

`build.js` also writes a [component embed](https://docs.discord.com/developers/link-previews/component-embeds) with everyone in `PEOPLE`. Discord caches previews for about 30 minutes; add `?v=2` to the link to see a change sooner, or use the [Embed Debugger](https://discord.com/developers/embeds). Other sites use the Open Graph tags in `index.html`.

## Deploy

The site is a Cloudflare Worker that serves `dist/` at [vibewa.re](https://vibewa.re), configured in `wrangler.jsonc`.

```sh
npx wrangler deploy
```

This builds first, using the `PROJECTS` and `PEOPLE` in your local `.env`, so check they're current. Pushing to GitHub doesn't deploy.

## Files

- `index.html`, `style.css`: the page
- `plate.js`: the sand simulation
- `tokens.js`: the count of tokens used today, from [Tokenware](https://github.com/vibewa-re/tokenware)
- `build.js`: fills in the template and copies everything to `dist/`. New top-level files need adding to `ASSETS` in it.

The font is [Jersey 10](https://github.com/scfried/soft-type-jersey), under the [SIL Open Font License](fonts/OFL.txt).

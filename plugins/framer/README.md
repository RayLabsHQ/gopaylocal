# GoPayLocal for Framer

A [Framer plugin](https://www.framer.com/developers/plugins-introduction) that adds
the banner script to the end of every page of a Framer site with
[`framer.setCustomCode`](https://www.framer.com/developers/reference/plugins-set-custom-code),
so nobody pastes custom code. It writes the same tag the docs show
([`src/snippet.ts`](src/snippet.ts)), reads it back to show what is installed, and
can remove it. The code goes live when the site is published.

The site owner can switch the plugin's code off in Framer's site settings; the
plugin reads that (`getCustomCode()` reports it as `disabled`) and says so.

## Develop

```sh
cd plugins/framer
npm ci
npm run lint && npm test && npm run build
npm run dev
```

With `npm run dev` running, open a Framer project, turn on **Developer Tools** in
the Plugins menu and choose **Open Development Plugin**.

`@framer/plugin` is pinned to 4, the version Framer's own scaffolder
(`create-framer-plugin`) uses. Its type files don't compile on their own, so
`tsconfig.json` sets `skipLibCheck`.

## Release

`npm run pack` builds `plugin.zip`, which is uploaded in Framer's
[marketplace dashboard](https://www.framer.com/marketplace/dashboard/plugins/).
Updates are the same: a new `plugin.zip`. `framer.json` holds the plugin's id and
name.

# The version to click through

The same platform as one web page, with nothing to install. The screens, the rules and the database all run inside the visitor's browser, filled with the made-up buildings. It exists to show and discuss the platform, including on a phone.

```sh
npm run preview      # writes preview/out/, about 10 MB. Serve that folder, or publish it as a page.
```

- `build.mjs` packs the app's own code. Nothing is rewritten for the page, so it can't drift from the platform.
- `stubs/` stands in for the few things a browser doesn't have: addresses, cookies, files and Node's password functions.
- The sample is made when you build it, and the page's clock starts at that moment.
- Changes last until the page is reloaded, and nobody else sees them. It isn't a place to keep anything.
- There are no passwords worth protecting here: everyone can act as anyone.

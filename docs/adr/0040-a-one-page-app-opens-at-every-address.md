---
status: proposed
---
# A one-page app opens at every address

## Context

React and Vue apps make addresses such as `/about` in the browser. Ship stores the built files, and there is no file `about`. The app worked until somebody reloaded the page or shared such a link: then Ship answered "Not found".

## Decision

When a static site has exactly one HTML page, the `index.html` in its root, Ship answers a browser that asks for a page without a file of its own with that `index.html`.

A path with a file ending (`/assets/old.js`) and a request that does not ask for HTML still get a 404. A site with a `404.html` or a second page works as before.

## Alternatives

- **A setting, or a `_redirects` file as on other hosts.** Nobody knows they need it until a link breaks.
- **For every static site.** A site with several pages would show its home page for a mistyped address.

## Consequences

- A site that is one plain page shows that page for a mistyped address, with the code 200.
- An unknown address costs one more database query.

// The "Deploy to Flisk Ship" button for a repo's README, in the style of the flisk-cli-starter buttons
// (dark pill, icon box on the left, 32px high). It links to
// https://ship.flisk.si/deploy?url=https://github.com/<owner>/<name> (ADR 0056).
// The text is drawn with system fonts and a fixed textLength, so it keeps its width wherever it renders.
export const BUTTON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" height="32" viewBox="0 0 212 32" width="212" role="img" aria-label="Deploy to Flisk Ship">
  <title>Deploy to Flisk Ship</title>
  <rect x="0.5" y="0.5" width="211" height="31" rx="5.5" fill="#24292e" stroke="#444d56"/>
  <path d="m6.5.5h29.5v31h-29.5c-3.03757 0-5.5-2.4624-5.5-5.5v-20c0-3.03757 2.46243-5.5 5.5-5.5z" fill="#2f363d" stroke="#444d56"/>
  <g transform="translate(8 5)" fill="#fff">
    <path d="M10.2 1.5v13.3H3.4z"/>
    <path d="M11.8 3.6v11.2h6.2z"/>
    <path d="M1.6 16.6h17.8l-2.6 3.9H4.4z"/>
  </g>
  <text x="52" y="21" fill="#fff" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif" font-size="14" font-weight="500" textLength="146" lengthAdjust="spacingAndGlyphs">Deploy to Flisk Ship</text>
</svg>
`;

// Where a deploy button may be pressed so that the deploy starts by itself. Whole origins, and none that serves pages of other people:
// not pages.flisk.si, not *.flisk.sh.
const BUTTON_PAGES = ['https://github.com', 'https://flisk.sh', 'https://flisk.si', 'https://platform.flisk.si'];

// Did a person press a link on one of those pages to get here? The browser says it, and a page cannot forge these headers: Sec-Fetch-User is
// sent only for a real press, so a script or a frame does not count. A pressed link that another site redirects here does: it still began
// with a press on one of those pages (ADR 0056). Without an answer it is no, and Ship asks for a press.
export function isButtonPress(request, pages = BUTTON_PAGES) {
  const h = request.headers;
  if (h.get('sec-fetch-user') !== '?1' || h.get('sec-fetch-mode') !== 'navigate' || h.get('sec-fetch-dest') !== 'document') return false;
  try { return pages.includes(new URL(h.get('referer') ?? '').origin); } catch { return false; }
}

/**
 * The document view on the web (#4821, DS Б11, `ui/docViewer.tsx`): every «PDF» / «Открыть PDF» shows the sheet, nothing prints by
 * itself. `watchPrint(p)` counts every print call from now on (the page's and any frame's); `openedDoc(p, has?)` waits for the view
 * and returns the document's HTML (and checks nothing printed); `closeDoc(p)` closes the view; `printCount(p)`.
 */
async function watchPrint(p) {
  await p.evaluate(() => {
    window.__prints = 0;
    if (window.__printWatched) return;
    window.__printWatched = true;
    window.print = () => void window.__prints++;
    const d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");
    Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
      configurable: true,
      get() {
        const w = d.get.call(this);
        if (w && w.print !== window.print) w.print = window.print;
        return w;
      },
    });
  });
}

const printCount = (p) => p.evaluate(() => window.__prints ?? 0);

/** the view's document once it is read to the end (`has` — a text it must hold, e.g. the drawing's «<svg»), its HTML */
async function openedDoc(p, has = "", timeout = 8000) {
  await p.getByTestId("doc-view").locator("visible=true").first().waitFor({ timeout });
  const h = await p.waitForFunction(
    (has) => {
      const f = document.querySelector('[data-testid="doc-view-frame"]');
      const d = f?.contentDocument;
      // #4965 / #4888: the whole document, not its first pieces — a browser under load parses it in parts
      const b = d?.readyState === "complete" ? d.body : null;
      return b && b.innerHTML.length > 0 && b.innerHTML.includes(has) && f.offsetHeight > 0 ? d.documentElement.outerHTML : null;
    },
    has,
    { timeout },
  );
  // the view fades in (FullscreenOverlay): wait until it stands whole
  await p.waitForFunction(() => {
    for (let e = document.querySelector('[data-testid="doc-view"]'); e; e = e.parentElement) if (getComputedStyle(e).opacity !== "1") return false;
    return true;
  }, null, { timeout });
  return h.jsonValue();
}

async function closeDoc(p) {
  await p.getByTestId("doc-view-close").locator("visible=true").first().click();
  await p.getByTestId("doc-view").waitFor({ state: "detached", timeout: 4000 });
  // the window fades out and only then leaves the page (it would still take an Esc meant for a sheet under it)
  await p.getByTestId("doc-view-frame").waitFor({ state: "detached", timeout: 4000 });
}

module.exports = { watchPrint, printCount, openedDoc, closeDoc };

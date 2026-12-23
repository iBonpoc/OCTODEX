/**
 * #4965 / #4888: openedDoc returns the document only when the view's frame has READ IT TO THE END. A body with something in it
 * is not enough: a browser under load parses a document in pieces, and the specs check lines near the end (totals).
 * The fixture is the runner's own: a frame whose document arrives in two halves, 700 ms apart.
 */
const http = require("node:http");
const { openedDoc } = require("../docView.cjs");

exports.ownLayouts = true;
exports.run = async (h) => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    if (req.url === "/doc") {
      res.write(`<!doctype html><html lang="en"><body><p>first half</p>${" ".repeat(4096)}`);
      setTimeout(() => res.end('<p>the total</p></body></html>'), 700);
      return;
    }
    res.end('<!doctype html><body><div data-testid="doc-view"><iframe data-testid="doc-view-frame" src="/doc" style="width:300px;height:300px"></iframe></div></body>');
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    await h.page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "commit" });
    const html = await openedDoc(h.page);
    h.expect(/the total/.test(html), `the whole document, its end too (got ${html.length} characters)`);
  } finally {
    server.close();
  }
};

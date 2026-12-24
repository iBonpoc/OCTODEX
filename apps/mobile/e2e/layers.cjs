/**
 * What lies over the screen when a spec fails (#5200): a press that «does not go through» says nothing on the screenshot — an
 * invisible layer of a closed window is not seen there. Every fixed layer that covers most of the window and takes taps, and the
 * element under the middle of it.
 */
async function layersOver(page) {
  return page.evaluate(() => {
    const name = (e) => `${e.tagName.toLowerCase()}${e.getAttribute("data-testid") ? `[${e.getAttribute("data-testid")}]` : ""}${e.getAttribute("aria-modal") ? "[aria-modal]" : ""}${e.hasAttribute("inert") ? "[inert]" : ""}`;
    const big = [...document.querySelectorAll("body *")].filter((e) => {
      const s = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      return s.position === "fixed" && s.pointerEvents !== "none" && r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.5;
    });
    const mid = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    const path = [];
    for (let e = mid; e && e !== document.body && path.length < 6; e = e.parentElement) path.push(name(e));
    return [
      `fixed layers that take taps: ${big.map((e) => `${name(e)} opacity=${getComputedStyle(e).opacity} children=${e.childElementCount}`).join("; ") || "none"}`,
      `aria-modal: ${document.querySelectorAll('[aria-modal="true"]').length}`,
      `under the middle: ${path.join(" < ")}`,
    ].join("\n  ");
  });
}

module.exports = { layersOver };

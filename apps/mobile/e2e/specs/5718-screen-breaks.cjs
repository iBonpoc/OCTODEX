/**
 * #5718, breaks seen on the full shoot (nothing of the screens' order or words changes):
 * - «Объект · доступ»: the gate code lay over the access notes — in a window a labelled field takes its own height;
 * - «?» of «Новый клиент» led to «Работы»;
 * - the SMS of an estimate did not say the name the client knows (the demo said «GoRix:»), unlike the document.
 */
const { settle } = require("../settle.cjs");

exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  const db = await h.db();
  const bare = db.properties.find((x) => !x.accessNotes && !x.gateCode);
  await h.go(`/property/${bare.id}`);
  await p.getByText("Добавить код доступа").locator("visible=true").first().click();
  // the frames, not the text boxes: a field is what is seen
  const notes = h.sheet().locator("textarea").first().locator("xpath=..");
  const gate = h.sheet().locator("input").first().locator("xpath=..");
  await notes.waitFor({ timeout: 8000 });
  await settle(p); // the window is still coming in
  const a = await notes.boundingBox();
  const b = await gate.boundingBox();
  h.expect(a.y + a.height <= b.y, `the gate code stands under the notes, not over them: notes end ${Math.round(a.y + a.height)}, code starts ${Math.round(b.y)}`);

  // an estimate that waits for the client (e4): the words the SMS will carry, before the press
  await h.go("/estimate/e4");
  await p.getByTestId("est-send").locator("visible=true").first().click();
  const preview = p.getByTestId("send-preview").locator("visible=true").first();
  await preview.waitFor({ timeout: 8000 });
  const said = await preview.innerText();
  const name = db.company.dba || db.company.name;
  h.expect(said.includes(`${name}: `), `the SMS begins with the company's name as the client knows it: ${said.slice(0, 120)}`);
  // and what really goes out says the same: the SMS row opens the phone's messages with that text
  await p.evaluate(() => { window.__sent = []; window.open = (u) => { window.__sent.push(String(u)); return null; }; });
  await p.getByTestId("send-sms").locator("visible=true").first().click();
  await p.waitForFunction(() => window.__sent.length > 0, null, { timeout: 8000 });
  const sms = decodeURIComponent(await p.evaluate(() => window.__sent[0]));
  h.expect(sms.startsWith("sms:") && sms.includes(`${name}: `), `the SMS that goes out: ${sms.slice(0, 120)}`);

  await h.go("/client/edit");
  await p.getByRole("button", { name: /: Новый клиент$/ }).locator("visible=true").first().click(); // the screen's «?»
  await h.expectText(/Открыть «Клиенты»/, "the help of a new client leads to the clients");
};

/**
 * #4921 (rest of #4879): the places that joined `[address, city]` with a plain `join(", ")` say a town once, like the shared `joinAddress`.
 * An older property whose street already carries the town / state / ZIP was shown «5 Elm Ave, Clovis, CA 93611, Clovis, CA 93611».
 */
import { describe, expect, it } from "vitest";
import { makeSeed } from "../src/data/seed";
import { searchAll } from "../src/features/search";
import { taskSubject } from "../src/features/tasks/tasks";

const OLD = { address: "5 Elm Ave, Clovis, CA 93611", city: "Clovis, CA 93611" };

function world() {
  const db = makeSeed();
  const p = db.properties[0]!;
  Object.assign(p, OLD);
  return { db, p };
}

describe("one address line, each piece once — the rest of the places (#4921)", () => {
  it("search: the property's title", () => {
    const { db, p } = world();
    const hit = searchAll(db, "Elm Ave", "director").properties.find((h) => h.id === p.id);
    expect(hit?.title).toBe("5 Elm Ave, Clovis, CA 93611");
  });
  it("tasks: the property subject's label", () => {
    const { db, p } = world();
    expect(taskSubject(db, { subjectType: "property", subjectId: p.id }).label).toBe("5 Elm Ave, Clovis, CA 93611");
  });
  it("a plain property stays as it was", () => {
    const { db, p } = world();
    Object.assign(p, { address: "5 Elm Ave", city: "Clovis, CA 93611" });
    expect(taskSubject(db, { subjectType: "property", subjectId: p.id }).label).toBe("5 Elm Ave, Clovis, CA 93611");
  });
});

import { describe, expect, it } from "vitest";
import { contactStreet } from "../src/ui/contactRowRule";

// #4102 п.1 (design- and crm-reviewer 10.12): the client's row of a document shows only the street; a unit stays, the town and ZIP go
describe("unit:contactStreet — the street of a client's row (#4102 п.1)", () => {
  it("the town goes: «2207 Ocean Park Blvd, Santa Monica» → the street", () => {
    expect(contactStreet("2207 Ocean Park Blvd, Santa Monica")).toBe("2207 Ocean Park Blvd");
  });
  it("the town, the state and the ZIP go", () => {
    expect(contactStreet("2207 Ocean Park Blvd, Santa Monica, CA 90405")).toBe("2207 Ocean Park Blvd");
    expect(contactStreet("2207 Ocean Park Blvd, Santa Monica, CA, 90405-1234")).toBe("2207 Ocean Park Blvd");
  });
  it("a unit stays in the line (Apt / Unit / Ste / #)", () => {
    expect(contactStreet("2207 Ocean Park Blvd, Apt 4, Santa Monica")).toBe("2207 Ocean Park Blvd, Apt 4");
    expect(contactStreet("2207 Ocean Park Blvd, Apt 4")).toBe("2207 Ocean Park Blvd, Apt 4");
    expect(contactStreet("500 Main St, Unit B")).toBe("500 Main St, Unit B");
    expect(contactStreet("500 Main St, Ste 200, Burbank, CA 91502")).toBe("500 Main St, Ste 200");
    expect(contactStreet("500 Main St, # 12, Burbank")).toBe("500 Main St, # 12");
  });
  it("no town: the street as it is", () => {
    expect(contactStreet("4512 Ventura Canyon Ave")).toBe("4512 Ventura Canyon Ave");
  });
  it("only a town (no street): stays — the first part is never cut", () => {
    expect(contactStreet("Santa Monica")).toBe("Santa Monica");
  });
  it("Russian and Spanish addresses do not break", () => {
    expect(contactStreet("ул. Ленина 5, кв. 12, Москва")).toBe("ул. Ленина 5, кв. 12");
    expect(contactStreet("ул. Ленина 5, Москва")).toBe("ул. Ленина 5");
    expect(contactStreet("Calle Mayor 3, piso 2, Madrid")).toBe("Calle Mayor 3, piso 2");
    expect(contactStreet("Av. Reforma 222, Ciudad de México")).toBe("Av. Reforma 222");
    expect(contactStreet("Calle Mayor 3, 2º B, Madrid")).toBe("Calle Mayor 3, 2º B");
    // a unit without a digit (Cyrillic and Latin): kept by its word
    expect(contactStreet("ул. Ленина 5, офис Б, Москва")).toBe("ул. Ленина 5, офис Б");
    expect(contactStreet("500 Main St, Suite B, Burbank")).toBe("500 Main St, Suite B");
    expect(contactStreet("ул. Ленина 5, Квартал Северный")).toBe("ул. Ленина 5");
  });
  it("nothing — no line", () => {
    expect(contactStreet(undefined)).toBeUndefined();
    expect(contactStreet("")).toBeUndefined();
    expect(contactStreet(" , ")).toBeUndefined();
  });
});

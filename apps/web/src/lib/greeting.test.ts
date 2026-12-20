import { describe, expect, it } from "vitest";
import { addressName, greeting } from "./greeting";

describe("greeting", () => {
  it("follows the time of day", () => {
    expect(greeting(new Date(2027, 0, 1, 9))).toBe("Good morning");
    expect(greeting(new Date(2027, 0, 1, 14))).toBe("Good afternoon");
    expect(greeting(new Date(2027, 0, 1, 20))).toBe("Good evening");
  });
  it("uses first names, but keeps titles whole", () => {
    expect(addressName("Asha Rao")).toBe("Asha");
    expect(addressName("Prof. S. R. Gandhi")).toBe("Prof. S. R. Gandhi");
    expect(addressName("Dr Meera Iyer")).toBe("Dr Meera Iyer");
  });
});

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Markdown } from "./Markdown";

describe("Markdown", () => {
  it("renders fenced code without a language as a block, not an inline chip", () => {
    const { container } = render(<Markdown>{"```\nlw $t0, 0($s1)\nadd $t1, $t0, $t2\n```"}</Markdown>);
    const code = container.querySelector("pre code")!;
    expect(code.textContent).toContain("add $t1");
    expect(code.className).not.toContain("bg-slate-100");
  });
  it("styles inline code as a chip", () => {
    render(<Markdown>{"Use `lw` here"}</Markdown>);
    expect(screen.getByText("lw").className).toContain("bg-slate-100");
  });
  it("does not render raw HTML from model output", () => {
    const { container } = render(<Markdown>{'<img src=x onerror="alert(1)">hello'}</Markdown>);
    expect(container.querySelector("img")).toBeNull();
  });
  it("opens links in a new tab safely", () => {
    render(<Markdown>{"[docs](https://example.com)"}</Markdown>);
    const a = screen.getByRole("link", { name: "docs" });
    expect(a.getAttribute("rel")).toContain("noopener");
    expect(a.getAttribute("target")).toBe("_blank");
  });
});

describe("code blocks", () => {
  it("show the language and a copy button with the exact code", async () => {
    const { render: r, screen: sc } = await import("@testing-library/react");
    r(<Markdown>{"```python\nprint(1)\n```"}</Markdown>);
    expect(sc.getByText("python")).toBeTruthy();
    expect(sc.getByRole("button", { name: "Copy code" })).toBeTruthy();
  });
});

describe("textOf", () => {
  it("flattens nested children", async () => {
    const { textOf } = await import("./Markdown");
    expect(textOf(["a", <b key="b">b<i>c</i></b>, 1, null, false])).toBe("abc1");
  });
});

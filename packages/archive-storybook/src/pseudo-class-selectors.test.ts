import { expect, test } from "vitest";

import { addPseudoClassSelectors, splitSelectors } from "./pseudo-class-selectors";

test("adds class selectors for :active, :focus and :focus-visible", () => {
  expect(transform("a:active")).toBe("a:active, a.\\:active");
  expect(transform("a:focus")).toBe("a:focus, a.\\:focus");
  expect(transform("a:focus-visible")).toBe("a:focus-visible, a.\\:focus-visible");
});

test("leaves :hover and other pseudo-classes for rrweb-snapshot", () => {
  const selector = "a:hover, a:focus-within, a:activated, a.\\:focus";

  expect(transform(selector)).toBe(selector);
});

test("replaces all pseudo-classes of a selector at once", () => {
  expect(transform("a:focus:active, b:not(:focus), c")).toBe(
    "a:focus:active, b:not(:focus), c, a.\\:focus.\\:active, b:not(.\\:focus)",
  );
});

test("skips pseudo-classes in quoted strings and escapes", () => {
  expect(transform('[data-state=":focus"]:focus')).toBe(
    '[data-state=":focus"]:focus, [data-state=":focus"].\\:focus',
  );
  expect(transform("a[title='x:active']")).toBe("a[title='x:active']");
  expect(transform('a[title="\\":focus"]')).toBe('a[title="\\":focus"]');
  expect(transform('.a\\"b:focus')).toBe('.a\\"b:focus, .a\\"b.\\:focus');
  expect(transform(".a\\\\:focus")).toBe(".a\\\\:focus, .a\\\\.\\:focus");
});

test("transforms grouping and nested rules", () => {
  const nested = styleRule("&:focus");
  const media = { cssRules: [styleRule("a:focus")] };
  const parent = { ...styleRule("a"), cssRules: [nested] };

  addPseudoClassSelectors(root([media, parent]));

  expect(media.cssRules[0].selectorText).toBe("a:focus, a.\\:focus");
  expect(parent.selectorText).toBe("a");
  expect(nested.selectorText).toBe("&:focus, &.\\:focus");
});

test("transforms stylesheets only once", () => {
  const rule = styleRule("a:focus");
  const document = root([rule]);

  addPseudoClassSelectors(document);
  addPseudoClassSelectors(document);

  expect(rule.selectorText).toBe("a:focus, a.\\:focus");
});

test("transforms stylesheets of shadow roots and iframes", () => {
  const shadowRule = styleRule("a:focus");
  const iframeRule = styleRule("b:focus");

  const document = root(
    [],
    [
      { tagName: "DIV", shadowRoot: root([shadowRule]) },
      { tagName: "IFRAME", shadowRoot: null, contentDocument: root([iframeRule]) },
    ],
  );

  addPseudoClassSelectors(document);

  expect(shadowRule.selectorText).toBe("a:focus, a.\\:focus");
  expect(iframeRule.selectorText).toBe("b:focus, b.\\:focus");
});

test("skips cross-origin stylesheets", () => {
  const rule = styleRule("a:focus");
  const crossOrigin = {
    get cssRules(): never {
      throw new DOMException("Cannot access rules", "SecurityError");
    },
  };

  const document = {
    styleSheets: [crossOrigin, { cssRules: [rule] }],
    querySelectorAll: (): Element[] => [],
  } as unknown as Document;

  addPseudoClassSelectors(document);

  expect(rule.selectorText).toBe("a:focus, a.\\:focus");
});

test("splitSelectors splits by top-level commas", () => {
  expect(splitSelectors("a, b")).toEqual(["a", "b"]);
  expect(splitSelectors(":is(a, b):focus, c")).toEqual([":is(a, b):focus", "c"]);
  expect(splitSelectors('[title="a, b"], c')).toEqual(['[title="a, b"]', "c"]);
  expect(splitSelectors(".a\\,b, c")).toEqual([".a\\,b", "c"]);
});

function transform(selectorText: string) {
  const rule = styleRule(selectorText);
  addPseudoClassSelectors(root([rule]));

  return rule.selectorText;
}

function styleRule(selectorText: string) {
  return { selectorText } as { selectorText: string; cssRules?: unknown[] };
}

function root(rules: unknown[], elements: unknown[] = []) {
  return {
    styleSheets: [{ cssRules: rules }],
    querySelectorAll: () => elements,
  } as unknown as Document;
}

// TODO: Upstream fix in https://github.com/rrweb-io/rrweb/issues/1896

/**
 * Pseudo-classes that are captured as `pseudoClassIds` and re-applied as classes when rebuilding the
 * snapshot, e.g. `:focus` becomes `.\:focus`.
 *
 * rrweb-snapshot's `hackCss` option already does this for `:hover`.
 *
 * Escapes and quoted strings are matched first, so that they are skipped: neither `.\:focus` nor
 * `[title=":focus"]` contain a pseudo-class.
 */
const PSEUDO_CLASS =
  /(\\.|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|:(active|focus-visible|focus)(?![-\w])/g;

const processed = new WeakSet<CSSStyleSheet>();

/**
 * Adds a class-based selector for each pseudo-class selector in the stylesheets of `root`, its
 * shadow roots and iframes, so that elements can be forced to a pseudo-state by adding a class to them.
 *
 * Modifies the CSSOM instead of CSS text: no CSS parser needs to be bundled, and the declarations
 * are not re-serialized, as that loses `var()` shorthands.
 * Call this once the rebuilt nodes are connected, as stylesheets are parsed only then.
 */
export function addPseudoClassSelectors(root: Document | ShadowRoot): void {
  for (const stylesheet of Array.from(root.styleSheets)) {
    if (processed.has(stylesheet)) {
      continue;
    }

    processed.add(stylesheet);

    try {
      transformRules(stylesheet.cssRules);
    } catch {
      // Cross-origin stylesheets cannot be read
    }
  }

  for (const element of Array.from(root.querySelectorAll("*"))) {
    if (element.shadowRoot) {
      addPseudoClassSelectors(element.shadowRoot);
    }

    if (element.tagName.toLowerCase() === "iframe") {
      const contentDocument = (element as HTMLIFrameElement).contentDocument;

      if (contentDocument) {
        addPseudoClassSelectors(contentDocument);
      }
    }
  }
}

function transformRules(rules: CSSRuleList) {
  for (const rule of Array.from(rules)) {
    // Duck-typing instead of `instanceof`, as rules of iframes are from another realm
    if ("selectorText" in rule && typeof rule.selectorText === "string") {
      const selectors = splitSelectors(rule.selectorText);

      // Nothing is actually focused or active in the rebuilt snapshot, so replace all at once:
      // `a:focus:active` should match an element that has both `.\:focus` and `.\:active` classes
      const added = selectors
        .map((selector) => selector.replace(PSEUDO_CLASS, toClassSelector))
        .filter((transformed, index) => transformed !== selectors[index]);

      if (added.length > 0) {
        rule.selectorText = [...selectors, ...added].join(", ");
      }
    }

    // Grouping rules like `@media`, and nested style rules
    if ("cssRules" in rule && rule.cssRules) {
      transformRules(rule.cssRules as CSSRuleList);
    }
  }
}

/** Replacer for {@link PSEUDO_CLASS}: keeps skipped escapes and strings, e.g. `:focus` becomes `.\:focus` */
function toClassSelector(_match: string, skipped: string | undefined, pseudoClass: string) {
  return skipped ?? `.\\:${pseudoClass}`;
}

/** Splits a selector list by its top-level commas, e.g. not the ones of `:is(a, b)` */
export function splitSelectors(selectorText: string): string[] {
  const selectors: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;

  for (let index = 0; index < selectorText.length; index++) {
    const char = selectorText[index];

    if (char === "\\") {
      index++;
    } else if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "(" || char === "[") {
      depth++;
    } else if (char === ")" || char === "]") {
      depth--;
    } else if (char === "," && depth === 0) {
      selectors.push(selectorText.slice(start, index).trim());
      start = index + 1;
    }
  }

  selectors.push(selectorText.slice(start).trim());
  return selectors;
}

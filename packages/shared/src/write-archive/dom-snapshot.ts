import type { serializedElementNodeWithId, serializedNodeWithId } from "@rrweb/types";
import { NodeType } from "@rrweb/types";
import srcset from "srcset";

import type { DOMSnapshots, SavedSnapshot } from "../types";
import { removeLocalhostFromBaseUrl } from "../utils/filePaths";
import { isIframeSerializedNode } from "../utils/nodes";

// Matches `url(...)` function in CSS text, excluding data URLs
const CSS_URL_REGEX = /url\((?!['"]?(?:data):)['"]?([^'")]*)['"]?\)/gi;

/**
 * Wraps a snapshot from rrweb and handles post-processing to remap asset paths.
 */
export class DOMSnapshot {
  snapshot: serializedNodeWithId;
  pseudoClassIds: DOMSnapshots[string]["pseudoClassIds"];

  constructor({
    snapshot,
    pseudoClassIds,
  }: {
    snapshot: DOMSnapshots[string]["snapshot"] | string;
    pseudoClassIds: DOMSnapshots[string]["pseudoClassIds"];
  }) {
    if (Buffer.isBuffer(snapshot)) {
      const bufferAsString = snapshot.toString("utf-8");
      this.snapshot = JSON.parse(bufferAsString);
    } else {
      this.snapshot = JSON.parse(snapshot);
    }

    this.pseudoClassIds = pseudoClassIds;
  }

  async mapAssetPaths(sourceMap: Map<string, string>) {
    const savedSnapshot: SavedSnapshot = {
      snapshot: await this.mapNode(this.snapshot, sourceMap),
      pseudoClassIds: this.pseudoClassIds,
    };

    return JSON.stringify(savedSnapshot);
  }

  private async mapNode(node: serializedNodeWithId, sourceMap: Map<string, string>) {
    node = this.mapNodeAttributes(node, sourceMap);
    node = this.mapTextElement(node, sourceMap);

    if ("childNodes" in node) {
      node.childNodes = await Promise.all(
        node.childNodes.map(async (childNode) => {
          return this.mapNode(childNode, sourceMap);
        }),
      );
    }

    if (isIframeSerializedNode(node) && node.contentDocument) {
      node.contentDocument = await this.mapNode(node.contentDocument, sourceMap);
    }

    return node;
  }

  private mapNodeAttributes(node: serializedNodeWithId, sourceMap: Map<string, string>) {
    if (node.type === NodeType.Element) {
      if (node.attributes.src) {
        const mappedSrc = sourceMap.get(node.attributes.src as string);
        if (mappedSrc !== undefined) {
          node.attributes.src = mappedSrc;
        }
      }

      if (node.attributes.style) {
        const cssText = node.attributes.style as string;
        const mappedCssText = this.mapCssUrls(cssText, sourceMap);
        node.attributes.style = mappedCssText;
      }

      // This is how rrweb stores the contents of an external stylesheet
      // that it will put into a `style` tag on render
      if (node.attributes._cssText) {
        const cssText = node.attributes._cssText as string;
        const mappedCssText = this.mapCssUrls(cssText, sourceMap);
        node.attributes._cssText = mappedCssText;
      }

      if (["link", "use"].includes(node.tagName) && node.attributes.href) {
        const hrefVal = node.attributes.href as string;

        // SVGs and other href values can have an anchor which will not be included
        // in the source map lookup. We'll remove it to do the lookup and add it back
        // onto the found value.
        const hrefValAndAnchor = hrefVal.split("#");
        const mappedHref = sourceMap.get(hrefValAndAnchor[0]);
        if (mappedHref !== undefined) {
          hrefValAndAnchor[0] = mappedHref;
          node.attributes.href = hrefValAndAnchor.join("#");
        }
      }

      // When an image tag has the `srcset` attributes, the browser will choose one of the images
      // from the `srcset` list to load at render time based on the viewport size. To support this,
      // we parse the URLs in the `srcset` attribute and try to find a match in the asset map.
      // If a match is found, we'll overwrite the `src` attribute with the mapped asset path,
      // and we'll remove the `srcset` and `sizes` attributes because we'll only have captured
      // the one asset that the browser decided to load when this was rendered. We don't want
      // the browser to try to load one of the others when this snapshot is rendered in Chromatic
      // because we won't have archived them.
      if (node.tagName === "img" && node.attributes.srcset) {
        const srcsetValue = node.attributes.srcset as string;
        const currentSrc = this.mapSrcsetUrls(srcsetValue, sourceMap);
        if (currentSrc) {
          node.attributes.src = currentSrc;
          this.removeResponsiveImageAttributes(node.attributes);
        }
      }

      if (node.tagName === "picture") {
        this.mapPictureElement(node, sourceMap);
      }

      // If the element is a base tag, we remove the localhost from the href
      if (node.tagName === "base" && node.attributes.href) {
        node.attributes.href = removeLocalhostFromBaseUrl(node.attributes.href as string);
      }
    }

    return node;
  }

  private mapPictureElement(node: serializedElementNodeWithId, sourceMap: Map<string, string>) {
    const allSourceUrls: string[] = node.childNodes
      .filter((element) => this.isSourceElement(element))
      .map((childNode) => {
        // there can be multiple values in a single srcset, extract all of them
        const sourceSetValues = srcset.parse(
          (childNode.attributes?.srcset as string | undefined) ?? "",
        );
        return sourceSetValues.map((srcSetValue) => srcSetValue.url);
      })
      // since srcsets can have multiple values, we will have a nested array here
      .flat();

    // we have all of the raw URLs.
    const matchingUrl = allSourceUrls.find((sourceUrl) => {
      // find a url in the asset map... by which we mean in the sourceMap
      return sourceMap.has(sourceUrl);
    });

    // do any of my children match what is in there?
    if (matchingUrl) {
      // if so, blow away all <source> tags
      node.childNodes = node.childNodes.filter((childNode) => !this.isSourceElement(childNode));

      // replace the <img> tag's `src` with this asset-mapped URL
      const imageElement = node.childNodes.find(
        (childNode) => childNode.type === NodeType.Element && childNode.tagName === "img",
      ) as serializedElementNodeWithId;
      if (imageElement && imageElement.attributes) {
        // we're assuming that whatever was archived is an image URL
        // this should be the case (https://developer.mozilla.org/en-US/docs/Web/HTML/Element/source#srcset),
        // but noting it here as it'a an assumption
        imageElement.attributes.src = sourceMap.get(matchingUrl)!;
        this.removeResponsiveImageAttributes(imageElement.attributes);
      }
    }
  }

  private isSourceElement(
    childNode: serializedNodeWithId,
  ): childNode is serializedElementNodeWithId & serializedNodeWithId {
    return childNode.type === NodeType.Element && childNode.tagName === "source";
  }

  private mapTextElement(node: serializedNodeWithId, sourceMap: Map<string, string>) {
    if (node.type === NodeType.Text && node.isStyle) {
      if (node.textContent) {
        const mappedCssText = this.mapCssUrls(node.textContent, sourceMap);
        node.textContent = mappedCssText;
      }
    }

    return node;
  }

  private mapCssUrls(cssText: string, sourceMap: Map<string, string>) {
    return cssText.replace(CSS_URL_REGEX, (match, fullUrl) => {
      const mappedUrl = sourceMap.get(fullUrl);
      return mappedUrl === undefined ? match : match.replace(fullUrl, mappedUrl);
    });
  }

  private mapSrcsetUrls(srcsetValue: string, sourceMap: Map<string, string>) {
    const parsedSrcset = srcset.parse(srcsetValue);
    let currentSrc;
    parsedSrcset.forEach((set) => {
      if (sourceMap.has(set.url)) {
        currentSrc = sourceMap.get(set.url);
      }
    });

    return currentSrc;
  }

  private removeResponsiveImageAttributes(attributes: serializedElementNodeWithId["attributes"]) {
    // Remove srcset attributes since we'll only have the one that
    // loaded on render archived
    delete attributes.srcset;
    delete attributes.sizes;
  }
}

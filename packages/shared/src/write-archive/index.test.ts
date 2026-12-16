import { resolve } from "node:path";

import { NodeType } from "@rrweb/types";
import { afterEach, describe, expect, it, vi } from "vitest";

import { writeTestResult } from ".";
import * as filePaths from "../utils/filePaths";

vi.mock(import("../utils/filePaths"), async (importOriginal) => ({
  ...(await importOriginal()),
  ensureDir: vi.fn(),
  outputFile: vi.fn(),
  outputJSONFile: vi.fn(),
}));

const snapshotJson = {
  childNodes: [
    {
      type: NodeType.Element,
      attributes: {
        src: "http://localhost:3000/home/",
      },
    },
    {
      type: NodeType.Element,
      attributes: {
        src: "http://localhost:3000/img?src=some-path",
      },
    },
  ],
};

afterEach(() => {
  vi.resetAllMocks();
});

describe("writeTestResult", () => {
  it("successfully generates test results", async () => {
    await writeTestResult(
      // the default output directory in playwright
      {
        titlePath: ["file.spec.ts", "Test Story"],
        outputDir: resolve("test-results"),
        pageUrl: "http://localhost:3000/",
      },
      {
        home: {
          snapshot: Buffer.from(JSON.stringify(snapshotJson)),
          viewport: { height: 800, width: 800 },
          colorScheme: "dark",
          pseudoClassIds: {},
        },
      },
      { "http://localhost:3000/home": { statusCode: 200, body: Buffer.from("Chromatic") } },
      {
        diffThreshold: 5,
        pauseAnimationAtEnd: true,
      } as any,
    );
    expect(filePaths.ensureDir).toHaveBeenCalledTimes(1);
    expect(filePaths.outputFile).toHaveBeenCalledTimes(2);
    expect(filePaths.outputJSONFile).toHaveBeenCalledTimes(1);
    expect(filePaths.outputJSONFile).toHaveBeenCalledWith(
      resolve("./test-results/chromatic-archives/file-test-story.stories.json"),
      {
        stories: [
          {
            name: "home",
            globals: { viewport: "w800h800" },
            parameters: {
              __id: "file-test-story--home",
              chromatic: {
                colorScheme: "dark",
                diffThreshold: 5,
                pauseAnimationAtEnd: true,
                modes: { w800h800: { viewport: "w800h800" } },
              },
              server: { id: "file-test-story-home" },
              viewport: {
                defaultViewport: "w800h800",
                options: {
                  w800h800: {
                    name: "w800h800",
                    type: "tablet",
                    styles: { height: "800px", width: "800px" },
                  },
                },
              },
            },
          },
        ],
        title: "file/Test Story",
      },
    );
  });

  it("successfully generates test results with mapped source entries", async () => {
    const expectedMappedJson = {
      childNodes: [
        {
          type: NodeType.Element,
          attributes: {
            src: "/home/index.html",
          },
        },
        {
          type: NodeType.Element,
          attributes: {
            src: "/img-fe2b41833610050d950fb9112407d3b3.png",
          },
        },
      ],
    };

    await writeTestResult(
      // the default output directory in playwright
      {
        titlePath: ["file.spec.ts", "Toy Story"],
        outputDir: resolve("test-results"),
        pageUrl: "http://localhost:3000/",
      },
      {
        home: {
          snapshot: Buffer.from(JSON.stringify(snapshotJson)),
          viewport: { height: 800, width: 800 },
          colorScheme: "dark",
          pseudoClassIds: {},
        },
      },
      {
        "http://localhost:3000/home/": {
          statusCode: 200,
          body: Buffer.from(JSON.stringify(snapshotJson)),
        },
        "http://localhost:3000/img?src=some-path": {
          statusCode: 200,
          body: Buffer.from("image"),
          contentType: "image/png",
        },
      },
      {} as any,
    );

    expect(filePaths.ensureDir).toHaveBeenCalledTimes(1);
    expect(filePaths.outputJSONFile).toHaveBeenCalledTimes(1);
    expect(filePaths.outputFile).toHaveBeenCalledTimes(3);
    expect(filePaths.outputFile).toHaveBeenCalledWith(
      resolve(
        "./test-results/chromatic-archives/archive/file-toy-story-home.w800h800.snapshot.json",
      ),
      JSON.stringify({ snapshot: expectedMappedJson, pseudoClassIds: {} }),
    );
  });

  it("stores archives in custom directory", async () => {
    await writeTestResult(
      {
        titlePath: ["file.spec.ts", "Test Story"],
        // simulates setting a custom output directory in Playwright
        outputDir: resolve("some-custom-directory/directory"),
        pageUrl: "http://localhost:3000/",
      },
      {
        home: {
          snapshot: Buffer.from(JSON.stringify(snapshotJson)),
          viewport: { height: 800, width: 800 },
          colorScheme: "dark",
          pseudoClassIds: {},
        },
      },
      { "http://localhost:3000/home": { statusCode: 200, body: Buffer.from("Chromatic") } },
      {} as any,
    );
    expect(filePaths.ensureDir).toHaveBeenCalledTimes(1);
    expect(filePaths.outputFile).toHaveBeenCalledTimes(2);
    expect(filePaths.outputJSONFile).toHaveBeenCalledTimes(1);
    expect(filePaths.outputJSONFile).toHaveBeenCalledWith(
      resolve("./some-custom-directory/directory/chromatic-archives/file-test-story.stories.json"),
      expect.anything(),
    );
  });

  it("appends storiesFileId to stories file name", async () => {
    const write = () =>
      writeTestResult(
        {
          titlePath: ["file.test.ts"],
          outputDir: resolve("test-results"),
          pageUrl: "http://localhost:3000/",
          storiesFileId: "1_2",
        },
        {
          home: {
            snapshot: Buffer.from(JSON.stringify(snapshotJson)),
            viewport: { height: 800, width: 800 },
            colorScheme: "dark",
            pseudoClassIds: {},
          },
        },
        {},
        {} as any,
      );

    const first = await write();
    const second = await write();

    expect(first.storiesFile).toBe(
      resolve("./test-results/chromatic-archives/file-1-2.stories.json"),
    );
    expect(second.storiesFile).toBe(first.storiesFile);
  });

  it("sanitizes story titles", async () => {
    await writeTestResult(
      {
        titlePath: ["src/components/accordion.test.tsx", "<Accordion />", "opens and closes"],
        outputDir: resolve("test-results"),
        pageUrl: "http://localhost:3000/",
      },
      {
        home: {
          snapshot: Buffer.from(JSON.stringify({})),
          viewport: { height: 800, width: 800 },
          colorScheme: "dark",
          pseudoClassIds: {},
        },
      },
      {},
      {} as any,
    );

    const { title } = vi.mocked(filePaths.outputJSONFile).mock.calls[0][1];
    expect(title).toBe("src/components/accordion/<Accordion >/opens and closes");
  });

  describe("archive file system path windows", () => {
    it("handles system paths", async () => {
      await writeTestResult(
        {
          titlePath: ["file.spec.ts", "Test Story"],
          // simulates a system path (for windows)
          outputDir:
            "C:/Users/testuser/dev/test-results/dist/.playwright/apps/web-react-demo/test-output/",
          pageUrl: "http://localhost:3000/",
        },
        {
          home: {
            snapshot: Buffer.from(JSON.stringify(snapshotJson)),
            viewport: { height: 800, width: 800 },
            colorScheme: "dark",
            pseudoClassIds: {},
          },
        },
        {
          "http://localhost:3000/@fs/C:/Users/testuser/dev/test-results/node_modules/vite/dist/client/index.html":
            {
              statusCode: 200,
              body: Buffer.from("Chromatic"),
            },
        },
        {} as any,
      );

      expect(filePaths.outputFile).toHaveBeenCalledWith(
        "C:/Users/testuser/dev/test-results/dist/.playwright/apps/web-react-demo/test-output/chromatic-archives/archive/fs/C/Users/testuser/dev/test-results/node_modules/vite/dist/client/index.html",
        Buffer.from("Chromatic"),
      );
    });
  });

  describe("smart story naming", () => {
    it("derives story title from test info, using all of the title path", async () => {
      await writeTestResult(
        {
          titlePath: ["file.spec.ts", "A grouping", "Test Story"],
          outputDir: resolve("test-results"),
          pageUrl: "http://localhost:3000/",
        },
        {
          home: {
            snapshot: Buffer.from(JSON.stringify(snapshotJson)),
            viewport: { height: 800, width: 800 },
            colorScheme: "dark",
            pseudoClassIds: {},
          },
        },
        { "http://localhost:3000/home": { statusCode: 200, body: Buffer.from("Chromatic") } },
        {} as any,
      );
      expect(filePaths.outputJSONFile).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          title: "file/A grouping/Test Story",
        }),
      );
    });

    it("preserves dots in directories, describe blocks, and test titles", async () => {
      await writeTestResult(
        {
          titlePath: [
            "a.directory/file.spec.ts",
            ".someFunction",
            ".someFunction() calls something",
          ],
          outputDir: resolve("test-results"),
          pageUrl: "http://localhost:3000/",
        },
        {
          home: {
            snapshot: Buffer.from(JSON.stringify(snapshotJson)),
            viewport: { height: 800, width: 800 },
            colorScheme: "dark",
            pseudoClassIds: {},
          },
        },
        { "http://localhost:3000/home": { statusCode: 200, body: Buffer.from("Chromatic") } },
        {} as any,
      );
      expect(filePaths.outputJSONFile).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          title: "a.directory/file/.someFunction/.someFunction() calls something",
        }),
      );
    });

    it("preserves dots in file name, besides file extension (Playwright)", async () => {
      await writeTestResult(
        {
          titlePath: ["some.file.spec.ts", "Test Story"],
          outputDir: resolve("test-results"),
          pageUrl: "http://localhost:3000/",
        },
        {
          home: {
            snapshot: Buffer.from(JSON.stringify(snapshotJson)),
            viewport: { height: 800, width: 800 },
            colorScheme: "dark",
            pseudoClassIds: {},
          },
        },
        { "http://localhost:3000/home": { statusCode: 200, body: Buffer.from("Chromatic") } },
        {} as any,
      );
      expect(filePaths.outputJSONFile).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          title: "some.file/Test Story",
        }),
      );
    });

    it("preserves dots in file name, besides file extension (Cypress)", async () => {
      await writeTestResult(
        {
          titlePath: ["some.file.cy.ts", "Test Story"],
          outputDir: resolve("test-results"),
          pageUrl: "http://localhost:3000/",
        },
        {
          home: {
            snapshot: Buffer.from(JSON.stringify(snapshotJson)),
            viewport: { height: 800, width: 800 },
            colorScheme: "dark",
            pseudoClassIds: {},
          },
        },
        { "http://localhost:3000/home": { statusCode: 200, body: Buffer.from("Chromatic") } },
        {} as any,
      );
      expect(filePaths.outputJSONFile).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          title: "some.file/Test Story",
        }),
      );
    });

    it("removes file extension, even if .spec or .cy are not used", async () => {
      await writeTestResult(
        {
          titlePath: ["file.ts", "Test Story"],
          outputDir: resolve("test-results"),
          pageUrl: "http://localhost:3000/",
        },
        {
          home: {
            snapshot: Buffer.from(JSON.stringify(snapshotJson)),
            viewport: { height: 800, width: 800 },
            colorScheme: "dark",
            pseudoClassIds: {},
          },
        },
        { "http://localhost:3000/home": { statusCode: 200, body: Buffer.from("Chromatic") } },
        {} as any,
      );
      expect(filePaths.outputJSONFile).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          title: "file/Test Story",
        }),
      );
    });
  });
});

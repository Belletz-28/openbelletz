import { describe, expect, test } from "bun:test";
import { allSitemapUrls, changedUrls, KEY_RE, normalizeSite, payload, sitePageUrls, sitemapLocs } from "./indexnow";

const site = "https://example.org";

describe("indexnow", () => {
  test("validates key format", () => {
    expect(KEY_RE.test("abcd1234")).toBeTrue();
    expect(KEY_RE.test("abc-123-XYZ")).toBeTrue();
    expect(KEY_RE.test("short")).toBeFalse();
    expect(KEY_RE.test("bad_key!")).toBeFalse();
  });

  test("normalizes site origin", () => {
    expect(normalizeSite("https://example.org/")).toBe("https://example.org");
    expect(normalizeSite("https://example.org/subpath/")).toBe("https://example.org");
    expect(() => normalizeSite("ftp://example.org")).toThrow();
  });

  test("changedUrls includes published entries and skips drafts/missing files", () => {
    const files = [
      "src/content/journal/posts/it/hello.md",
      "src/content/journal/lab/en/draft-exp.md",
      "src/content/journal/research/en/deleted.md",
      "README.md",
    ];
    const map: Record<string, string | null> = {
      "src/content/journal/posts/it/hello.md": "---\ntitle: Hello\ndraft: false\n---\nbody",
      "src/content/journal/lab/en/draft-exp.md": "---\ntitle: Draft\ndraft: true\n---\nbody",
      "src/content/journal/research/en/deleted.md": null,
    };
    expect(changedUrls(files, (p) => map[p] ?? null, site)).toEqual([
      "https://example.org/it/journal/",
      "https://example.org/it/journal/posts/",
      "https://example.org/it/journal/posts/hello/",
    ]);
  });

  test("sitePageUrls returns localized home pages when home files change", () => {
    expect(sitePageUrls(["src/i18n/ui.ts"], site)).toEqual(["https://example.org/en/", "https://example.org/it/"]);
    expect(sitePageUrls(["README.md"], site)).toEqual([]);
  });

  test("sitemapLocs decodes XML entities", () => {
    const xml = `<urlset><url><loc>https://example.org/a?x=1&amp;y=2</loc></url></urlset>`;
    expect(sitemapLocs(xml)).toEqual(["https://example.org/a?x=1&y=2"]);
  });

  test("allSitemapUrls reads sitemap index and filters to the configured site", () => {
    const files: Record<string, string> = {
      "dist/sitemap-index.xml": `<sitemapindex><sitemap><loc>https://example.org/sitemap-0.xml</loc></sitemap></sitemapindex>`,
      "dist/sitemap-0.xml": `<urlset><url><loc>https://example.org/en/</loc></url><url><loc>https://other.test/x</loc></url></urlset>`,
    };
    expect(allSitemapUrls((p) => files[p] ?? null, "dist", site)).toEqual(["https://example.org/en/"]);
  });

  test("payload sets host and keyLocation", () => {
    expect(payload("abcd1234", ["https://example.org/en/"], site)).toEqual({
      host: "example.org",
      key: "abcd1234",
      keyLocation: "https://example.org/abcd1234.txt",
      urlList: ["https://example.org/en/"],
    });
  });
});

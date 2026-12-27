import { describe, expect, test } from "bun:test";
import { barChartSvg, chartAlt } from "./chart";
import { buildEntry, insertChart, slugify } from "./draft";
import { formatIt, numberSet, readings, unknownNumbers } from "./numbers";
import { checkDraft } from "./postcheck";
import type { RedactOptions } from "./redact";
import type { Candidate } from "./types";

const ro: RedactOptions = { denylist: ["Acmerag", "GBX-Solutions"], usernames: ["jdoe"], hostnames: [], publicRepos: [] };
const digest = "Gate: 2871 passed, 9 skipped in 3409.6s; 2.880 test riconciliati; PR #42 merged; 675,9 s su Linux";

const body = `## Cosa è successo

Il gate completo ha impiegato 3.409,6 secondi su Windows e 675,9 su Linux. I test riconciliati sono 2.880, con 2.871 passati.
Ho guardato dove va il tempo, file per file, e ho tolto le occorrenze doppie della raccolta. Ogni misura viene dai report JUnit del gate.
Il resto del lavoro della giornata è stato piccolo: correzioni di messaggi e di configurazione, senza effetti sui tempi.

## Cosa ho capito

Il tempo non si concentra in uno shard ma in pochi file. Tagliare gli shard non serve, serve guardare i file più pesanti.
Non ho ancora misurato quanto pesa l'avvio dell'interprete su Windows, quindi la causa resta un'ipotesi e la tratto come tale.
Su Linux la stessa suite gira in un container con due worker, e la differenza tra le due piattaforme resta grande.
Prima di cambiare il gate voglio vedere i numeri per file, non per shard, così la scelta è misurata e ripetibile.

## Prossimo passo

Misurare i tre file più pesanti uno alla volta, con e senza la cattura dal vivo, e confrontare i tempi con il gate di oggi.
Se il taglio regge, lo porto nel gate completo e ripeto la misura su entrambe le piattaforme, con lo stesso commit.
`;

const entry = (fm: string, b = body) => `---\n${fm}\n---\n\n${b}`;
const good = 'title: "Un gate di test che dura un\'ora"\ndescription: "Dove va il tempo del gate su Windows."\npubDate: 2026-12-20\ntags: [ai, testing]\ndraft: true\nformat: note';

describe("checkDraft", () => {
  test("a clean draft passes", () => {
    const r = checkDraft(entry(good), "posts", digest, ro);
    expect(r.privacy).toEqual([]);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });
  test("schema: missing description and bad date", () => {
    const r = checkDraft(entry('title: "x"\npubDate: ieri\ndraft: true'), "posts", digest, ro);
    expect(r.errors.some((e) => e.includes("description"))).toBeTrue();
    expect(r.errors.some((e) => e.includes("pubDate"))).toBeTrue();
  });
  test("must stay a draft", () => {
    expect(checkDraft(entry(good.replace("draft: true", "draft: false")), "posts", digest, ro).errors.join()).toContain("draft must be true");
  });
  test("template headings in order", () => {
    const swapped = body.replace("## Cosa ho capito", "## TMP").replace("## Prossimo passo", "## Cosa ho capito").replace("## TMP", "## Prossimo passo");
    expect(checkDraft(entry(good, swapped), "posts", digest, ro).errors.join()).toContain("template posts/note");
    expect(checkDraft(entry(good), "lab", digest, ro).errors.join()).toContain("## Ipotesi");
  });
  test("status only on lab", () => {
    expect(checkDraft(entry(`${good}\nstatus: running`), "posts", digest, ro).errors.join()).toContain("status");
  });
  test("denylisted name in any form is a privacy failure", () => {
    const r = checkDraft(entry(good, body.replace("piccolo", "piccolo su gbx solutions")), "posts", digest, ro);
    expect(r.privacy.join()).toContain("GBX-Solutions");
  });
  test("absolute paths and usernames are privacy failures", () => {
    expect(checkDraft(entry(good, `${body}\nFile: C:\\Users\\jdoe\\a.ts`), "posts", digest, ro).privacy.length).toBeGreaterThan(0);
    expect(checkDraft(entry(good, `${body}\nFile: D:\\work\\a.ts`), "posts", digest, ro).privacy.join()).toContain("absolute path");
    expect(checkDraft(entry(good, `${body}\nFile: /home/someone/a.ts`), "posts", digest, ro).privacy.length).toBeGreaterThan(0);
    expect(checkDraft(entry(good, `${body}\njdoe ha scritto`), "posts", digest, ro).privacy.join()).toContain("username");
  });
  test("links to private repos are privacy failures", () => {
    expect(checkDraft(entry(good, `${body}\n[repo](https://github.com/Belletz-28/indexit)`), "posts", digest, ro).privacy.join()).toContain("private repo");
  });
  test("sales and hype wording", () => {
    expect(checkDraft(entry(good, `${body}\nOffro servizi di consulenza.`), "posts", digest, ro).errors.join()).toContain("banned wording");
    expect(checkDraft(entry(good, `${body}\nUn vero game changer.`), "posts", digest, ro).errors.join()).toContain("game changer");
  });
  test("numbers not in the digest are flagged, formats are not", () => {
    const r = checkDraft(entry(good, body.replace("675,9", "712,4")), "posts", digest, ro);
    expect(r.warnings.join()).toContain("712,4");
    expect(r.warnings.join()).not.toContain("3.409,6");
  });
  test("numbers without the Italian thousands separator are flagged", () => {
    const r = checkDraft(entry(good, body.replace("2.880", "2880")), "posts", digest, ro);
    expect(r.warnings.join()).toContain("thousands separator: 2880");
    expect(checkDraft(entry(good, body.replace("piccolo", "piccolo nel 2026, porta `9933`")), "posts", digest, ro).warnings.join()).not.toContain("separator");
  });
  test("numbers inside image paths and DA VERIFICARE markers are ignored", () => {
    const b = body.replace("## Cosa ho capito", "![grafico](/journal/media/gate-2099.svg)\n\n[DA VERIFICARE: durata del 1234]\n\n## Cosa ho capito");
    const r = checkDraft(entry(good, b), "posts", digest, ro);
    expect(r.warnings.join()).not.toContain("2099");
    expect(r.warnings.join()).toContain("1 [DA VERIFICARE]");
  });
});

describe("numbers", () => {
  test("Italian and English readings", () => {
    expect(readings("3.409,6")).toEqual(["3409.6"]);
    expect(readings("3,409.6")).toEqual(["3409.6"]);
    expect(readings("2.880")).toContain("2880");
    expect(readings("2,880")).toContain("2880");
    expect(readings("8,07")).toEqual(["8.07"]);
  });
  test("unknownNumbers skips small integers", () => {
    expect(unknownNumbers("3 file e 4 shard, 77 test", numberSet("77"))).toEqual([]);
    expect(unknownNumbers("78 test", numberSet("77"))).toEqual(["78"]);
  });
  test("formatIt", () => {
    expect(formatIt(3409.6)).toBe("3.409,6");
    expect(formatIt(2880)).toBe("2.880");
    expect(formatIt(948)).toBe("948");
  });
});

describe("draft assembly", () => {
  const c: Candidate = {
    id: "2026-12-20-1", date: "2026-12-20", title: "t", section: "posts", why: "w", project: "p", numbers: [], tags: ["ai"], newTags: [],
    chart: { title: "Gate per piattaforma", unit: "s", bars: [{ label: "Windows", value: 3409.6 }, { label: "Linux", value: 675.9 }] }, image: "", score: 4, flags: [],
  };
  test("slugify", () => {
    expect(slugify("Un gate di test che dura un'ora su Windows: dove va il tempo")).toBe("gate-test-che-dura-ora-windows-dove-tempo");
    expect(slugify("Perché è così?")).toBe("perche-cosi");
    expect(slugify("Un profilo per le shards: +1829, -8 righe con Hy-MT3 7B")).toBe("profilo-per-shards-righe-con-mt3-7b");
  });
  test("frontmatter is deterministic and the chart goes in the first section", () => {
    const e = buildEntry(c, { title: 'Il "gate"', description: "d", body: `# Titolo\n\n${body}` }, "/journal/media/x.svg");
    expect(e).toContain('title: "Il \\"gate\\""');
    expect(e).toContain("draft: true\nformat: note");
    expect(e).not.toContain("# Titolo");
    const lines = e.split("\n");
    expect(lines.findIndex((l) => l.startsWith("![Barre"))).toBeGreaterThan(lines.indexOf("## Cosa è successo"));
    expect(lines.findIndex((l) => l.startsWith("![Barre")) < lines.indexOf("## Cosa ho capito")).toBeTrue();
    expect(checkDraft(e, "posts", digest, ro).errors).toEqual([]);
  });
  test("insertChart falls back to the first heading", () => {
    expect(insertChart("## A\n\ntesto\n\n## B", "IMG", "lab")).toBe("## A\n\ntesto\n\nIMG\n\n## B");
  });
  test("chart SVG escapes labels and formats values in Italian", () => {
    const svg = barChartSvg({ ...c.chart!, bars: [{ label: "a<b", value: 3409.6 }, { label: "c", value: 675.9 }] }, "Fonte: x");
    expect(svg).toContain("a&lt;b");
    expect(svg).toContain("3.409,6 s");
    expect(chartAlt(c.chart!)).toContain("Windows 3.409,6 s");
  });
});

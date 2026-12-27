// Number matching between model output and the digest, independent of Italian (1.234,5)
// or English (1,234.5) formatting. Every reading of an ambiguous token is kept, so the
// check is lenient on format and strict on value.

const TOKEN = /\d+(?:[.,]\d+)*/g;

/** All plausible numeric readings of one token, as canonical strings. */
export function readings(tok: string): string[] {
  const out = new Set<string>();
  const canon = (n: number): string => String(Math.round(n * 1e6) / 1e6);
  const dots = (tok.match(/\./g) ?? []).length;
  const commas = (tok.match(/,/g) ?? []).length;
  if (!dots && !commas) out.add(canon(Number(tok)));
  else if (dots && commas) {
    const lastDot = tok.lastIndexOf(".");
    const lastComma = tok.lastIndexOf(",");
    if (lastComma > lastDot) out.add(canon(Number(tok.replace(/\./g, "").replace(",", "."))));
    else out.add(canon(Number(tok.replace(/,/g, ""))));
  } else {
    const sep = dots ? "." : ",";
    const groups = tok.split(sep);
    // as thousands separator: every group after the first has 3 digits
    if (groups.slice(1).every((g) => g.length === 3)) out.add(canon(Number(groups.join(""))));
    // as decimal separator: only with a single separator
    if (groups.length === 2) out.add(canon(Number(`${groups[0]}.${groups[1]}`)));
    // dotted versions (1.2.3) also count by their parts
    if (groups.length > 2) for (const g of groups) out.add(canon(Number(g)));
  }
  return [...out].filter((x) => x !== "NaN");
}

export function numberSet(text: string): Set<string> {
  const set = new Set<string>();
  for (const m of text.matchAll(TOKEN)) for (const r of readings(m[0])) set.add(r);
  // parts of a token count too: "3.409,6" proves 3409.6 and also 3409
  for (const m of text.matchAll(/\d+/g)) set.add(String(Number(m[0])));
  return set;
}

/** Numbers in `text` that have no reading in `known`. Integers below `ignoreBelow` are skipped. */
export function unknownNumbers(text: string, known: Set<string>, ignoreBelow = 10): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(TOKEN)) {
    const tok = m[0];
    const rs = readings(tok);
    if (rs.every((r) => Math.abs(Number(r)) < ignoreBelow && Number.isInteger(Number(r)))) continue;
    if (!rs.some((r) => known.has(r))) out.push(tok);
  }
  return [...new Set(out)];
}

/** Italian formatting, as in the published entries: 2.880, 12.986 and 3.409,6. */
export function formatIt(n: number, decimals = Number.isInteger(n) ? 0 : 1): string {
  const [int, dec] = Math.abs(n).toFixed(decimals).split(".");
  const grouped = int!.length >= 4 ? int!.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : int!;
  return `${n < 0 ? "-" : ""}${grouped}${dec ? `,${dec}` : ""}`;
}

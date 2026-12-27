// Horizontal bar chart in the journal's house style (see public/journal/media/*.svg):
// paper background, monospace text, the largest bar in the accent colour.
import { formatIt } from "./numbers";
import type { ChartSpec } from "./types";

const FONT = "ui-monospace, 'JetBrains Mono', monospace";
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function barChartSvg(c: ChartSpec, source: string): string {
  const bars = c.bars.filter((b) => Number.isFinite(b.value) && b.value >= 0);
  const W = 760;
  const x0 = 230;
  const maxW = 410;
  const rowH = 30;
  const top = 92;
  const H = top + bars.length * rowH + 48;
  const max = Math.max(...bars.map((b) => b.value), 1);
  const decimals = bars.some((b) => !Number.isInteger(b.value)) ? 1 : 0;
  const unit = c.unit ? ` ${c.unit}` : "";
  const t = (x: number, y: number, s: string, extra = ""): string =>
    `<text x="${x}" y="${y}" font-size="13"${extra} fill="#17150f" font-family="${FONT}">${esc(s)}</text>`;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(c.title)}">`,
    `<rect width="${W}" height="${H}" fill="#f2eee5"/>`,
    `<text x="24" y="34" font-size="17" font-weight="700" fill="#17150f" font-family="${FONT}">${esc(c.title)}</text>`,
    `<line x1="24" y1="48" x2="736" y2="48" stroke="#d6cebd" stroke-width="1"/>`,
  ];
  bars.forEach((b, i) => {
    const y = top + i * rowH;
    const w = Math.max(1, (b.value / max) * maxW);
    out.push(t(220, y + 15, b.label.length > 26 ? `${b.label.slice(0, 25)}…` : b.label, ` text-anchor="end"`));
    out.push(`<rect x="${x0}" y="${y}" width="${w.toFixed(1)}" height="22" fill="${b.value === max ? "#ffc400" : "#faf8f3"}" stroke="#17150f" stroke-width="1.5"/>`);
    out.push(t(x0 + w + 8, y + 15, `${formatIt(b.value, decimals)}${unit}`));
  });
  out.push(`<text x="24" y="${H - 14}" font-size="11" fill="#6b6455" font-family="${FONT}">${esc(source)}</text>`);
  out.push("</svg>");
  return `${out.join("\n")}\n`;
}

/** Alt text that states every value, as the published entries do. */
export function chartAlt(c: ChartSpec): string {
  const decimals = c.bars.some((b) => !Number.isInteger(b.value)) ? 1 : 0;
  const unit = c.unit ? ` ${c.unit}` : "";
  return `Barre orizzontali, ${c.title}: ${c.bars.map((b) => `${b.label} ${formatIt(b.value, decimals)}${unit}`).join(", ")}`;
}

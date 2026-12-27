// Editorial templates for the journal: one structure per section (and per post format).
// Headings are Italian because the reference pipeline generates Italian drafts first.

export type JournalSection = "posts" | "research" | "lab";
export const postFormats = ["note", "free"] as const;
export type PostFormat = (typeof postFormats)[number];

export interface Template {
  /** H2 headings every published entry must contain, in this order. Extra H2 are allowed anywhere. */
  required: string[];
  /** Headings the writer may add when they help; never checked. */
  optional: string[];
  /** One line of guidance under each required heading in the new-entry skeleton. */
  guide: Record<string, string>;
}

export const templates = {
  "posts/note": {
    required: ["Cosa è successo", "Cosa ho capito", "Prossimo passo"],
    optional: ["Contesto", "Numeri", "Link"],
    guide: {
      "Cosa è successo": "Il fatto, in prima persona, con un numero o un comando che lo prova.",
      "Cosa ho capito": "La conclusione e il perché, compresi i dubbi.",
      "Prossimo passo": "Cosa cambio o cosa misuro dopo.",
    },
  },
  "posts/free": { required: [], optional: [], guide: {} },
  research: {
    required: ["Domanda", "Metodo", "Risultati", "Limiti", "Fonti"],
    optional: ["Contesto", "Dati", "Discussione", "Prossimo passo"],
    guide: {
      Domanda: "Una frase: cosa voglio scoprire e perché è importante.",
      Metodo: "Da dove vengono i dati, come li ho raccolti ed elaborati, cosa ho lasciato fuori.",
      Risultati: "La risposta, con i numeri che la sostengono. Separare il misurato dal dedotto.",
      Limiti: "Cosa questo lavoro non dimostra e cosa cambierebbe la conclusione.",
      Fonti: "Un elenco numerato con link.",
    },
  },
  lab: {
    required: ["Ipotesi", "Setup", "Risultato", "Prossimo passo"],
    optional: ["Contesto", "Costi", "Note"],
    guide: {
      Ipotesi: "Se cambio X, allora Y migliora di almeno Z, perché…",
      Setup: "Cosa ho eseguito, su cosa, con quali versioni e comandi: abbastanza per ripeterlo.",
      Risultato: "Cosa è successo, comprese le parti che contraddicono l’ipotesi.",
      "Prossimo passo": "Tenere, scartare o iterare. Se mi fermo, status abandoned e il perché.",
    },
  },
} satisfies Record<string, Template>;

export type TemplateKey = keyof typeof templates;

/** The template an entry follows. Posts without a format are notes. */
export function templateKey(section: JournalSection, format?: string): TemplateKey {
  if (section !== "posts") return section;
  return format === "free" ? "posts/free" : "posts/note";
}

/** Markdown body for a new entry: each required heading with its guidance line. */
export function skeleton(key: TemplateKey): string {
  const t: Template = templates[key];
  return t.required.map((h) => `## ${h}\n\n${t.guide[h] ?? ""}\n`).join("\n");
}

/** H2 headings of a Markdown body, outside fenced code. */
export function h2Headings(body: string): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  for (const line of body.split(/\r?\n/)) {
    const f = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (f) {
      if (fence === null) {
        fence = f[1]!;
        continue;
      }
      if (f[1]![0] === fence[0] && f[1]!.length >= fence.length && f[2]!.trim() === "") {
        fence = null;
        continue;
      }
    }
    if (fence !== null) continue;
    const m = line.match(/^ {0,3}##[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/);
    if (m) out.push(m[1]!);
  }
  return out;
}

/** Required headings missing from `headings`, checked as an ordered subsequence. */
export function missingHeadings(key: TemplateKey, headings: string[]): string[] {
  const missing: string[] = [];
  let i = 0;
  for (const h of templates[key].required as string[]) {
    const at = headings.indexOf(h, i);
    if (at < 0) missing.push(h);
    else i = at + 1;
  }
  return missing;
}

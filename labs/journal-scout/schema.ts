// Zero-dependency frontmatter validator matching the host journal schema.
import { postFormats } from "./editorial";

const STATUSES = ["running", "concluded", "abandoned"] as const;

const isEmpty = (v: unknown): boolean => v === undefined || (typeof v === "string" && v.trim() === "");

function isValidDate(v: unknown): boolean {
  if (v instanceof Date) return !Number.isNaN(v.getTime());
  if (typeof v !== "string" && typeof v !== "number") return false;
  const s = String(v).trim();
  if (!s) return false;
  return !Number.isNaN(Date.parse(s));
}

function isHttpUrl(v: unknown): boolean {
  if (typeof v !== "string") return false;
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/** Returns human-readable validation errors for journal frontmatter (empty array = valid). */
export function validateFrontmatter(data: Record<string, unknown>): string[] {
  const errors: string[] = [];

  if (typeof data.title !== "string" || data.title.length < 1 || data.title.length > 120) {
    errors.push("frontmatter title: must be a non-empty string (max 120 chars)");
  }
  if (typeof data.description !== "string" || data.description.length < 1 || data.description.length > 240) {
    errors.push("frontmatter description: must be a non-empty string (max 240 chars)");
  }
  if (!isValidDate(data.pubDate)) {
    errors.push("frontmatter pubDate: invalid date");
  }
  if (!isEmpty(data.updatedDate) && !isValidDate(data.updatedDate)) {
    errors.push("frontmatter updatedDate: invalid date");
  }
  if (data.tags !== undefined && (!Array.isArray(data.tags) || !data.tags.every((t) => typeof t === "string"))) {
    errors.push("frontmatter tags: must be an array of strings");
  }
  if (data.draft !== undefined && typeof data.draft !== "boolean") {
    errors.push("frontmatter draft: must be a boolean");
  }
  if (!isEmpty(data.format) && !(postFormats as readonly string[]).includes(String(data.format))) {
    errors.push(`frontmatter format: must be one of ${postFormats.join(", ")}`);
  }
  if (!isEmpty(data.status) && !(STATUSES as readonly string[]).includes(String(data.status))) {
    errors.push(`frontmatter status: must be one of ${STATUSES.join(", ")}`);
  }
  if (!isEmpty(data.repo) && !isHttpUrl(data.repo)) {
    errors.push("frontmatter repo: must be an http(s) URL");
  }
  if (!isEmpty(data.cover) && typeof data.cover !== "string") {
    errors.push("frontmatter cover: must be a string");
  }

  return errors;
}

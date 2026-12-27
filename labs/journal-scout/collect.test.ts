import { describe, expect, test } from "bun:test";
import { githubSlug, parseGitLog, parseSession, projectOf, promptText, signalsIn } from "./collect";
import { isTrivial, renderDigest } from "./extract";
import type { Digest } from "./types";

describe("git", () => {
  test("parseGitLog reads subject, body, numstat and areas", () => {
    const log = "\x1eabcdef1234567890\x1f2026-12-20T10:00:00+01:00\x1frefs/heads/feat/x\x1ffeat: add x\x1fbody line\n\nCo-Authored-By: A <a@b.c>\x1f\n\n10\t2\tsrc/lib/a.ts\n-\t-\tpublic/img.png\n3\t0\tREADME.md\n";
    const [c] = parseGitLog(log);
    expect(c!.sha).toBe("abcdef1234");
    expect(c!.ref).toBe("feat/x");
    expect(c!.body).toBe("body line");
    expect([c!.files, c!.insertions, c!.deletions]).toEqual([3, 13, 2]);
    expect(c!.areas[0]).toBe("src/lib");
  });
  test("githubSlug", () => {
    expect(githubSlug("https://github.com/Belletz-28/indexit.git")).toBe("Belletz-28/indexit");
    expect(githubSlug("git@github.com:o/r.git\n")).toBe("o/r");
    expect(githubSlug("https://gitlab.com/o/r")).toBe(undefined);
  });
});

describe("sessions", () => {
  test("promptText drops tool results, meta and wrappers", () => {
    expect(promptText({ message: { content: [{ type: "tool_result", content: "x" }] } })).toBe(null);
    expect(promptText({ isMeta: true, message: { content: "x" } })).toBe(null);
    expect(promptText({ message: { content: "<command-name>/ship</command-name><command-args></command-args>" } })).toBe("/ship");
    expect(promptText({ message: { content: "fai X<system-reminder>secret context</system-reminder>" } })).toBe("fai X");
  });
  test("projectOf folds worktrees and scratch folders into the repo", () => {
    expect(projectOf("C:\\a\\repo\\.claude\\worktrees\\feat-x", "d")).toBe("repo");
    expect(projectOf("C:/a/repo/.scratch/run-01", "d")).toBe("repo");
  });
  test("signalsIn", () => {
    expect(signalsIn("==== 2871 passed, 9 skipped in 3398.40s ====")).toEqual(["2871 passed, 9 skipped in 3398.40s"]);
    expect(signalsIn(" 51 pass\n 0 fail\n")).toEqual(["51 pass", "0 fail"]);
  });
  test("parseSession keeps the day's turns and their last assistant text", () => {
    const day = Date.parse("2026-12-20T00:00:00Z");
    const L = [
      { type: "user", timestamp: "2026-12-19T23:00:00Z", message: { content: "ieri" } },
      { type: "user", timestamp: "2026-12-20T09:00:00Z", cwd: "/x/repo", message: { content: "misura il gate" } },
      { type: "assistant", timestamp: "2026-12-20T09:01:00Z", message: { content: [{ type: "tool_use" }, { type: "text", text: "parto" }] } },
      { type: "user", timestamp: "2026-12-20T09:02:00Z", message: { content: [{ type: "tool_result", content: "12 passed in 3.1s" }] } },
      { type: "assistant", timestamp: "2026-12-20T09:03:00Z", message: { content: [{ type: "text", text: "fatto: 12 test" }] } },
      { type: "assistant", timestamp: "2026-12-20T09:04:00Z", isSidechain: true, message: { content: [{ type: "text", text: "subagent" }] } },
    ].map((x) => JSON.stringify(x));
    const s = parseSession(L, day, day + 86400000, "dir", 10)!;
    expect(s.project).toBe("repo");
    expect(s.turns).toEqual([{ prompt: "misura il gate", outcome: "fatto: 12 test" }]);
    expect(s.signals).toEqual(["12 passed in 3.1s"]);
    expect(s.toolCalls).toBe(1);
  });
});

describe("extract gate", () => {
  const empty: Digest = { date: "2026-12-20", generatedAt: "", redacted: true, repos: [], github: [], sessions: [], errors: [] };
  test("an empty day is trivial and never reaches the model", () => {
    expect(isTrivial(empty, 2)).toBeTrue();
    expect(isTrivial({ ...empty, github: [{ kind: "pr", repo: "a/b", public: false, title: "t", state: "open", url: "", body: "" }] }, 2)).toBeFalse();
  });
  test("renderDigest respects the size limit", () => {
    const big: Digest = { ...empty, sessions: [{ project: "p", turns: Array.from({ length: 50 }, () => ({ prompt: "x".repeat(400), outcome: "y".repeat(700) })), signals: [], prLinks: [], toolCalls: 0 }] };
    expect(renderDigest(big, 5000).length <= 5000).toBeTrue();
  });
});

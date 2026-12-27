import { describe, expect, test } from "bun:test";
import { leaks, looksOpaque, redactDigest, redactString, type RedactOptions } from "./redact";
import type { Digest } from "./types";

const o: RedactOptions = {
  denylist: ["Acmerag", "fakturix", "WidgetTracker", "GBX-Solutions"],
  usernames: ["jdoe"],
  hostnames: ["DESKTOP-7QX2LM"],
  publicRepos: ["belletz-28/belletz-28"],
};
const r = (s: string) => redactString(s, o);
const clean = (s: string) => expect(leaks(r(s), o)).toEqual([]);

describe("paths and accounts", () => {
  test("Windows home path, backslashes, with a denylisted folder", () => {
    const out = r("edited C:\\Users\\jdoe\\Desktop\\Acmerag\\src\\app.ts");
    expect(out).not.toMatch(/jdoe|Acmerag|C:/i);
    expect(out).toContain("~/Desktop");
  });
  test("forward slashes, Git Bash, WSL, macOS and Linux homes", () => {
    for (const p of ["C:/Users/jdoe/x/y.ts", "/c/Users/jdoe/x", "/mnt/c/Users/jdoe/x", "/Users/jdoe/x", "/home/jdoe/x"]) {
      expect(r(p)).not.toContain("jdoe");
      clean(p);
    }
  });
  test("Claude's encoded project folder name", () => {
    const out = r("projects/C--Users-jdoe-Desktop-WidgetTracker/abc.jsonl");
    expect(out).not.toMatch(/jdoe|WidgetTracker/i);
  });
  test("other drive paths keep only the last two segments", () => {
    expect(r("cache at D:\\data\\models\\big\\file.gguf")).toBe("cache at …/big/file.gguf");
  });
  test("username as a word only, not inside other words", () => {
    expect(r("jdoe ran the jdoesmith test")).toBe("[user] ran the jdoesmith test");
  });
  test("hostname", () => expect(r("built on DESKTOP-7QX2LM today")).toBe("built on [host] today"));
  test("private IPs go, loopback stays", () => {
    expect(r("192.168.1.20 and 10.0.0.5 and 127.0.0.1:9933")).toBe("[ip] and [ip] and 127.0.0.1:9933");
  });
});

describe("denylist", () => {
  test("any case and separator", () => {
    for (const s of ["Acmerag", "ACMERAG", "widget-tracker", "Widget Tracker", "widget_tracker", "GBX Solutions", "gbx_solutions", "GBXSolutions", "FakturIX"]) {
      expect(r(`work on ${s} today`)).toBe("work on [privato] today");
    }
  });
  test("inside identifiers and branch names", () => {
    const out = r("branch feat/acmerag-ingest and fakturix_v2.xml");
    expect(out).not.toMatch(/acmerag|fakturix/i);
  });
});

describe("links", () => {
  test("private repo links become a bare name", () => {
    expect(r("see https://github.com/Belletz-28/indexit/pull/3.")).toBe("see indexit (repo privato).");
  });
  test("denylisted owner in a link", () => {
    const out = r("https://github.com/GBX-Solutions/AgentUni.git");
    expect(out).not.toMatch(/GBX|github\.com/i);
  });
  test("public repo links stay", () => {
    expect(r("https://github.com/Belletz-28/Belletz-28/pull/8")).toBe("https://github.com/Belletz-28/Belletz-28/pull/8");
  });
});

describe("secrets and emails", () => {
  const secrets = [
    "ghp_aB3dE5fG7hI9jK1lM3nO5pQ7rS9tU1vW3xY5",
    "github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz",
    "sk-ant-api03-AbCdEfGhIjKlMnOpQrStUvWxYz012345",
    "AKIAIOSFODNN7EXAMPLE",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U",
    "Authorization: Bearer abcdefghijklmnop0123456789",
    "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\n-----END OPENSSH PRIVATE KEY-----",
    "xoxb-1234567890-abcdefghij",
  ];
  for (const s of secrets) test(`removes ${s.slice(0, 14)}…`, () => {
    expect(r(`value ${s} end`)).toContain("[secret]");
    clean(`value ${s} end`);
  });
  test("key=value secrets keep the key", () => {
    expect(r("API_KEY=abcd1234efgh5678")).toBe("API_KEY=[secret]");
    expect(r('password: "hunter2hunter2"')).toBe('password: "[secret]"');
  });
  test("credentials inside a connection string", () => {
    expect(r("postgres://admin:s3cr3tpw@db.local:5432/app")).toBe("postgres://[secret]@db.local:5432/app");
  });
  test("opaque mixed-case token without a known prefix", () => {
    expect(looksOpaque("Zq8Lw2Pn5Rt7Yv9Xc1Bm3Nk6Hj4Gf0Ds2Aq")).toBeTrue();
    expect(looksOpaque("C--Users-someone-Desktop-sdlc-orchestrator-4a2385")).toBeFalse();
  });
  test("emails, including co-author trailers", () => {
    expect(r("Co-Authored-By: Claude <noreply@anthropic.com>")).toBe("Co-Authored-By: Claude <[email]>");
  });
});

describe("things that must survive", () => {
  const keep = [
    "commit 680cdc7e1b2a3c4d5e6f708192a3b4c5d6e7f809 merged",
    "session 46734d29-3afd-4cc0-aea8-ab4110973cb6",
    "max_tokens: 1024 and input_tokens=123456",
    "author: Belletz",
    "3.409,6 secondi su 2.880 test",
    "Mellum2.1-12B-A2.5B-Thinking-Q4_K_M.gguf on port 9933",
    "2871 passed, 9 skipped in 3398.40s",
    "~/.claude/projects is fine",
  ];
  for (const s of keep) test(s, () => expect(r(s)).toBe(s));
});

describe("redactDigest", () => {
  const d: Digest = {
    date: "2026-12-20",
    generatedAt: "x",
    redacted: false,
    repos: [{ name: "Acmerag", remote: "Belletz-28/Acmerag", public: false, branches: ["main"], commits: [], truncated: 0 }],
    github: [{ kind: "pr", repo: "Belletz-28/indexit", public: false, number: 3, title: "t", state: "open", url: "https://github.com/Belletz-28/indexit/pull/3", body: "by jdoe@example.com" }],
    sessions: [{ project: "x", turns: [{ prompt: "C:\\Users\\jdoe\\x", outcome: "ok" }], signals: [], prLinks: [], toolCalls: 0 }],
    errors: [],
  };
  test("private remotes and URLs are dropped, everything redacted", () => {
    const out = redactDigest(d, o);
    expect(out.redacted).toBeTrue();
    expect(out.repos[0]!.remote).toBe(undefined);
    expect(out.repos[0]!.name).toBe("[privato]");
    expect(out.github[0]!.url).toBe("");
    expect(leaks(JSON.stringify(out), o)).toEqual([]);
  });
});

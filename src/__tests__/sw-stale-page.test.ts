import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const sw = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
const source = sw.slice(sw.indexOf("async function hasSavedAssets("), sw.indexOf("function isNavigationRequest("));

const page = (html: string) => ({ clone: () => ({ text: async () => html }) });
const check = (html: string, saved: string[]) =>
  runInNewContext(`${source}; hasSavedAssets(response)`, {
    response: page(html),
    caches: { match: async (url: string) => (saved.includes(url) ? {} : undefined) },
  }) as Promise<boolean>;

const HTML =
  '<link href="/_next/static/chunks/a-1.css?dpl=x"><script src="/_next/static/chunks/b~2.js"></script>' +
  '<script>self.__next_f.push(["\\"/_next/static/chunks/b~2.js\\""])</script>';

describe("saved pages after a deploy", () => {
  it("accepts a saved page only when all its styles and scripts are saved too", async () => {
    await expect(check(HTML, ["/_next/static/chunks/a-1.css", "/_next/static/chunks/b~2.js"])).resolves.toBe(true);
    await expect(check(HTML, ["/_next/static/chunks/b~2.js"])).resolves.toBe(false);
  });
});

/** Runs the real fetch handler against a slow network and one saved sign-in page. */
async function openSlowPage(savedAssets: string[]) {
  const listeners: Record<string, (event: unknown) => void> = {};
  const oldPage = { name: "old", ...page(HTML), headers: { get: () => "application/json" } };
  const fresh = { name: "fresh", ok: false };
  const pageCache = {
    match: async (key: unknown) => (key === "/login/" ? oldPage : undefined),
    keys: async () => [],
    put: async () => undefined,
  };
  let answer: Promise<unknown> = Promise.resolve();
  runInNewContext(sw, {
    self: {
      navigator: { onLine: true },
      addEventListener: (type: string, handler: (event: unknown) => void) => (listeners[type] = handler),
    },
    location: { hostname: "school.test" },
    URL,
    Response: class {},
    caches: {
      open: async () => pageCache,
      match: async (url: string) => (savedAssets.includes(url) ? {} : undefined),
    },
    // The network answers after the first deadline and before the second.
    fetch: () => new Promise((resolve) => setTimeout(() => resolve(fresh), 30)),
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms === 4000 ? 5 : ms === 20000 ? 200 : ms),
    clearTimeout,
  });
  listeners.fetch({
    request: {
      method: "GET",
      mode: "navigate",
      url: "https://school.test/dashboard/report-cards/",
      headers: { get: () => null },
    },
    respondWith: (value: Promise<unknown>) => (answer = value),
  });
  return ((await answer) as { name: string }).name;
}

it("waits for the current page instead of showing an old one with missing styles", async () => {
  await expect(openSlowPage([])).resolves.toBe("fresh");
});

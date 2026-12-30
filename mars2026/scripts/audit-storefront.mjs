// Run against a local production build with Playwright installed separately.
// This only opens public pages. Every measurement uses a fresh browser context.
import { chromium } from "playwright";

const port = Number(process.argv[2] || 3000);
const slug = process.argv[3] || "vvon-ii";
const pages = [
  ["/", "[data-wall-poster]"],
  ["/posters/" + encodeURIComponent(slug), "[data-detail-poster]"],
  ["/archive", "[data-archive-poster]"],
  ["/archive/list", ".archive-row"],
];

async function sample(browser, phone, path, selector) {
  const page = await browser.newPage({
    viewport: phone
      ? { width: 390, height: 844 }
      : { width: 1440, height: 900 },
    isMobile: phone,
    hasTouch: phone,
  });
  try {
    const response = await page.goto(`http://127.0.0.1:${port}${path}`, {
      waitUntil: "domcontentloaded",
    });
    if (!response?.ok()) throw new Error(`Failed to load ${path}`);
    await page.waitForSelector(selector);
    // Use the same window for lazy images and speculative requests on each run.
    await page.waitForTimeout(2500);
    const metrics = await page.evaluate(() => {
      const resources = performance.getEntriesByType("resource");
      const scripts = resources.filter((r) =>
        new URL(r.name).pathname.endsWith(".js"),
      );
      return {
        nodes: document.querySelectorAll("*").length,
        wall: document.querySelectorAll("[data-wall-poster]").length,
        archive: document.querySelectorAll("[data-archive-poster]").length,
        images: resources.filter((r) => r.name.includes("/render/image"))
          .length,
        jsBytes: scripts.reduce((total, r) => total + r.encodedBodySize, 0),
        routeRequests: resources.filter((r) =>
          new URL(r.name).searchParams.has("_rsc"),
        ).length,
      };
    });
    return {
      phone,
      path,
      htmlBytes: (await response.body()).length,
      ...metrics,
    };
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const phone of [true, false]) {
    for (const [path, selector] of pages) {
      console.log(JSON.stringify(await sample(browser, phone, path, selector)));
    }
  }
} finally {
  await browser.close();
}

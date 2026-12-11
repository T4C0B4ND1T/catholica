import { expect, test } from "@playwright/test";

const tabs = [
  { name: "Today", path: "/" },
  { name: "Sunday", path: "/sunday" },
  { name: "Mass", path: "/mass" },
  { name: "Prayers", path: "/prayers" },
  { name: "Me", path: "/me" },
];

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("five tabs are 44px+ tall, navigate, and mark the current page", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Primary" });
    for (const tab of tabs) {
      const link = nav.getByRole("link", { name: tab.name });
      const box = await link.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      await link.click();
      await expect(page).toHaveURL(new RegExp(`${tab.path === "/" ? "/$" : tab.path + "$"}`));
      await expect(link).toHaveAttribute("aria-current", "page");
    }
  });

  test("the bulletin is reached from Sunday, which stays the current tab", async ({ page }) => {
    await page.goto("/sunday");
    await page.getByRole("link", { name: "All bulletins and search" }).click();
    await expect(page).toHaveURL(/\/bulletin$/);
    const sunday = page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Sunday" });
    await expect(sunday).toHaveAttribute("aria-current", "page");
  });

  test("bar is fixed at the bottom and does not cover the last content", async ({ page }) => {
    await page.goto("/me");
    const bar = await page.getByRole("navigation", { name: "Primary" }).boundingBox();
    expect(bar!.y + bar!.height).toBeCloseTo(844, 0);
    const main = await page.locator("main").evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
    expect(main).toBeGreaterThanOrEqual(bar!.height);
  });

  test("manifest and icons are served", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.status()).toBe(200);
    const m = await res.json();
    expect(m.name).toBe("Catholica");
    expect(m.display).toBe("standalone");
    expect(m.theme_color).toBe("#FAFAF8");
    for (const icon of m.icons) expect((await request.get(icon.src)).status()).toBe(200);
  });
});

test.describe("iPhone in landscape", () => {
  test.use({ viewport: { width: 932, height: 430 } });

  test("keeps the phone layout's bar across the top", async ({ page }) => {
    await page.goto("/");
    const bar = await page.getByRole("navigation", { name: "Primary" }).boundingBox();
    expect(bar!.y).toBeLessThan(5);
    expect(bar!.width).toBeCloseTo(932, 0);
  });
});

for (const [name, width, height, railWidth] of [
  ["iPad", 820, 1180, 96],
  ["laptop", 1280, 800, 224],
] as const) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } });

    test("navigation is a full-height side rail and the page sits beside it", async ({ page }) => {
      await page.goto("/");
      const bar = await page.getByRole("navigation", { name: "Primary" }).boundingBox();
      expect(bar!.x).toBe(0);
      expect(bar!.width).toBe(railWidth);
      expect(bar!.height).toBeCloseTo(height, 0);
      const main = await page.locator("main").boundingBox();
      expect(main!.x).toBeGreaterThanOrEqual(railWidth);
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(width);
    });

    test("tabs navigate and mark the current page", async ({ page }) => {
      await page.goto("/");
      const nav = page.getByRole("navigation", { name: "Primary" });
      for (const tab of tabs) {
        const link = nav.getByRole("link", { name: tab.name });
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await link.click();
        await expect(page).toHaveURL(new RegExp(`${tab.path === "/" ? "/$" : tab.path + "$"}`));
        await expect(link).toHaveAttribute("aria-current", "page");
      }
    });
  });
}

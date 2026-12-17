import { expect, test } from "@playwright/test";
import type { ApiMock } from "./apiMock";
import { createApiMock, prepareE2EPage, TEST_CLOCK_ISO } from "./apiMock";
import { DEBT_ID } from "./fixtures";

interface SmokePage {
  name: string;
  path: string;
  title: string;
  heading: string | null;
  keyText: string;
  activeTab: string | null;
}

const PAGES: SmokePage[] = [
  {
    name: "dashboard",
    path: "index.html",
    title: "สมุดบัญชีครอบครัว",
    heading: "สมุดบัญชีครอบครัว",
    keyText: "ยอดสุทธิ (เขาติดเรา − เราติดเขา)",
    activeTab: "index.html",
  },
  {
    name: "transaction form",
    path: "tx.html",
    title: "บันทึกธุรกรรม",
    heading: "บันทึกธุรกรรม",
    keyText: "จำนวนเงิน",
    activeTab: "tx.html?view=list",
  },
  {
    name: "debts",
    path: "debts.html",
    title: "หนี้สิน",
    heading: "หนี้สิน",
    keyText: "ยอดสุทธิ (เขาติดเรา − เราติดเขา)",
    activeTab: "debts.html",
  },
  {
    name: "debt detail",
    path: `debt.html?id=${DEBT_ID}`,
    title: "รายละเอียดหนี้",
    heading: "รายละเอียดหนี้",
    keyText: "ประวัติรายการ",
    activeTab: "debts.html",
  },
  {
    name: "settings",
    path: "settings.html",
    title: "ตั้งค่า",
    heading: "ตั้งค่า",
    keyText: "สมาชิกในครอบครัว",
    activeTab: "settings.html",
  },
  {
    name: "admin",
    path: "admin.html",
    title: "จัดการครอบครัว",
    heading: "จัดการครอบครัว",
    keyText: "สมาชิกที่ใช้งาน",
    activeTab: "settings.html",
  },
  {
    name: "onboarding",
    path: "onboarding.html",
    title: "ผูกบัญชีครอบครัว",
    heading: null,
    keyText: "ผูกบัญชีกับครอบครัว",
    activeTab: null,
  },
];

let api: ApiMock;

function collectErrors(page: import("@playwright/test").Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test.beforeEach(async ({ page }) => {
  api = createApiMock();
  await prepareE2EPage(page, api);
  await page.clock.setFixedTime(new Date(TEST_CLOCK_ISO));
});

for (const spec of PAGES) {
  test(`${spec.name} renders chrome, content, and tabbar without errors`, async ({ page }) => {
    const errors = collectErrors(page);
    const chartRequests: string[] = [];
    page.on("request", (request) => {
      if (/chart\.(?:js|umd)/i.test(request.url())) chartRequests.push(request.url());
    });

    await page.goto(spec.path);
    await expect(page).toHaveTitle(spec.title);

    if (spec.heading) {
      await expect(page.locator("header.topbar h1")).toHaveText(spec.heading);
      await expect(page.getByText(spec.keyText, { exact: false }).first()).toBeVisible();

      await expect(page.locator("nav.tabbar a.tab")).toHaveCount(5);
      const active = page.locator("nav.tabbar a.tab.active");
      await expect(active).toHaveCount(1);
      await expect(active).toHaveAttribute("href", spec.activeTab ?? "");
    } else {
      await expect(page).toHaveURL(/\/onboarding\.html$/);
      await expect(page.locator("header.topbar")).toHaveCount(0);
      await expect(page.getByText(spec.keyText, { exact: false }).first()).toBeVisible();
      await expect(page.locator("nav.tabbar")).toHaveCount(0);
      expect(api.calls.some((call) => call.action === "bootstrap")).toBe(true);
      await expect(page.locator("#obName")).toHaveValue("นัท");
    }

    expect(chartRequests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("dashboard tabbar รายการ link opens the transaction list", async ({ page }) => {
  const errors = collectErrors(page);

  await page.goto("index.html");
  await expect(page.locator("header.topbar h1")).toHaveText("สมุดบัญชีครอบครัว");

  await page.locator("nav.tabbar a.tab", { hasText: "รายการ" }).click();

  await expect(page).toHaveURL(/\/tx\.html\?view=list$/);
  await expect(page.locator("header.topbar h1")).toHaveText("รายการทั้งหมด");
  await expect(page.locator("#txList")).toContainText("ข้าวกลางวัน");
  expect(errors).toEqual([]);
});

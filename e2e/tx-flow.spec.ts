import { expect, test } from "@playwright/test";
import type { ApiMock } from "./apiMock";
import { createApiMock, prepareE2EPage, TEST_CLOCK_ISO } from "./apiMock";

let api: ApiMock;

test.beforeEach(async ({ page }) => {
  api = createApiMock();
  await prepareE2EPage(page, api);
  await page.clock.setFixedTime(new Date(TEST_CLOCK_ISO));
});

test("transaction create, edit, and delete round-trip through the mock", async ({ page }) => {
  api.setTransactions([]);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("dialog", (dialog) => void dialog.accept());

  await page.goto("tx.html");
  await expect(page.locator("header.topbar h1")).toHaveText("บันทึกธุรกรรม");
  await page.locator("#amount").fill("50");
  await page.locator("#note").fill("กาแฟ");
  await page.locator("#btnSave").click();

  await expect
    .poll(() => api.calls.filter((call) => call.action === "tx.create").length)
    .toBe(1);
  const createCall = api.calls.find((call) => call.action === "tx.create");
  expect(createCall?.payload).toMatchObject({ type: "expense", amount: 50, note: "กาแฟ" });
  expect(typeof createCall?.payload.clientRequestId).toBe("string");
  await expect(page).toHaveURL(/\/index\.html$/);
  await expect(page.locator("header.topbar h1")).toHaveText("สมุดบัญชีครอบครัว");

  await page.goto("tx.html?view=list");
  await expect(page.locator("header.topbar h1")).toHaveText("รายการทั้งหมด");
  await expect(page.locator("#txList")).toContainText("กาแฟ");

  await page.locator("#txList a.item").first().click();
  await expect(page).toHaveURL(/\/tx\.html\?id=/);
  await expect(page.locator("header.topbar h1")).toHaveText("แก้ไขรายการ");
  await expect(page.locator("#amount")).toHaveValue("50");
  await page.locator("#amount").fill("60");
  await page.locator("#btnSave").click();

  await expect
    .poll(() => api.calls.filter((call) => call.action === "tx.update").length)
    .toBe(1);
  const updateCall = api.calls.find((call) => call.action === "tx.update");
  expect(updateCall?.payload).toMatchObject({ amount: 60, note: "กาแฟ" });
  expect(typeof updateCall?.payload.id).toBe("string");
  await expect(page).toHaveURL(/\/tx\.html\?view=list$/);
  await expect(page.locator("#txList")).toContainText("กาแฟ");

  await page.locator("#txList a.item").first().click();
  await expect(page.locator("header.topbar h1")).toHaveText("แก้ไขรายการ");
  await expect(page.locator("#amount")).toHaveValue("60");
  await page.locator("#btnDelete").click();

  await expect
    .poll(() => api.calls.filter((call) => call.action === "tx.delete").length)
    .toBe(1);
  const deleteCall = api.calls.find((call) => call.action === "tx.delete");
  expect(typeof deleteCall?.payload.id).toBe("string");
  await expect(page).toHaveURL(/\/tx\.html\?view=list$/);
  await expect(page.locator("#txList .empty")).toBeVisible();
  await expect(page.locator("#txList")).toContainText("ยังไม่มีรายการ");

  expect(errors).toEqual([]);
});

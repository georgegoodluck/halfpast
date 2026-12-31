import { type Browser, expect, type Page, test } from "@playwright/test";

/** Each visitor gets an address of their own, so tests never share a rate limit. */
async function visitor(browser: Browser, options = {}) {
  const ip = Array.from({ length: 4 }, () => Math.floor(Math.random() * 255)).join(".");
  const context = await browser.newContext({
    timezoneId: "Africa/Lagos",
    extraHTTPHeaders: { "x-forwarded-for": ip },
    ...options,
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => {
    throw error;
  });
  return page;
}

async function openDemo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the live demo" }).click();
  await expect(page.getByText(/appointments?, worth/)).toBeVisible();
  const link = await page.getByRole("link", { name: "See booking page" }).getAttribute("href");
  return link!;
}

const times = (page: Page) => page.getByRole("button", { name: /^\d\d:\d\d$/ });

/** Goes to the second day with free times, so notice and cut-off rules never get in the way. */
async function pickTime(page: Page, index = 0) {
  await page
    .getByRole("button", { name: /, \d+ times$/ })
    .nth(2)
    .click();
  const time = times(page).nth(index);
  const label = await time.textContent();
  await time.click();
  return label!;
}

async function fillDetails(page: Page, name: string) {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill("ada@example.com");
}

test("a customer books, moves and cancels, and the owner sees it @phone", async ({
  browser,
  isMobile,
}) => {
  const owner = await visitor(browser);
  const shop = await openDemo(owner);
  const customer = await visitor(
    browser,
    isMobile ? { viewport: { width: 390, height: 844 } } : {},
  );

  await customer.goto(shop);
  await customer.getByRole("link", { name: /Cut and finish/ }).click();
  const time = await pickTime(customer);
  await fillDetails(customer, "Ada Test");
  await customer.getByRole("button", { name: "Book appointment" }).click();
  await expect(customer.getByRole("heading", { name: "You're booked" })).toBeVisible();
  await expect(customer.getByText(time, { exact: true })).toBeVisible();

  const file = await customer.request.get(`${customer.url().split("?")[0]}/calendar.ics`);
  expect(await file.text()).toContain("SUMMARY:Cut and finish at Copper Lane");

  await owner.goto("/dashboard/bookings?q=ada+test");
  await owner.getByRole("link", { name: "Ada Test" }).click();
  await expect(owner.getByRole("complementary")).toContainText(time);
  await owner.goto("/dashboard/messages");
  await expect(owner.getByText("Confirmation to Ada Test")).toBeVisible();

  await customer.getByRole("link", { name: "Change time" }).click();
  await times(customer).last().click();
  await customer.getByRole("button", { name: /^Move to/ }).click();
  await expect(customer.getByRole("heading", { name: "Your new time is booked" })).toBeVisible();

  await customer.getByRole("button", { name: "Cancel appointment" }).click();
  await customer.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(customer.getByRole("heading", { name: /is cancelled/ })).toBeVisible();
  await owner.goto("/dashboard/bookings?q=ada+test");
  await expect(owner.getByRole("cell", { name: "Cancelled" })).toBeVisible();
});

test("the slower of two customers is told, and keeps what they typed", async ({ browser }) => {
  const shop = await openDemo(await visitor(browser));
  const [fast, slow] = [await visitor(browser), await visitor(browser)];
  for (const page of [fast, slow]) {
    await page.goto(shop);
    await page.getByRole("link", { name: /Beard shape/ }).click(); // Only Theo offers this.
    await pickTime(page);
    await fillDetails(page, page === fast ? "Fast" : "Slow");
  }
  await fast.getByRole("button", { name: "Book appointment" }).click();
  await expect(fast.getByRole("heading", { name: "You're booked" })).toBeVisible();
  await slow.getByRole("button", { name: "Book appointment" }).click();
  await expect(slow.getByText("Someone just took that time")).toBeVisible();

  await times(slow).last().click();
  await expect(slow.getByLabel("Name")).toHaveValue("Slow");
  await slow.getByRole("button", { name: "Book appointment" }).click();
  await expect(slow.getByRole("heading", { name: "You're booked" })).toBeVisible();
});

test("a new business signs up, opens its page and logs back in", async ({ browser }) => {
  const owner = await visitor(browser);
  const email = `owner-${Date.now()}@example.com`;
  await owner.goto("/signup");
  await owner.getByLabel("Business name").fill("Émile's Bikes");
  await owner.getByLabel("Your name").fill("Émile");
  await owner.getByLabel("Email").fill(email);
  await owner.getByLabel("Password").fill("a long password");
  await owner.getByRole("button", { name: "Create booking page" }).click();

  await expect(owner.getByRole("heading", { name: "Services" })).toBeVisible();
  await owner.getByLabel("Name").fill("Tune-up");
  await owner.getByLabel("Price (USD)").fill("45.50");
  await owner.getByRole("button", { name: "Add service" }).click();
  await expect(owner.getByText("$45.50")).toBeVisible();
  const shop = await owner.getByRole("link", { name: "See booking page" }).getAttribute("href");
  expect(shop).toMatch(/^\/b\/emile-s-bikes/);

  const customer = await visitor(browser);
  await customer.goto(shop!);
  await expect(customer.getByRole("link", { name: /Tune-up/ })).toBeVisible();

  await owner.getByRole("button", { name: "Log out" }).click();
  await owner.goto("/dashboard");
  await expect(owner).toHaveURL(/\/login$/);
  await owner.getByLabel("Email").fill(email);
  await owner.getByLabel("Password").fill("not the password");
  await owner.getByRole("button", { name: "Log in" }).click();
  await expect(owner.getByText("don't match an account")).toBeVisible();
  await owner.getByLabel("Password").fill("a long password");
  await owner.getByRole("button", { name: "Log in" }).click();
  await expect(owner.getByText("Nothing booked yet.")).toBeVisible();
});

test("owners take phone bookings and cannot book time off over them", async ({ browser }) => {
  const owner = await visitor(browser);
  await openDemo(owner);
  await owner.getByRole("link", { name: "New booking" }).click();
  await expect(owner.getByRole("heading", { name: "New booking" })).toBeVisible();
  await owner.getByRole("link", { name: /Beard shape/ }).click();
  await pickTime(owner);
  await owner.getByLabel("Name").fill("Phone Customer");
  await owner.getByRole("button", { name: "Book appointment" }).click();
  await expect(owner.getByRole("complementary")).toContainText("Phone Customer");
  const day = new URL(owner.url()).searchParams.get("date")!;

  await owner.getByRole("link", { name: "Team" }).click();
  await owner.getByRole("link", { name: /Theo/ }).click();
  await owner.getByLabel("First day").fill(day);
  await owner.getByLabel("Last day").fill(day);
  await owner.getByRole("button", { name: "Add time off" }).click();
  await expect(owner.getByText(/There (are|is) \d+ bookings? on those days/)).toBeVisible();
});

test("one owner cannot open another's bookings, and guessed links fail", async ({ browser }) => {
  const [first, second] = [await visitor(browser), await visitor(browser)];
  await openDemo(first);
  await openDemo(second);
  await first.goto("/dashboard/bookings");
  const href = await first.locator("tbody a").first().getAttribute("href");
  const id = new URL(href!, "http://x").searchParams.get("booking");
  await second.goto(`/dashboard?booking=${id}`);
  await expect(second.getByRole("complementary")).toHaveCount(0);
  await second.goto(`/dashboard/bookings/${id}/move`);
  await expect(second.getByText("There's nothing at this address")).toBeVisible();
  await second.goto(`/manage/${id}.AAAA`);
  await expect(second.getByText("There's nothing at this address")).toBeVisible();
  expect((await second.request.get("/api/tasks")).status()).toBe(401);
});

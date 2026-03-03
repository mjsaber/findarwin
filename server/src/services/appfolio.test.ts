/**
 * Quick test script to verify Puppeteer can log into AppFolio and fetch transactions.
 * Run with: npx tsx src/services/appfolio.test.ts
 */
import "dotenv/config";
import puppeteer from "puppeteer";

const APPFOLIO_URL = process.env.APPFOLIO_URL || "https://wspropmgmt.appfolio.com";
const APPFOLIO_EMAIL = process.env.APPFOLIO_EMAIL;
const APPFOLIO_PASSWORD = process.env.APPFOLIO_PASSWORD;

async function testAppFolioLogin() {
  if (!APPFOLIO_EMAIL || !APPFOLIO_PASSWORD) {
    console.error("Missing APPFOLIO_EMAIL or APPFOLIO_PASSWORD in .env");
    process.exit(1);
  }

  console.log("Launching browser...");
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    );

    // Step 1: Navigate to login page
    console.log("Navigating to login page...");
    await page.goto(`${APPFOLIO_URL}/oportal/users/log_in`, {
      waitUntil: "networkidle2",
      timeout: 30000,
    });

    console.log("Current URL:", page.url());

    // Step 2: Take screenshot of login page
    await page.screenshot({ path: "/tmp/appfolio-login.png" });
    console.log("Screenshot saved to /tmp/appfolio-login.png");

    // Step 3: Find and fill the login form
    // Look for email and password inputs
    const emailInput = await page.$('input[type="email"], input[name*="email"], input[id*="email"]');
    const passwordInput = await page.$('input[type="password"], input[name*="password"]');

    if (!emailInput || !passwordInput) {
      // Try broader selectors
      const allInputs = await page.$$("input");
      console.log(`Found ${allInputs.length} input elements`);
      for (const input of allInputs) {
        const attrs = await input.evaluate((el) => ({
          type: el.type,
          name: el.name,
          id: el.id,
          placeholder: el.placeholder,
        }));
        console.log("  Input:", JSON.stringify(attrs));
      }
      throw new Error("Could not find email/password inputs");
    }

    console.log("Found login form, filling credentials...");
    await emailInput.click({ clickCount: 3 });
    await emailInput.type(APPFOLIO_EMAIL);
    await passwordInput.click({ clickCount: 3 });
    await passwordInput.type(APPFOLIO_PASSWORD);

    // Step 4: Submit the form - "Log in" button
    const submitBtn = await page.$('button[type="submit"], input[type="submit"]');
    if (submitBtn) {
      await submitBtn.click();
    } else {
      await passwordInput.press("Enter");
    }

    console.log("Submitted login form, waiting for navigation...");
    await page.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 });

    console.log("Post-login URL:", page.url());
    await page.screenshot({ path: "/tmp/appfolio-post-login.png" });
    console.log("Post-login screenshot saved to /tmp/appfolio-post-login.png");

    // Step 5: Check if login was successful
    if (page.url().includes("log_in")) {
      console.error("Login appears to have failed - still on login page");
      process.exit(1);
    }

    // Step 6: Get cookies for session
    const cookies = await page.cookies();
    const sessionCookie = cookies.find(
      (c) => c.name.includes("session") || c.name === "_wspropmgmt_property_public"
    );
    console.log("\nAll cookies:");
    for (const c of cookies) {
      console.log(`  ${c.name} | httpOnly:${c.httpOnly} | secure:${c.secure} | expires:${c.expires > 0 ? new Date(c.expires * 1000).toISOString() : "session"}`);
    }

    // Step 7: Fetch transactions via the API
    console.log("\nFetching transactions from API...");
    const response = await page.evaluate(async () => {
      const res = await fetch(
        "/oportal/api/owner_transactions?start_on=2025-01-01&end_on=2026-12-31&limit=5&offset=0"
      );
      return { status: res.status, data: await res.json() };
    });

    console.log(`API response: status=${response.status}, count=${response.data.length}`);
    if (response.data.length > 0) {
      console.log("Sample transaction:", JSON.stringify(response.data[0], null, 2));
    }

    // Step 8: Test fetching all transactions
    const allTx = await page.evaluate(async () => {
      const res = await fetch(
        "/oportal/api/owner_transactions?start_on=2024-01-01&end_on=2026-12-31&limit=1000&offset=0"
      );
      return { status: res.status, data: await res.json() };
    });
    console.log(`\nTotal transactions (2024-2026): ${allTx.data.length}`);

    // Also test unpaid bills
    const bills = await page.evaluate(async () => {
      const res = await fetch(
        "/oportal/api/unpaid_bills?due_on_end=2026-12-31&limit=100&offset=0"
      );
      return { status: res.status, data: await res.json() };
    });
    console.log(`Unpaid bills: ${bills.data.length}`);

    console.log("\n✅ AppFolio login and API access successful!");
  } catch (error) {
    console.error("Error:", error);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

testAppFolioLogin();

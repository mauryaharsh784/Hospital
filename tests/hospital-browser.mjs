import assert from "node:assert/strict";
import { message } from "./onboarding.mjs";
export async function checkHospitals(browser) {
  const p = await browser.newPage({ baseURL: "http://127.0.0.1:3300" });
  p.setDefaultTimeout(16000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url() + " " + r.status());
  });
  const go = (url) => p.goto(url, { waitUntil: "networkidle" });
  const fill = (name, v) => p.locator("[name=" + name + "]").fill(v);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const shot = async (name, width) => {
    await p.setViewportSize({ width, height: 900 });
    for (const w of [320, 390, 768, 1440, width]) {
      await p.setViewportSize({ width: w, height: 900 });
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " " + w,
      );
    }
    if (process.env.HOSPITAL_SHOTS)
      await p.screenshot({
        path:
          "docs/screens/" + process.env.HOSPITAL_SHOTS + "/" + name + ".jpg",
        quality: 82,
        fullPage: true,
      });
  };
  const email = "sunset@example.org",
    password = "NewHospital123";
  await go("/login");
  await shot("login", 1440);
  await go("/forgot-login");
  await shot("reminder", 390);
  await go("/register-hospital");
  await fill("email", email);
  await click("Request email code");
  const code = (await message(email)).match(/\d{8}/)[0];
  await p.locator("[name=code]").waitFor();
  await shot("register", 768);
  for (const [k, v] of Object.entries({
    code,
    name: "Sunset Hospital",
    address: "Main Road, Pune",
    fullName: "Dr Synthetic Owner",
    phone: "9911332244",
    password,
    confirm: password,
  }))
    await fill(k, v);
  await p.locator("[name=terms]").check();
  await click("Verify and create hospital");
  await p.waitForURL("**/login?hospital=*");
  await p
    .locator("select option", { hasText: "Sunset Hospital" })
    .waitFor({ state: "attached" });
  await p.getByLabel("Email or phone", { exact: true }).fill(email);
  await p.getByPlaceholder("Enter password").fill(password);
  await p.locator("form button[type=submit]").click();
  await p.waitForURL("**/onboarding");
  await p.locator("[name=address]").waitFor();
  await shot("profile", 1280);
  await click("Save and continue");
  await fill("department", "Orthopaedics");
  await click("Save and continue");
  await p.locator("[name=specialty]").waitFor();
  await shot("hours", 390);
  await click("Skip for now");
  await click("Continue");
  await click("Skip for now");
  await click("Save and continue");
  await click("Open dashboard");
  await p.waitForURL("**/dashboard");
  await p.getByText("Sunset Hospital", { exact: true }).first().waitFor();
  await shot("dashboard", 1440);
  await go("/demo");
  await shot("demo", 390);
  await click("Start interactive demo");
  await p.waitForURL("**/dashboard");
  await p
    .getByText(/Synthetic demo only/)
    .first()
    .waitFor();
  await click("Take break");
  await p.getByRole("button", { name: "Resume", exact: true }).waitFor();
  await shot("tour", 1280);
  assert.deepEqual(errors, []);
  console.log(
    "PASS Chrome hospital registration, workspace sign-in, onboarding, dashboard and interactive demo, 40 layout checks",
  );
  await p.close();
}

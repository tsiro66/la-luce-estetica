// Headless check of the contact form flow (Chromium + puppeteer-core).
// Usage: node scripts/form-check.mjs [baseUrl] [mode]
//   ok       (default) minimal valid submit (email + phone) -> success panel
//   email    invalid email -> client gate: banner, values kept, no navigation
//   phone    missing phone -> client gate: banner, values kept, no navigation
//   restore  seed a draft, load /contact?err=email -> values restored
import puppeteer from "puppeteer-core";

const mode = process.argv[3] ?? "ok";
const base = process.argv[2] ?? "http://localhost:8788";

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  page.on("pageerror", (e) => console.log("[pageerror]", e.message));
  page.on("response", (r) => {
    if (r.url().includes("/api/contact")) console.log("[response]", r.status());
  });

  const read = () =>
    page.evaluate(() => ({
      url: location.href,
      panelHidden: document.getElementById("sent-panel")?.hidden ?? null,
      bannerHidden: document.getElementById("err-banner")?.hidden ?? null,
      bannerText: document.getElementById("err-msg")?.textContent ?? null,
      email: (document.querySelector('[name="email"]') ?? {})?.value ?? null,
      phone: (document.querySelector('[name="phone"]') ?? {})?.value ?? null,
      name: (document.querySelector('[name="name"]') ?? {})?.value ?? null,
      message: (document.querySelector('[name="message"]') ?? {})?.value ?? null,
      emailFlagged: document
        .querySelector('[name="email"]')
        ?.getAttribute("aria-invalid"),
      phoneFlagged: document
        .querySelector('[name="phone"]')
        ?.getAttribute("aria-invalid"),
      draft: sessionStorage.getItem("contactDraft"),
    }));

  if (mode === "restore") {
    await page.goto(`${base}/contact`, { waitUntil: "networkidle0" });
    await page.evaluate(() =>
      sessionStorage.setItem(
        "contactDraft",
        JSON.stringify({
          name: "Survivor Test",
          email: "kept@example.com",
          phone: "694 123 4567",
          treatment: "Μασάζ",
          message: "this text must survive the bounce",
        }),
      ),
    );
    await page.goto(`${base}/contact?err=email`, { waitUntil: "networkidle0" });
    console.log(JSON.stringify(await read(), null, 2));
  } else {
    await page.goto(`${base}/contact`, { waitUntil: "networkidle0" });
    await page.type("#cf-name", "Chromium Test");
    await page.type(
      "#cf-email",
      mode === "email" ? "not-an-email" : "chromium-test@example.com",
    );
    if (mode !== "phone") await page.type("#cf-phone", "694 123 4567");
    await page.type("#cf-message", "Text that must not be wiped.");
    await Promise.all([page.click("#enquiry-form button[type=submit]")]);
    await new Promise((r) => setTimeout(r, 3000));
    console.log(JSON.stringify(await read(), null, 2));
  }
  await page.screenshot({ path: `/tmp/form-${mode}.png` });
} finally {
  await browser.close();
}

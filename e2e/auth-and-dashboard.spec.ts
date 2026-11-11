import { expect, test } from "@playwright/test";

type Role =
    | "PATIENT"
    | "DOCTOR"
    | "RECEPTIONIST"
    | "ADMIN"
    | "SUPER_ADMIN"
    | "LAB_TECHNICIAN"
    | "PHARMACIST";

type Credentials = { email: string; password: string };

const roleUsers = JSON.parse(process.env.HMS_E2E_ROLE_USERS ?? "{}") as Partial<
    Record<Role, Credentials>
>;
const roleLabels: Record<Role, string> = {
    PATIENT: "Patient",
    DOCTOR: "Doctor",
    RECEPTIONIST: "Receptionist",
    ADMIN: "Admin",
    SUPER_ADMIN: "Super Admin",
    LAB_TECHNICIAN: "Lab Technician",
    PHARMACIST: "Pharmacist",
};

test("sign up, sign in, and load the patient dashboard", async ({ page }) => {
    const email = `hms.playwright.${crypto.randomUUID()}@example.invalid`;
    const password = "PlaywrightTest2026!";

    await page.goto("/register");
    await page.getByLabel("Full name").fill("Synthetic Playwright Patient");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("textbox", { name: "Confirm password" }).fill(password);
    await page.getByLabel("Date of birth").fill("1990-01-01");
    await page.getByLabel("Gender").selectOption("OTHER");
    await page.getByLabel("Phone number").fill("5550100123");
    await page.getByRole("button", { name: "Create account", exact: true }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText("Signed in as Patient")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Upcoming appointments" })).toBeVisible();

    await page.getByRole("button", { name: "Open profile menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/login");

    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText("Signed in as Patient")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Upcoming appointments" })).toBeVisible();
});

test("password reset request shows the generic confirmation state", async ({ page }) => {
    await page.route("**/auth/password-reset/request", async (route) => {
        await route.fulfill({ status: 202 });
    });

    await page.goto("/forgot-password");
    await page.getByLabel("Email address").fill("reset@example.com");
    await page.getByRole("button", { name: "Send reset link" }).click();

    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
});

for (const role of Object.keys(roleLabels) as Role[]) {
    test(`${roleLabels[role]} can sign in and load the dashboard`, async ({ page }) => {
        const credentials = roleUsers[role];
        if (!credentials?.email || !credentials.password) {
            test.skip(true, `Set HMS_E2E_ROLE_USERS.${role} to test this role`);
            return;
        }

        await page.goto("/login");
        await page.getByLabel("Email address").fill(credentials.email);
        await page.getByLabel("Password", { exact: true }).fill(credentials.password);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();

        await expect(page).toHaveURL(/\/dashboard$/);
        await expect(page.getByText(`Signed in as ${roleLabels[role]}`)).toBeVisible();
        await expect(page.getByRole("status", { name: "Loading dashboard" })).toHaveCount(0);
        await expect(page.getByRole("alert")).toHaveCount(0);
    });
}

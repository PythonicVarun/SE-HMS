import { expect, type Page, test } from "@playwright/test";

type Role =
    | "PATIENT"
    | "DOCTOR"
    | "RECEPTIONIST"
    | "ADMIN"
    | "SUPER_ADMIN"
    | "LAB_TECHNICIAN"
    | "PHARMACIST";

type Credentials = { email: string; password: string };

const roleLabels: Record<Role, string> = {
    PATIENT: "Patient",
    DOCTOR: "Doctor",
    RECEPTIONIST: "Receptionist",
    ADMIN: "Admin",
    SUPER_ADMIN: "Super Admin",
    LAB_TECHNICIAN: "Lab Technician",
    PHARMACIST: "Pharmacist",
};
const roleUsers: Record<Role, Credentials> = Object.fromEntries(
    (Object.keys(roleLabels) as Role[]).map((role) => [
        role,
        {
            email: `hms-e2e-${role.toLowerCase()}@example.invalid`,
            password: "PlaywrightTest2026!",
        },
    ]),
) as Record<Role, Credentials>;
const adminRoles: Role[] = ["ADMIN", "SUPER_ADMIN"];
const labOrderRoles: Role[] = ["ADMIN", "SUPER_ADMIN", "LAB_TECHNICIAN"];

const gotoHydratedPage = async (page: Page, path: string): Promise<void> => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
};

test("sign up, sign in, and load the patient dashboard", async ({ page }) => {
    const email = `hms.playwright.${crypto.randomUUID()}@example.invalid`;
    const password = "PlaywrightTest2026!";

    await gotoHydratedPage(page, "/register");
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
    await gotoHydratedPage(page, "/login");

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

    await gotoHydratedPage(page, "/forgot-password");
    await page.getByLabel("Email address").fill("reset@example.com");
    const resetRequest = page.waitForRequest(
        (request) =>
            request.method() === "POST" && request.url().endsWith("/auth/password-reset/request"),
    );
    await page.getByRole("button", { name: "Send reset link" }).click();
    await resetRequest;

    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
});

test("guest access and logout both revoke protected access", async ({ page }) => {
    await gotoHydratedPage(page, "/dashboard");
    await expect(page).toHaveURL(/\/login/);

    const guestStatus = await page.evaluate(async () => (await fetch("/api/admin/users")).status);
    expect(guestStatus).toBe(401);

    await page.getByLabel("Email address").fill(roleUsers.PATIENT.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.PATIENT.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.getByRole("button", { name: "Open profile menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);

    const loggedOutStatuses = await page.evaluate(async () => {
        const [users, refresh] = await Promise.all([
            fetch("/api/admin/users"),
            fetch("/auth/refresh", { method: "POST", credentials: "include" }),
        ]);
        return { users: users.status, refresh: refresh.status };
    });
    expect(loggedOutStatuses).toEqual({ users: 401, refresh: 401 });

    await gotoHydratedPage(page, "/dashboard");
    await expect(page).toHaveURL(/\/login/);
});

for (const role of Object.keys(roleLabels) as Role[]) {
    test(`${roleLabels[role]} sees its dashboard and cannot open other roles' workspaces`, async ({
        page,
    }) => {
        const credentials = roleUsers[role];
        await gotoHydratedPage(page, "/login");
        await page.getByLabel("Email address").fill(credentials.email);
        await page.getByLabel("Password", { exact: true }).fill(credentials.password);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();

        await expect(page).toHaveURL(/\/dashboard$/);
        await expect(page.getByText(`Signed in as ${roleLabels[role]}`)).toBeVisible();
        await expect(page.getByRole("alert")).toHaveCount(0);

        if (role === "PATIENT") {
            await expect(
                page.getByRole("heading", { name: "Upcoming appointments" }),
            ).toBeVisible();
        } else {
            await expect(
                page.getByRole("heading", {
                    name: `${role === "ADMIN" || role === "SUPER_ADMIN" ? "Admin" : roleLabels[role]} Dashboard`,
                }),
            ).toBeVisible();
            const dashboardLinks: Partial<Record<Role, string>> = {
                DOCTOR: "Consultation worklist",
                RECEPTIONIST: "Book an appointment",
                ADMIN: "Staff and users",
                SUPER_ADMIN: "Staff and users",
                LAB_TECHNICIAN: "Lab orders",
            };
            const expectedLink = dashboardLinks[role];
            if (expectedLink) {
                await expect(
                    page.getByRole("link", { name: new RegExp(expectedLink) }),
                ).toBeVisible();
            } else {
                await expect(page.getByRole("link", { name: /Staff and users/ })).toHaveCount(0);
            }
        }

        await page.waitForLoadState("networkidle");

        const apiStatuses = await page.evaluate(async () => {
            const storedToken = localStorage.getItem("hms-token");
            if (!storedToken) return null;
            const { token } = JSON.parse(storedToken) as { token: string };
            const headers = { Authorization: `Bearer ${token}` };
            const [users, labOrders] = await Promise.all([
                fetch("/api/admin/users", { headers }),
                fetch("/api/lab-orders", { headers }),
            ]);
            return { users: users.status, labOrders: labOrders.status };
        });
        expect(apiStatuses).not.toBeNull();
        expect(apiStatuses?.users).toBe(adminRoles.includes(role) ? 200 : 403);
        expect(apiStatuses?.labOrders).toBe(labOrderRoles.includes(role) ? 200 : 403);

        await gotoHydratedPage(page, "/admin/users");
        if (adminRoles.includes(role)) {
            await expect(page.getByRole("heading", { name: "Staff / Users" })).toBeVisible();
        } else {
            await expect(page).toHaveURL(/\/dashboard$/);
        }

        await gotoHydratedPage(page, "/admin/lab-orders");
        if (labOrderRoles.includes(role)) {
            await expect(page.getByRole("heading", { name: "Lab orders" })).toBeVisible();
        } else {
            await expect(page).toHaveURL(/\/dashboard$/);
        }
    });
}

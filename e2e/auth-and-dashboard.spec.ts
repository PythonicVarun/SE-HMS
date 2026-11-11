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

const bookTestAppointment = async (
    page: Page,
    slotIndex: number,
    receptionist = false,
): Promise<number> => {
    await gotoHydratedPage(page, "/book-appointment");
    await page.getByRole("button", { name: /Playwright Test Department/ }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: /Synthetic E2E DOCTOR/ }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("heading", { name: /Choose a date and time/ }).waitFor();
    await expect(page.getByText("Loading this doctor's schedule…")).toBeHidden();
    const dateButtons = page.getByRole("button", {
        name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} \w{3}$/,
    });
    const times = page.getByRole("button", { name: /^\d{2}:\d{2}$/ });
    const noTimes = page.getByText("No appointment times are available on this date.");
    let dateWithSlot = false;
    for (let index = 0; index < (await dateButtons.count()); index++) {
        await dateButtons.nth(index).click();
        await expect
            .poll(async () => (await times.count()) + (await noTimes.count()))
            .toBeGreaterThan(0);
        if ((await times.count()) > slotIndex) {
            dateWithSlot = true;
            break;
        }
    }
    expect(dateWithSlot).toBe(true);
    await times.nth(slotIndex).click();
    await page.getByLabel("Reason for visit").fill("E2E-PLAYWRIGHT booking");
    await page.getByRole("button", { name: "Review", exact: true }).click();

    if (receptionist) {
        await page.getByRole("textbox", { name: "Search patients" }).fill("Synthetic E2E PATIENT");
        await page.getByRole("button", { name: "Search", exact: true }).click();
        await page.getByRole("radio").check();
    }

    await page.getByRole("button", { name: "Book appointment" }).click();
    const confirmation = await page.getByText(/Appointment #\d+ is booked\./).textContent();
    const id = confirmation?.match(/#(\d+)/)?.[1];
    expect(id).toBeDefined();
    return Number(id);
};

const apiFetch = async (
    page: Page,
    path: string,
    method = "GET",
    body?: unknown,
): Promise<{ status: number; body: unknown }> =>
    page.evaluate(
        async ({ path, method, body }) => {
            const storedToken = localStorage.getItem("hms-token");
            if (!storedToken) return { status: 0, body: null };
            const { token } = JSON.parse(storedToken) as { token: string };
            const response = await fetch(path, {
                method,
                headers: {
                    Authorization: `Bearer ${token}`,
                    ...(body === undefined ? {} : { "Content-Type": "application/json" }),
                },
                ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            });
            const responseText = await response.text();
            return {
                status: response.status,
                body: responseText ? JSON.parse(responseText) : null,
            };
        },
        { path, method, body },
    );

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

test("patients cannot read another patient's clinical record", async ({ page }) => {
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.PATIENT.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.PATIENT.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    const profileStatuses = await page.evaluate(async () => {
        const storedToken = localStorage.getItem("hms-token");
        if (!storedToken) return null;
        const { token } = JSON.parse(storedToken) as { token: string };
        const headers = { Authorization: `Bearer ${token}` };
        const [own, other] = await Promise.all([
            fetch("/api/patients/E2E-PLAYWRIGHT-PATIENT", { headers }),
            fetch("/api/patients/E2E-PLAYWRIGHT-OTHER", { headers }),
        ]);
        const otherBody = (await other.json()) as { patient?: { name?: string } };
        return { own: own.status, other: other.status, otherName: otherBody.patient?.name };
    });
    expect(profileStatuses).toEqual({ own: 200, other: 404, otherName: undefined });
    await expect(page.getByText("Synthetic E2E OTHER PATIENT")).toHaveCount(0);
});

test("patient books an appointment and can cancel it", async ({ page }) => {
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.PATIENT.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.PATIENT.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    const appointmentId = await bookTestAppointment(page, 0);
    const cancelStatus = await page.evaluate(async (id) => {
        const storedToken = localStorage.getItem("hms-token");
        if (!storedToken) return 0;
        const { token } = JSON.parse(storedToken) as { token: string };
        const response = await fetch(`/api/appointments/${id}/cancel`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ reason: "E2E-PLAYWRIGHT cancellation" }),
        });
        return response.status;
    }, appointmentId);
    expect(cancelStatus).toBe(200);

    const patientProfile = await apiFetch(page, "/api/patients/E2E-PLAYWRIGHT-PATIENT");
    expect(patientProfile.status).toBe(200);
    expect(
        (
            patientProfile.body as { appointments: { id: number; status: string }[] }
        ).appointments.find((appointment) => appointment.id === appointmentId)?.status,
    ).toBe("CANCELLED");
    await gotoHydratedPage(page, "/dashboard#appointments");
    await expect(page.getByRole("heading", { name: "My appointments" })).toBeVisible();
    await expect(
        page.getByRole("row").filter({ hasText: "Synthetic E2E DOCTOR" }).first(),
    ).toBeVisible();
});

test("receptionist books for a patient and the assigned doctor sees it", async ({ page }) => {
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.RECEPTIONIST.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.RECEPTIONIST.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await bookTestAppointment(page, 1, true);
    await page.getByRole("button", { name: "Open profile menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);

    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.DOCTOR.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.DOCTOR.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "This week" })).toBeVisible();
    await expect(page.getByText("Synthetic E2E PATIENT").first()).toBeVisible();
});

test("doctor records a consultation, prescription, and completes the visit", async ({ page }) => {
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.RECEPTIONIST.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.RECEPTIONIST.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    const appointmentId = await bookTestAppointment(page, 0, true);
    const checkInStatus = await page.evaluate(async (id) => {
        const storedToken = localStorage.getItem("hms-token");
        if (!storedToken) return 0;
        const { token } = JSON.parse(storedToken) as { token: string };
        return (
            await fetch(`/api/appointments/${id}/status`, {
                method: "PATCH",
                headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
                body: JSON.stringify({ status: "CHECKED_IN" }),
            })
        ).status;
    }, appointmentId);
    expect(checkInStatus).toBe(200);

    await page.getByRole("button", { name: "Open profile menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.DOCTOR.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.DOCTOR.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await gotoHydratedPage(page, "/consultations");
    await expect(page.getByRole("heading", { name: "Consultation worklist" })).toBeVisible();
    await page
        .getByRole("listitem")
        .filter({ hasText: /Synthetic E2E PATIENT.*Checked in/ })
        .last()
        .getByRole("button", { name: "Start consultation" })
        .click();
    await page.getByLabel("Chief complaint").fill("Synthetic E2E follow-up visit");
    await page.getByLabel("Diagnosis").fill("Synthetic E2E diagnosis");
    await page.getByRole("button", { name: "Open and save notes" }).click();
    await expect(page).toHaveURL(/\/consultations\/\d+$/);

    await page.getByLabel("Drug name").fill("Synthetic E2E medicine");
    await page.getByLabel("Strength").fill("10 mg");
    await page.getByLabel("Dose").fill("1 tablet");
    await page.getByLabel("Frequency").fill("Once daily");
    await page.getByLabel("Duration (days)").fill("5");
    await page.getByRole("button", { name: "Save prescription" }).click();
    await expect(page.getByText(/Prescribed: Synthetic E2E medicine/).first()).toBeVisible();
    const consultationId = Number(new URL(page.url()).pathname.split("/").at(-1));
    const completion = await page.evaluate(async (id) => {
        const storedToken = localStorage.getItem("hms-token");
        if (!storedToken) return null;
        const { token } = JSON.parse(storedToken) as { token: string };
        const response = await fetch(`/api/consultations/${id}/complete`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
        });
        return { status: response.status, body: await response.json() };
    }, consultationId);
    expect(completion?.status).toBe(200);
    expect(completion?.body.appointmentStatus).toBe("COMPLETED");
    await gotoHydratedPage(page, `/consultations/${consultationId}`);
    await expect(page.getByText("Completed", { exact: true })).toBeVisible();
});

test("receptionist issues an invoice and records partial then full payment", async ({ page }) => {
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.RECEPTIONIST.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.RECEPTIONIST.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    const appointmentId = await bookTestAppointment(page, 0, true);
    expect(
        (
            await apiFetch(page, `/api/appointments/${appointmentId}/status`, "PATCH", {
                status: "CHECKED_IN",
            })
        ).status,
    ).toBe(200);

    await page.getByRole("button", { name: "Open profile menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.DOCTOR.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.DOCTOR.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    const opened = await apiFetch(page, `/api/appointments/${appointmentId}/consultation`, "POST", {
        chiefComplaint: "Synthetic E2E billing visit",
    });
    expect(opened.status).toBe(201);
    const { id: consultationId } = opened.body as { id: number };
    const completed = await apiFetch(page, `/api/consultations/${consultationId}/complete`, "POST");
    expect(completed.status).toBe(200);
    const { invoiceId } = completed.body as { invoiceId: number };

    await page.getByRole("button", { name: "Open profile menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.RECEPTIONIST.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.RECEPTIONIST.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    expect((await apiFetch(page, `/api/billing/invoices/${invoiceId}/issue`, "POST")).status).toBe(
        200,
    );
    const firstPayment = await apiFetch(
        page,
        `/api/billing/invoices/${invoiceId}/payments`,
        "POST",
        {
            amount_minor: "25000",
            method: "CASH",
            reference: "E2E-PLAYWRIGHT-PARTIAL",
        },
    );
    expect(firstPayment.status).toBe(201);
    expect(firstPayment.body).toMatchObject({ status: "PARTIALLY_PAID" });
    const secondPayment = await apiFetch(
        page,
        `/api/billing/invoices/${invoiceId}/payments`,
        "POST",
        {
            amount_minor: "25000",
            method: "UPI",
            reference: "E2E-PLAYWRIGHT-FINAL",
        },
    );
    expect(secondPayment.status).toBe(201);
    expect(secondPayment.body).toMatchObject({ status: "PAID" });
});

test("lab technician verifies results before the patient can see them", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.RECEPTIONIST.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.RECEPTIONIST.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    const appointmentId = await bookTestAppointment(page, 0, true);
    expect(
        (
            await apiFetch(page, `/api/appointments/${appointmentId}/status`, "PATCH", {
                status: "CHECKED_IN",
            })
        ).status,
    ).toBe(200);

    await page.getByRole("button", { name: "Open profile menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.DOCTOR.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.DOCTOR.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    const opened = await apiFetch(page, `/api/appointments/${appointmentId}/consultation`, "POST", {
        chiefComplaint: "Synthetic E2E lab visit",
    });
    expect(opened.status).toBe(201);
    const { id: consultationId } = opened.body as { id: number };
    const catalogue = await apiFetch(page, "/api/lab-tests");
    const testId = (catalogue.body as { tests: { id: number; code: string }[] }).tests.find(
        (labTest) => labTest.code === "E2E-PLAYWRIGHT-CBC",
    )?.id;
    expect(testId).toBeDefined();
    const ordered = await apiFetch(
        page,
        `/api/consultations/${consultationId}/lab-orders`,
        "POST",
        { test_ids: [testId] },
    );
    expect(ordered.status).toBe(201);
    const order = ordered.body as { id: number; items: { id: number }[] };

    await page.getByRole("button", { name: "Open profile menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.LAB_TECHNICIAN.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.LAB_TECHNICIAN.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await gotoHydratedPage(page, "/admin/lab-orders");
    const orderCard = page.locator("article").filter({ hasText: `Order #${order.id}` });
    await expect(orderCard).toBeVisible();
    await orderCard.getByRole("button", { name: "Mark sample collected" }).click();
    await orderCard.getByLabel("Value").fill("7");
    await orderCard.getByLabel("Unit").fill("mg/dL");
    await orderCard.getByRole("button", { name: "Save results" }).click();
    await orderCard.getByRole("button", { name: "Verify and release results" }).click();
    await expect(
        page.getByText("Results verified and released to the patient and ordering doctor."),
    ).toBeVisible();

    await page.getByRole("button", { name: "Open profile menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.PATIENT.email);
    await page.getByLabel("Password", { exact: true }).fill(roleUsers.PATIENT.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await gotoHydratedPage(page, "/dashboard#lab-reports");
    await expect(page.getByText("E2E Complete Blood Count").first()).toBeVisible();
    await expect(page.getByText("7 mg/dL").first()).toBeVisible();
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

test("password reset tokens expire and can be used only once", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoHydratedPage(page, "/reset-password?token=e2e-playwright-active-reset-token");
    await page.getByLabel("New password").fill("PlaywrightReset2026!");
    await page.getByLabel("Confirm password").fill("PlaywrightReset2026!");
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.getByRole("heading", { name: "Password updated" })).toBeVisible();

    await gotoHydratedPage(page, "/reset-password?token=e2e-playwright-active-reset-token");
    await page.getByLabel("New password").fill("PlaywrightReset2026!");
    await page.getByLabel("Confirm password").fill("PlaywrightReset2026!");
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.getByRole("alert")).toHaveText("Reset link is invalid or expired");

    await gotoHydratedPage(page, "/reset-password?token=e2e-playwright-expired-reset-token");
    await page.getByLabel("New password").fill("PlaywrightReset2026!");
    await page.getByLabel("Confirm password").fill("PlaywrightReset2026!");
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.getByRole("alert")).toHaveText("Reset link is invalid or expired");

    await gotoHydratedPage(page, "/login");
    await page.getByLabel("Email address").fill(roleUsers.PHARMACIST.email);
    await page.getByLabel("Password", { exact: true }).fill("PlaywrightReset2026!");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText("Signed in as Pharmacist")).toBeVisible();
});

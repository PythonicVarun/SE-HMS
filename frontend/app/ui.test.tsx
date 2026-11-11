// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router";
import { AuthForm } from "./components/auth-form";
import { fetchDoctors } from "./lib/doctors";
import { fetchPatients } from "./lib/patients";

const renderAuthForm = (mode: "sign-in" | "sign-up"): string =>
    renderToStaticMarkup(
        <StaticRouter location="/login">
            <AuthForm mode={mode} />
        </StaticRouter>,
    );

const response = (body: unknown): Response =>
    new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
    });

describe("frontend UI accessibility and interaction contracts", () => {
    test("interactive buttons and links have native keyboard semantics", () => {
        const html = renderAuthForm("sign-in");
        const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map((match) => match[0]);
        const links = [...html.matchAll(/<a\b[^>]*>/g)].map((match) => match[0]);

        expect(buttons.length).toBeGreaterThan(0);
        expect(buttons.every((button) => /\btype="[^"]+"/.test(button))).toBe(true);
        expect(links.every((link) => /\bhref="[^"]+"/.test(link))).toBe(true);
        expect(html).not.toContain('tabIndex="-1"');
    });

    test("form fields expose accessible labels and validation state", () => {
        const html = renderAuthForm("sign-up");
        const labelledInputs = [...html.matchAll(/<label\b[^>]*for="([^"]+)"/g)].map(
            (match) => match[1],
        );

        expect(labelledInputs).toContain("name");
        expect(labelledInputs).toContain("email");
        expect(labelledInputs).toContain("password");
        expect(labelledInputs).toContain("phone");
        expect(html).toContain('aria-label="Show password"');
        expect(html).toContain('aria-label="Show confirm password"');
    });

    test("light/dark rendering uses shared theme tokens and responsive layouts", () => {
        const html = renderAuthForm("sign-up");

        expect(html).toContain("bg-canvas");
        expect(html).toContain("bg-surface");
        expect(html).toContain("sm:px-6");
        expect(html).toContain("sm:py-12");
        expect(html).not.toContain("dark:");
    });
});

describe("directory search, filters, and pagination requests", () => {
    afterEach(() => {
        mock.restore();
    });

    test("preserves patient search, filter, sort, and page parameters", async () => {
        const fetchMock = mock(() =>
            Promise.resolve(
                response({
                    patients: [],
                    page: 2,
                    pageSize: 10,
                    total: 0,
                }),
            ),
        );
        globalThis.fetch = fetchMock as typeof globalThis.fetch;

        await fetchPatients(
            new URLSearchParams({
                q: "Synthetic",
                gender: "OTHER",
                sort: "name",
                order: "asc",
                page: "2",
                pageSize: "10",
            }),
        );

        expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
            "/api/patients?q=Synthetic&gender=OTHER&sort=name&order=asc&page=2&pageSize=10",
        );
    });

    test("preserves doctor search, department filter, and pagination parameters", async () => {
        const fetchMock = mock(() =>
            Promise.resolve(
                response({
                    doctors: [],
                    specialisations: [],
                    page: 3,
                    pageSize: 6,
                    total: 0,
                }),
            ),
        );
        globalThis.fetch = fetchMock as typeof globalThis.fetch;

        await fetchDoctors(
            new URLSearchParams({
                q: "Synthetic",
                department_id: "2",
                sort: "experience",
                page: "3",
                pageSize: "6",
            }),
        );

        expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
            "/api/doctors/directory?q=Synthetic&department_id=2&sort=experience&page=3&pageSize=6",
        );
    });
});

// @ts-expect-error Bun's test module is available when running the test with Bun.
import { expect, test } from "bun:test";
import { ROLE_PERMISSIONS } from "./rbac.js";

test("Core Admin can enter and verify lab results while verified reads stay patient and doctor scoped", () => {
    expect(ROLE_PERMISSIONS.lab_results.write).toContain("ADMIN");
    expect(ROLE_PERMISSIONS.lab_results.read).not.toContain("ADMIN");
    expect(ROLE_PERMISSIONS.lab_results.read).toContain("PATIENT");
    expect(ROLE_PERMISSIONS.lab_results.read).toContain("DOCTOR");
});

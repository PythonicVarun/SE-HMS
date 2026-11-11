// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { parseLcov } from "../../scripts/check-service-coverage.js";

describe("service coverage report parser", () => {
    test("collects executable line hit counts from each source record", () => {
        const file = resolve("src/appointments/service.ts");
        const records = parseLcov(`SF:${file}\nDA:4,1\nDA:5,0\nend_of_record`);

        expect(records.get(file)).toEqual([1, 0]);
    });
});

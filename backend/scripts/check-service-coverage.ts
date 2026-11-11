import { readdir, readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

const isServiceFile = (file: string): boolean =>
    basename(file) === "service.ts" || basename(file).endsWith(".service.ts");

const serviceFiles = async (directory: string): Promise<string[]> => {
    const entries = await readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(
        entries.map(async (entry) => {
            const path = join(directory, entry.name);
            if (entry.isDirectory()) return serviceFiles(path);
            return entry.isFile() && isServiceFile(path) ? [resolve(path)] : [];
        }),
    );
    return nested.flat();
};

export const parseLcov = (report: string): Map<string, number[]> => {
    const records = new Map<string, number[]>();
    let currentFile: string | undefined;
    for (const line of report.split("\n")) {
        if (line.startsWith("SF:")) {
            currentFile = resolve(line.slice(3));
            records.set(currentFile, []);
        } else if (currentFile && line.startsWith("DA:")) {
            const [, count] = line.slice(3).split(",");
            if (count !== undefined) records.get(currentFile)?.push(Number(count));
        } else if (line === "end_of_record") {
            currentFile = undefined;
        }
    }
    return records;
};

const main = async (): Promise<void> => {
    const report = await readFile("coverage/lcov.info", "utf8");
    const records = parseLcov(report);
    const files = await serviceFiles("src");
    let totalLines = 0;
    let coveredLines = 0;
    const missing = files.filter((file) => !records.has(file));
    for (const file of files) {
        const lines = records.get(file) ?? [];
        totalLines += lines.length;
        coveredLines += lines.filter((count) => count > 0).length;
    }

    if (files.length === 0 || totalLines === 0) {
        throw new Error("No service-layer coverage data found; run `bun test --coverage` first");
    }

    const percent = (coveredLines / totalLines) * 100;
    console.log(
        `Service-layer line coverage: ${percent.toFixed(2)}% (${coveredLines}/${totalLines})`,
    );
    if (missing.length > 0) {
        console.error(
            `Service files missing from coverage: ${missing.map((file) => file.replace(`${resolve("src")}/`, "")).join(", ")}`,
        );
    }
    if (missing.length > 0 || percent < 60) process.exitCode = 1;
};

if (import.meta.main) await main();

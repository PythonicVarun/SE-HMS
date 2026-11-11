import { execFileSync } from "node:child_process";

export default function globalSetup(): void {
    execFileSync("bun", ["run", "--cwd", "backend", "e2e:seed"], { stdio: "inherit" });
}

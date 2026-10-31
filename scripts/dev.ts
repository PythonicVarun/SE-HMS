import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";

interface ServiceConfig {
    name: string;
    label: string;
    color: string;
    cwd: string;
    command: string;
    args: string[];
}

const SERVICES: Record<string, ServiceConfig> = {
    backend: {
        name: "backend",
        label: "[backend] ",
        color: "\u001b[36m", // Cyan
        cwd: "backend",
        command: "bun",
        args: ["run", "dev"],
    },
    frontend: {
        name: "frontend",
        label: "[frontend]",
        color: "\u001b[35m", // Magenta
        cwd: "frontend",
        command: "bun",
        args: ["run", "dev"],
    },
    mailpit: {
        name: "mailpit",
        label: "[mailpit] ",
        color: "\u001b[33m", // Yellow
        cwd: "",
        command: "podman",
        args: [
            "run",
            "--rm",
            "-p",
            "1025:1025",
            "-p",
            "8025:8025",
            "--name",
            "hms-mailpit",
            "docker.io/axllent/mailpit",
        ],
    },
    redis: {
        name: "redis",
        label: "[redis] ",
        color: "\u001b[32m",
        cwd: "",
        command: "podman",
        args: ["run", "--rm", "-p", "6379:6379", "--name", "hms-redis", "docker.io/redis:alpine"],
    },
    "redis-insights": {
        name: "redis-insights",
        label: "[redis-insights] ",
        color: "\u001b[34m",
        cwd: "",
        command: "podman",
        args: [
            "run",
            "--rm",
            "-p",
            "5540:5540",
            "--name",
            "hms-redisinsight",
            "--network=pasta:-T,6379",
            "docker.io/redis/redisinsight:latest",
        ],
    },
};

const PODMAN_SERVICE_NAMES = new Set(["mailpit", "redis", "redis-insights"]);

const RESET = "\u001b[0m";
const BOLD = "\u001b[1m";
const DIM = "\u001b[2m";

const ESC = "\u001b";
const CLEAR_SCREEN_REGEX = new RegExp(`${ESC}\\[[23]J|${ESC}\\[[0-9;]*[fH]|${ESC}c`, "g");

const stripClearScreen = (str: string): string => {
    return str.replace(CLEAR_SCREEN_REGEX, "");
};

const ensureSharedBuilt = (): void => {
    if (!existsSync("shared/dist/index.js")) {
        console.log(`${DIM}Building @hms/shared before starting services...${RESET}`);
        const result = Bun.spawnSync(["bun", "run", "build:shared"], {
            stdio: ["inherit", "inherit", "inherit"],
        });
        if (result.exitCode !== 0) {
            console.error("Failed to build @hms/shared");
            process.exit(result.exitCode);
        }
    }
};

const main = (): void => {
    const target = process.argv[2] || "all";
    const filterKeyword = process.argv.slice(3).join(" ").trim().toLowerCase();
    const podmanAvailable = Bun.which("podman") !== null;

    let selectedServices: ServiceConfig[];
    if (target === "backend") {
        selectedServices = [SERVICES.backend];
    } else if (target === "frontend") {
        selectedServices = [SERVICES.frontend];
    } else if (target === "mailpit") {
        selectedServices = [SERVICES.mailpit];
    } else if (target === "redis") {
        selectedServices = [SERVICES.redis];
    } else if (target === "redis-insights") {
        selectedServices = [SERVICES["redis-insights"]];
    } else if (target === "all") {
        selectedServices = [
            SERVICES.redis,
            SERVICES["redis-insights"],
            SERVICES.backend,
            SERVICES.frontend,
            SERVICES.mailpit,
        ];
    } else {
        console.error(
            `Unknown target "${target}". Expected "all", "backend", "frontend", "mailpit", "redis", or "redis-insights".`,
        );
        process.exit(1);
    }

    const requiresPodman = selectedServices.some(({ name }) => PODMAN_SERVICE_NAMES.has(name));
    if (requiresPodman && !podmanAvailable) {
        if (target === "all") {
            selectedServices = selectedServices.filter(({ name }) => !PODMAN_SERVICE_NAMES.has(name));
            console.warn(
                "Podman is not installed; starting backend and frontend without optional Redis and Mailpit services.",
            );
        } else {
            console.error(
                `Cannot start "${target}": Podman is not installed. Install Podman or run "just dev" to start the application services without optional containers.`,
            );
            process.exit(1);
        }
    }

    if (selectedServices.some(({ name }) => name === "backend" || name === "frontend")) {
        ensureSharedBuilt();
    }

    if (filterKeyword) {
        console.log(`${DIM}Filtering logs matching:${RESET} ${BOLD}${filterKeyword}${RESET}\n`);
    }

    const runningChildren: ChildProcess[] = [];
    let isCleaningUp = false;

    const cleanup = (): void => {
        if (isCleaningUp) return;
        isCleaningUp = true;

        for (const child of runningChildren) {
            if (child.pid) {
                try {
                    process.kill(-child.pid, "SIGTERM");
                } catch {
                    try {
                        child.kill("SIGTERM");
                    } catch {
                        // Process already terminated
                    }
                }
            }
        }
    };

    process.on("SIGINT", () => {
        cleanup();
        process.exit(0);
    });

    process.on("SIGTERM", () => {
        cleanup();
        process.exit(0);
    });

    process.on("exit", () => {
        cleanup();
    });

    for (const service of selectedServices) {
        const child = spawn(service.command, service.args, {
            cwd: service.cwd,
            stdio: ["ignore", "pipe", "pipe"],
            detached: true,
            env: {
                ...process.env,
                FORCE_COLOR: "1",
            },
        });

        runningChildren.push(child);
        child.on("error", (error: NodeJS.ErrnoException) => {
            console.error(
                `${service.color}${service.label}${RESET} failed to start: ${error.message}`,
            );
            if (selectedServices.length === 1) {
                process.exit(1);
            }
        });

        const handleLine = (rawLine: string): void => {
            const clean = stripClearScreen(rawLine);
            if (filterKeyword && !clean.toLowerCase().includes(filterKeyword)) {
                return;
            }
            console.log(`${service.color}${service.label}${RESET} ${clean}`);
        };

        if (child.stdout) {
            const rlOut = createInterface({ input: child.stdout });
            rlOut.on("line", handleLine);
        }

        if (child.stderr) {
            const rlErr = createInterface({ input: child.stderr });
            rlErr.on("line", handleLine);
        }

        child.on("exit", (code) => {
            if (selectedServices.length === 1) {
                process.exit(code ?? 0);
            } else if (code !== null && code !== 0) {
                console.error(`${service.color}${service.label}${RESET} exited with code ${code}`);
            }
        });
    }
};

main();

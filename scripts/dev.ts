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
        args: [
            "--conditions=development",
            "./node_modules/@react-router/dev/dist/cli/index.js",
            "dev",
        ],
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
};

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

    let selectedServices: ServiceConfig[];
    if (target === "backend") {
        selectedServices = [SERVICES.backend];
    } else if (target === "frontend") {
        selectedServices = [SERVICES.frontend];
    } else if (target === "mailpit") {
        selectedServices = [SERVICES.mailpit];
    } else if (target === "all") {
        selectedServices = [SERVICES.backend, SERVICES.frontend, SERVICES.mailpit];
    } else {
        console.error(
            `Unknown target "${target}". Expected "all", "backend", "frontend", or "mailpit".`,
        );
        process.exit(1);
    }

    ensureSharedBuilt();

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
        const childEnv = { ...process.env };
        delete childEnv.REACT_ROUTER_DEV_RESTARTED;
        const serviceEnv = {
            ...childEnv,
            FORCE_COLOR: "1",
        };

        if (service.name === "frontend") {
            serviceEnv.NODE_OPTIONS = [childEnv.NODE_OPTIONS, "--conditions=development"]
                .filter(Boolean)
                .join(" ");
            serviceEnv.REACT_ROUTER_DEV_RESTARTED = "true";
        }

        const child = spawn(service.command, service.args, {
            cwd: service.cwd,
            stdio: ["ignore", "pipe", "pipe"],
            env: serviceEnv,
        });

        runningChildren.push(child);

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

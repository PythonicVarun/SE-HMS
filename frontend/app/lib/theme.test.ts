// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterEach, describe, expect, test } from "bun:test";
import { getTheme, THEME_STORAGE_KEY, themeInitScript, toggleTheme } from "./theme";

class MemoryStorage implements Storage {
    private readonly values = new Map<string, string>();

    get length(): number {
        return this.values.size;
    }

    clear(): void {
        this.values.clear();
    }

    getItem(key: string): string | null {
        return this.values.get(key) ?? null;
    }

    key(index: number): string | null {
        return [...this.values.keys()][index] ?? null;
    }

    removeItem(key: string): void {
        this.values.delete(key);
    }

    setItem(key: string, value: string): void {
        this.values.set(key, value);
    }
}

const storage = new MemoryStorage();
let light = false;

const setBrowser = (prefersReducedMotion = true): void => {
    const classes = {
        contains: (name: string): boolean => name === "light-theme" && light,
        toggle: (name: string): boolean => {
            if (name === "light-theme") {
                light = !light;
            }
            return light;
        },
    };

    Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: { documentElement: { classList: classes } },
    });
    Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: {
            localStorage: storage,
            matchMedia: () => ({ matches: prefersReducedMotion }),
        },
    });
    Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: storage,
    });
};

afterEach(() => {
    light = false;
    storage.clear();
    delete (globalThis as Record<string, unknown>).document;
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).localStorage;
});

describe("theme behavior", () => {
    test("initializes from the persisted theme before first paint", () => {
        expect(themeInitScript).toContain(THEME_STORAGE_KEY);
        expect(themeInitScript).toContain("light-theme");
        expect(themeInitScript).toContain("MutationObserver");
        expect(themeInitScript).toContain("localStorage.getItem");
    });

    test("reads the current document theme", () => {
        setBrowser();
        expect(getTheme()).toBe("dark");
        light = true;
        expect(getTheme()).toBe("light");
    });

    test("toggles and persists the theme when reduced motion is preferred", () => {
        setBrowser();
        toggleTheme();

        expect(getTheme()).toBe("light");
        expect(storage.getItem(THEME_STORAGE_KEY)).toBe("light");

        toggleTheme();
        expect(getTheme()).toBe("dark");
        expect(storage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    });
});

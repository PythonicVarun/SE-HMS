// NOTE: Don't touch this file unless you want to break the theme transition.
//       It is a delicate dance of CSS and JS that only works in the right order.
//       By: Varun Agnihotri

export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "hms-theme";

const LIGHT_CLASS = "light-theme";

const REVEAL_SAMPLES = 40;
const REVEAL_START_SCALE = 0.05;
const KEYFRAMES_ID = "theme-reveal-keyframes";
const OUTGOING_NAME = "hms-theme-out";
const INCOMING_NAME = "hms-theme-in";

/** Runs before the first paint so nothing flashes on reload. Light unless dark was stored. */
export const themeInitScript = `(function(){try{var s=localStorage.getItem(${JSON.stringify(
    THEME_STORAGE_KEY,
)});if(s!=="dark"){document.documentElement.classList.add("${LIGHT_CLASS}");}}catch(e){document.documentElement.classList.add("${LIGHT_CLASS}");}})();`;

export const syncTheme = (): void => {
    try {
        document.documentElement.classList.toggle(
            LIGHT_CLASS,
            localStorage.getItem(THEME_STORAGE_KEY) !== "dark",
        );
    } catch (error) {
        document.documentElement.classList.add(LIGHT_CLASS);
        console.warn("Could not read the saved theme", error);
    }
};

export const getTheme = (): Theme =>
    document.documentElement.classList.contains(LIGHT_CLASS) ? "light" : "dark";

const applyTheme = (): Theme => {
    const isLight = document.documentElement.classList.toggle(LIGHT_CLASS);
    const theme: Theme = isLight ? "light" : "dark";
    try {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (error) {
        console.warn("Could not persist the theme choice", error);
    }
    return theme;
};

const largeViewport = (): { width: number; height: number } => {
    const probe = document.createElement("div");
    probe.style.cssText =
        "position:fixed;top:0;left:0;width:100lvw;height:100lvh;visibility:hidden;pointer-events:none";
    document.body.appendChild(probe);
    const box = probe.getBoundingClientRect();
    probe.remove();
    return {
        width: Math.round(box.width) || window.innerWidth,
        height: Math.round(box.height) || window.innerHeight,
    };
};

/** One axis of a cubic bezier with the first and last control values pinned to 0 and 1. */
const bezierAxis = (first: number, second: number, t: number): number => {
    const u = 1 - t;
    return 3 * u * u * t * first + 3 * u * t * t * second + t * t * t;
};

/** How far --ease-standard has travelled at a given fraction of its duration. */
const easeStandardAt = (timeFraction: number): number => {
    let low = 0;
    let high = 1;
    for (let i = 0; i < 24; i++) {
        const mid = (low + high) / 2;
        if (bezierAxis(0.4, 0.2, mid) < timeFraction) {
            low = mid;
        } else {
            high = mid;
        }
    }
    return bezierAxis(0, 1, (low + high) / 2);
};

const scaleTrack = (name: string, invert: boolean): string => {
    const steps: string[] = [];
    for (let i = 0; i <= REVEAL_SAMPLES; i++) {
        const timeFraction = i / REVEAL_SAMPLES;
        const scale = REVEAL_START_SCALE + (1 - REVEAL_START_SCALE) * easeStandardAt(timeFraction);
        const value = invert ? 1 / scale : scale;
        const opacity = invert ? "" : `opacity:${Math.min(1, timeFraction / 0.1).toFixed(3)};`;
        steps.push(
            `${(timeFraction * 100).toFixed(3)}%{transform:scale(${value.toFixed(6)});${opacity}animation-timing-function:linear;}`,
        );
    }
    return `@keyframes ${name}{${steps.join("")}}`;
};

/** Geometry for app.css, set before the transition starts. Depends on where the click landed. */
const declareReveal = (event?: { clientX: number; clientY: number }): void => {
    const view = largeViewport();
    const x = event ? event.clientX : view.width / 2;
    const y = event ? event.clientY : view.height / 2;
    const radius = Math.hypot(Math.max(x, view.width - x), Math.max(y, view.height - y));
    const { style } = document.documentElement;

    style.setProperty("--reveal-x", `${x}px`);
    style.setProperty("--reveal-y", `${y}px`);
    style.setProperty("--reveal-radius", `${radius}px`);
    style.setProperty("--reveal-viewport-width", `${view.width}px`);
    style.setProperty("--reveal-viewport-height", `${view.height}px`);

    declareTracks();
};

/** The tracks depend on the curve alone, so they go in once and get reused. */
const declareTracks = (): void => {
    if (document.getElementById(KEYFRAMES_ID)) {
        return;
    }
    const sheet = document.createElement("style");
    sheet.id = KEYFRAMES_ID;
    sheet.textContent =
        scaleTrack("theme-reveal-window", false) + scaleTrack("theme-reveal-content", true);
    document.head.appendChild(sheet);
};

let activeReveal: ViewTransition | null = null;

/**
 * Circular reveal from the click, or a plain flip where the API is missing or motion is
 * reduced.
 */
export const toggleTheme = (event?: { clientX: number; clientY: number }): void => {
    const canReveal =
        typeof document.startViewTransition === "function" &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!canReveal) {
        applyTheme();
        return;
    }

    declareReveal(event);

    // Second tap mid-sweep. End the first one rather than stacking two.
    activeReveal?.skipTransition();

    const root = document.documentElement;
    root.style.viewTransitionName = OUTGOING_NAME;

    const reveal = document.startViewTransition(() => {
        applyTheme();
        root.style.viewTransitionName = INCOMING_NAME;
    });
    activeReveal = reveal;

    // `ready` rejects when the browser drops the transition: hidden tab, toolbar resize, the
    // skip above. The theme applied anyway, this just keeps it out of the console.
    reveal.ready.catch((error: unknown) => {
        console.debug("Theme reveal was cut short, the theme itself is applied", error);
    });

    reveal.finished
        .catch((error: unknown) => {
            console.warn("Theme reveal did not finish cleanly", error);
        })
        .finally(() => {
            // Back to the default name, or the next transition on this page inherits ours.
            root.style.viewTransitionName = "";
            if (activeReveal === reveal) {
                activeReveal = null;
            }
        });
};

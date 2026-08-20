export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "hms-theme";

const LIGHT_CLASS = "light-theme";
const REVEAL_DURATION_MS = 650;

export const themeInitScript = `(function(){try{var s=localStorage.getItem(${JSON.stringify(
    THEME_STORAGE_KEY,
)});if(s!=="dark"){document.documentElement.classList.add("${LIGHT_CLASS}");}}catch(e){document.documentElement.classList.add("${LIGHT_CLASS}");}})();`;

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

const getCanvasColorFor = (theme: Theme): string => {
    const root = document.documentElement;
    const isCurrentlyLight = root.classList.contains(LIGHT_CLASS);
    const needsLight = theme === "light";

    if (isCurrentlyLight === needsLight) {
        return getComputedStyle(root).getPropertyValue("--canvas").trim();
    }

    root.classList.toggle(LIGHT_CLASS);
    const color = getComputedStyle(root).getPropertyValue("--canvas").trim();
    root.classList.toggle(LIGHT_CLASS);
    return color;
};

/**
 * Flips the theme with a circular colour wipe from the click point, driven by a CSS
 * `transform: scale()` transition rather than `clip-path`. `clip-path` forces a per-frame
 * repaint on the main thread on lower-end devices (confirmed: identical stutter appeared
 * whether it clipped the page snapshot or a plain solid div). `transform` is compositor-only
 * on every browser/device tier, so there's no repaint cost regardless of hardware.
 */
export const toggleTheme = (event?: { clientX: number; clientY: number }): void => {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
        applyTheme();
        return;
    }

    const x = event ? event.clientX : window.innerWidth / 2;
    const y = event ? event.clientY : window.innerHeight / 2;
    const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
    );
    const diameter = endRadius * 2;

    const currentTheme = getTheme();
    const incomingTheme: Theme = currentTheme === "light" ? "dark" : "light";
    const incomingCanvas = getCanvasColorFor(incomingTheme);

    const overlay = document.createElement("div");
    overlay.setAttribute("aria-hidden", "true");
    overlay.style.cssText = `
        position: fixed;
        top: ${y}px;
        left: ${x}px;
        width: ${diameter}px;
        height: ${diameter}px;
        margin-top: ${-endRadius}px;
        margin-left: ${-endRadius}px;
        border-radius: 50%;
        background-color: ${incomingCanvas};
        transform: scale(0);
        transform-origin: center;
        z-index: 9999;
        pointer-events: none;
        will-change: transform;
        transition: transform ${REVEAL_DURATION_MS}ms cubic-bezier(0.4, 0, 0.2, 1);
    `;
    document.body.appendChild(overlay);

    // Force layout so the browser commits the scale(0) starting frame before we
    // change it — otherwise the transition has no "before" state to animate from.
    overlay.getBoundingClientRect();

    let settled = false;
    const finish = () => {
        if (settled) return;
        settled = true;
        applyTheme();
        overlay.remove();
    };

    overlay.addEventListener("transitionend", finish, { once: true });
    // Safety net: some browsers can drop transitionend under heavy load.
    window.setTimeout(finish, REVEAL_DURATION_MS + 100);

    requestAnimationFrame(() => {
        overlay.style.transform = "scale(1)";
    });
};

export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "hms-theme";

const LIGHT_CLASS = "light-theme";
const REVEAL_DURATION_MS = 650;

/**
 * Runs before first paint, preventing color flashes.
 * Light is the default. Only a visitor who has chosen dark, and had that stored, gets dark.
 */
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

/**
 * Flips the theme with a circular reveal that sweeps out from the click. Falls back to a
 * plain swap where the View Transitions API is missing or motion is turned down.
 */
export const toggleTheme = (event?: { clientX: number; clientY: number }): void => {
    const canAnimate =
        typeof document.startViewTransition === "function" &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!canAnimate) {
        applyTheme();
        return;
    }

    const x = event ? event.clientX : window.innerWidth / 2;
    const y = event ? event.clientY : window.innerHeight / 2;
    const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
    );

    const transition = document.startViewTransition(() => {
        applyTheme();
    });

    transition.ready
        .then(() => {
            document.documentElement.animate(
                {
                    clipPath: [
                        `circle(0px at ${x}px ${y}px)`,
                        `circle(${endRadius}px at ${x}px ${y}px)`,
                    ],
                },
                {
                    duration: REVEAL_DURATION_MS,
                    easing: "cubic-bezier(0.4, 0, 0.2, 1)",
                    pseudoElement: "::view-transition-new(root)",
                },
            );
        })
        .catch((error: unknown) => {
            console.warn("Theme reveal animation failed", error);
        });
};

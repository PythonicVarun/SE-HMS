export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "hms-theme";

const LIGHT_CLASS = "light-theme";

/** Runs before the first paint so nothing flashes on reload. Light unless dark was stored. */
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

/** Custom properties on <html> are the only way to get the click point into the pseudos. */
const setRevealOrigin = (x: number, y: number): void => {
    const { style } = document.documentElement;
    const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
    );
    style.setProperty("--reveal-x", `${x}px`);
    style.setProperty("--reveal-y", `${y}px`);
    style.setProperty("--reveal-radius", `${radius}px`);
};

let activeReveal: ViewTransition | null = null;

/**
 * Circular reveal from the click, or a plain flip where the API is missing or motion is
 * reduced. The animation lives in app.css. Attaching it here on `ready` put it a frame late,
 * which is what left the sweep stuck half way on mobile.
 */
export const toggleTheme = (event?: { clientX: number; clientY: number }): void => {
    const canReveal =
        typeof document.startViewTransition === "function" &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!canReveal) {
        applyTheme();
        return;
    }

    setRevealOrigin(
        event ? event.clientX : window.innerWidth / 2,
        event ? event.clientY : window.innerHeight / 2,
    );

    // Second tap mid-sweep. End the first one rather than stacking two.
    activeReveal?.skipTransition();

    const reveal = document.startViewTransition(applyTheme);
    activeReveal = reveal;

    // `ready` rejects when the browser drops the transition: hidden tab, the mobile URL bar
    // resizing the viewport, the skip above. The theme still applied, so this only needs an
    // owner to keep it out of the console as an uncaught error.
    reveal.ready.catch((error: unknown) => {
        console.debug("Theme reveal was cut short, the theme itself is applied", error);
    });

    reveal.finished
        .catch((error: unknown) => {
            console.warn("Theme reveal did not finish cleanly", error);
        })
        .finally(() => {
            if (activeReveal === reveal) {
                activeReveal = null;
            }
        });
};

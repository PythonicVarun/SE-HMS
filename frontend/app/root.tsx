import {
    isRouteErrorResponse,
    Links,
    Meta,
    Outlet,
    Scripts,
    ScrollRestoration,
} from "react-router";
import type { Route } from "./+types/root";
import { ThemeToggle } from "./components/theme-toggle";
import { themeInitScript } from "./lib/theme";
import "./app.css";

export const links: Route.LinksFunction = () => [
    { rel: "preconnect", href: "https://fonts.googleapis.com" },
    {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
    },
    {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&family=JetBrains+Mono:wght@400;500&display=swap",
    },
];

export function Layout({ children }: { children: React.ReactNode }) {
    // The theme class lands on <html> before React hydrates, which React would otherwise
    // report as a mismatch, hence suppressHydrationWarning.
    return (
        <html lang="en" suppressHydrationWarning>
            <head>
                {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static string, no user input */}
                <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <Meta />
                <Links />
            </head>
            <body>
                {children}
                {/* Temporary home for the toggle. Move it into the header when one exists. */}
                <div className="fixed top-4 right-4 z-50">
                    <ThemeToggle />
                </div>
                <ScrollRestoration />
                <Scripts />
            </body>
        </html>
    );
}

export default function App() {
    return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
    let message = "Oops!";
    let details = "An unexpected error occurred.";
    let stack: string | undefined;

    if (isRouteErrorResponse(error)) {
        message = error.status === 404 ? "404" : "Error";
        details =
            error.status === 404
                ? "The requested page could not be found."
                : error.statusText || details;
    } else if (import.meta.env.DEV && error && error instanceof Error) {
        details = error.message;
        stack = error.stack;
    }

    return (
        <main className="container mx-auto max-w-2xl px-4 pt-16">
            <h1 className="text-2xl font-semibold tracking-tight text-fg">{message}</h1>
            <p className="mt-2 text-fg-muted">{details}</p>
            {stack && (
                <pre className="mt-6 w-full overflow-x-auto rounded-xl border border-line bg-surface-sunken p-4 font-mono text-xs text-fg-muted">
                    <code>{stack}</code>
                </pre>
            )}
        </main>
    );
}

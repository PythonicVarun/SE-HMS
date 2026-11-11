import { useEffect, useRef, useState } from "react";
import {
    isRouteErrorResponse,
    Links,
    Meta,
    Outlet,
    Scripts,
    ScrollRestoration,
    useLocation,
    useNavigate,
} from "react-router";
import type { Route } from "./+types/root";
import { checkSession, getSession } from "./lib/auth";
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
                <ScrollRestoration />
                <Scripts />
            </body>
        </html>
    );
}

export default function App() {
    const [isHydrated, setIsHydrated] = useState(false);
    const location = useLocation();
    const currentLocation = useRef(location);
    currentLocation.current = location;

    const navigate = useNavigate();
    const path = location.pathname;
    const isPublic = isPublicPath(path);
    const isAuthPage = isAuthenticationPath(path);

    useEffect(() => {
        setIsHydrated(true);
        let active = true;

        if (!getSession()) {
            if (!isPublic) {
                const requestedPath = `${currentLocation.current.pathname}${currentLocation.current.search}${currentLocation.current.hash}`;
                navigate(`/login?redirect=${encodeURIComponent(requestedPath)}`, { replace: true });
            }
        } else if (isAuthPage || path === "/") {
            navigate("/dashboard", { replace: true });
        } else if (!isPublic) {
            const requestedPath = `${currentLocation.current.pathname}${currentLocation.current.search}${currentLocation.current.hash}`;
            void checkSession()
                .then((authenticated) => {
                    if (active && !authenticated) {
                        navigate(`/login?redirect=${encodeURIComponent(requestedPath)}`, {
                            replace: true,
                        });
                    }
                })
                .catch((error: unknown) => console.error("Unable to verify the session", error));
        }

        return () => {
            active = false;
        };
    }, [isAuthPage, isPublic, navigate, path]);

    if (!isPublic && (!isHydrated || !getSession())) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-canvas">
                <div className="size-8 animate-pulse rounded-full bg-line" aria-hidden="true" />
            </div>
        );
    }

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

export const isPublicPath = (path: string): boolean =>
    path.startsWith("/doctors/") ||
    [
        "/",
        "/about",
        "/contact",
        "/doctors",
        "/login",
        "/register",
        "/forgot-password",
        "/reset-password",
        "/privacy-policy",
        "/terms-and-conditions",
    ].includes(path);

export const isAuthenticationPath = (path: string): boolean =>
    path === "/login" || path === "/register";

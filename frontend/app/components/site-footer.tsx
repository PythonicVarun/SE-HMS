function Mark() {
    return (
        <span
            className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-fg shadow-xs"
            aria-hidden="true"
        >
            <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                className="size-5"
            >
                <title>HMS medical cross</title>
                <path d="M12 4v16M4 12h16" strokeLinecap="round" />
                <path d="M7 7h10v10H7z" opacity="0.35" />
            </svg>
        </span>
    );
}

export function SiteFooter() {
    return (
        <footer className="border-t border-line">
            <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-8 text-xs text-fg-subtle sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
                <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                    <Mark /> HMS
                </div>
                <p className="text-xs text-fg-subtle">Hospital management, made by Mr. Guys.</p>

                <nav className="flex items-center gap-4 text-xs text-fg-subtle">
                    <a href="/about" className="transition-colors hover:text-fg hover:underline">
                        About
                    </a>
                    <a href="/contact" className="transition-colors hover:text-fg hover:underline">
                        Contact
                    </a>
                    <a
                        href="/privacy-policy"
                        className="transition-colors hover:text-fg hover:underline"
                    >
                        Privacy Policy
                    </a>
                    <a
                        href="/terms-and-conditions"
                        className="transition-colors hover:text-fg hover:underline"
                    >
                        Terms &amp; Conditions
                    </a>
                </nav>

                <p className="text-xs text-fg-subtle">© 2026 HMS. Synthetic demo environment.</p>
            </div>
        </footer>
    );
}

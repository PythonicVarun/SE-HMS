import { Link } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import type { Route } from "./+types/contact";

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "Contact | HMS" },
        { name: "description", content: "Find care and manage appointments with HMS." },
    ];
}

export default function Contact() {
    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary-soft-fg">
                    Contact
                </p>
                <h1 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
                    Find the care you need.
                </h1>
                <p className="mt-4 max-w-prose text-sm leading-6 text-fg-muted">
                    Use the doctor directory to find a specialist and book an appointment, or sign
                    in to manage your existing care.
                </p>

                <section
                    className="mt-8 rounded-xl border border-warning-line bg-warning-soft p-5"
                    aria-labelledby="contact-note-title"
                >
                    <h2 id="contact-note-title" className="font-semibold text-warning-soft-fg">
                        Demo contact details
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-warning-soft-fg">
                        This demo has no staffed phone line, physical address, or email inbox. For
                        emergencies, contact your local emergency services.
                    </p>
                </section>

                <div className="mt-8 grid gap-4 sm:grid-cols-2">
                    <Link
                        to="/doctors"
                        className="rounded-xl border border-line bg-surface p-6 shadow-xs transition-colors hover:bg-surface-hover"
                    >
                        <h2 className="font-semibold text-fg">Browse doctors</h2>
                        <p className="mt-2 text-sm leading-6 text-fg-muted">
                            Search the directory and continue to appointment booking.
                        </p>
                    </Link>
                    <Link
                        to="/login"
                        className="rounded-xl border border-line bg-surface p-6 shadow-xs transition-colors hover:bg-surface-hover"
                    >
                        <h2 className="font-semibold text-fg">Sign in to HMS</h2>
                        <p className="mt-2 text-sm leading-6 text-fg-muted">
                            View appointments, prescriptions, lab reports, and invoices.
                        </p>
                    </Link>
                </div>
            </main>
            <SiteFooter />
        </div>
    );
}

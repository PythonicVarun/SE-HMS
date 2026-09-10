import { Link } from "react-router";
import { doctors } from "../lib/doctors";
import type { Route } from "./+types/doctors";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Doctors | HMS" }, { name: "description", content: "Find a doctor at HMS." }];
}

export default function Doctors() {
    return (
        <main className="min-h-screen bg-canvas px-4 py-16 text-fg sm:px-6 lg:px-8">
            <div className="mx-auto max-w-5xl">
                <Link className="text-sm text-primary-soft-fg hover:underline" to="/">
                    Back to home
                </Link>
                <h1 className="mt-8 text-3xl font-semibold tracking-tight">Find a doctor</h1>
                <p className="mt-3 text-fg-muted">Choose from our hospital specialists.</p>
                <ul className="mt-8 grid gap-4 sm:grid-cols-2">
                    {doctors.map((doctor) => (
                        <li key={doctor.id} className="rounded-xl border border-line bg-surface p-5">
                            <Link to={`/doctors/${doctor.id}`} className="font-semibold text-fg hover:text-primary-soft-fg">
                                {doctor.name}
                            </Link>
                            <p className="mt-2 text-sm text-fg-muted">{doctor.speciality}</p>
                        </li>
                    ))}
                </ul>
            </div>
        </main>
    );
}

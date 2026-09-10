import { Link, useParams } from "react-router";
import { findDoctor } from "../lib/doctors";
import type { Route } from "./+types/doctors.$doctorId";

export function meta({ params }: Route.MetaArgs) {
    const doctor = findDoctor(params.doctorId);
    return [{ title: doctor ? `${doctor.name} | HMS` : "Doctor not found | HMS" }];
}

export default function DoctorProfile() {
    const { doctorId } = useParams();
    const doctor = doctorId ? findDoctor(doctorId) : undefined;

    if (!doctor) {
        return (
            <main className="min-h-screen bg-canvas px-4 py-16 text-fg sm:px-6 lg:px-8">
                <div className="mx-auto max-w-3xl">
                    <h1 className="text-3xl font-semibold tracking-tight">Doctor not found</h1>
                    <Link className="mt-4 inline-block text-primary-soft-fg hover:underline" to="/doctors">
                        Return to doctor directory
                    </Link>
                </div>
            </main>
        );
    }

    return (
        <main className="min-h-screen bg-canvas px-4 py-16 text-fg sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl">
                <Link className="text-sm text-primary-soft-fg hover:underline" to="/doctors">
                    Back to doctors
                </Link>
                <h1 className="mt-8 text-3xl font-semibold tracking-tight">{doctor.name}</h1>
                <p className="mt-3 text-fg-muted">{doctor.speciality}</p>
                <p className="mt-8 leading-7 text-fg-muted">{doctor.bio}</p>
            </div>
        </main>
    );
}

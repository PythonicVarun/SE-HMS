import type { AdminUserListResponse, UserRole } from "@hms/shared";
import { type JSX, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { AdminUserApiError, fetchAdminUsers, updateAdminUserRole } from "../lib/admin-users";
import { getSession } from "../lib/auth";

const roleLabels: Record<UserRole, string> = {
    PATIENT: "Patient",
    DOCTOR: "Doctor",
    RECEPTIONIST: "Receptionist",
    ADMIN: "Admin",
    LAB_TECHNICIAN: "Lab technician",
    PHARMACIST: "Pharmacist",
    SUPER_ADMIN: "Super Admin",
};

const managedRoles = ["PATIENT", "DOCTOR", "RECEPTIONIST", "ADMIN", "LAB_TECHNICIAN"] as const;
export const isAdmin = (role: string): boolean => role === "ADMIN" || role === "SUPER_ADMIN";

export function meta() {
    return [{ title: "Staff and users | HMS" }];
}

export default function AdminUsers(): JSX.Element {
    const navigate = useNavigate();
    const [result, setResult] = useState<AdminUserListResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [updatingId, setUpdatingId] = useState<number | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    useEffect(() => {
        const session = getSession();
        if (session === null) {
            navigate("/login", { replace: true });
        } else if (!isAdmin(session.role)) {
            navigate("/dashboard", { replace: true });
        }
    }, [navigate]);

    const loadUsers = useCallback(async (): Promise<void> => {
        setLoading(true);
        setError(null);
        try {
            setResult(await fetchAdminUsers());
        } catch (caught: unknown) {
            setError(
                caught instanceof AdminUserApiError && caught.status === 403
                    ? "Your role cannot manage user accounts."
                    : caught instanceof Error
                      ? caught.message
                      : "Unable to load user accounts.",
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadUsers();
    }, [loadUsers]);

    const changeRole = async (
        userId: number,
        role: (typeof managedRoles)[number],
    ): Promise<void> => {
        setUpdatingId(userId);
        setError(null);
        setSuccess(null);
        try {
            await updateAdminUserRole(userId, { role });
            setSuccess("Account role updated.");
            await loadUsers();
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to update account role.");
        } finally {
            setUpdatingId(null);
        }
    };

    return (
        <>
            <SiteHeader />
            <main className="mx-auto min-h-screen max-w-7xl px-6 py-10 lg:px-8">
                <div className="mb-8">
                    <p className="text-sm font-semibold uppercase tracking-wide text-accent">
                        Administration
                    </p>
                    <h1 className="mt-2 text-3xl font-semibold text-fg">Staff / Users</h1>
                    <p className="mt-2 text-fg-muted">
                        Manage existing accounts without changing their login credentials.
                    </p>
                </div>
                {success !== null && (
                    <p className="mb-4 rounded-lg bg-success-soft p-3 text-sm text-success-soft-fg">
                        {success}
                    </p>
                )}
                {error !== null && (
                    <p className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-fg">
                        {error}
                    </p>
                )}
                <section className="overflow-hidden rounded-xl border border-line bg-surface">
                    {loading ? (
                        <p className="p-6 text-fg-muted">Loading accounts...</p>
                    ) : result === null || result.users.length === 0 ? (
                        <p className="p-6 text-fg-muted">No user accounts found.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[720px] text-left text-sm">
                                <thead className="bg-surface-sunken text-xs uppercase text-fg-muted">
                                    <tr>
                                        <th className="px-6 py-4 font-semibold">User</th>
                                        <th className="px-6 py-4 font-semibold">Current role</th>
                                        <th className="px-6 py-4 font-semibold">Status</th>
                                        <th className="px-6 py-4 font-semibold">Change role</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-line">
                                    {result.users.map((user) => (
                                        <tr key={user.id}>
                                            <td className="px-6 py-4">
                                                <p className="font-medium text-fg">{user.name}</p>
                                                <p className="text-fg-muted">{user.email}</p>
                                            </td>
                                            <td className="px-6 py-4 text-fg">
                                                {roleLabels[user.role]}
                                            </td>
                                            <td className="px-6 py-4 text-fg-muted">
                                                {user.status}
                                            </td>
                                            <td className="px-6 py-4">
                                                <select
                                                    className="rounded-lg border border-line bg-surface px-3 py-2 text-fg"
                                                    value={
                                                        managedRoles.includes(
                                                            user.role as (typeof managedRoles)[number],
                                                        )
                                                            ? user.role
                                                            : ""
                                                    }
                                                    disabled={updatingId === user.id}
                                                    onChange={(event) => {
                                                        const role = event.target.value as
                                                            | (typeof managedRoles)[number]
                                                            | "";
                                                        if (role !== "")
                                                            void changeRole(user.id, role);
                                                    }}
                                                >
                                                    <option value="">Select role</option>
                                                    {managedRoles
                                                        .filter(
                                                            (role) =>
                                                                role !== "PATIENT" ||
                                                                user.has_patient_profile,
                                                        )
                                                        .map((role) => (
                                                            <option key={role} value={role}>
                                                                {roleLabels[role]}
                                                            </option>
                                                        ))}
                                                </select>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            </main>
            <SiteFooter />
        </>
    );
}

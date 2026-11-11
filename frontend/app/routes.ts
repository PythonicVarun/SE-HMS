import { index, type RouteConfig, route } from "@react-router/dev/routes";

export default [
    index("routes/home.tsx"),
    route("login", "routes/login.tsx"),
    route("forgot-password", "routes/forgot-password.tsx"),
    route("reset-password", "routes/reset-password.tsx"),
    route("register", "routes/register.tsx"),
    route("dashboard", "routes/dashboard.tsx"),
    route("patients", "routes/patients.tsx"),
    route("patients/:patientId", "routes/patients.$patientId.tsx"),
    route("admin/doctors", "routes/admin.doctors.tsx"),
    route("admin/lab-tests", "routes/admin.lab-tests.tsx"),
    route("admin/lab-orders", "routes/admin.lab-orders.tsx"),
    route("admin/audit-logs", "routes/admin.audit-logs.tsx"),
    route("about", "routes/about.tsx"),
    route("contact", "routes/contact.tsx"),
    route("doctors", "routes/doctors.tsx"),
    route("doctors/:doctorId", "routes/doctors.$doctorId.tsx"),
    route("book-appointment", "routes/book-appointment.tsx"),
    route("wards", "routes/wards.tsx"),
    route("notifications", "routes/notifications.tsx"),
    route("consultations/:consultationId?", "routes/consultations.tsx"),
] satisfies RouteConfig;

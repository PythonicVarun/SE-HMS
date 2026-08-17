import { Navigate } from "react-router";
import type { Route } from "./+types/home";

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "HMS - Hospital Management System" },
        { name: "description", content: "Welcome to the Hospital Management System." },
    ];
}

export default function Home() {
    // TODO: Remove this redirect when the home page is implemented
    return <Navigate to="/login" replace />;
}

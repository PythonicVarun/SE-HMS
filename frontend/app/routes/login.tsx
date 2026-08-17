import { AuthForm } from "../components/auth-form";
import type { Route } from "./+types/login";

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "Sign in | HMS" },
        { name: "description", content: "Sign in to the Hospital Management System." },
    ];
}

export default function Login() {
    return <AuthForm mode="sign-in" />;
}

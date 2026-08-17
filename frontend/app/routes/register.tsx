import { AuthForm } from "../components/auth-form";
import type { Route } from "./+types/register";

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "Create account | HMS" },
        { name: "description", content: "Create an account for the Hospital Management System." },
    ];
}

export default function SignUp() {
    return <AuthForm mode="sign-up" />;
}

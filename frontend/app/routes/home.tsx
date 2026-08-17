// TODO: Remove this route when the home page is implemented
import { AuthForm } from "../components/auth-form";
import type { Route } from "./+types/home";

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "Sign in | HMS" },
        { name: "description", content: "Sign in to the Hospital Management System." },
    ];
}

export default function Home() {
    return <AuthForm mode="sign-in" />;
}

import { index, type RouteConfig, route } from "@react-router/dev/routes";

export default [
    index("routes/home.tsx"), // TODO: Remove this route when the home page is implemented
    route("login", "routes/login.tsx"),
    route("register", "routes/register.tsx"),
    route("doctors", "routes/doctors.tsx"),
    route("doctors/:doctorId", "routes/doctors.$doctorId.tsx"),
] satisfies RouteConfig;

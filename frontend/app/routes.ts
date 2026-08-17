import { index, type RouteConfig, route } from "@react-router/dev/routes";

export default [
    index("routes/home.tsx"),
    route("register", "routes/sign-up.tsx"),
] satisfies RouteConfig;

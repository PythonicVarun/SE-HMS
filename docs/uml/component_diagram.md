# UML Component Diagram

![Rendered component diagram](rendered/component_diagram.png)

```mermaid
%%{init: {"theme": "redux-color", "look": "classic"}}%%
flowchart LR
    Browser[Browser]
    subgraph Frontend[frontend: React Router app]
        Routes[Routes and UI]
        Client[API client modules]
    end
    subgraph Shared[shared: @hms/shared]
        Contracts[Zod contracts and inferred types]
    end
    subgraph Backend[backend: Express API]
        Routers[Route modules]
        Services[Domain services]
        Auth[Auth and RBAC]
        Audit[Audit service]
        Prisma[Prisma client and PostgreSQL adapter]
        Cache[User cache]
    end
    PostgreSQL[(PostgreSQL)]
    Redis[(Redis)]

    Browser --> Routes
    Routes --> Client
    Client -->|HTTP/JSON| Routers
    Routes -. shared types .-> Contracts
    Routers --> Services
    Routers --> Auth
    Services --> Audit
    Services --> Prisma
    Auth --> Cache
    Prisma --> PostgreSQL
    Cache --> Redis
    Routers -. request/response validation .-> Contracts
```

The Redis cache is optional at runtime.

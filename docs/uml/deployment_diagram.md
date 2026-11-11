# UML Deployment Diagram

![Rendered deployment diagram](rendered/deployment_diagram.png)

```mermaid
%%{init: {"theme": "redux-color", "look": "classic"}}%%
flowchart LR
    User[User browser]
    subgraph Netlify[Netlify - frontend hosting]
        Web[React Router frontend]
    end
    subgraph Render[Render - backend hosting]
        API[Express API process]
    end
    subgraph Neon[Neon - PostgreSQL hosting]
        DB[(PostgreSQL database)]
    end
    Redis[(Redis cache)]
    subgraph GitHub[GitHub Actions]
        CI[CI on pushes and pull requests]
        CD[CD from main for frontend and backend]
    end

    User --> Web
    Web -->|HTTP API requests| API
    API --> DB
    API --> Redis
    CI -. builds and tests .-> Web
    CI -. builds and tests .-> API
    CD -. deploys frontend .-> Web
    CD -. deploys backend .-> API
```

CI runs on pushes, pull requests, and manual dispatch. PostgreSQL and Redis are used by the local
compose setup; production Redis hosting is not shown in this diagram.

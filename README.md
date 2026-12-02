# OceanSafe
A marine safety and conservation portfolio project for Sri Lankan coastal waters.

## Milestone 1 • Fleet registry
A maritime officer can register a vessel, search by name or registration, filter by harbor and see fleet totals. Four fictional vessels illustrate the directory at first launch. The browser reads and writes through a Spring Boot API. PostgreSQL owns the records and enforces registration uniqueness even when two requests arrive together.

## Start on Windows
1. Install or open Docker Desktop with Linux containers. Run `docker compose version` and `docker info` in PowerShell to check that the engine is running.
2. Extract the ZIP. Open the folder containing `compose.yaml` in VS Code. Open **Terminal → New Terminal**.
3. Copy the local configuration once and start the application.

```powershell
Copy-Item .env.example .env
docker compose up --build -d
docker compose logs -f app
```

The first build downloads images and dependencies. When Spring logs **Started OceanSafe**, press Ctrl+C to leave the log view. Open http://localhost:8080. The sample password is for local development and the app port is bound to your own machine. The database is accessible only inside the Compose network.

## Walk through it
1. In **Register vessel**, enter Ocean Explorer, SL-FISH-001, Fishing boat and Galle.
2. Save. The directory shows the new vessel and the registered count increases by one.
3. Search for SL-FISH-001 and filter by Galle. Refresh the page to verify persistence.
4. Try registering the same number again in lowercase. The form should explain the conflict and keep your input.
5. To verify persistence across a restart, run `docker compose down`, then `docker compose up -d`. The named volume retains your records.
6. Optional API check with Python installed: `py checks/smoke.py`. Each successful run adds one fictional test vessel.

If the page is unavailable, run `docker compose ps` and `docker compose logs app db`. If port 8080 is occupied, change the host side of the mapping in compose.yaml to 8081 and open localhost:8081. Update BASE in the optional smoke check if you change the port.

## Read the project in request order
| Location | Role |
| --- | --- |
| web/src/main.tsx | Displays the directory, filters, modal form and feedback |
| web/src/api.ts | Sends and receives JSON under /api/v1/maritime |
| api/src/main/java/lk/oceansafe/maritime/FleetController.java | Validates input and uses parameterized SQL for registry operations |
| api/src/main/resources/db/migration | Flyway creates the schema and inserts demo data once |
| Dockerfile | Builds TypeScript and Java and serves the UI and API from one origin |
| compose.yaml | Starts the application and PostgreSQL/PostGIS together |

## Portfolio scope
Describe this release as a local fleet registry prototype. The three endpoints are GET /api/v1/maritime/harbors, GET /api/v1/maritime/vessels and POST /api/v1/maritime/vessels. Registration captures the name, number, type and home harbor. The first release uses Spring JDBC. Owner identity, capacity and dimensions from the wider API design are deferred.

The next milestone is authenticated officer access and ownership, followed by vessel position reports plotted from sample coordinates. SOS workflow tests, live data ingestion and conservation analytics belong to later milestones. This version uses fictional records and has no emergency dispatch or sign-in integration.

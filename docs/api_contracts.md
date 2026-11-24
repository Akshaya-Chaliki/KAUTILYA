# API Contracts

> Endpoints and JSON schemas — agree before frontend work starts.

## Endpoints

| Method | Path               | Description                |
| ------ | ------------------ | -------------------------- |
| GET    | /api/cases         | List all cases             |
| GET    | /api/cases/:id     | Case detail                |
| GET    | /api/alerts/:caseId| Alerts for a case          |
| GET    | /api/graph/:caseId | Money-flow graph data      |
| GET    | /api/freeze/:caseId| Freeze-list for a case     |
| POST   | /api/freeze/approve| Approve a freeze action    |

> TODO: Add request/response JSON schemas for each endpoint.

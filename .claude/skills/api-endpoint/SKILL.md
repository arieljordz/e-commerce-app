---
name: api-endpoint
description: Designs and implements a documented, validated and authorized REST API endpoint.
---
# API endpoint checklist
- Define method, route, role, ownership and request/response contract.
- Validate params, query and body at the boundary.
- Authenticate and authorize on the server.
- Keep controller thin; put domain rules in services.
- Return consistent status codes and error format.
- Add pagination/filter limits for collection endpoints.
- Prevent mass assignment; explicitly map writable fields.
- Add tests for unauthenticated, forbidden, invalid, missing and success cases.
- Update docs/API_CONTRACT.md and frontend service callers.

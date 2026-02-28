# Concurrency Control Demo: Pessimistic vs Optimistic Locking

This project demonstrates two database concurrency control strategies—**Pessimistic Locking** and **Optimistic Locking**—developed using Node.js, Express, and PostgreSQL.

## Prerequisites
- Docker and Docker Compose

## Setup
1. Clone this repository.
2. Ensure you have Docker and Docker Compose installed.
3. The `.env.example` file outlines the configuration. You can copy it or simply rely on the default `docker-compose.yml` environment variables.

## Running the Application
Run the following command at the root of the project to start both the PostgreSQL database and the Express backend:

```bash
docker-compose up --build
```

The database container uses a healthcheck, and the backend application waits until it is ready before binding to port 8080.

## Endpoints

1. **Reset Products Inventory**
   - `POST /api/products/reset`
   - Resets state for both products back to its initial seed state (Product 1: 100 stock).

2. **Get Product State**
   - `GET /api/products/:id`

3. **Get Order Stats**
   - `GET /api/orders/stats`
   - Tracks metrics on failures and success rates across all orders.

4. **Pessimistic Locking Order**
   - `POST /api/orders/pessimistic`
   - Body: `{ "productId": 1, "quantity": 10, "userId": "user-123" }`
   - Acquires a row-level lock using `SELECT ... FOR UPDATE`

5. **Optimistic Locking Order**
   - `POST /api/orders/optimistic`
   - Body: `{ "productId": 1, "quantity": 10, "userId": "user-xyz" }`
   - Employs application-level locking relying on a `version` schema validation, failing dynamically if changed concurrently, and retrying up to 3 times before returning `409 Conflict`.

## Testing Concurrency

Using `./concurrent-test.sh`, which attempts simultaneous requests via `curl` and background processes to trigger the concurrency checks:

1. Optimistic Locking Test:
```bash
./concurrent-test.sh optimistic
```
It resets stock and initiates 20 asynchronous requests. You should see conflicting retries occur with exponential backoffs in the `docker-compose` output logs. Check the final stats.

2. Pessimistic Locking Test:
```bash
./concurrent-test.sh pessimistic
```
Notice no version retry statements in the app log and robust serial handling behind-the-scenes due to the row constraints. Check the stats API.

## Monitoring Locks
Wait state delays and lock holds via PostgreSQL system tables:

```bash
./monitor-locks.sh
```

## Implementation Highlights
- Used raw `node-postgres` (`pg`) allowing direct execution of `SELECT ... FOR UPDATE` directly demonstrating lock behaviors dynamically.
- Gracefully handled version constraints relying fundamentally on SQL returning `rowCount` zero validations for Optimistic approaches.
- Employed `pg` pooling to prevent hanging TCP clients.

# Inventory Management Concurrency Demo

This project demonstrates two different database concurrency control strategies: **Pessimistic Locking** and **Optimistic Locking**. 

It simulates an e-commerce inventory system handling concurrent order requests to prevent race conditions and negative stock.

## Prerequisites
- Docker
- Docker Compose

## Quick Start
1. Create a `.env` file based on the example:
   ```bash
   cp .env.example .env
   ```
2. Start the application along with the PostgreSQL database:
   ```bash
   docker-compose up --build -d
   ```
   *The database will automatically seed with initial product data.*

3. The API will be available at `http://localhost:8080`.

## API Endpoints

### 1. Reset Inventory
Resets the database products to their original seed state.
- **Endpoint:** `POST /api/products/reset`

### 2. View Product
Retrieves the current stock and version of a specific product.
- **Endpoint:** `GET /api/products/{id}`

### 3. Orders Statistics
Returns statistics on all processed orders (successes, out of stock, and conflicts).
- **Endpoint:** `GET /api/orders/stats`

### 4. Create Order (Pessimistic Locking)
Places an order using `SELECT ... FOR UPDATE` to lock the row in the database until the transaction completes. This guarantees data integrity at the cost of potential sequential delays.
- **Endpoint:** `POST /api/orders/pessimistic`
- **Request Body:**
  ```json
  {
    "productId": 1,
    "quantity": 10,
    "userId": "user-pessimistic"
  }
  ```

### 5. Create Order (Optimistic Locking)
Places an order by checking the product's `version`. If the version has changed since being read, the transaction aborts and retries with an exponential backoff.
- **Endpoint:** `POST /api/orders/optimistic`
- **Request Body:**
  ```json
  {
    "productId": 1,
    "quantity": 10,
    "userId": "user-optimistic"
  }
  ```

## Concurrency Testing

Test scripts are provided in the repository root to simulate high concurrency.

**Test Optimistic Locking:**
```bash
./concurrent-test.sh optimistic
```
*This sends 20 simultaneous requests. The application will manage conflicts by retrying transactions.*

**Test Pessimistic Locking:**
```bash
./concurrent-test.sh pessimistic
```
*This sends 20 simultaneous requests. The database manages queueing transactions securely via row locks.*

**Monitor Active Database Locks:**
Open a separate terminal and run this script to watch active locks inside PostgreSQL:
```bash
./monitor-locks.sh
```

## Shutdown
To stop the application and clean up containers:
```bash
docker-compose down
```

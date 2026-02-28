# Concurrency Control Demo: Pessimistic vs Optimistic Locking

Hey there! 👋 This project is a hands-on demonstration of how to handle database concurrency using two different strategies: **Pessimistic Locking** and **Optimistic Locking**. 

It simulates an inventory management system (like an e-commerce checkout) where multiple users might try to buy the same product at the exact same time. The goal is to prevent race conditions and ensure our database stock never goes negative.

I built this using **Node.js, Express, and PostgreSQL**, and the whole thing is containerized with Docker so it's super easy to spin up.

## Prerequisites
Before you start, just make sure you have:
- Docker and Docker Compose installed on your machine.

## Getting Started
It's pretty simple to get this running:

1. Clone setup: `git clone <your-repo-link>`
2. The `.env.example` file has all the config you need. The default `docker-compose.yml` is already set up to work out of the box, so you don't even need to copy it unless you want to change the ports.
3. Fire up the application:

```bash
docker-compose up --build
```

Docker will start the PostgreSQL database first, run the seed scripts to populate our initial products, and then start the Node.js API server on port `8080`.

## API Endpoints

Here are the main endpoints you can hit:

- `POST /api/products/reset`: Resets the inventory back to its starting state (e.g., Product 1 gets 100 stock back). Great for running tests multiple times!
- `GET /api/products/:id`: Check the current stock and version of a specific product.
- `GET /api/orders/stats`: See how many orders were successful, failed due to out-of-stock, or failed due to conflicts.

**The Locking Endpoints:**
- `POST /api/orders/pessimistic`: This endpoint uses PostgreSQL's `SELECT ... FOR UPDATE` to completely lock the product row until the transaction finishes. It's safe but can slow things down under heavy load.
- `POST /api/orders/optimistic`: This one doesn't lock anything upfront. Instead, it checks the product's `version`. If another transaction sneakily updated the product while this one was working, it catches the version mismatch, backs off for a few milliseconds, and tries again (up to 3 times!).

*The request body for both order endpoints looks like this:*
`{ "productId": 1, "quantity": 10, "userId": "user-123" }`

## Testing the Concurrency
To actually see the locking in action, I've included a shell script that fires off 20 requests at the exact same time. 

First, try the optimistic approach:
```bash
./concurrent-test.sh optimistic
```
If you watch your Docker logs, you'll actually see the app catching the collisions and retrying! `Version conflict detected for order by user4. Retrying in 100ms...`

Then, try the pessimistic approach:
```bash
./concurrent-test.sh pessimistic
```
You won't see any retries here because the database is handling a clean, single-file line for updates.

*Don't forget to check `http://localhost:8080/api/orders/stats` after your tests to see the results!*

## Monitoring Database Locks
Want to literally see the database locking the rows during the pessimistic test? Open a new terminal and run:

```bash
./monitor-locks.sh
```
This script continuously queries Postgres's internal system tables so you can spy on the active locks.

Enjoy exploring the tricky world of database concurrency! 🚀

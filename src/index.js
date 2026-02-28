require('dotenv').config();
const express = require('express');
const db = require('./db');

const app = express();
app.use(express.json());

const PORT = process.env.API_PORT || 8080;

app.get('/health', (req, res) => {
    res.status(200).send('OK');
});

// Helper function to sleep (exponential backoff)
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// 1. Reset Product Inventory
app.post('/api/products/reset', async (req, res) => {
    const client = await db.getClient();
    try {
        await client.query('BEGIN');
        await client.query('TRUNCATE TABLE orders CASCADE');
        await client.query('UPDATE products SET stock = 100, version = 1 WHERE id = 1');
        await client.query('UPDATE products SET stock = 50, version = 1 WHERE id = 2');
        await client.query('COMMIT');
        res.status(200).json({ message: 'Product inventory reset successfully.' });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error resetting products:', error);
        res.status(500).json({ error: 'Internal server error' });
    } finally {
        client.release();
    }
});

// 2. Get Product State
app.get('/api/products/:id', async (req, res) => {
    try {
        const { rows } = await db.query('SELECT * FROM products WHERE id = $1', [req.params.id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Product not found' });
        }
        res.status(200).json(rows[0]);
    } catch (error) {
        console.error('Error fetching product:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// 3. Get Orders Stats
app.get('/api/orders/stats', async (req, res) => {
    try {
        const { rows: totalRows } = await db.query('SELECT COUNT(*) as count FROM orders');
        const { rows: successRows } = await db.query("SELECT COUNT(*) as count FROM orders WHERE status = 'SUCCESS'");
        const { rows: outOfStockRows } = await db.query("SELECT COUNT(*) as count FROM orders WHERE status = 'FAILED_OUT_OF_STOCK'");
        const { rows: conflictRows } = await db.query("SELECT COUNT(*) as count FROM orders WHERE status = 'FAILED_CONFLICT'");

        res.status(200).json({
            totalOrders: parseInt(totalRows[0].count, 10),
            successfulOrders: parseInt(successRows[0].count, 10),
            failedOutOfStock: parseInt(outOfStockRows[0].count, 10),
            failedConflict: parseInt(conflictRows[0].count, 10),
        });
    } catch (error) {
        console.error('Error fetching stats:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// 4. Pessimistic Locking Endpoint
app.post('/api/orders/pessimistic', async (req, res) => {
    const { productId, quantity, userId } = req.body;
    const client = await db.getClient();

    try {
        await client.query('BEGIN');

        // Lock the row
        const { rows } = await client.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [productId]);
        if (rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Product not found' });
        }

        const product = rows[0];

        if (product.stock < quantity) {
            // Record failed out of stock order
            await client.query(
                'INSERT INTO orders (product_id, quantity_ordered, user_id, status) VALUES ($1, $2, $3, $4)',
                [productId, quantity, userId, 'FAILED_OUT_OF_STOCK']
            );
            await client.query('COMMIT');
            return res.status(400).json({ error: 'Insufficient stock' });
        }

        // Decrement stock
        const newStock = product.stock - quantity;
        await client.query('UPDATE products SET stock = $1 WHERE id = $2', [newStock, productId]);

        // Record successful order
        const orderRes = await client.query(
            'INSERT INTO orders (product_id, quantity_ordered, user_id, status) VALUES ($1, $2, $3, $4) RETURNING id',
            [productId, quantity, userId, 'SUCCESS']
        );

        await client.query('COMMIT');

        res.status(201).json({
            orderId: orderRes.rows[0].id,
            productId: productId,
            quantityOrdered: quantity,
            stockRemaining: newStock
        });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error in pessimistic lock order:', error);
        res.status(500).json({ error: 'Internal server error' });
    } finally {
        client.release();
    }
});

// 5. Optimistic Locking Endpoint
app.post('/api/orders/optimistic', async (req, res) => {
    const { productId, quantity, userId } = req.body;
    const maxRetries = 3;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        const client = await db.getClient();
        let attemptFailed = false;

        try {
            await client.query('BEGIN');

            // Read current state (no lock)
            const { rows } = await client.query('SELECT * FROM products WHERE id = $1', [productId]);
            if (rows.length === 0) {
                await client.query('ROLLBACK');
                return res.status(404).json({ error: 'Product not found' });
            }

            const product = rows[0];

            if (product.stock < quantity) {
                // Record failed out of stock order
                await client.query(
                    'INSERT INTO orders (product_id, quantity_ordered, user_id, status) VALUES ($1, $2, $3, $4)',
                    [productId, quantity, userId, 'FAILED_OUT_OF_STOCK']
                );
                await client.query('COMMIT');
                return res.status(400).json({ error: 'Insufficient stock' });
            }

            const newStock = product.stock - quantity;
            const newVersion = product.version + 1;

            // Update with version check
            const updateRes = await client.query(
                'UPDATE products SET stock = $1, version = $2 WHERE id = $3 AND version = $4 RETURNING *',
                [newStock, newVersion, productId, product.version]
            );

            if (updateRes.rowCount === 0) {
                // Version mismatch, concurrent modification detected
                await client.query('ROLLBACK');
                attemptFailed = true;
            } else {
                // Success
                const orderRes = await client.query(
                    'INSERT INTO orders (product_id, quantity_ordered, user_id, status) VALUES ($1, $2, $3, $4) RETURNING id',
                    [productId, quantity, userId, 'SUCCESS']
                );
                await client.query('COMMIT');

                return res.status(201).json({
                    orderId: orderRes.rows[0].id,
                    productId: productId,
                    quantityOrdered: quantity,
                    stockRemaining: newStock,
                    newVersion: newVersion
                });
            }
        } catch (error) {
            await client.query('ROLLBACK');
            console.error('Error in optimistic lock order attempt:', error);
            res.status(500).json({ error: 'Internal server error' });
            return; // Stop retrying on unexpected errors
        } finally {
            client.release();
        }

        if (attemptFailed) {
            if (attempt < maxRetries) {
                // Exponential backoff
                const waitTime = Math.pow(2, attempt) * 50; // starts at 100ms, then 200ms
                console.log(`Version conflict detected for order by ${userId}. Retrying in ${waitTime}ms... (Attempt ${attempt + 1}/${maxRetries})`);
                await sleep(waitTime + Math.random() * 50); // Add jitter
            } else {
                // Max retries reached
                const conflictClient = await db.getClient();
                try {
                    await conflictClient.query(
                        'INSERT INTO orders (product_id, quantity_ordered, user_id, status) VALUES ($1, $2, $3, $4)',
                        [productId, quantity, userId, 'FAILED_CONFLICT']
                    );
                } catch (e) {
                    console.error("Error recording CONFLICT state:", e);
                } finally {
                    conflictClient.release();
                }
                return res.status(409).json({ error: 'Failed to place order due to concurrent modification. Please try again.' });
            }
        }
    }
});

// Added GET /api/orders/:orderId as specified in Step 5 description
app.get('/api/orders/:id', async (req, res) => {
    try {
        const { rows } = await db.query('SELECT * FROM orders WHERE id = $1', [req.params.id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Order not found' });
        }
        res.status(200).json(rows[0]);
    } catch (error) {
        console.error('Error fetching order:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});


app.listen(PORT, () => {
    console.log(`Inventory Server running on port ${PORT}`);
});

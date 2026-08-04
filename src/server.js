const express = require('express');
const { register, httpRequestDuration } = require('./metrics');
const { getRecommendations } = require('./recommend');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

// --- Observability ---------------------------------------------------------
app.use((req, res, next) => {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    httpRequestDuration
      .labels(req.method, req.route ? req.route.path : req.path, String(res.statusCode))
      .observe(durationMs);
  });
  next();
});

app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// --- Core API ----------------------------------------------------------------
function isValidRequest(body) {
  return body &&
    typeof body.dark_store_id === 'string' &&
    Array.isArray(body.cart_items) &&
    typeof body.cart_total === 'number' &&
    typeof body.free_delivery_threshold === 'number' &&
    body.cart_items.every((item) =>
      typeof item.sku_id === 'string' &&
      typeof item.qty === 'number' &&
      typeof item.price === 'number' &&
      typeof item.weight_grams === 'number');
}

app.post('/v1/recommendations', async (req, res) => {
  if (!isValidRequest(req.body)) {
    return res.status(400).json({ status: 'error', message: 'Invalid request payload' });
  }

  try {
    const result = await getRecommendations(req.body);
    res.json(result);
  } catch (err) {
    // Fault tolerance: never let a scoring bug take down the endpoint —
    // fall back to an empty-but-valid response instead of a 500.
    console.error('recommendation pipeline error:', err);
    res.json({
      status: 'degraded',
      dark_store_id: req.body.dark_store_id,
      cart_goal_nudge: { goal_type: 'FREE_DELIVERY', amount_remaining: 0 },
      recommendations: []
    });
  }
});

const server = app.listen(PORT, () => {
  console.log(`recommendation engine listening on :${PORT}`);
});
// Avoid Nagle/delayed-ACK interplay adding tens of ms to small JSON responses.
server.on('connection', (socket) => socket.setNoDelay(true));

module.exports = app;

const client = require('prom-client');

const register = new client.Registry();
client.collectDefaultMetrics({ register });

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_ms',
  help: 'Duration of HTTP requests in ms',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [1, 2, 5, 10, 15, 20, 30, 50, 100, 200, 500],
  registers: [register]
});

const redisCommandDuration = new client.Histogram({
  name: 'redis_command_duration_ms',
  help: 'Duration of Redis calls in ms, and whether they succeeded or fell back',
  labelNames: ['operation', 'status'],
  buckets: [1, 2, 5, 10, 15, 20, 30, 50, 100],
  registers: [register]
});

module.exports = { register, httpRequestDuration, redisCommandDuration };

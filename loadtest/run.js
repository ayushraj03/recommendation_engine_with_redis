// Simple concurrent load test for POST /v1/recommendations.
// Usage: node loadtest/run.js [url] [totalRequests] [concurrency]
const http = require('http');
const { URL } = require('url');

const TARGET_URL = process.argv[2] || process.env.URL || 'http://localhost:3000/v1/recommendations';
const TOTAL_REQUESTS = Number(process.argv[3] || process.env.TOTAL_REQUESTS || 2000);
const CONCURRENCY = Number(process.argv[4] || process.env.CONCURRENCY || 100);

// Reuse TCP connections so we're measuring app latency, not connection setup.
const agent = new http.Agent({ keepAlive: true, maxSockets: CONCURRENCY });

const SAMPLE_PAYLOADS = [
  {
    user_id: 'usr_9981',
    dark_store_id: 'ds_south_04',
    cart_items: [
      { sku_id: 'sku_diapers_m', qty: 1, price: 18.50, weight_grams: 1200 },
      { sku_id: 'sku_baby_wipes', qty: 2, price: 4.00, weight_grams: 400 }
    ],
    cart_total: 26.50,
    free_delivery_threshold: 35.00
  },
  {
    user_id: 'usr_1123',
    dark_store_id: 'ds_north_01',
    cart_items: [
      { sku_id: 'sku_milk_1l', qty: 1, price: 3.20, weight_grams: 1050 },
      { sku_id: 'sku_bread', qty: 1, price: 2.80, weight_grams: 400 }
    ],
    cart_total: 6.00,
    free_delivery_threshold: 20.00
  },
  {
    user_id: 'usr_4477',
    dark_store_id: 'ds_south_04',
    cart_items: [
      { sku_id: 'sku_chips', qty: 3, price: 2.50, weight_grams: 150 }
    ],
    cart_total: 7.50,
    free_delivery_threshold: 15.00
  }
];

function sendOne() {
  const payload = JSON.stringify(SAMPLE_PAYLOADS[Math.floor(Math.random() * SAMPLE_PAYLOADS.length)]);
  const { hostname, port, pathname } = new URL(TARGET_URL);

  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    const req = http.request({
      hostname,
      port,
      path: pathname,
      method: 'POST',
      agent,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
    }, (res) => {
      res.on('data', () => {});
      res.on('end', () => {
        const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
        resolve({ ok: res.statusCode === 200, durationMs });
      });
    });
    req.setNoDelay(true);
    req.on('error', () => resolve({ ok: false, durationMs: Number(process.hrtime.bigint() - start) / 1e6 }));
    req.write(payload);
    req.end();
  });
}

function percentile(sortedArr, p) {
  const idx = Math.min(sortedArr.length - 1, Math.ceil((p / 100) * sortedArr.length) - 1);
  return sortedArr[Math.max(0, idx)];
}

async function main() {
  console.log(`Load testing ${TARGET_URL}`);
  console.log(`total_requests=${TOTAL_REQUESTS} concurrency=${CONCURRENCY}\n`);

  const latencies = [];
  let completed = 0;
  let errors = 0;
  const overallStart = process.hrtime.bigint();

  async function worker() {
    while (completed < TOTAL_REQUESTS) {
      completed++;
      const { ok, durationMs } = await sendOne();
      latencies.push(durationMs);
      if (!ok) errors++;
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const totalDurationSec = Number(process.hrtime.bigint() - overallStart) / 1e9;
  latencies.sort((a, b) => a - b);

  console.log('--- Results ---');
  console.log(`requests:      ${latencies.length}`);
  console.log(`errors:        ${errors}`);
  console.log(`total time:    ${totalDurationSec.toFixed(2)}s`);
  console.log(`throughput:    ${(latencies.length / totalDurationSec).toFixed(0)} req/s`);
  console.log(`p50 latency:   ${percentile(latencies, 50).toFixed(2)}ms`);
  console.log(`p95 latency:   ${percentile(latencies, 95).toFixed(2)}ms`);
  console.log(`p99 latency:   ${percentile(latencies, 99).toFixed(2)}ms`);
  console.log(`max latency:   ${latencies[latencies.length - 1].toFixed(2)}ms`);
}

main();

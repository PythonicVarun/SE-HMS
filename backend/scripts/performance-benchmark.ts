const baseUrl = process.env.HMS_PERF_BASE_URL;
if (!baseUrl)
    throw new Error("Set HMS_PERF_BASE_URL to the API using the seeded performance database");

const endpoints = (
    process.env.HMS_PERF_ENDPOINTS ??
    "/api/public/overview,/api/doctors/directory?page=1&pageSize=20"
)
    .split(",")
    .map((path) => path.trim())
    .filter(Boolean);
const token = process.env.HMS_PERF_BEARER_TOKEN;
const requests = Number(process.env.HMS_PERF_REQUESTS ?? 100);
const warmups = 10;
if (!Number.isInteger(requests) || requests < 20) {
    throw new Error("HMS_PERF_REQUESTS must be an integer of at least 20");
}
if (endpoints.length === 0) throw new Error("Set at least one endpoint in HMS_PERF_ENDPOINTS");

const percentile = (samples: number[], fraction: number): number => {
    const value = samples.toSorted((left, right) => left - right)[
        Math.ceil(samples.length * fraction) - 1
    ];
    if (value === undefined) throw new Error("Cannot calculate a percentile without samples");
    return value;
};

const results = [];
for (const endpoint of endpoints) {
    const url = new URL(endpoint, baseUrl);
    const samples: number[] = [];
    let failed = 0;
    for (let index = 0; index < requests + warmups; index += 1) {
        const start = performance.now();
        const response = await fetch(url, {
            headers: token ? { authorization: `Bearer ${token}` } : undefined,
        });
        await response.arrayBuffer();
        const elapsed = performance.now() - start;
        if (!response.ok) failed += 1;
        if (index >= warmups) samples.push(elapsed);
    }
    const p95Ms = Number(percentile(samples, 0.95).toFixed(2));
    const maxMs = Number(Math.max(...samples).toFixed(2));
    results.push({ endpoint, samples: samples.length, failed, p95Ms, maxMs });
}

const report = {
    measured_at: new Date().toISOString(),
    base_url: baseUrl,
    warmup_requests_per_endpoint: warmups,
    results,
    pass: results.every(({ failed, p95Ms, maxMs }) => failed === 0 && p95Ms < 500 && maxMs < 1_000),
};
console.log(JSON.stringify(report, null, 2));
if (!report.pass) process.exitCode = 1;

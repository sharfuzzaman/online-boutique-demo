import http from 'k6/http';
import { check, sleep } from 'k6';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.1/index.js';

// ---------------- CONFIG ----------------
const BASE_URL = 'http://34.52.189.173';

// Product IDs from your system
const PRODUCT_IDS = [
    'OLJCESPC7Z',
    '66VCHSJNUP',
    '0PUK6V6EV0',
    '2ZYFJ3GM2N',
    '1YMWWN1N4O',
    'L9ECAV7KIM'
];

// Change anytime
const LEVELS = [1000];
const STEP = __ENV.BATCH_SIZE
    ? parseInt(__ENV.BATCH_SIZE)
    : 50;

// ---------------- COUNTERS ----------------
let homeSuccess = 0;
let homeFail = 0;

let productSuccess = 0;
let productFail = 0;

let cartSuccess = 0;
let cartFail = 0;

// ---------------- STAGES ----------------
function buildStages() {

    let stages = [];

    for (let level of LEVELS) {

        for (let i = STEP; i <= level; i += STEP) {

            stages.push({
                duration: '20s',
                target: i
            });

            // stabilize each batch
            stages.push({
                duration: '25s',
                target: i
            });
        }

        // hold peak users
        stages.push({
            duration: '1m',
            target: level
        });

        // cooldown
        stages.push({
            duration: '30s',
            target: 0
        });
    }

    return stages;
}

// ---------------- OPTIONS ----------------
export let options = {

    scenarios: {
        load_test: {
            executor: 'ramping-vus',
            startVUs: 0,
            stages: buildStages(),
            gracefulRampDown: '30s',
        }
    },

    thresholds: {
        http_req_failed: ['rate<0.30'],
        http_req_duration: ['p(95)<5000'],
    },

    summaryTrendStats: [
        'avg',
        'min',
        'med',
        'max',
        'p(90)',
        'p(95)'
    ]
};

// ---------------- REAL USER SIMULATION ----------------
export default function () {

    // random product like real users
    const productId =
        PRODUCT_IDS[Math.floor(Math.random() * PRODUCT_IDS.length)];

    // ---------------- HOME PAGE ----------------
    let home = http.get(`${BASE_URL}/`, {
        timeout: '15s',
    });

    let homeCheck = check(home, {
        'home ok': (r) => r.status === 200,
    });

    if (homeCheck) {
        homeSuccess++;
    } else {
        homeFail++;
    }

    sleep(Math.random() * 2 + 1);

    // ---------------- PRODUCT PAGE ----------------
    let product = http.get(
        `${BASE_URL}/product/${productId}`,
        {
            timeout: '15s',
        }
    );

    let productCheck = check(product, {
        'product ok': (r) => r.status === 200,
    });

    if (productCheck) {
        productSuccess++;
    } else {
        productFail++;
    }

    sleep(Math.random() * 2 + 1);

    // ---------------- ADD TO CART ----------------
    let payload = JSON.stringify({
        productId: productId,
        quantity: 1
    });

    let cart = http.post(
        `${BASE_URL}/cart`,
        payload,
        {
            headers: {
                'Content-Type': 'application/json'
            },
            timeout: '15s',
        }
    );

    let cartCheck = check(cart, {
        'cart ok': (r) =>
            r.status === 200 || r.status === 201,
    });

    if (cartCheck) {
        cartSuccess++;
    } else {
        cartFail++;
    }

    sleep(Math.random() * 3 + 1);
}

// ---------------- SUMMARY ----------------
export function handleSummary(data) {

    const totalSuccess =
        homeSuccess +
        productSuccess +
        cartSuccess;

    const totalFail =
        homeFail +
        productFail +
        cartFail;

    let report = {

        test_type: 'LOAD_TEST',

        base_url: BASE_URL,

        timestamp: new Date().toISOString(),

        configuration: {
            user_levels: LEVELS,
            batch_size: STEP
        },

        request_summary: {

            total_requests:
                data.metrics.http_reqs.values.count,

            successful_requests: totalSuccess,

            failed_requests: totalFail,

            success_rate:
                (
                    totalSuccess /
                    (totalSuccess + totalFail)
                ) * 100,

            failure_rate:
                (
                    totalFail /
                    (totalSuccess + totalFail)
                ) * 100
        },

        endpoint_results: {

            homepage: {
                success: homeSuccess,
                failed: homeFail
            },

            product_page: {
                success: productSuccess,
                failed: productFail
            },

            add_to_cart: {
                success: cartSuccess,
                failed: cartFail
            }
        },

        performance: {

            avg_response_time:
                data.metrics.http_req_duration.values.avg,

            min_response_time:
                data.metrics.http_req_duration.values.min,

            max_response_time:
                data.metrics.http_req_duration.values.max,

            p95_response_time:
                data.metrics.http_req_duration.values['p(95)'],

            total_iterations:
                data.metrics.iterations.values.count
        }
    };

    return {

        "1000-load-test-results.json":
            JSON.stringify(report, null, 2),

        stdout: textSummary(data, {
            indent: ' ',
            enableColors: true
        }),
    };
}
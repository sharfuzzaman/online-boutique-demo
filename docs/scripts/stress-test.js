import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.1/index.js';
import { sleep } from 'k6';
import http from 'k6/http';

// ---------------- CONFIG ----------------
const BASE_URL = 'http://34.52.189.173';

const TARGET_USERS = __ENV.TARGET_USERS
    ? parseInt(__ENV.TARGET_USERS)
    : 100;

const BATCH_SIZE = __ENV.BATCH_SIZE
    ? parseInt(__ENV.BATCH_SIZE)
    : 50;

// ---------------- REAL PRODUCT IDS ----------------
const PRODUCTS = [
    'OLJCESPC7Z',
    '66VCHSJNUP',
    '0PUK6V6EV0',
    '2ZYFJ3GM2N',
    '1YMWWN1N4O',
    'L9ECAV7KIM'
];

// ---------------- COUNTERS ----------------
let productSuccess = 0;
let productFail = 0;

let cartSuccess = 0;
let cartFail = 0;

let checkoutSuccess = 0;
let checkoutFail = 0;

// ---------------- STAGES ----------------
function buildStages() {

    let stages = [];
    let current = 0;

    while (current < TARGET_USERS) {

        current += BATCH_SIZE;

        if (current > TARGET_USERS) {
            current = TARGET_USERS;
        }

        // gradual ramp
        stages.push({
            duration: '25s',
            target: current
        });

        // stabilize
        stages.push({
            duration: '30s',
            target: current
        });
    }

    // peak hold
    stages.push({
        duration: '1m',
        target: TARGET_USERS
    });

    // cooldown
    stages.push({
        duration: '40s',
        target: 0
    });

    return stages;
}

// ---------------- OPTIONS ----------------
export let options = {
    scenarios: {
        stress_test: {
            executor: 'ramping-vus',
            startVUs: 0,
            stages: buildStages(),
            gracefulRampDown: '30s',
        }
    },

    thresholds: {
        http_req_failed: ['rate<0.5'],
        http_req_duration: ['p(95)<5000'],
    }
};

// ---------------- RANDOM PRODUCT ----------------
function getRandomProduct() {

    return PRODUCTS[
        Math.floor(Math.random() * PRODUCTS.length)
    ];
}

// ---------------- TEST FLOW ----------------
export default function () {

    // realistic think time
    sleep(Math.random() * 2 + 1);

    // ---------------- HOMEPAGE ----------------
    http.get(`${BASE_URL}/`);

    sleep(Math.random() * 1);

    // ---------------- PRODUCT PAGE ----------------
    let productId = getRandomProduct();

    let productRes = http.get(
        `${BASE_URL}/product/${productId}`,
        {
            timeout: '15s'
        }
    );

    if (productRes.status === 200) {
        productSuccess++;
    } else {
        productFail++;
    }

    sleep(Math.random() * 2 + 1);

    // ---------------- ADD TO CART ----------------
    let cartPayload = JSON.stringify({
        productId: productId,
        quantity: 1
    });

    let cartRes = http.post(
        `${BASE_URL}/cart`,
        cartPayload,
        {
            headers: {
                'Content-Type': 'application/json'
            },
            timeout: '15s'
        }
    );

    if (
        cartRes.status === 200 ||
        cartRes.status === 201
    ) {
        cartSuccess++;
    } else {
        cartFail++;
    }

    sleep(Math.random() * 2 + 1);

    // ---------------- VIEW CART ----------------
    http.get(`${BASE_URL}/cart`);

    sleep(Math.random() * 1);

    // ---------------- CHECKOUT ----------------
    let checkoutRes = http.post(
        `${BASE_URL}/cart/checkout`,
        {},
        {
            timeout: '20s'
        }
    );

    if (
        checkoutRes.status === 200 ||
        checkoutRes.status === 201
    ) {
        checkoutSuccess++;
    } else {
        checkoutFail++;
    }

    // user thinking delay
    sleep(Math.random() * 3 + 1);
}

// ---------------- SUMMARY ----------------
export function handleSummary(data) {

    let summary = {

        test_config: {
            target_users: TARGET_USERS,
            batch_size: BATCH_SIZE
        },

        http_summary: {

            total_requests:
                data.metrics.http_reqs.values.count,

            failure_rate:
                data.metrics.http_req_failed.values.rate,

            success_rate:
                (1 - data.metrics.http_req_failed.values.rate) * 100,

            avg_latency:
                data.metrics.http_req_duration.values.avg,

            p95_latency:
                data.metrics.http_req_duration.values['p(95)']
        },

        product_results: {
            success: productSuccess,
            failed: productFail
        },

        cart_results: {
            success: cartSuccess,
            failed: cartFail
        },

        checkout_results: {
            success: checkoutSuccess,
            failed: checkoutFail
        }
    };

    return {
        [`stress-results-${TARGET_USERS}.json`]:
            JSON.stringify(summary, null, 2),

        stdout: textSummary(data, {
            indent: ' ',
            enableColors: true
        }),
    };
}
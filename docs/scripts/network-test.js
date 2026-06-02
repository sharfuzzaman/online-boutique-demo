import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = "http://34.52.189.173";

export let options = {
  scenarios: {
    network: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: buildStages(),
    }
  },
  tags: {
    test_type: 'network_test'
  }
};

function buildStages() {
  let stages = [];
  let step = 50;

  for (let level of [500]) {
    for (let i = step; i <= level; i += step) {
      stages.push({ duration: '10s', target: i });
    }
    stages.push({ duration: '20s', target: 0 });
  }

  return stages;
}

export default function () {

  const endpoints = [
    `${BASE_URL}/`,
    `${BASE_URL}/product/66VCHSJNUP`,
    `${BASE_URL}/cart`,
    `${BASE_URL}/cart/checkout`,
  ];

  endpoints.forEach(url => {
    let res = http.get(url);

    check(res, {
      "status ok": r => r.status === 200
    });
  });

  sleep(1);
}
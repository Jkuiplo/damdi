// Load test for the HPA demo. Needs k6 (https://k6.io).
// Usage: k6 run -e BASE_URL=https://aws.example.com scripts/cloud/load-test.js
// It only reads the public catalogue, so it changes no data.
import http from "k6/http";
import { check } from "k6";

export const options = {
  stages: [
    { duration: "1m", target: 20 },  // warm up
    { duration: "5m", target: 100 }, // hold: the HPA adds pods
    { duration: "1m", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<2000"],
  },
};

export default function () {
  const res = http.get(`${__ENV.BASE_URL}/api/restaurants?lang=ru`);
  check(res, { "status 200": (r) => r.status === 200 });
}

import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  scenarios: {
    spectators: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 100 },
        { duration: "30s", target: 500 },
        { duration: "30s", target: 1000 },
        { duration: "30s", target: 2500 },
        { duration: "30s", target: 5000 },
        { duration: "60s", target: 5000 },
        { duration: "30s", target: 0 },
      ],
      gracefulRampDown: "30s",
      gracefulStop: "30s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
  },
};

const baseUrl = __ENV.BASE_URL || "http://localhost:5174";

export default function () {
  const response = http.get(`${baseUrl}/`);
  check(response, {
    "landing page responds": (r) => r.status === 200,
  });
  sleep(5);
}

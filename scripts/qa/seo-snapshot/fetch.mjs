/**
 * Asks the site for pages, gently: a few connections that stay open, a time limit, two more tries.
 * On a bad line a new connection can hang for good while the next one opens at once. So each address
 * of the server gets a short limit of its own, and a timeout is tried again.
 */
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { gunzipSync } from "node:zlib";

/** @typedef {{ status: number, headers: import("node:http").IncomingHttpHeaders, body: string }} Answer */
/** @typedef {{ status: number, to: string }} Hop One step of a redirect. `to` is a path when it stays on the site */

const HEADERS = { "user-agent": "CampusLoop-SEO-check", accept: "text/html,*/*", "accept-encoding": "gzip" };
const TIMEOUT_MS = 15_000;
const CONNECT_TIMEOUT_MS = 2_000;
const RETRIES = 2;
const PAUSE_MS = 1_000;
const MAX_HOPS = 5;

dns.setDefaultResultOrder("ipv4first");
net.setDefaultAutoSelectFamilyAttemptTimeout(CONNECT_TIMEOUT_MS);

/** @returns {Promise<Answer>} */
async function askOnce(url, agent) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const { get } = url.protocol === "https:" ? https : http;
  const response = await new Promise((resolve, reject) => {
    get(url, { agent, signal, headers: HEADERS }, resolve).on("error", reject);
  });
  const chunks = await Array.fromAsync(response);
  const packed = Buffer.concat(chunks);
  const body = response.headers["content-encoding"] === "gzip" ? gunzipSync(packed) : packed;
  return { status: response.statusCode, headers: response.headers, body: body.toString("utf8") };
}

const isBusy = (status) => status === 429 || status >= 500;

/** A busy server gets the same second and third chance as a broken line. */
async function ask(url, agent, pauseMs) {
  for (let attempt = 0; ; attempt += 1) {
    const isLast = attempt === RETRIES;
    try {
      const answer = await askOnce(url, agent);
      if (isLast || !isBusy(answer.status)) return answer;
    } catch (error) {
      if (isLast) throw new Error(error.name === "AbortError" ? "no answer in time" : (error.code ?? error.message), { cause: error });
    }
    await sleep(pauseMs * (attempt + 1));
  }
}

const isRedirect = ({ status, headers }) => status >= 300 && status < 400 && Boolean(headers.location);

/**
 * @param {{ base: string, concurrency: number, pauseMs?: number }} options
 * `concurrency` is the number of connections. `pauseMs` is the wait before the second try, twice that before the third.
 */
export function createReader({ base, concurrency, pauseMs = PAUSE_MS }) {
  const connections = { keepAlive: true, maxSockets: concurrency };
  const agents = { "http:": new http.Agent(connections), "https:": new https.Agent(connections) };
  const get = (url) => ask(url, agents[url.protocol], pauseMs);

  /**
   * Follows redirects by hand, so that every step is kept.
   * @param {string} path
   * @returns {Promise<{ hops: Hop[], url: URL, answer: Answer }>} The answer of the last address
   */
  async function visit(path) {
    const hops = [];
    let url = new URL(path, base);
    let answer = await get(url);
    while (isRedirect(answer) && hops.length < MAX_HOPS) {
      url = new URL(answer.headers.location, url);
      hops.push({ status: answer.status, to: url.origin === base ? url.pathname + url.search : url.href });
      answer = await get(url);
    }
    return { hops, url, answer };
  }

  return { visit, close: () => Object.values(agents).forEach((agent) => agent.destroy()) };
}

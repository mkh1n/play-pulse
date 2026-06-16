// apps/backend/src/games/rawg-proxy.ts

import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

const RAWG_PROXY_URL =
  'https://playpulse-rawg-proxy.vercel.app/api/rawg';

const RAWG_PROXY_TIMEOUT_MS = Number(
  process.env.RAWG_PROXY_TIMEOUT_MS ?? 15000,
);

const RAWG_PROXY_CONCURRENCY = Number(
  process.env.RAWG_PROXY_CONCURRENCY ?? 3,
);

type CacheEntry = {
  expiresAt: number;
  data: any;
};

const responseCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<any>>();
let activeRequests = 0;
const queue: Array<() => void> = [];

function getCacheTtlMs(
  endpoint: string,
) {
  if (
    /\/screenshots$/.test(endpoint) ||
    /^games\/\d+$/.test(endpoint)
  ) {
    return 60 * 60 * 1000;
  }

  if (endpoint === 'games') {
    return 5 * 60 * 1000;
  }

  return 10 * 60 * 1000;
}

async function acquireSlot() {
  if (
    activeRequests <
    RAWG_PROXY_CONCURRENCY
  ) {
    activeRequests += 1;
    return;
  }

  await new Promise<void>((resolve) => {
    queue.push(() => {
      activeRequests += 1;
      resolve();
    });
  });
}

function releaseSlot() {
  activeRequests = Math.max(
    0,
    activeRequests - 1,
  );

  const next = queue.shift();
  if (next) {
    next();
  }
}

export async function fetchFromRawgProxy(
  httpService: HttpService,
  endpoint: string,
  params?: Record<string, any>,
) {
  const cleanParams = Object.entries(
    params || {},
  ).reduce(
    (acc, [key, value]) => {
      if (
        value !== undefined &&
        value !== null &&
        value !== ''
      ) {
        acc[key] = value;
      }

      return acc;
    },
    {} as Record<string, any>,
  );

  const query = new URLSearchParams();

  Object.entries(cleanParams).forEach(
    ([key, value]) => {
      query.set(key, String(value));
    },
  );

  const url =
    `${RAWG_PROXY_URL}/${endpoint}?${query.toString()}`;

  console.log(
    '[RAWG PROXY REQUEST]',
    url,
  );

  const now = Date.now();
  const cached =
    responseCache.get(url);

  if (
    cached &&
    cached.expiresAt > now
  ) {
    console.log(
      '[RAWG PROXY CACHE HIT]',
      url,
    );

    return cached.data;
  }

  const inFlight =
    inFlightRequests.get(url);

  if (inFlight) {
    console.log(
      '[RAWG PROXY DEDUPE]',
      url,
    );

    return inFlight;
  }

  const requestPromise = (async () => {
    await acquireSlot();

  try {
    const response = await firstValueFrom(
      httpService.get(url, {
        timeout: RAWG_PROXY_TIMEOUT_MS,

        headers: {
          Accept: 'application/json',
        },
      }),
    );

    responseCache.set(url, {
      data: response.data,
      expiresAt:
        Date.now() +
        getCacheTtlMs(endpoint),
    });

    return response.data;
  } catch (error: any) {
    console.error(
      '[RAWG PROXY ERROR]',
    );

    console.error(
      'URL:',
      url,
    );

    console.error(
      'STATUS:',
      error?.response?.status,
    );

    console.error(
      'DATA:',
      error?.response?.data,
    );

    throw error;
  } finally {
    releaseSlot();
  }
  })();

  inFlightRequests.set(
    url,
    requestPromise,
  );

  try {
    return await requestPromise;
  } finally {
    inFlightRequests.delete(url);
  }
}

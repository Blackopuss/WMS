import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { newId } from "@/lib";
import { clientIp } from "@/platform/auth";

/**
 * Correlation id and IP of the current request, for the platform log
 * (ADR 0096): every event one request writes shares the id. Outside a
 * request (tests, scripts, the worker) the IP is unknown and each call gets
 * its own id.
 */
export const requestTrace = cache(
  async (): Promise<{ correlationId: string; ip: string | null }> => {
    let ip: string | null = null;
    try {
      ip = clientIp(await headers());
    } catch {
      ip = null;
    }
    return { correlationId: newId(), ip };
  },
);

import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { REQUEST_ID_HEADER, newId, requestIdFrom } from "@/lib";
import { clientIp } from "@/platform/auth";

export const requestTrace = cache(
  async (): Promise<{ correlationId: string; ip: string | null }> => {
    try {
      const requestHeaders = await headers();
      return {
        correlationId:
          requestIdFrom(requestHeaders.get(REQUEST_ID_HEADER)) ?? newId(),
        ip: clientIp(requestHeaders),
      };
    } catch {
      return { correlationId: newId(), ip: null };
    }
  },
);

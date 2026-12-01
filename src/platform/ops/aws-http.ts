import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

export class MonitoringError extends Error {
  constructor(
    readonly operation: string,
    readonly status: number | null,
    readonly code: string,
    readonly retriable: boolean,
  ) {
    super(
      `Monitoring ${operation} failed${status ? ` (${status}${code ? ` ${code}` : ""})` : `: ${code}`}`,
    );
    this.name = "MonitoringError";
  }
}

export type HttpAnswer = { status: number; body: Buffer };

export function sendRequest(input: {
  operation: string;
  url: URL;
  method: "GET" | "PUT" | "POST";
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
  maxBytes: number;
}): Promise<HttpAnswer> {
  const send = input.url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (outcome: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      outcome();
    };
    const request = send(
      input.url,
      {
        method: input.method,
        headers: input.headers,
        agent: false,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > input.maxBytes) {
            request.destroy();
            finish(() =>
              reject(
                new MonitoringError(
                  input.operation,
                  null,
                  "ResponseTooLarge",
                  false,
                ),
              ),
            );
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () =>
          finish(() =>
            resolve({
              status: response.statusCode ?? 0,
              body: Buffer.concat(chunks),
            }),
          ),
        );
        response.on("error", () =>
          finish(() =>
            reject(
              new MonitoringError(input.operation, null, "NetworkError", true),
            ),
          ),
        );
      },
    );
    const timer = setTimeout(() => {
      request.destroy();
      finish(() =>
        reject(new MonitoringError(input.operation, null, "Timeout", true)),
      );
    }, input.timeoutMs);
    request.on("error", () =>
      finish(() =>
        reject(
          new MonitoringError(input.operation, null, "NetworkError", true),
        ),
      ),
    );
    if (input.body !== undefined) request.write(input.body);
    request.end();
  });
}

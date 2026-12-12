import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { config, courierServiceUrl, jwtSecret, resultsQueueUrl } from "./config.js";
import { log } from "./log.js";
import { serviceToken } from "./token.js";

/** What courier-service needs to know about a checked photo (its VerificationResult). */
export interface PhotoResult {
  objectKey: string;
  verified: boolean;
  confidence: number;
  reason: string;
  resultKey: string;
}

/** Where results go. The handler doesn't know which one runs. */
export interface ResultSink {
  readonly name: string;
  send(result: PhotoResult): Promise<void>;
}

/**
 * Local (docker compose): POST to courier-service's internal endpoint, signed with a
 * short-lived service JWT.
 */
export class HttpSink implements ResultSink {
  readonly name = "http";

  async send(result: PhotoResult): Promise<void> {
    const res = await fetch(`${courierServiceUrl()}/internal/photos/result`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceToken(jwtSecret(), config.jwtIssuer)}`,
      },
      body: JSON.stringify(result),
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 404) {
      // Not a photo courier-service asked for (e.g. uploaded by hand): nothing to retry.
      log("WARN", "Photo unknown to courier-service, result not recorded", { key: result.objectKey });
      return;
    }
    if (!res.ok) {
      throw new Error(`courier-service answered ${res.status} for ${result.objectKey}`);
    }
  }
}

/**
 * Cloud: put the result into a queue; courier-service reads it from there. The function
 * never has to reach into the cluster, and needs no JWT secret: IAM decides who may
 * write to and read from the queue. Yandex Message Queue speaks the same API.
 */
export class SqsSink implements ResultSink {
  readonly name = "sqs";

  constructor(
    private readonly queueUrl: string,
    private readonly sqs: Pick<SQSClient, "send"> = new SQSClient({}),
  ) {}

  async send(result: PhotoResult): Promise<void> {
    await this.sqs.send(new SendMessageCommand({ QueueUrl: this.queueUrl, MessageBody: JSON.stringify(result) }));
  }
}

export function createSink(kind: string): ResultSink {
  switch (kind) {
    case "http":
      return new HttpSink();
    case "sqs":
      return new SqsSink(resultsQueueUrl());
    default:
      throw new Error(`Unknown RESULT_SINK: ${kind}`);
  }
}

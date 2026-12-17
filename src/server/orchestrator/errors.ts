/** Typed errors mapped to HTTP status codes by the controllers. */
export class RunCancelledError extends Error {
  constructor() {
    super("Run was cancelled by the user");
    this.name = "RunCancelledError";
  }
}

export class StepTimeoutError extends Error {
  constructor(step: string, ms: number) {
    super(`Step "${step}" timed out after ${ms} ms`);
    this.name = "StepTimeoutError";
  }
}

export class InvalidStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidStateError";
  }
}

export class ProviderBodyLimitError extends Error {
  constructor() { super("Provider response exceeded the byte limit."); }
}

/** Read a complete UTF-8 response within the caller's byte limit and request deadline. */
export async function readBoundedProviderBody(
  response: Response,
  maximumBytes: number,
  signal: AbortSignal,
): Promise<string> {
  if (!response.body) {
    signal.throwIfAborted();
    return "";
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  let finished = false;
  const cancel = () => {
    if (finished) return;
    finished = true;
    // Cancellation settles a pending read. Do not wait for the source to acknowledge it.
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) {
        finished = true;
        return text + decoder.decode();
      }
      bytes += value.byteLength;
      if (bytes > maximumBytes) throw new ProviderBodyLimitError();
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

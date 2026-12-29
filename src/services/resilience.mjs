export async function retryTransient(
  operation,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let response;
    try {
      response = await operation();
    } catch (e) {
      if (
        !["TypeError", "TimeoutError", "AbortError"].includes(e.name) ||
        attempt === 2
      )
        throw e;
    }
    if (
      response &&
      (![408, 429, 500, 502, 503, 504].includes(response.status) ||
        attempt === 2)
    )
      return response;
    const header = response?.headers.get("retry-after");
    const delay = header
      ? Number.isFinite(+header)
        ? Number(header) * 1000
        : Date.parse(header) - Date.now()
      : 0;
    if (delay > 5000) return response;
    await wait(Math.max(500 * 2 ** attempt, delay || 0));
  }
}

/**
 * Safely parses a JSON response from backend API routes so non-JSON responses
 * (such as HTML 404/502 error pages on misconfigured deployments) produce a
 * clear, actionable error instead of a raw SyntaxError.
 */
export async function parseApiJson<T>(
  response: Response,
  fallbackError: string
): Promise<T & { error?: string }> {
  const contentType = response.headers.get('content-type') || '';
  const rawText = await response.text();

  if (!rawText.trim()) {
    if (!response.ok) {
      throw new Error(fallbackError);
    }
    return {} as T & { error?: string };
  }

  if (contentType.includes('application/json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
    try {
      return JSON.parse(rawText) as T & { error?: string };
    } catch {
      // fall through to clear diagnostic message
    }
  }

  if (response.status === 404) {
    throw new Error(
      'Backend API route was not found (404). Make sure the serverless API (/api) is deployed with your app.'
    );
  }

  throw new Error(
    response.ok
      ? fallbackError
      : `${fallbackError} (HTTP ${response.status}). Check your server deployment and environment variables.`
  );
}

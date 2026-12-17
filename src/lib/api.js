export class ApiRequestError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
  }
}

export async function apiRequest(path, options = {}) {
  const method = options.method || "GET";
  const headers = new Headers(options.headers || {});
  const requestOptions = {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers,
  };

  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    headers.set("X-Requested-With", "MediSync");
  }
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    requestOptions.body = JSON.stringify(options.body);
  }

  const response = await fetch(`/api${path}`, requestOptions);
  let result = null;
  if (response.status !== 204) {
    const responseText = await response.text();
    if (responseText) {
      try {
        result = JSON.parse(responseText);
      } catch {
        throw new ApiRequestError("The server returned an invalid response.", response.status);
      }
    }
  }

  if (!response.ok) {
    throw new ApiRequestError(
      typeof result?.error === "string" ? result.error : "The request could not be completed.",
      response.status
    );
  }

  return result;
}

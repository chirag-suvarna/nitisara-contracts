export function siteverifyRequestBody(secret: string, token: string): URLSearchParams {
  return new URLSearchParams({ secret, response: token });
}

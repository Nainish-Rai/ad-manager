/** Where a 3xx response points, resolved against the URL that answered; undefined for anything else. */
export function redirectTarget(response: Response, from: URL): URL | undefined {
  const location = response.headers.get('location')
  if (response.status < 300 || response.status >= 400 || !location) return undefined
  return parseHttpUrl(location, from)
}

/** An http(s) URL, or undefined for anything unparseable or on another scheme. */
export function parseHttpUrl(value: string, base?: URL): URL | undefined {
  try {
    const url = new URL(value, base)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : undefined
  } catch {
    return undefined
  }
}

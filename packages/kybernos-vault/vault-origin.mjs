// kybernos-vault — what a saved login is bound to: an origin (protocol, host, port), never a path.
// Pure. The rule is the one of the Nod vault documentation: exact origin, plus the matching root or `www` host on the same
// protocol and port; another subdomain, another protocol or another port never matches. IP addresses and local names keep
// exact matching. (Nod also limits the root/www pairing to hosts with a known public suffix; we have no suffix list yet, so
// the pairing is limited to hosts of at least two labels that are not IP addresses: a stricter reading is a later lot.)
import net from 'node:net'
import { isPublicIp } from './browser-proxy.mjs'

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

const isIp = (host) => /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[')

/** `example.com`, `https://www.example.com/uk/?x=1` -> `https://www.example.com`; throws a sentence the owner can read. */
export function normalizeOrigin (input) {
  const raw = String(input ?? '').trim()
  if (raw === '') throw new Error('The website domain is empty. Enter a domain such as example.com.')
  let url
  try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw) } catch (e) {
    throw new Error('The website address is not valid. Enter a domain such as example.com.')
  }
  const host = url.hostname.toLowerCase()
  const loopback = LOOPBACK.has(host)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error('Only https websites can be saved (http is allowed for an address on this computer).')
  }
  if (url.username !== '' || url.password !== '') throw new Error('The website address must not contain a user name or a password.')
  if (!loopback && !isIp(host) && !host.includes('.')) throw new Error('The website domain is incomplete. Enter the full domain, such as example.com.')
  return url.origin
}

const rootOf = (host) => (host.startsWith('www.') ? host.slice(4) : host)

/** May a login saved for `saved` be used on the page whose origin is `page`? Both are origins as `normalizeOrigin` returns them. */
export function originMatches (saved, page) {
  let a
  let b
  try { a = new URL(saved); b = new URL(page) } catch (e) { return false }
  if (a.protocol !== b.protocol || a.port !== b.port) return false
  if (a.hostname === b.hostname) return true
  if (isIp(a.hostname) || LOOPBACK.has(a.hostname) || !a.hostname.includes('.')) return false
  return rootOf(a.hostname) === rootOf(b.hostname) && rootOf(a.hostname).includes('.')
}

const LOCAL_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa']

/**
 * Is this origin (or address) on the owner's own computer or network? Same rule as the dedicated browser's proxy (browser-proxy.mjs): a literal address that is not public, in
 * any spelling (the URL parser has already turned `2130706433` and `[::ffff:127.0.0.1]` into addresses), and the names that mean "here". A name that merely RESOLVES to a private
 * address cannot be told without asking the network: the proxy still refuses it, at the browser. Never throws.
 */
export function isLocalOrigin (input) {
  let host
  try { host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(String(input)) ? String(input) : 'https://' + String(input)).hostname.toLowerCase() } catch (e) { return false }
  host = host.replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (net.isIP(host) !== 0) return !isPublicIp(host)
  return host === 'localhost' || LOCAL_SUFFIXES.some((x) => host.endsWith(x))
}

// Talking to the app on Cloudflare instead of Google: plain fetch to /api/<method> on the page's own address.
// The Worker answers each call in a small share of CPU, so the big start-up and the home screen are fetched as several requests and put together here.

import { T } from './state.js';

/** A request that never got an answer (no signal, a blocked network, a timeout): plain words for the person, the browser's own text kept in `detail`. */
const netError = (e) => { const x = new Error(e && e.name === 'AbortError' ? T.errTimeout : T.errNetwork); x.network = true; x.detail = String((e && e.message) || e); return x; };

const post = async (name, payload) => {
  // a request that hangs (a phone in a lift) is given up after 20 s: it would keep every later refresh waiting
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  let res;
  let r;
  try {
    res = await fetch(`/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload || {}), credentials: 'same-origin', signal: ctl.signal });
    r = await res.json().catch(() => ({ error: `the server answered ${res.status}` }));
  } catch (e) { throw netError(e); } finally { clearTimeout(timer); }
  if (!res.ok || r.error) {
    const broken = res.status >= 500 && res.status !== 503; // a server fault: no raw reason on screen (a 503 is the busy signal that is retried)
    const e = new Error(broken ? T.errServer(res.status) : r.error || `the server answered ${res.status}`);
    if (broken) e.serverReason = String(r.error || ''); // not shown: a database error means nothing to the person
    e.retry = res.status === 503;
    throw e;
  }
  return r.data;
};

/** The home screen's three parts (see DASHBOARD_PARTS in core/api.js), fetched together and joined. */
const dashboard = async (payload) => Object.assign({}, ...(await Promise.all(['main', 'insights', 'bills'].map((part) => post('dashboard', { ...payload, part })))));

/** What the whole-page "init" of the Google version holds, from separate calls. */
const init = async () => {
  // each part is a read: tried once more before the whole start fails
  const again = (f) => f().catch(() => f());
  const [boot, review, home, incoming] = await Promise.all([again(() => post('bootstrap', {})), again(() => post('review', {})), again(() => dashboard({})), again(() => post('incoming', {}))]);
  return { at: new Date().toISOString(), boot, review, dashboard: home, incoming };
};

export function callCloud(name, payload = {}) {
  if (name === 'init') return init();
  if (name === 'dashboard' && !payload.part) return dashboard(payload);
  return post(name, payload);
}

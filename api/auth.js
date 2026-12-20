// GET: هل الجهاز ده داخل كمشرف؟   POST {action:'login', password} أو {action:'logout'}
import { send, readBody, isAdmin, checkPassword, sessionCookie, clearCookie, configError } from './_lib.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return send(res, 200, { admin: isAdmin(req), configError: configError() });
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  const cfg = configError();
  if (cfg) return send(res, 500, { error: cfg });
  const { action, password } = readBody(req);
  if (action === 'logout') return send(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
  if (action === 'login') {
    // تأخير بسيط يصعّب التخمين
    await new Promise(r => setTimeout(r, 400));
    if (!checkPassword(password)) return send(res, 401, { error: 'bad_password' });
    return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie() });
  }
  send(res, 400, { error: 'bad_request' });
}

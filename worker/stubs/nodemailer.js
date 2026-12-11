// Cloudflare Workers'ta SMTP (Nodemailer) yok: e-posta Brevo ya da Resend HTTP API'siyle gönderilir.
const unsupported = () => Promise.reject(Object.assign(new Error('SMTP Cloudflare Workers üzerinde desteklenmiyor: BREVO_API_KEY ya da RESEND_API_KEY tanımlayın.'), { code: 'EUNSUPPORTED' }));
export default { createTransport: () => ({ sendMail: unsupported }) };

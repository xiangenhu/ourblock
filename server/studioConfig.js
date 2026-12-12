const origin = process.env.SKO_PROXY_ORIGIN || 'https://oauth.skoonline.org';
const appUrl = process.env.APP_URL || 'https://ourblock.xiangenhu.info';
const clientId = process.env.SKO_CLIENT_ID || process.env.PROXY_CLIENT_ID || '';
const clientSecret = process.env.SKO_CLIENT_SECRET || process.env.PROXY_CLIENT_SECRET || '';
const encryptionKey = process.env.GENAI_TOKEN_ENCRYPTION_KEY || '';
export const studioConfig = {
  appUrl,
  sko: {
    origin, clientId, clientSecret, encryptionKey,smtpEnabled:process.env.SMTP_ENABLED!=='false',
    enabled: process.env.SKO_ENABLED === 'true' && !!clientId && !!clientSecret &&
      /^[a-f0-9]{64}$/i.test(encryptionKey) && origin === 'https://oauth.skoonline.org' &&
      appUrl === 'https://ourblock.xiangenhu.info'
  }
};

// A throwaway Ed25519 key in the shape ship holds in production (FS1_KEY_<time>), for tests that need fleet calls to go out.
export const KID = '202612210923';
const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
const text = async (format, key) => Buffer.from(await crypto.subtle.exportKey(format, key)).toString('base64url');
export const privateKey = await text('pkcs8', pair.privateKey);
export const publicKey = await text('raw', pair.publicKey);
export const keyEnv = { [`FS1_KEY_${KID}`]: privateKey };

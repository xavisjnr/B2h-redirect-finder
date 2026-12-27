
import { SignJWT, jwtVerify } from 'jose';

export const SESSION_COOKIE = 'theoracle_session';

export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/',
  maxAge: 60 * 60 * 24 * 7
};

function getSecret() {
  if (!process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET is missing');
  }

  return new TextEncoder().encode(process.env.SESSION_SECRET);
}

export async function createSession(user) {
  return new SignJWT({
    userId: String(user.id),
    username: user.username,
    role: user.role
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getSecret());
}

export async function verifySession(token) {
  const { payload } = await jwtVerify(token, getSecret());
  return payload;
}

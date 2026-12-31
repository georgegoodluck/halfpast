import { randomBytes, type ScryptOptions, scrypt, timingSafeEqual } from "node:crypto";

const COST: ScryptOptions = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, COST, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}.${(await derive(password, salt)).toString("base64")}`;
}

const NO_USER = `${Buffer.alloc(16).toString("base64")}.${Buffer.alloc(32).toString("base64")}`;

/** Does the same work when the account does not exist, so timing never reveals who has one. */
export async function verifyPassword(password: string, stored: string | undefined) {
  const [salt = "", expected = ""] = (stored ?? NO_USER).split(".");
  const actual = await derive(password, Buffer.from(salt, "base64"));
  return timingSafeEqual(actual, Buffer.from(expected, "base64")) && stored !== undefined;
}

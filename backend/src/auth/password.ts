import argon2 from "argon2";

/**
 * OWASP's second Argon2id option: 19 MiB, two passes, one lane. The library
 * defaults to Argon2id already, it is spelled out here so a version bump cannot
 * quietly move us onto Argon2i.
 */
const HASH_OPTIONS = {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
} as const;

/**
 * A real hash of a throwaway string. Login checks the password against this when
 * the email does not exist, so a missing account takes the same ~50ms as a wrong
 * password and the response time stops being a user directory.
 */
const DECOY_HASH =
    "$argon2id$v=19$m=19456,p=1,t=2$k/wfbVHfW0pae1CVagEc+w$61+F30xf8YlsJelDD/fQJMvPJFqqH4VkoUBgg+DoaR8";

export const hashPassword = async (plain: string): Promise<string> =>
    argon2.hash(plain, HASH_OPTIONS);

export const verifyPassword = async (hash: string, plain: string): Promise<boolean> =>
    argon2.verify(hash, plain);

/** Burn the same time as a real check, then fail. Never returns true. */
export const verifyAgainstDecoy = async (plain: string): Promise<false> => {
    await argon2.verify(DECOY_HASH, plain);
    return false;
};

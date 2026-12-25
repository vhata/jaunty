import * as oauth from "oauth4webapi";

const google = {
  issuer: "https://accounts.google.com",
  authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
  token_endpoint: "https://oauth2.googleapis.com/token",
  jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
};
const discord = {
  issuer: "https://discord.com",
  authorization_endpoint: "https://discord.com/oauth2/authorize",
  token_endpoint: "https://discord.com/api/oauth2/token",
};

export function configured(env, origin) {
  // Even when a preview inherits credentials, only the registered host
  // can initiate sign-in, redeem codes, or accept a session.
  if (origin !== env.AUTH_ORIGIN || !origin.startsWith("https://")) return [];
  return [
    {
      id: "google",
      name: "Google",
      server: google,
      scope: "openid email profile",
    },
    { id: "discord", name: "Discord", server: discord, scope: "identify" },
  ]
    .map((provider) => {
      const key = provider.id.toUpperCase();
      return {
        ...provider,
        client: { client_id: env[key + "_CLIENT_ID"] },
        secret: env[key + "_CLIENT_SECRET"],
        redirect: origin + "/auth/" + provider.id + "/callback",
      };
    })
    .filter((p) => p.client.client_id && p.secret);
}

export async function authorization(provider, attempt) {
  const url = new URL(provider.server.authorization_endpoint);
  url.search = new URLSearchParams({
    client_id: provider.client.client_id,
    redirect_uri: provider.redirect,
    response_type: "code",
    scope: provider.scope,
    state: attempt.state,
    code_challenge: await oauth.calculatePKCECodeChallenge(attempt.verifier),
    code_challenge_method: "S256",
  });
  if (provider.id === "google") {
    url.searchParams.set("nonce", attempt.nonce);
    url.searchParams.set("prompt", "select_account");
  }
  return url.href;
}

export async function identify(provider, url, attempt) {
  const { server, client, redirect, secret } = provider;
  const params = oauth.validateAuthResponse(server, client, url, attempt.state);
  const response = await oauth.authorizationCodeGrantRequest(
    server,
    client,
    oauth.ClientSecretPost(secret),
    params,
    redirect,
    attempt.verifier,
    { signal: AbortSignal.timeout(10000) },
  );
  if (provider.id === "google") {
    const tokens = await oauth.processAuthorizationCodeResponse(
      server,
      client,
      response,
      {
        expectedNonce: attempt.nonce,
        requireIdToken: true,
      },
    );
    await oauth.validateApplicationLevelSignature(server, response, {
      signal: AbortSignal.timeout(10000),
    });
    const claims = oauth.getValidatedIdTokenClaims(tokens);
    if (!claims.sub || (claims.azp && claims.azp !== client.client_id))
      throw Error();
    return {
      subject: claims.sub,
      name: claims.name || "Google traveler",
      email: claims.email_verified === true ? claims.email || "" : "",
    };
  }
  const tokens = await oauth.processAuthorizationCodeResponse(
    server,
    client,
    response,
  );
  const profile = await fetch("https://discord.com/api/v10/users/@me", {
    headers: { Authorization: "Bearer " + tokens.access_token },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!profile.ok) throw Error();
  const { id, username } = await profile.json();
  if (
    typeof id !== "string" ||
    !/^\d+$/.test(id) ||
    typeof username !== "string" ||
    !username
  )
    throw Error();
  return { subject: id, name: username, email: "" };
}

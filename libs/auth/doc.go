// Package auth authenticates principals. Identities, sign-in, MFA, passkeys,
// social sign-in, recovery and verification are delegated to Ory Kratos; OAuth
// 2.0 and OpenID Connect (the CLI's device authorization grant, third-party
// OAuth apps) to Ory Hydra; enterprise SAML SSO and SCIM to Ory Polis. Only
// their Apache-2.0 builds are used. The package itself implements what those
// builds lack: organizations, accounts, groups, memberships and invitations,
// API tokens, and the mapping from Ory identities to cared users.
package auth

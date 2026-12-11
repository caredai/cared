// Package authz authorizes requests with SpiceDB, the Zanzibar-style
// permission database. It holds the schema (schema.zed), writes relationships
// when memberships and resources change, and checks permissions, using
// ZedTokens for read-after-write consistency.
package authz

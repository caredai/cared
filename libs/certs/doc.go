// Package certs obtains and renews TLS certificates over ACME (certmagic).
// The control plane issues them and keeps them, encrypted, in PostgreSQL;
// it publishes them, and pending HTTP-01 challenges, through libs/bus so the
// edges serve them without reading the database.
package certs

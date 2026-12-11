// Package actors runs stateful functions on Rivet: it manages the Rivet Engine
// (3.x) namespaces of projects and environments and the runner configuration
// of deployments whose actors are written with RivetKit. The engine keeps
// actor data in a bucket of the internal object storage; it needs no database.
package actors

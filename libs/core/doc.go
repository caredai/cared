// Package core defines cared's domain model and the ports the infrastructure
// implements. The account is the tenant and owns every resource directly;
// each product has its own resource, named after what it is: the hosting
// product's projects (with their deployments, domains and environment
// variables), object storage's buckets. It depends on no infrastructure.
package core

// Command cared-edge runs the edge gateway: TLS termination, HTTP/1.1, HTTP/2
// and HTTP/3, host routing, static assets with caching, and forwarding of
// function requests: edge functions to the dispatch Worker on Cloudflare,
// stateless functions to cared-agent, actors to the Rivet gateway.
package main

import (
	"fmt"
	"os"
)

func main() {
	fmt.Fprintln(os.Stderr, "cared-edge: not implemented yet")
	os.Exit(1)
}

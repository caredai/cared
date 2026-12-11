// Command cared-agent runs on every compute node: the executor of stateless
// functions, it starts runtime containers on cold start (containerd + gVisor),
// routes requests to them, scales them to zero, and reports their health,
// metrics and logs.
package main

import (
	"fmt"
	"os"
)

func main() {
	fmt.Fprintln(os.Stderr, "cared-agent: not implemented yet")
	os.Exit(1)
}

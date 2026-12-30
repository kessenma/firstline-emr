package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"strings"
	"text/tabwriter"
	"time"
)

const cliUsage = `push-gateway             run the server
push-gateway installs list
push-gateway installs add --name <name> [--address <https://...>]
push-gateway installs revoke <id>
push-gateway installs allow-sandbox <id> on|off
push-gateway installs move-address <id> <address>
push-gateway version

The installs commands work on GATEWAY_DATA_DIR/installs.json (default /data).
They are safe while the server runs: changes are made under a file lock and the
server re-reads the file on its next request.
`

func runCLI(args []string, getenv func(string) string, stdout, stderr io.Writer) int {
	switch args[0] {
	case "version", "--version":
		fmt.Fprintln(stdout, version)
		return 0
	case "help", "-h", "--help":
		fmt.Fprint(stdout, cliUsage)
		return 0
	case "installs":
	default:
		fmt.Fprintf(stderr, "unknown command %q\n\n%s", args[0], cliUsage)
		return 2
	}
	if len(args) < 2 {
		fmt.Fprint(stderr, cliUsage)
		return 2
	}

	if strings.TrimSpace(getenv("GATEWAY_INSTALL_KEYS")) != "" {
		fmt.Fprintln(stderr, "note: GATEWAY_INSTALL_KEYS is set, so the server runs in static mode and ignores this registry")
	}
	dir := strings.TrimSpace(getenv("GATEWAY_DATA_DIR"))
	if dir == "" {
		dir = defaultDataDir
	}
	allowPrivate := strings.EqualFold(strings.TrimSpace(getenv("GATEWAY_ALLOW_PRIVATE_ADDRESSES")), "true")

	reg, err := OpenRegistry(dir)
	if err != nil {
		fmt.Fprintln(stderr, err)
		return 1
	}

	cmd, rest := args[1], args[2:]
	switch cmd {
	case "list":
		return cliList(reg, stdout, stderr)
	case "add":
		return cliAdd(reg, rest, allowPrivate, stdout, stderr)
	case "revoke":
		if len(rest) != 1 {
			fmt.Fprintln(stderr, "usage: push-gateway installs revoke <id>")
			return 2
		}
		if err := reg.Revoke(rest[0]); err != nil {
			fmt.Fprintln(stderr, err)
			return 1
		}
		fmt.Fprintf(stdout, "revoked %s; its key stops working on the next request\n", rest[0])
		return 0
	case "allow-sandbox":
		if len(rest) != 2 || (rest[1] != "on" && rest[1] != "off") {
			fmt.Fprintln(stderr, "usage: push-gateway installs allow-sandbox <id> on|off")
			return 2
		}
		if err := reg.SetSandbox(rest[0], rest[1] == "on"); err != nil {
			fmt.Fprintln(stderr, err)
			return 1
		}
		fmt.Fprintf(stdout, "sandbox %s for %s\n", rest[1], rest[0])
		return 0
	case "move-address":
		if len(rest) != 2 {
			fmt.Fprintln(stderr, "usage: push-gateway installs move-address <id> <address>")
			return 2
		}
		address, err := normalizeAddress(rest[1], allowPrivate)
		if err != nil {
			fmt.Fprintln(stderr, err)
			return 2
		}
		previous, err := reg.MoveAddress(rest[0], address)
		if err != nil {
			fmt.Fprintln(stderr, err)
			return 1
		}
		if previous != "" {
			fmt.Fprintf(stdout, "%s now holds %s (taken from %s)\n", rest[0], address, previous)
		} else {
			fmt.Fprintf(stdout, "%s now holds %s\n", rest[0], address)
		}
		return 0
	default:
		fmt.Fprintf(stderr, "unknown installs command %q\n\n%s", cmd, cliUsage)
		return 2
	}
}

func cliList(reg *Registry, stdout, stderr io.Writer) int {
	installs, err := reg.List()
	if err != nil {
		fmt.Fprintln(stderr, err)
		return 1
	}
	tw := tabwriter.NewWriter(stdout, 0, 4, 2, ' ', 0)
	fmt.Fprintln(tw, "ID\tNAME\tADDRESS\tCREATED\tREVOKED\tSANDBOX")
	for _, in := range installs {
		address, revoked, sandbox := "-", "-", "off"
		if in.Address != nil {
			address = *in.Address
		}
		if in.RevokedAt != nil {
			revoked = in.RevokedAt.UTC().Format(time.RFC3339)
		}
		if in.SandboxAllowed {
			sandbox = "on"
		}
		fmt.Fprintf(tw, "%s\t%s\t%s\t%s\t%s\t%s\n", in.ID, in.Name, address, in.CreatedAt.UTC().Format(time.RFC3339), revoked, sandbox)
	}
	if err := tw.Flush(); err != nil {
		return 1
	}
	return 0
}

func cliAdd(reg *Registry, args []string, allowPrivate bool, stdout, stderr io.Writer) int {
	fs := flag.NewFlagSet("installs add", flag.ContinueOnError)
	fs.SetOutput(stderr)
	name := fs.String("name", "", "install name (a-z, 0-9, '-', '_', '.')")
	addressFlag := fs.String("address", "", "install address, https://... (optional)")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	if fs.NArg() != 0 || !validInstallName(*name) {
		fmt.Fprintln(stderr, "usage: push-gateway installs add --name <name> [--address <https://...>]")
		return 2
	}
	var address *string
	if *addressFlag != "" {
		a, err := normalizeAddress(*addressFlag, allowPrivate)
		if err != nil {
			fmt.Fprintln(stderr, err)
			return 2
		}
		address = &a
	}
	in, key, err := reg.Add(*name, address)
	if errors.Is(err, errAddressTaken) {
		fmt.Fprintln(stderr, "that address belongs to another install; use move-address")
		return 1
	}
	if err != nil {
		fmt.Fprintln(stderr, err)
		return 1
	}
	fmt.Fprintf(stdout, "install_id %s\nkey        %s\n\nThe key is shown once. Put it in the install's env as PUSH_GATEWAY_KEY.\n", in.ID, key)
	return 0
}

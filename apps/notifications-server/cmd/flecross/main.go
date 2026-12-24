// Command flecross seals and opens files in the stored-file format, for the web app's
// cross test (apps/web/lib/storage/fileCrypto.cross.test.ts). The key comes from
// FLECROSS_KEY, read like FIRSTLINE_STORAGE_KEY.
//
//	flecross seal <object path> <in> <out>
//	flecross open <object path> <in> <out> [<first byte> <last byte>]
package main

import (
	"bytes"
	"fmt"
	"os"
	"strconv"

	"notifications-server/filecrypto"
)

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "flecross:", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) != 4 && len(args) != 6 {
		return fmt.Errorf("usage: flecross seal|open <object path> <in> <out> [<first> <last>]")
	}
	key, err := filecrypto.KeyFromSetting(os.Getenv("FLECROSS_KEY"))
	if err != nil {
		return err
	}
	in, err := os.ReadFile(args[2])
	if err != nil {
		return err
	}
	find := func(id []byte) []byte {
		if bytes.Equal(id, key.ID) {
			return key.Key
		}
		return nil
	}
	var out []byte
	switch args[0] {
	case "seal":
		out, err = filecrypto.Seal(in, key, args[1])
	case "open":
		if len(args) == 6 {
			first, e1 := strconv.ParseInt(args[4], 10, 64)
			last, e2 := strconv.ParseInt(args[5], 10, 64)
			if e1 != nil || e2 != nil {
				return fmt.Errorf("bad range")
			}
			out, err = filecrypto.OpenRange(in, find, args[1], first, last)
		} else {
			out, err = filecrypto.Open(in, find, args[1])
		}
	default:
		return fmt.Errorf("unknown command %q", args[0])
	}
	if err != nil {
		return err
	}
	return os.WriteFile(args[3], out, 0o600)
}

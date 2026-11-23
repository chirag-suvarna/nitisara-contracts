package main

import (
	"flag"
	"fmt"
	"io"
	"os"

	"contractgenerate/services/compress"
)

func main() {
	decode := flag.Bool("d", false, "decode stdin")
	codecName := flag.String("codec", "gzip", "gzip, br, brotli, zlib, or deflate")
	flag.Parse()

	codec, err := compress.Normalize(*codecName)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
	input, err := io.ReadAll(os.Stdin)
	if err != nil {
		fmt.Fprintln(os.Stderr, "read failed")
		os.Exit(1)
	}
	var output []byte
	if *decode {
		output, err = compress.Decode(codec, input)
	} else {
		output, err = compress.Encode(codec, input)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "compress failed")
		os.Exit(1)
	}
	if _, err := os.Stdout.Write(output); err != nil {
		fmt.Fprintln(os.Stderr, "write failed")
		os.Exit(1)
	}
}

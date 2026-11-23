package roundtrip

import (
	"bytes"
	"testing"

	"contractgenerate/services/compress"
)

func TestRoundTrip(t *testing.T) {
	src := bytes.Repeat([]byte("contractgenerate "), 40)
	cases := []string{"gzip", "br", "brotli", "zlib", "deflate"}
	for _, name := range cases {
		codec, err := compress.Normalize(name)
		if err != nil {
			t.Fatal(err)
		}
		encoded, err := compress.Encode(codec, src)
		if err != nil {
			t.Fatal(err)
		}
		decoded, err := compress.Decode(codec, encoded)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(decoded, src) {
			t.Fatalf("%s round trip mismatch", name)
		}
	}
}
